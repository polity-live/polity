import {
  BUDGETS,
  checkBudgets,
  validQueryAPISample,
  type Measurement,
  type Sample,
} from './metrics';
import { queryObservationFailures, type QueryObservation } from './journey-metrics';
import { securityCaseManifest, type SecurityCaseExpectation } from './security';
import { loadCases } from './catalog';
import type { NavigationTarget } from './browser-navigation';

export const REPORT_FORMAT = 12;
export const MEASUREMENT_PROTOCOL = 'zero-performance/v12';

/** Include a record crossing the phase boundary without cutting its JSON. */
export function measuredServerWarnings(log: Buffer, offset: number) {
  const warnings: string[] = [];
  const errors: string[] = [];
  if (!Number.isInteger(offset) || offset < 0 || offset > log.length)
    return { warnings, errors: ['Invalid server warning log boundary'] };
  const start = offset === 0 ? 0 : log.lastIndexOf(10, offset - 1) + 1;
  for (const line of log.subarray(start).toString('utf8').split('\n')) {
    if (!/Slow query/i.test(line)) continue;
    try {
      const record = JSON.parse(line);
      if (record.level === 'WARN' && /^Slow query\b/i.test(record.message ?? ''))
        warnings.push(line);
    } catch {
      errors.push('Incomplete or invalid server slow-query diagnostic');
    }
  }
  return { warnings, errors: [...new Set(errors)] };
}

/** Preserve complete diagnostics, including analyzer requests, in append-only byte coordinates. */
export function parseQueryAPILog(log: Buffer) {
  const records: any[] = [];
  const errors: string[] = [];
  let byteStart = 0;
  while (byteStart < log.length) {
    const newline = log.indexOf(10, byteStart);
    const byteEnd = newline < 0 ? log.length : newline + 1;
    const line = log.subarray(byteStart, byteEnd).toString('utf8');
    const start = line.search(/\{"benchmark":"query-(?:api|http)"/);
    if (start >= 0) {
      try {
        if (newline < 0) throw new Error('Incomplete diagnostic line');
        records.push({
          ...JSON.parse(line.slice(start)),
          log: { source: 'app.log', byteStart, byteEnd, byteLength: log.length },
        });
      } catch {
        errors.push('Invalid query API diagnostic record');
      }
    }
    byteStart = byteEnd;
  }
  return { records, errors };
}

/** Diagnostic log readiness runs after timing closes and before analyzer traffic. */
export async function captureQueryAPILogBoundary(
  name: string,
  sample: Sample,
  readLog: (signal: AbortSignal) => Promise<Buffer>
): Promise<NonNullable<Sample['apiLogBoundary']>> {
  const controller = new AbortController();
  const timeout = new Error('Query API log readiness exceeded 1000 ms');
  const deadline = performance.now() + 1000;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(timeout);
      controller.abort();
    }, 1000);
  });
  const observe = async () => {
    let previous = Buffer.alloc(0);
    while (!controller.signal.aborted) {
      const log = await readLog(controller.signal);
      if (controller.signal.aborted || performance.now() >= deadline) throw timeout;
      if (log.length < previous.length || !log.subarray(0, previous.length).equals(previous))
        throw new Error('Query API diagnostic log is not append-only');
      previous = Buffer.from(log);
      // A temporary EOF in a piped write is pending, never sliced into a JSON record.
      const prefix = log.subarray(0, log.lastIndexOf(10) + 1);
      const parsed = parseQueryAPILog(prefix);
      if (parsed.errors.length) throw new Error(parsed.errors.join('; '));
      const requests = new Map<string, any[]>();
      for (const record of parsed.records) {
        if (record.clientCorrelationID !== sample.clientCorrelationID) continue;
        if (typeof record.requestID !== 'string' || !record.requestID)
          throw new Error('Invalid query API diagnostic request identity');
        const group = requests.get(record.requestID) ?? [];
        group.push(record);
        requests.set(record.requestID, group);
      }
      const unresolved = [...requests.values()].some(group => {
        const identities = group.filter(record => record.phase === 'query-identities');
        return (
          identities.length !== 1 ||
          !Array.isArray(identities[0].queries) ||
          group.filter(record => record.phase === 'response').length !== 1
        );
      });
      const boundary = { source: 'app.log' as const, byteEnd: prefix.length };
      const observed = { ...sample, apiLogBoundary: boundary };
      const measurement = { name, samples: [observed], failures: [] } as unknown as Measurement;
      correlateQueryAPI([measurement], parsed.records);
      if (performance.now() >= deadline) throw timeout;
      if (prefix.length === log.length && !unresolved && validQueryAPISample(observed))
        return boundary;
      await new Promise<void>(resolve => {
        const done = () => {
          clearTimeout(tick);
          controller.signal.removeEventListener('abort', done);
          resolve();
        };
        const tick = setTimeout(done, 20);
        controller.signal.addEventListener('abort', done, { once: true });
      });
    }
    throw timeout;
  };
  try {
    return await Promise.race([observe(), expired]);
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}

