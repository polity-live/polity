import { createHash } from 'node:crypto';

import { describe, expect, it, vi } from 'vitest';

import {
  applyAccreditationQueryAccess,
  applyAgendaItemQueryAccess,
  applyAmendmentQueryAccess,
  applyBlogQueryAccess,
  applyChangeRequestVisibilityAccess,
  applyDatasetQueryAccess,
  applyDocumentQueryAccess,
  applyElectionElectorOrManagerQueryAccess,
  applyElectionManagerQueryAccess,
  applyElectionQueryAccess,
  applyEventManagerQueryAccess,
  applyEventParticipantOrManagerQueryAccess,
  applyEventQueryAccess,
  applyGroupManagerQueryAccess,
  applyGroupMembershipSelfOrManagerQueryAccess,
  applyGroupQueryAccess,
  applyRoleQueryAccess,
  applySearchDocumentQueryAccess,
  applyStatementQueryAccess,
  applyTodoQueryAccess,
  applyTutorialRunOwnerQueryAccess,
  applyUserQueryAccess,
  applyVoteManagerQueryAccess,
  applyVoteQueryAccess,
  applyVoteVoterOrManagerQueryAccess,
  denyAllRows,
  isAuthenticatedUserId,
  requireQueryUser,
  requireRequestedViewer,
} from '../query-access';

type AstValue =
  null | boolean | number | string | readonly AstValue[] | { readonly [key: string]: AstValue };

interface QueryAst {
  calls: AstValue[];
  where: (...args: unknown[]) => QueryAst;
  whereExists: (
    relation: string,
    callback: (query: QueryAst) => unknown,
    options?: unknown
  ) => QueryAst;
}

function normalize(value: unknown): AstValue {
  if (value === undefined) return { type: 'undefined' };
  if (value === null || ['boolean', 'number', 'string'].includes(typeof value)) {
    return value as null | boolean | number | string;
  }
  if (Array.isArray(value)) return value.map(normalize);
  if (typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, item]) => [key, normalize(item)])
    );
  }
  throw new Error(`Unsupported query AST value: ${typeof value}`);
}

function createQueryAst(): QueryAst {
  const calls: AstValue[] = [];
  const query: QueryAst = {
    calls,
    where: (...args: unknown[]) => {
      if (typeof args[0] === 'function') {
        const predicate = (args[0] as (helpers: ReturnType<typeof predicateHelpers>) => unknown)(
          predicateHelpers()
        );
        const canonical = canonicalPredicate(predicate) as { operator?: string; args?: AstValue[] };
        if (canonical.operator === 'cmp' && canonical.args?.[1] === 'IN')
          calls.push({ method: 'where', args: normalize(canonical.args) });
        else if (canonical.operator === 'cmp' && canonical.args?.[1] === '=')
          calls.push({
            method: 'where',
            args: normalize([canonical.args[0], 'IN', [canonical.args[2]]]),
          });
        else calls.push({ method: 'where', predicate: normalize(canonical) });
      } else {
        calls.push({ method: 'where', args: normalize(args) });
      }
      return query;
    },
    whereExists: (relation, callback, options) => {
      const child = createQueryAst();
      const callbackResult = callback(child);
      calls.push({
        method: 'whereExists',
        relation,
        child: child.calls,
        options: normalize(options),
        callbackReturnedChild: callbackResult === child,
      });
      return query;
    },
  };
  return query;
}

function canonicalPredicate(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalPredicate);
  if (!value || typeof value !== 'object') return value;
  const node = Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, canonicalPredicate(item)])
  );
  const values = node.values as { operator: string; args: unknown[] }[] | undefined;
  if (
    node.operator === 'or' &&
    values?.length &&
    values.every(
      term => term.operator === 'cmp' && term.args[1] === '=' && term.args[0] === values[0].args[0]
    )
  )
    return { operator: 'cmp', args: [values[0].args[0], 'IN', values.map(term => term.args[2])] };
  return node;
}

