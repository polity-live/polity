import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { duration, elapsedSeconds, formatDuration } from './ci-report-timing.mjs';
import coveragePolicy from '../../tools/testing/coverage-ratchet.json' with { type: 'json' };

const {
  CI_JOB_STATUS,
  CI_CHECK_OUTCOMES,
  CI_REPORT_FILES,
  CI_PARTIAL_COVERAGE,
  CI_TIMING_TOKEN,
  RUNNER_TEMP,
  CI_RESULT_FILE = RUNNER_TEMP ? join(RUNNER_TEMP, 'ci-job-result.json') : undefined,
  CI_CHECK_RUN_ID,
  GITHUB_STEP_SUMMARY,
  GITHUB_API_URL,
  GITHUB_REPOSITORY,
  GITHUB_RUN_ID,
  GITHUB_WORKSPACE,
} = process.env;

function stripColor(text) {
  return text.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '');
}

function label(text) {
  return String(text).replace(/[\u0000-\u001f\u007f]/g, ' ');
}

function markdown(text) {
  return label(text).replace(/[&<>|[\]\\*_~`@]/g, character => `&#${character.codePointAt(0)};`);
}

// Report the assertion or timeout in one line and keep full diagnostics in the live test log.
function reason(error, fallback) {
  const clean =
    typeof error === 'string'
      ? stripColor(error)
          .split(/\r?\n/)
          .map(line => line.trim())
          .filter(line => line && !line.startsWith('at '))
          .slice(0, 5)
          .join(' ')
          .replace(/\b(?:gh[pousr]_|github_pat_|sb_secret_)[A-Za-z0-9_-]+/gi, '[redacted]')
          .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[redacted]')
          .replace(/\bBearer\s+\S+/gi, 'Bearer [redacted]')
          .replace(
            /\b(password|secret|api[_-]?key|token)\s*[:=]\s*["']?[^,\s;"']+/gi,
            '$1=[redacted]'
          )
          .replace(/:\/\/[^/@\s]+@/g, '://[redacted]@')
      : '';
  return label(clean || fallback).slice(0, 360);
}

function points(counts) {
  return Object.entries(counts)
    .filter(([, count]) => Number.isSafeInteger(count))
    .map(([name, count]) => `${count} ${name}`)
    .join(' · ');
}

function describeVitest(data) {
  const passed = data.numPassedTests;
  const failed = data.numFailedTests;
  const failures = (data.testResults ?? []).flatMap(file => {
    const fileName = file.name?.replace(`${GITHUB_WORKSPACE}/`, '');
    const failedTests = (file.assertionResults ?? [])
      .filter(test => test.status === 'failed')
      .map(test => ({
        test: label([fileName, test.fullName || test.title].filter(Boolean).join(' · ')),
        reason: reason(test.failureMessages?.[0], 'The test runner reported a failed assertion.'),
      }));
    if (!failedTests.length && file.status === 'failed') {
      return [
        {
          test: label(fileName ?? 'Vitest suite'),
          reason: reason(file.message, 'The test file could not be collected or initialized.'),
        },
      ];
    }
    return failedTests;
  });
  return {
    result: points({
      passed,
      failed,
      skipped: data.numPendingTests,
      todo: data.numTodoTests,
      'failed suites': data.numFailedTestSuites,
    }),
    counts: { passed, failed },
    failures,
  };
}

function playwrightCases(suites) {
  return suites.flatMap(suite => [
    ...(suite.suites ? playwrightCases(suite.suites) : []),
    ...(suite.specs ?? []).flatMap(spec => spec.tests.map(test => ({ spec, test }))),
  ]);
}

function describePlaywright(data) {
  const { expected: passed, unexpected: failed, flaky, skipped } = data.stats;
  const failures = playwrightCases(data.suites)
    .filter(({ test }) => test.status === 'unexpected' || test.status === 'flaky')
    .map(({ spec, test }) => {
      const badAttempt = test.results.find(result =>
        ['failed', 'timedOut', 'interrupted'].includes(result.status)
      );
      return {
        test: label([spec.file, spec.title, test.projectName].filter(Boolean).join(' · ')),
        reason: reason(
          badAttempt?.error?.message ?? badAttempt?.errors?.[0]?.message,
          'The test runner reported an unexpected result.'
        ),
        flaky: test.status === 'flaky',
      };
    });
  for (const [index, error] of (data.errors ?? []).entries()) {
    failures.push({
      test: `Playwright runner error ${index + 1}`,
      reason: reason(error.message, 'The Playwright runner stopped before completing the suite.'),
    });
  }
  return {
    result: points({ passed, failed, flaky, skipped, 'runner errors': data.errors?.length ?? 0 }),
    counts: { passed, failed },
    failures,
  };
}

function zeroCases(data) {
  const rows = [
    ...data.measurements,
    ...(data.mutations ?? []),
    ...(data.browserMutations ?? []),
    ...(data.journeys ?? []).filter(row => row.visit !== 'warnings'),
  ];
  const failures = rows.filter(row => row.failures?.length);
  return {
    result: points({
      'query measurements': data.measurements.length,
      'mutation cases': data.mutations?.length ?? 0,
      'browser scenarios': data.journeys?.length ?? 0,
      'browser mutations': data.browserMutations?.length ?? 0,
      'cases with failures': failures.length,
      'slow-query warnings': data.serverWarnings?.length ?? 0,
    }),
    counts: { passed: rows.length - failures.length, failed: failures.length },
    failures: [
      ...failures.map(row => ({
        test: label(
          (row.key ?? row.name ?? [row.route, row.visit].filter(Boolean).join(' · ')) ||
            'Browser mutation'
        ),
        reason: reason(row.failures.join(' · '), 'Zero benchmark failed.'),
      })),
      ...(data.serverWarnings ?? []).map(line => {
        try {
          const warning = JSON.parse(line);
          const time = Number.isFinite(warning.hydrationTimeMs)
            ? ` (${warning.hydrationTimeMs.toFixed(2)} ms)`
            : '';
          return {
            test: label(warning.queryName ?? 'Zero query observer'),
            reason: reason(`Slow query hydration${time}`, 'Zero server reported slow hydration.'),
          };
        } catch {
          return { test: 'Zero query observer', reason: 'Unreadable slow-query warning.' };
        }
      }),
    ],
  };
}

function describeCoverage(total) {
  const metrics = ['statements', 'branches', 'functions', 'lines'].map(metric => {
    const { pct, covered, total: count } = total[metric];
    const name = metric[0].toUpperCase() + metric.slice(1);
    const percentage = typeof pct === 'number' ? `${pct}%` : String(pct);
    return `${name} · ${percentage} (${covered}/${count})`;
  });
  const partial = CI_PARTIAL_COVERAGE === 'true';
  const details = partial
    ? [
        `These figures show this job's contribution, and Coverage Ratchet → Report results shows the combined coverage and the ${coveragePolicy.minimumPercent}% minimum.`,
        ...metrics,
      ]
    : metrics;
  return { result: partial ? 'Partial coverage' : 'Measured coverage', details };
}

function benchmarkFailures(failures, fallback) {
  return failures.map(failure => {
    const named = /(?:^|:\s+)((?:mutation\/)?[^\s:]+\/[^\s:]+):\s+(.+)$/.exec(failure);
    return {
      test: named ? label(named[1]) : fallback,
      reason: reason(named ? named[2] : failure, 'Zero benchmark failed.'),
    };
  });
}

function describeSelection() {
  const selected = Object.entries(JSON.parse(process.env.CI_FLAGS || '{}'));
  const enabled = selected.filter(([, value]) => value).map(([name]) => name);
  return selected.length
    ? {
        result: points({ enabled: enabled.length, disabled: selected.length - enabled.length }),
        details: [enabled.join(', ')],
      }
    : { result: 'No test selection was produced.' };
}

function describeDependencies() {
  const {
    CI_DEPENDENCY_CHANGES,
    CI_DEPENDENCY_VULNERABLE,
    CI_DEPENDENCY_DENIED,
    CI_DEPENDENCY_LICENSES,
  } = process.env;
  if (!CI_DEPENDENCY_CHANGES)
    return {
      result:
        CI_JOB_STATUS === 'success'
          ? 'No dependency changes to review.'
          : 'Dependency Review did not return results.',
    };
  const changes = JSON.parse(CI_DEPENDENCY_CHANGES);
  const vulnerable = JSON.parse(CI_DEPENDENCY_VULNERABLE || '[]');
  const denied = JSON.parse(CI_DEPENDENCY_DENIED || '[]');
  const licenses = JSON.parse(CI_DEPENDENCY_LICENSES || '{}');
  const licenseFailures = [
    ...(licenses.forbidden ?? []).map(item => ({
      item,
      message: 'License rejected by the dependency policy.',
    })),
    ...(licenses.unresolved ?? []).map(item => ({
      item,
      message: 'Could not verify the license.',
    })),
  ];
  function dependency(item) {
    return label(
      [item.name ?? item.package_name ?? item.package_url ?? 'Dependency', item.version]
        .filter(Boolean)
        .join(' ')
    );
  }
  return {
    result: points({
      'dependency changes': changes.length,
      'vulnerable changes': vulnerable.length,
      'denied changes': denied.length,
      'license issues': licenseFailures.length,
    }),
    failures: [
      ...vulnerable.flatMap(item =>
        (item.vulnerabilities ?? []).map(advisory => ({
          test: dependency(item),
          reason: reason(
            [
              advisory.severity,
              advisory.summary ?? advisory.advisory_summary ?? advisory.advisory_ghsa_id,
            ]
              .filter(Boolean)
              .join(' · '),
            'Dependency vulnerability'
          ),
        }))
      ),
      ...denied.map(item => ({
        test: dependency(item),
        reason: 'Rejected by the dependency policy.',
      })),
      ...licenseFailures.map(({ item, message }) => ({ test: dependency(item), reason: message })),
    ],
  };
}

function describeLog(raw, pattern) {
  const filter = new RegExp(pattern, 'i');
  const details = stripColor(raw)
    .split(/\r?\n/)
    .filter(line => filter.test(line))
    .map(line => reason(line, ''))
    .filter(Boolean);
  return { details: [...new Set(details)].slice(0, 16) };
}

function describe(data) {
  if (Number.isSafeInteger(data.numTotalTests)) return describeVitest(data);
  if (data.stats && Array.isArray(data.suites)) return describePlaywright(data);
  if (data.total?.lines) return describeCoverage(data.total);
  if (data.workloads?.head && Array.isArray(data.shards)) {
    const head = data.workloads.head;
    return {
      result: points({
        'scheduled checks': data.shards.length,
        'query scenarios': head.queries?.length,
        'security cases': head.security?.length,
        'mutation cases': head.mutations?.length,
      }),
    };
  }
  if (Array.isArray(data.failures) && data.sections) {
    const head = data.sections.head ?? {};
    return {
      result: points({
        'shards reconciled': data.timing?.runnerDetails?.length,
        'shards planned': data.shardIDs?.length,
        'query measurements': head.catalogMeasured,
        'mutations measured': head.mutationsMeasured,
        'security cases': head.securityMeasured,
        'browser scenarios': head.browserScenarios,
        'browser mutations': head.browserMutationActions,
      }),
      details: [
        ...(Number.isFinite(data.timing?.activeMs)
          ? [`Active verification · ${(data.timing.activeMs / 60_000).toFixed(2)} min`]
          : []),
        ...(Array.isArray(data.timingReplays) && data.timingReplays.length
          ? [`Timing confirmations · ${data.timingReplays.length}`]
          : []),
      ],
      failures: benchmarkFailures(data.failures, 'Zero performance gate'),
    };
  }
  if (Array.isArray(data.measurements)) return zeroCases(data);
  if (Array.isArray(data.runs) && Array.isArray(data.failures)) {
    return {
      result: points({ 'completed phases': data.runs.length, failures: data.failures.length }),
      details: Number.isFinite(data.elapsedMs)
        ? [`Runner time · ${(data.elapsedMs / 1000).toFixed(1)}s`]
        : [],
      failures: benchmarkFailures(data.failures, 'Zero runner'),
    };
  }
  throw new Error('Unrecognized test report format.');
}

function describeTap(raw) {
  const count = raw.match(/Files=(\d+),\s*Tests=(\d+)/);
  const conclusion = raw.match(/^Result:\s*(\S+)/m)?.[1];
  const assertions = [
    ...raw.matchAll(/^\s*#\s*Failed test\s+(?:\([^\r\n]*?\)\s+)?['"]([^\r\n]+)['"]\s*[\r]?$/gm),
  ].map(match => ({
    test: label(match[1]),
    reason: reason(match[0].trim().replace(/^#\s*/, ''), 'pgTAP assertion failed.'),
  }));
  const files = [];
  for (const match of raw.matchAll(/^(\S+)\s+\(Wstat:.*?Failed: (\d+)\)/gm)) {
    const failedCount = Number(match[2]);
    if (failedCount)
      files.push({
        test: match[1],
        reason: `${failedCount} failing pgTAP assertions. See the pgTAP step log.`,
        failedCount,
      });
  }
  const total = Number(count?.[2]);
  const failed = files.reduce((sum, item) => sum + item.failedCount, 0);
  return {
    result:
      count && conclusion
        ? `${total} assertions across ${count[1]} files · ${conclusion}`
        : 'No final TAP count. See the pgTAP step log.',
    ...((conclusion === 'PASS' || failed > 0) && count
      ? { counts: { passed: total - failed, failed } }
      : {}),
    failures: assertions.length === failed ? assertions : [...assertions, ...files],
  };
}

async function readTiming() {
  if (!CI_TIMING_TOKEN || !CI_CHECK_RUN_ID) return;
  try {
    const response = await fetch(
      `${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}/actions/jobs/${CI_CHECK_RUN_ID}`,
      {
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${CI_TIMING_TOKEN}`,
          'X-GitHub-Api-Version': '2022-11-28',
        },
        redirect: 'error',
        signal: AbortSignal.timeout(6000),
      }
    );
    if (!response.ok) return;
    const job = await response.json();
    if (String(job.run_id) === GITHUB_RUN_ID && String(job.id) === CI_CHECK_RUN_ID) return job;
  } catch {
    // Preserve the results when the Actions API is unavailable.
  }
}

function stepsBeforeReport(job) {
  const steps = job?.steps ?? [];
  const reportIndex = steps.findIndex(step => step.name === 'Report results');
  return reportIndex < 0 ? steps : steps.slice(0, reportIndex);
}

async function settleTiming(job) {
  for (const wait of [500, 1000, 1500]) {
    const previous = stepsBeforeReport(job).at(-1);
    if (!previous || previous.completed_at || previous.conclusion === 'skipped') break;
    // The test runner can finish before GitHub publishes its last step timestamp.
    await delay(wait);
    job = (await readTiming()) ?? job;
  }
  return job;
}

const reportStartedAt = new Date().toISOString();
const timing = readTiming();

const jobResult = { success: 'Passed', failure: 'Failed', cancelled: 'Cancelled' };
const title = `Result · ${jobResult[CI_JOB_STATUS] ?? 'Unknown'}`;
const lines = [title, ''];
const summary = [`## ${title}`, ''];
const suites = [];

const checkOutcomes = JSON.parse(CI_CHECK_OUTCOMES || '{}');
const successfulChecksToShow = new Set([
  'accountability',
  'format',
  'lint',
  'typecheck',
  'database-lint',
  'verify-schemas',
  'verify-database-coverage',
  'concurrency-tests',
]);

for (const entry of (CI_REPORT_FILES ?? '').split('\n').filter(Boolean)) {
  const [name, file, ...pattern] = entry.split('|');
  let section;
  try {
    if (file === '@flags') section = describeSelection();
    else if (file === '@dependencies') section = describeDependencies();
    else {
      const path = file.startsWith('?') ? file.slice(1) : file;
      const raw = readFileSync(path, 'utf8');
      if (path.endsWith('.tap')) section = describeTap(raw);
      else if (path.endsWith('.log')) {
        const [step, ...filter] = pattern;
        section = describeLog(raw, filter.join('|'));
        if (checkOutcomes[step] === 'failure' && section.details.length)
          section.failures = [
            { test: label(name), reason: section.details.join(' · ').slice(0, 800) },
          ];
      } else section = describe(JSON.parse(raw));
    }
  } catch (error) {
    if (error.code === 'ENOENT' && (file.startsWith('?') || CI_JOB_STATUS !== 'success')) continue;
    section = {
      result:
        error.code === 'ENOENT'
          ? 'No result file was produced.'
          : 'The result file could not be read.',
    };
  }
  const { result, details = [], failures = [] } = section;
  if (!result && !details.length && !failures.length) continue;
  suites.push({ name, ...section });

  lines.push('', result ? `${label(name)} · ${result}` : label(name));
  summary.push(
    '',
    result ? `**${markdown(name)}** · ${markdown(result)}` : `**${markdown(name)}**`,
    ''
  );
  for (const detail of details) {
    lines.push(`  ${detail}`);
    summary.push(`- ${markdown(detail)}`);
  }
  if (failures.length) summary.push('', '| Test | Reason |', '| --- | --- |');
  for (const failure of failures) {
    lines.push(`  - ${failure.test} · ${failure.reason}`);
    summary.push(`| ${markdown(failure.test)} | ${markdown(failure.reason)} |`);
  }
}

for (const [step, value] of Object.entries(checkOutcomes)) {
  const outcome = typeof value === 'string' ? value : value.outcome;
  if (
    !['failure', 'cancelled'].includes(outcome) &&
    !(outcome === 'success' && successfulChecksToShow.has(step))
  )
    continue;
  const name = step.replaceAll('-', ' ');
  const status = jobResult[outcome];
  lines.push(`- ${name} · ${status}`);
  summary.push(`- ${markdown(name)} · ${status}`);
}

if (!suites.length && CI_JOB_STATUS !== 'success') {
  lines.push('No individual test results were available. Open the first failing step for details.');
  summary.push(
    'No individual test results were available. Open the first failing step for details.'
  );
}

const job = await settleTiming(await timing);
if (CI_TIMING_TOKEN) {
  lines.push('', 'Step durations (HH:MM:SS)');
  summary.push('', '### Step durations (HH:MM:SS)', '');
  const prior = stepsBeforeReport(job).filter(step => step.conclusion !== 'skipped');
  const end =
    job?.steps.find(step => step.name === 'Report results')?.started_at ?? reportStartedAt;
  let estimated = false;
  for (const [index, step] of prior.entries()) {
    let time = duration(step);
    if (elapsedSeconds(step) === null && step.started_at) {
      const elapsed = elapsedSeconds({
        started_at: step.started_at,
        completed_at: prior[index + 1]?.started_at ?? end,
      });
      if (elapsed !== null) {
        time = `≈ ${formatDuration(elapsed)}`;
        estimated = true;
      }
    }
    lines.push(`  ${time}  ${label(step.name)}`);
    summary.push(`- ${time} · ${markdown(step.name)}`);
  }
  if (job?.started_at) {
    const beforeReport = duration({ started_at: job.started_at, completed_at: end });
    lines.push(`Check elapsed at report start · ${beforeReport}`);
    summary.push('', `Check elapsed at report start · ${beforeReport}`);
  }
  if (estimated) {
    const note = '≈ estimates duration from the start of the following step.';
    lines.push(note);
    summary.push('', note);
  }
  if (!prior.length) {
    lines.push('GitHub did not provide completed step timestamps.');
    summary.push('GitHub did not provide completed step timestamps.');
  }
}

console.log(lines.join('\n'));
if (GITHUB_STEP_SUMMARY) appendFileSync(GITHUB_STEP_SUMMARY, `${summary.join('\n')}\n`);
if (CI_RESULT_FILE) {
  const initial = suites.find(suite => suite.name === 'Head measurements')?.counts;
  const replay = suites.find(suite => suite.name === 'Head timing replay')?.counts;
  const hasReplay =
    initial && replay && replay.passed + replay.failed === initial.passed + initial.failed;
  for (const suite of suites)
    suite.countTowardsCheck =
      suite.name !== 'Baseline measurements' && !(hasReplay && suite.name === 'Head measurements');
  writeFileSync(CI_RESULT_FILE, JSON.stringify({ checkRunId: Number(CI_CHECK_RUN_ID), suites }));
}