export function correlateQueryAPI(measurements: Measurement[], records: any[]) {
  const byRequest = new Map<string, any[]>();
  const byQuery = new Map<string, any[]>();
  for (const record of records) {
    if (!record) continue;
    if (record.phase === 'query-identities' && Array.isArray(record.queries)) {
      for (const query of record.queries) {
        if (!query || typeof query.id !== 'string' || typeof query.name !== 'string') continue;
        const key = JSON.stringify([query.name, query.id]);
        const identities = byQuery.get(key) ?? [];
        identities.push(record);
        byQuery.set(key, identities);
      }
    }
    if (typeof record.requestID !== 'string') continue;
    const group = byRequest.get(record.requestID) ?? [];
    group.push(record);
    byRequest.set(record.requestID, group);
  }
  for (const measurement of measurements)
    for (const sample of measurement.samples) {
      delete sample.api;
      const candidates = (
        byQuery.get(JSON.stringify([measurement.name, sample.queryID])) ?? []
      ).filter(
        record =>
          record.phase === 'query-identities' &&
          typeof sample.clientCorrelationID === 'string' &&
          record.clientCorrelationID === sample.clientCorrelationID &&
          record.queries?.some(
            (query: any) => query.id === sample.queryID && query.name === measurement.name
          )
      );
      const boundary = sample.apiLogBoundary;
      const byteLength = candidates[0]?.log?.byteLength;
      if (
        boundary?.source !== 'app.log' ||
        !Number.isSafeInteger(boundary.byteEnd) ||
        boundary.byteEnd < 0 ||
        !Number.isSafeInteger(byteLength) ||
        boundary.byteEnd > byteLength
      )
        continue;
      const validPosition = (record: any) =>
        record.log?.source === 'app.log' &&
        record.log.byteLength === byteLength &&
        Number.isSafeInteger(record.log.byteStart) &&
        Number.isSafeInteger(record.log.byteEnd) &&
        record.log.byteStart >= 0 &&
        record.log.byteEnd > record.log.byteStart &&
        record.log.byteEnd <= byteLength;
      // Invalid coordinates cannot be discarded to manufacture a unique request.
      if (candidates.some(record => !validPosition(record))) continue;
      const identities = candidates.filter(record => record.log.byteEnd <= boundary.byteEnd);
      if (identities.length !== 1) continue;
      const identity = identities[0];
      const group = byRequest.get(identity.requestID) ?? [];
      if (group.some(record => !validPosition(record) || record.log.byteEnd > boundary.byteEnd))
        continue;
      const one = (phase: string) => {
        const matches = group.filter(record => record.phase === phase);
        return matches.length === 1 ? matches[0] : undefined;
      };
      const query = identity.queries.find((query: any) => query.id === sample.queryID);
      const queriesWithName = identity.queries.filter(
        (query: any) => query.name === measurement.name
      );
      const transforms = group.filter(
        record => record.phase === 'transform' && record.name === measurement.name
      );
      const transform =
        transforms[queriesWithName.findIndex((query: any) => query.id === sample.queryID)];
      const arrival = one('arrival'),
        response = one('response'),
        auth = one('auth');
      if (
        !arrival ||
        !response ||
        !auth ||
        !transform ||
        transforms.length !== queriesWithName.length ||
        group.some(record => record.clientCorrelationID !== sample.clientCorrelationID) ||
        !Number.isFinite(identity.at) ||
        identity.at < arrival.at ||
        identity.at > response.at
      )
        continue;
      sample.api = {
        requestID: identity.requestID,
        clientCorrelationID: sample.clientCorrelationID as string,
        authMs: auth.elapsed,
        transformMs: transform.elapsed,
        requestMs: response.elapsed,
        arrivalAt: arrival.at,
        responseAt: response.at,
        clock: 'api-server',
        structure: query.structure,
      };
    }
}
export function isAbsoluteBudgetFailure(failure: string) {
  return /^(Total exceeds \d+ ms|Client exceeds \d+ ms|Server materialization exceeds \d+ ms|Mutation client apply exceeds 50 ms|Mutation server confirmation exceeds 1000 ms|Mutation observer exceeds 1000 ms after confirmation|\d+ slow-query warnings|\d+ server slow-query warnings)$/.test(
    failure
  );
}