function predicateHelpers() {
  return {
    and: (...values: unknown[]) => ({ operator: 'and', values: normalize(values) }),
    cmp: (...args: unknown[]) => ({ operator: 'cmp', args: normalize(args) }),
    exists: (relation: string, callback: (query: QueryAst) => unknown, options?: unknown) => {
      const child = createQueryAst();
      const callbackResult = callback(child);
      return {
        operator: 'exists',
        relation,
        child: child.calls,
        options: normalize(options),
        callbackReturnedChild: callbackResult === child,
      };
    },
    or: (...values: unknown[]) => ({ operator: 'or', values: normalize(values) }),
  };
}

function queryDigest(run: (query: QueryAst) => unknown) {
  const query = createQueryAst();
  expect(run(query)).toBe(query);
  return createHash('sha256').update(JSON.stringify(query.calls)).digest('hex');
}

const VIEWER = 'viewer-17';
const NOW = 1_734_000_000_000;

const cases = {
  'deny all': () => queryDigest(query => denyAllRows(query)),
  'require user anonymous': () => queryDigest(query => requireQueryUser(query, 'anon')),
  'require user default field': () => queryDigest(query => requireQueryUser(query, VIEWER)),
  'require user custom field': () =>
    queryDigest(query => requireQueryUser(query, VIEWER, 'owner_user_id')),
  'requested viewer anonymous': () =>
    queryDigest(query => requireRequestedViewer(query, VIEWER, undefined)),
  'requested viewer mismatch': () =>
    queryDigest(query => requireRequestedViewer(query, 'other', VIEWER)),
  'requested viewer default field': () =>
    queryDigest(query => requireRequestedViewer(query, VIEWER, VIEWER)),
  'requested viewer custom field': () =>
    queryDigest(query => requireRequestedViewer(query, VIEWER, VIEWER, 'requested_by_id')),
  'tutorial anonymous': () =>
    queryDigest(query => applyTutorialRunOwnerQueryAccess(query, undefined)),
  'tutorial viewer': () => queryDigest(query => applyTutorialRunOwnerQueryAccess(query, VIEWER)),
  'search anonymous': () => queryDigest(query => applySearchDocumentQueryAccess(query, undefined)),
  'search viewer': () => queryDigest(query => applySearchDocumentQueryAccess(query, VIEWER)),
  'user anonymous': () => queryDigest(query => applyUserQueryAccess(query, undefined)),
  'user viewer': () => queryDigest(query => applyUserQueryAccess(query, VIEWER)),
  'group anonymous': () => queryDigest(query => applyGroupQueryAccess(query, undefined)),
  'group viewer': () => queryDigest(query => applyGroupQueryAccess(query, VIEWER)),
  'group manager anonymous': () =>
    queryDigest(query => applyGroupManagerQueryAccess(query, undefined)),
  'group manager default': () => queryDigest(query => applyGroupManagerQueryAccess(query, VIEWER)),
  'group manager member resources': () =>
    queryDigest(query =>
      applyGroupManagerQueryAccess(query, VIEWER, 'manage_members', ['groups', 'groupMemberships'])
    ),
  'group membership anonymous': () =>
    queryDigest(query => applyGroupMembershipSelfOrManagerQueryAccess(query, undefined)),
  'group membership viewer': () =>
    queryDigest(query => applyGroupMembershipSelfOrManagerQueryAccess(query, VIEWER)),
  'event anonymous': () => queryDigest(query => applyEventQueryAccess(query, undefined)),
  'event viewer': () => queryDigest(query => applyEventQueryAccess(query, VIEWER)),
  'event manager anonymous': () =>
    queryDigest(query => applyEventManagerQueryAccess(query, undefined)),
  'event manager default': () => queryDigest(query => applyEventManagerQueryAccess(query, VIEWER)),
  'event manager votes': () =>
    queryDigest(query => applyEventManagerQueryAccess(query, VIEWER, 'manage_votes')),
  'event participant anonymous': () =>
    queryDigest(query => applyEventParticipantOrManagerQueryAccess(query, undefined)),
  'event participant viewer': () =>
    queryDigest(query => applyEventParticipantOrManagerQueryAccess(query, VIEWER)),
  'amendment anonymous': () => queryDigest(query => applyAmendmentQueryAccess(query, undefined)),
  'amendment viewer': () => queryDigest(query => applyAmendmentQueryAccess(query, VIEWER)),
  'change request anonymous': () =>
    queryDigest(query => applyChangeRequestVisibilityAccess(query, undefined)),
  'change request viewer': () =>
    queryDigest(query => applyChangeRequestVisibilityAccess(query, VIEWER)),
  'blog anonymous': () => queryDigest(query => applyBlogQueryAccess(query, undefined)),
  'blog viewer': () => queryDigest(query => applyBlogQueryAccess(query, VIEWER)),
  'statement anonymous': () =>
    queryDigest(query => applyStatementQueryAccess(query, undefined, NOW)),
  'statement viewer': () => queryDigest(query => applyStatementQueryAccess(query, VIEWER, NOW)),
  'todo anonymous': () => queryDigest(query => applyTodoQueryAccess(query, undefined)),
  'todo viewer': () => queryDigest(query => applyTodoQueryAccess(query, VIEWER)),
  'agenda anonymous': () => queryDigest(query => applyAgendaItemQueryAccess(query, undefined)),
  'agenda viewer': () => queryDigest(query => applyAgendaItemQueryAccess(query, VIEWER)),
  'election anonymous': () => queryDigest(query => applyElectionQueryAccess(query, undefined)),
  'election viewer': () => queryDigest(query => applyElectionQueryAccess(query, VIEWER)),
  'dataset anonymous': () => queryDigest(query => applyDatasetQueryAccess(query, undefined)),
  'dataset viewer': () => queryDigest(query => applyDatasetQueryAccess(query, VIEWER)),
  'election manager anonymous': () =>
    queryDigest(query => applyElectionManagerQueryAccess(query, undefined)),
  'election manager viewer': () =>
    queryDigest(query => applyElectionManagerQueryAccess(query, VIEWER)),
  'election elector anonymous': () =>
    queryDigest(query => applyElectionElectorOrManagerQueryAccess(query, undefined)),
  'election elector viewer': () =>
    queryDigest(query => applyElectionElectorOrManagerQueryAccess(query, VIEWER)),
  'vote anonymous': () => queryDigest(query => applyVoteQueryAccess(query, undefined)),
  'vote viewer': () => queryDigest(query => applyVoteQueryAccess(query, VIEWER)),
  'role anonymous': () => queryDigest(query => applyRoleQueryAccess(query, undefined)),
  'role viewer': () => queryDigest(query => applyRoleQueryAccess(query, VIEWER)),
  'vote manager anonymous': () =>
    queryDigest(query => applyVoteManagerQueryAccess(query, undefined)),
  'vote manager viewer': () => queryDigest(query => applyVoteManagerQueryAccess(query, VIEWER)),
  'vote voter anonymous': () =>
    queryDigest(query => applyVoteVoterOrManagerQueryAccess(query, undefined)),
  'vote voter viewer': () =>
    queryDigest(query => applyVoteVoterOrManagerQueryAccess(query, VIEWER)),
  'accreditation anonymous': () =>
    queryDigest(query => applyAccreditationQueryAccess(query, undefined)),
  'accreditation viewer': () => queryDigest(query => applyAccreditationQueryAccess(query, VIEWER)),
  'document anonymous default': () =>
    queryDigest(query => applyDocumentQueryAccess(query, undefined)),
  'document anonymous false flip': () =>
    queryDigest(query => applyDocumentQueryAccess(query, undefined, { amendmentFlip: false })),
  'document anonymous true flip': () =>
    queryDigest(query => applyDocumentQueryAccess(query, undefined, { amendmentFlip: true })),
  'document viewer default': () => queryDigest(query => applyDocumentQueryAccess(query, VIEWER)),
  'document viewer false flips': () =>
    queryDigest(query =>
      applyDocumentQueryAccess(query, VIEWER, {
        amendmentFlip: false,
        collaboratorFlip: false,
      })
    ),
  'document viewer true flips': () =>
    queryDigest(query =>
      applyDocumentQueryAccess(query, VIEWER, {
        amendmentFlip: true,
        collaboratorFlip: true,
      })
    ),
} satisfies Record<string, () => string>;