export interface Report {
  runtime?: unknown;
  expectedMutations?: import('./mutation-metrics').MutationExpectation[];
  mutations?: import('./mutation-metrics').MutationMeasurement[];
  mutationDiagnostics?: import('./mutation-report').MutationAPIRecord[];
  mutationBootstrap?: string;
  browserMutations?: import('./mutation-browser').MutationBrowserResult[];
  externalDelivery?: ReturnType<typeof import('./mutation-report').externalMutationDelivery>;
  execution?: import('./sharding').Execution;
  fixturePreflight?: { expected: string[]; completed: string[]; failures: unknown[] };
  format: number;
  protocol?: string;
  filtered: boolean;
  layer: string;
  expectedKeys: string[];
  expectedSecurityCases?: SecurityCaseExpectation[];
  infrastructure: string[];
  measurements: Measurement[];
  serverWarnings?: string[];
  apiDiagnostics?: any[];
  journeys?: {
    route: string;
    visit: string;
    visibleMs: number;
    authoritativeMs?: number;
    queries: QueryObservation[];
    cachedDisplayMs?: number;
    boot?: {
      documentStart: number;
      connectedAt: number;
      clientID: string;
      visibleMs: number;
      authoritativeMs: number;
    };
    failures: string[];
    target?: NavigationTarget;
    processing?: {
      navigationStart: number;
      connections?: { clientID: string; state: string; at: number }[];
    };
  }[];
}

/** The snapshot and WAL must use the same timestamp decoder on both revisions. */
export function replicaTransportFailures(report: Report) {
  const runtime = (report as Report & { runtime?: { initialSyncCopyFormat?: unknown } }).runtime;
  return runtime?.initialSyncCopyFormat === 'text'
    ? []
    : ['Missing or inconsistent replica text COPY provenance'];
}

/** Both revisions must execute with the same bounded cooperative scheduling. */
export function ivmSchedulingFailures(report: Report) {
  const runtime = (
    report as Report & {
      runtime?: { ivmYieldThresholdMs?: unknown; ivmPriorityYieldThresholdMs?: unknown };
    }
  ).runtime;
  return runtime?.ivmYieldThresholdMs === 4000 && runtime.ivmPriorityYieldThresholdMs === 1000
    ? []
    : ['Missing or inconsistent 4000/1000-ms IVM yield threshold provenance'];
}

function routeQuery(route: string) {
  if (route === '/search') return { name: 'search.searchDocumentPage' };
  if (route === '/messages') return { name: 'messages.messagePage' };
  const agenda = route.match(/^\/event\/([^/]+)\/agenda\/?$/);
  if (agenda) return { name: 'events.agendaItemsFull', args: { eventId: agenda[1] } };
  const entity = route.match(/^\/(group|event|amendment)\/([^/]+)\/?$/);
  if (!entity) return;
  return {
    name: {
      group: 'groups.wikiOverview',
      event: 'events.wikiData',
      amendment: 'amendments.byIdWiki',
    }[entity[1]],
    args: { id: entity[2] },
  };
}