// Unconditional denial uses a null primary key predicate, valid for SQL UUIDs.
const DENIED = '40e89689a682ade59eaea5f5ab45fa6b7421e5f976d5feefefefac0ff4d5ab2b';
const PUBLIC_ROOT = '899103a72c1a4bf2f6cb518ff852366d3563cc6e601cf15a6a0180db6d27229a';

const expectedDigests = {
  'deny all': DENIED,
  'require user anonymous': DENIED,
  'require user default field': 'a54540ad1b1cedb373091f6279c3a6558a229ccb74072cea0986d9dc1aab95bb',
  'require user custom field': '297d8ffe477fc7b7d7f72769968fa6d4b4b0a8c7e1bb25f2ef893c126fe017cb',
  'requested viewer anonymous': DENIED,
  'requested viewer mismatch': DENIED,
  'requested viewer default field':
    'a54540ad1b1cedb373091f6279c3a6558a229ccb74072cea0986d9dc1aab95bb',
  'requested viewer custom field':
    '556e0c3a44aebfbc958f37506ec535312370c2f55f4bccbab676b015b0e1d554',
  'tutorial anonymous': '6937a9626b1e8bc1317ab12da102a03155dd4f44774a352936b1767811043751',
  'tutorial viewer': 'f5c86098c8da524be5cd4ba89bff1c5a312b4ecd3018028289362b17dbf6b8f4',
  'search anonymous': '6bae6febb26075e3c71f2a6d0aa5ac55abcac6bd746430547b0134d6660f547c',
  'search viewer': 'c0fec4e1dca16435562bdb28b8b36465aaf30b89f458471860dcabe4cf2240c1',
  'user anonymous': PUBLIC_ROOT,
  'user viewer': '836f754d72012828706f0f92cf2878e1c3e77ad80b75143523dbc5ddc5639be1',
  'group anonymous': PUBLIC_ROOT,
  'group viewer': 'df2c473435d3bc51ee3392881023597fe878f1d13d801a2211a93107b5480d6d',
  'group manager anonymous': DENIED,
  'group manager default': '68746cb31ac12aab89f7c8c7ccbbc3e5b88e8a96969391d0d0254fa719bc7d86',
  'group manager member resources':
    '17fadcb77ffcec3157626cd7e9fff02bbe8c9e115bac833e10e23b700e185428',
  'group membership anonymous': DENIED,
  'group membership viewer': '352f41355a0e001322adee079c8951752f4d444ac835d1b869fb192c7ac06fc1',
  'event anonymous': PUBLIC_ROOT,
  'event viewer': '1dc2f963c5124158cfafef5ffa7a955a4b642249d5c089bff53b69e9c8287a86',
  'event manager anonymous': DENIED,
  'event manager default': '2e61c8d5c354b2a40e52c5cdbdbf8f064154d1be2211e85d5aac2a973ea53810',
  'event manager votes': 'e4f6d95ec72353ab720caa661fbc06acc9b081c08050b9cf2330aac228a2df49',
  'event participant anonymous': DENIED,
  'event participant viewer': 'a9c71be702573bd3b7b7ab2f994783c1a8c76d64b646ce1c187a7aa13b705627',
  'amendment anonymous': PUBLIC_ROOT,
  'amendment viewer': '44f36ef6a2bd23e6e3ebb13b30ab14ed456ec7f2da668714788bd6d8690ab95b',
  'change request anonymous': 'c732c233eec47039930b50efae92e4c462707219203ac8b8224fb74ca4ab8f49',
  'change request viewer': '4d73e8379b5fc490372cabfe2ae93e6be413039297a9c715548a41fdc4d197ca',
  'blog anonymous': PUBLIC_ROOT,
  'blog viewer': 'da8ca52b2009a626924106fe1e71890a9c6576e9e6fd2a0277461d7510239d38',
  'statement anonymous': 'df7403d7adaba20fa9862fecf34cbfa70235b0485633cc637451f8f74b1331b8',
  'statement viewer': '3c129865fabc5106213cfa66283ccf41d1201a92aed210e37ddc0b09d7cb4a92',
  'todo anonymous': PUBLIC_ROOT,
  'todo viewer': 'd26a8f5dbc8cc51b15b1e444aedc95d6a81759b197bc354219f2d2d5cec72d59',
  'agenda anonymous': '5cbe59a4499ea8f10f8dad3e00ca5bac4ea2d465ca722e470455f9a46d16d4cf',
  'agenda viewer': '0069dad9634d723c03485e65d485e9811cc87985d6deb837b33645f663a8cfa4',
  'election anonymous': '06c777eec7fa7b88217bfb5780b2643f1d13c102254204ad70580d366f3e492f',
  // Nested group/blog joins follow the correlated election plan; access predicates remain intact.
  'election viewer': 'cdf19d284af3e198e99a802800d99fc34c45c6f504cb57992be99b1e762e5f97',
  'dataset anonymous': 'acf5072c677034a2c8923170e248ab962a76d2935b462bdbde1ea8df9bc66e28',
  'dataset viewer': 'bb6cfdc7a326bffac89738a068a938b7f8825b5681331a4961aea4c2d413ebd4',
  'election manager anonymous': DENIED,
  'election manager viewer': 'cecb2a92619d12302cab6351ad871f2d9cb6d949139064e36ea844f4503537f2',
  'election elector anonymous': DENIED,
  'election elector viewer': '2ec48fbc7abf2b84184fc396510b1f05f4ad4fa632040db3e941b5910fbfb4a7',
  'vote anonymous': '873d3b699efa4fd34b8e7b4c0b1ad7a270495e54d04522120471ac6bebf6faac',
  'vote viewer': 'ceff3debfc009f6963ce5f2d4d55ac9f9f86f6fa3c868aa45be15bb477ce0dd4',
  'role anonymous': 'acf5072c677034a2c8923170e248ab962a76d2935b462bdbde1ea8df9bc66e28',
  'role viewer': 'ba7b9777cf9eb9a382ed7571f0289c14d8995bbce5cb8fb4741d543fb0a5b0c3',
  'vote manager anonymous': DENIED,
  'vote manager viewer': '66e4910caa988585449c6dc46c32abcd2fd66f7a31107f12fb27ab603f92ddfc',
  'vote voter anonymous': DENIED,
  'vote voter viewer': 'addf8026ead6485e2167137eabc49744d174ddee63f77aaf1d7ca0caa5c632d0',
  'accreditation anonymous': DENIED,
  'accreditation viewer': 'fb2781c9b466b3f7fefbbffdf71931504e9e052f667f4438bc7a6c1f9e252c9d',
  'document anonymous default': 'cd3b7ad39b5082666eef3bf93e46ffe29e69d18ed3ed4dc6cda18166d74a7904',
  'document anonymous false flip':
    '08903444cf7d0472707ff6b79533ca952a03318821aa7f447d8f3d49d64fdbcf',
  'document anonymous true flip':
    'd98b9c9eb1f57e6658dd5da29dc58635ffb3e8ba06a610d67b75e54c718db226',
  'document viewer default': 'f344951eff137d21780995b383be940665a3ecc99351b666491977d7600adb97',
  'document viewer false flips': '457a06cf40dc8cd8218afd094c815d932998c633b546155e3478fcb3a85792c7',
  'document viewer true flips': '67616d6ec97bd634d9bfba87bf89c79d94ace7c81be412e5e2eaf872c1d9bce4',
} satisfies Record<keyof typeof cases, string>;