/** Keep the complete document boot diagnostic and independently verify its boundary. */
export function bootMeasurementFailures(journey: NonNullable<Report['journeys']>[number]) {
  const boot = journey.boot;
  if (!boot)
    return journey.route === '/search' && journey.visit === 'first'
      ? ['Missing initial document boot measurement']
      : [];
  const valid = (value: unknown): value is number =>
    typeof value === 'number' && Number.isFinite(value) && value >= 0;
  if (
    journey.visit !== 'first' ||
    !boot.clientID ||
    ![
      boot.documentStart,
      boot.connectedAt,
      boot.visibleMs,
      boot.authoritativeMs,
      journey.visibleMs,
      journey.authoritativeMs,
    ].every(valid) ||
    boot.documentStart !== 0 ||
    boot.connectedAt !== journey.processing?.navigationStart ||
    journey.processing?.connections?.find(
      event => event.clientID === boot.clientID && event.state === 'connected'
    )?.at !== boot.connectedAt ||
    Math.abs(boot.visibleMs - (boot.connectedAt + journey.visibleMs)) > 0.001 ||
    Math.abs(boot.authoritativeMs - (boot.connectedAt + Number(journey.authoritativeMs))) > 0.001
  )
    return ['Invalid initial document boot measurement/boundary'];
  return [];
}

/** A visible virtualized route must have a real committed result view, not only a preload. */
export function navigationMaterializationFailures(
  journey: NonNullable<Report['journeys']>[number]
) {
  const expected = routeQuery(journey.route);
  const start = journey.processing?.navigationStart;
  if (
    !expected ||
    !journey.target ||
    journey.target.path !== journey.route ||
    typeof start !== 'number' ||
    !Number.isFinite(start) ||
    start < 0
  )
    return [`Missing navigation target/activation: ${journey.route}/${journey.visit}`];
  const args = { ...expected.args, ...journey.target.queryArgs };
  const found = journey.queries.some(query => {
    const actual = (query.args as any[])?.[0];
    return (
      query.name === expected.name &&
      query.kind === 'materialized' &&
      Object.entries(args).every(
        ([key, value]) => JSON.stringify(actual?.[key]) === JSON.stringify(value)
      ) &&
      query.views?.some(view => view.releasedAt === null || view.releasedAt > start)
    );
  });
  return found ? [] : [`Missing committed visible query: ${journey.route}/${journey.visit}`];
}

export function serverWarningFailures(report: Report, absoluteBudgets = true): string[] {
  if (
    !Array.isArray(report.serverWarnings) ||
    report.serverWarnings.some(line => {
      if (typeof line !== 'string') return true;
      try {
        const record = JSON.parse(line);
        return record.level !== 'WARN' || !/^Slow query\b/i.test(record.message ?? '');
      } catch {
        return true;
      }
    })
  )
    return ['Missing or invalid server slow-query observations'];
  return absoluteBudgets && report.serverWarnings.length
    ? [`${report.serverWarnings.length} server slow-query warnings`]
    : [];
}

export async function reportFailures(report: Report, absoluteBudgets = true): Promise<string[]> {
  const failures: string[] = serverWarningFailures(report, absoluteBudgets);
  if (absoluteBudgets || !report.mutationBootstrap) {
    const { mutationBrowserFailures } = await import('./mutation-browser-metrics');
    failures.push(...mutationBrowserFailures(report.browserMutations, absoluteBudgets));
  }
  const { mutationReportFailures, externalMutationDeliveryFailures } =
    await import('./mutation-report');
  if (Array.isArray(report.expectedMutations))
    failures.push(
      ...externalMutationDeliveryFailures(
        report.expectedMutations,
        report.externalDelivery,
        report.mutationDiagnostics
      )
    );
  if (
    !Array.isArray(report.expectedMutations) ||
    !Array.isArray(report.mutations) ||
    !Array.isArray(report.mutationDiagnostics)
  )
    failures.push('Missing mutation coverage or raw diagnostics');
  else {
    failures.push(
      ...mutationReportFailures(
        report.expectedMutations,
        report.mutations,
        report.mutationDiagnostics,
        absoluteBudgets
      )
    );
    if (absoluteBudgets) {
      const { mutationInventory } = await import('./mutation-runtime');
      let current: Awaited<ReturnType<typeof mutationInventory>>;
      try {
        current = await mutationInventory();
      } catch {
        failures.push('Current mutation registry/catalog validation failed');
        return failures;
      }
      if (JSON.stringify(current.expectations) !== JSON.stringify(report.expectedMutations))
        failures.push('Declared mutation coverage does not match the complete current registry');
      if (current.expectations.length) {
        const names = [...new Set(current.expectations.map(entry => entry.name))].sort();
        if (
          !report.mutationDiagnostics.some(record => record.phase === 'registry') ||
          report.mutationDiagnostics
            .filter(record => record.phase === 'registry')
            .some(record => JSON.stringify(record.names) !== JSON.stringify(names))
        )
          failures.push('Client and composed server mutation registries differ');
      }
    }
  }
  if (
    report.format !== REPORT_FORMAT ||
    report.protocol !== MEASUREMENT_PROTOCOL ||
    report.filtered ||
    report.layer !== 'all'
  )
    failures.push('A complete all-layer report is required');
  failures.push(
    ...report.infrastructure.filter(failure => absoluteBudgets || !isAbsoluteBudgetFailure(failure))
  );
  if (!report.expectedKeys?.length) failures.push('Missing expected query coverage');
  if (absoluteBudgets) {
    const currentKeys = loadCases().flatMap(entry =>
      ['empty/owner', 'minimal/owner', 'minimal/outsider', 'minimal/anonymous'].map(
        profile => `${entry.name}/${entry.variant}/${profile}`
      )
    );
    if (
      new Set(report.expectedKeys).size !== currentKeys.length ||
      currentKeys.some(key => !(report.expectedKeys ?? []).includes(key))
    )
      failures.push('Declared coverage does not match the complete current query registry');
  }
  const keys = report.measurements.map(item => item.key);
  if (!Array.isArray(report.apiDiagnostics)) failures.push('Missing correlated API diagnostics');
  else {
    const correlated = report.measurements.map(item => ({
      ...item,
      samples: item.samples.map(sample => ({ ...sample })),
    }));
    correlateQueryAPI(correlated, report.apiDiagnostics);
    for (let index = 0; index < correlated.length; index++) {
      if (
        correlated[index].samples.some(
          (sample, position) =>
            !sample.api ||
            JSON.stringify(sample.api) !==
              JSON.stringify(report.measurements[index].samples[position].api)
        )
      )
        failures.push(`${correlated[index].key}: API timings do not match raw request diagnostics`);
    }
  }
  if (new Set(keys).size !== keys.length) failures.push('Duplicate measurement keys');
  for (const key of report.expectedKeys ?? [])
    if (!keys.includes(key)) failures.push(`Missing measurement ${key}`);
  for (const item of report.measurements)
    failures.push(
      ...checkBudgets(item)
        .filter(failure => absoluteBudgets || !isAbsoluteBudgetFailure(failure))
        .map(failure => `${item.key}: ${failure}`)
    );
  failures.push(...securityCoverageFailures(report));
  if (
    absoluteBudgets &&
    JSON.stringify(report.expectedSecurityCases) !== JSON.stringify(await securityCaseManifest())
  )
    failures.push('Declared security coverage does not match the current business cases');
  for (const variant of [
    'private-related-group-owner',
    'private-related-group-anonymous',
    'authorized-related-private-group',
  ]) {
    const item = report.measurements.find(
      item => item.name === 'network.wikiNetwork' && item.variant === `security-${variant}`
    );
    if (!item?.relatedChecks) failures.push(`Missing independent nested security case ${variant}`);
  }
  for (const name of ['events.byIdFull', 'events.forParticipation'])
    for (const actor of ['owner', 'anonymous', 'outsider'])
      if (
        !report.measurements.some(
          item =>
            item.name === name &&
            item.variant === `security-private-event-group-${actor}` &&
            item.relatedChecks
        )
      )
        failures.push(`Missing independent nested event-group security case ${name}/${actor}`);
  for (const variant of [
    'nested-network-owner',
    'nested-network-anonymous',
    'nested-network-outsider',
    'revoked-related-subscription',
    'authorized-related-subscription',
  ]) {
    if (
      !report.measurements.some(
        item => item.variant === `security-${variant}` && item.relatedChecks
      )
    )
      failures.push(`Missing independent nested security case ${variant}`);
  }
  failures.push(...browserJourneyFailures(report.journeys ?? [], absoluteBudgets));
  return failures;
}