describe('query access mutation decision table', () => {
  it('keeps authentication classification fail-closed', () => {
    expect([
      isAuthenticatedUserId(undefined),
      isAuthenticatedUserId(null),
      isAuthenticatedUserId(''),
      isAuthenticatedUserId('anon'),
      isAuthenticatedUserId(VIEWER),
    ]).toEqual([false, false, false, false, true]);
  });

  for (const [name, run] of Object.entries(cases) as [keyof typeof cases, () => string][]) {
    it(`preserves ${name} query structure`, () => {
      expect(run()).toBe(expectedDigests[name]);
    });
  }

  it('re-evaluates the security status lists for static mutation isolation', async () => {
    vi.resetModules();
    const access = await import('../query-access');

    expect([
      queryDigest(query => access.applyGroupQueryAccess(query, VIEWER)),
      queryDigest(query => access.applyEventQueryAccess(query, VIEWER)),
      queryDigest(query => access.applyAmendmentQueryAccess(query, VIEWER)),
      queryDigest(query => access.applyBlogQueryAccess(query, VIEWER)),
    ]).toEqual([
      expectedDigests['group viewer'],
      expectedDigests['event viewer'],
      expectedDigests['amendment viewer'],
      expectedDigests['blog viewer'],
    ]);
  });
});