export function browserJourneyFailures(
  journeys: NonNullable<Report['journeys']>,
  absoluteBudgets = true
) {
  const failures: string[] = [];
  for (const visit of ['first', 'back', 'repeat']) {
    const records = journeys.filter(journey => journey.visit === visit);
    if (
      records.length !== 6 ||
      new Set(records.map(journey => routeQuery(journey.route)?.name)).size !== 6 ||
      records.some(journey => !routeQuery(journey.route))
    )
      failures.push(`Missing ${visit} browser journeys`);
  }
  for (const visit of ['revoke-membership', 'data-update'])
    if (!journeys.some(journey => journey.visit === visit))
      failures.push(`Missing subscribed ${visit} check`);
  for (const journey of journeys) {
    if (journey.visit === 'warnings') {
      if (
        !journey.failures.length ||
        journey.failures.some(failure => !/Slow query/i.test(failure))
      )
        failures.push('Invalid browser warning record');
      else if (absoluteBudgets)
        failures.push(`${journey.failures.length} browser slow-query warnings`);
      continue;
    }
    if (!Number.isFinite(journey.visibleMs) || journey.visibleMs < 0 || !journey.queries.length)
      failures.push(`Missing navigation metrics ${journey.route}/${journey.visit}`);
    failures.push(...bootMeasurementFailures(journey));
    if (absoluteBudgets && journey.visibleMs > BUDGETS.totalMs)
      failures.push(
        `Visible content exceeds ${BUDGETS.totalMs} ms: ${journey.route}/${journey.visit}`
      );
    if (['first', 'back', 'repeat'].includes(journey.visit)) {
      failures.push(...navigationMaterializationFailures(journey));
      if (
        journey.authoritativeMs === undefined ||
        !Number.isFinite(journey.authoritativeMs) ||
        journey.authoritativeMs < 0
      )
        failures.push(
          `Missing authoritative content measurement: ${journey.route}/${journey.visit}`
        );
      else if (absoluteBudgets && journey.authoritativeMs > BUDGETS.totalMs)
        failures.push(
          `Authoritative content exceeds ${BUDGETS.totalMs} ms: ${journey.route}/${journey.visit}`
        );
    }
    if (['back', 'repeat'].includes(journey.visit)) {
      if (
        journey.cachedDisplayMs === undefined ||
        !Number.isFinite(journey.cachedDisplayMs) ||
        journey.cachedDisplayMs < 0
      )
        failures.push(`Missing cached display measurement: ${journey.route}/${journey.visit}`);
      else if (absoluteBudgets && journey.cachedDisplayMs > BUDGETS.clientMs)
        failures.push(
          `Cached display exceeds ${BUDGETS.clientMs} ms: ${journey.route}/${journey.visit}`
        );
    }
    for (const query of journey.queries)
      failures.push(
        ...queryObservationFailures(query, absoluteBudgets).map(
          failure => `${query.name}: ${failure}`
        )
      );
    failures.push(
      ...journey.failures.filter(
        failure =>
          absoluteBudgets ||
          !(
            /^(Visible content exceeds \d+ ms|Authoritative content exceeds \d+ ms|Cached display exceeds \d+ ms|Subscribed data update exceeds budget)$/.test(
              failure
            ) ||
            /^Query .+: (Client|Total|Preload|Server materialization) exceeds \d+ ms$/.test(failure)
          )
      )
    );
  }
  return failures;
}

export function securityCoverageFailures(
  report: Pick<Report, 'expectedSecurityCases' | 'measurements'>
): string[] {
  const declared = report.expectedSecurityCases;
  const actual = report.measurements.filter(item => item.profile === 'security');
  if (
    !Array.isArray(declared) ||
    !declared.length ||
    new Set(declared.map(item => item.key)).size !== declared.length ||
    actual.length !== declared.length ||
    declared.some(expected => {
      const item = actual.find(item => item.key === expected.key);
      return (
        !item ||
        JSON.stringify(item.expectedIDs) !== JSON.stringify(expected.expectedIDs) ||
        JSON.stringify(
          item.relatedChecks && {
            rootID: item.relatedChecks.rootID,
            relations: item.relatedChecks.expected,
          }
        ) !== JSON.stringify(expected.related)
      );
    })
  )
    return ['Missing fixed security scenarios'];
  return [];
}
