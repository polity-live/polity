import { appendFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { duration, elapsedSeconds, formatDuration, workflowDuration } from './ci-report-timing.mjs';

const {
  GITHUB_API_URL,
  GITHUB_EVENT_NAME,
  GITHUB_EVENT_PATH,
  GITHUB_REPOSITORY,
  GITHUB_RUN_ID,
  GITHUB_RUN_ATTEMPT,
  GITHUB_SERVER_URL,
  GITHUB_STEP_SUMMARY,
  GH_TOKEN,
  CI_RESULTS_DIR,
  CI_FULL_REPORT_FILE,
} = process.env;

const runUrl = `${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID}`;
const repoApi = `${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}`;

async function request(url, options = {}) {
  const requestOptions = {
    ...options,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${GH_TOKEN}`,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    },
  };
  const fetchResponse = () =>
    fetch(url, { ...requestOptions, signal: AbortSignal.timeout(30_000) });
  let response = await fetchResponse();
  for (const waitMs of [1_000, 2_000]) {
    if (options.method || ![429, 502, 503, 504].includes(response.status)) break;
    await response.body?.cancel();
    await delay(waitMs);
    response = await fetchResponse();
  }
  if (!response.ok)
    throw Object.assign(
      new Error(`GitHub API request failed (HTTP ${response.status}, ${new URL(url).pathname}).`),
      { status: response.status }
    );
  return response;
}

async function* pages(endpoint) {
  const url = new URL(`${repoApi}${endpoint}`);
  url.searchParams.set('per_page', '100');
  for (let page = 1; ; page += 1) {
    url.searchParams.set('page', String(page));
    const response = await request(url);
    yield await response.json();
    if (!response.headers.get('link')?.includes('rel="next"')) return;
  }
}

const attemptTiming = request(
  `${repoApi}/actions/runs/${GITHUB_RUN_ID}/attempts/${GITHUB_RUN_ATTEMPT}`
)
  .then(response => response.json())
  .catch(() => undefined);

// A rerun of failed jobs omits suites that already passed. Keep the latest result for each job.
const latest = new Map();
let reportJob;
for await (const { jobs } of pages(`/actions/runs/${GITHUB_RUN_ID}/jobs?filter=all`)) {
  for (const job of jobs) {
    if (job.name === 'CI Report') {
      if (!reportJob || job.id > reportJob.id) reportJob = job;
      continue;
    }
    const previous = latest.get(job.name);
    if (!previous || job.id > previous.id) latest.set(job.name, job);
  }
}
const jobs = [...latest.values()].sort((left, right) =>
  left.name.localeCompare(right.name, 'en', { numeric: true })
);
if (!jobs.length) throw new Error('GitHub returned no jobs for the CI report.');

const resultsByCheck = new Map();
if (CI_RESULTS_DIR && existsSync(CI_RESULTS_DIR)) {
  for (const folder of readdirSync(CI_RESULTS_DIR, { withFileTypes: true })) {
    const id = /^ci-job-result-\d+-(\d+)$/.exec(folder.name)?.[1];
    if (!folder.isDirectory() || !id) continue;
    try {
      const result = JSON.parse(
        readFileSync(join(CI_RESULTS_DIR, folder.name, 'ci-job-result.json'), 'utf8')
      );
      if (result.checkRunId === Number(id) && Array.isArray(result.suites))
        resultsByCheck.set(id, result.suites);
    } catch {
      console.warn(`Could not read the individual result for check ${id}.`);
    }
  }
}

function escape(text) {
  return String(text)
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/[&<>|[\]\\*_~`@]/g, character => {
      return `&#${character.codePointAt(0)};`;
    });
}

function outcome({ conclusion, status }) {
  const labels = {
    success: 'Passed',
    failure: 'Failed',
    skipped: 'Skipped',
    cancelled: 'Cancelled',
    timed_out: 'Timed out',
    action_required: 'Action required',
    neutral: 'Neutral',
    waiting: 'Waiting',
    queued: 'Queued',
    in_progress: 'Running',
  };
  return labels[conclusion ?? status] ?? 'Unknown';
}

function tally(entries) {
  return Object.entries(Object.groupBy(entries, outcome))
    .map(([result, group]) => `**${group.length}** ${result.toLowerCase()}`)
    .join(' · ');
}

function jobLink(job) {
  return `${runUrl}/job/${job.id}`;
}

function suite({ name }) {
  if (name.startsWith('Zero ')) return 'Zero performance';
  if (name.startsWith('Coverage ')) return 'Coverage';
  if (name.startsWith('E2E')) return 'End-to-end';
  if (name.startsWith('Component') || name.startsWith('Browser Component')) return 'Component';
  if (name.startsWith('Service Integration') || name === 'Database Tests')
    return 'Service and database integration';
  if (name === 'Unit Tests') return 'Unit';
  if (name === 'Security Contracts' || name === 'Dependency Review')
    return 'Security and dependencies';
  return 'Build and static checks';
}

function jobResults(job) {
  const checkId = job.check_run_url?.split('/').at(-1) ?? String(job.id);
  const sections = resultsByCheck.get(checkId) ?? [];
  const counted = sections.filter(
    section =>
      section.countTowardsCheck &&
      Number.isSafeInteger(section.counts?.passed) &&
      Number.isSafeInteger(section.counts?.failed)
  );
  const reasonsByTest = new Map();
  for (const { failures = [], countTowardsCheck } of sections) {
    if (!countTowardsCheck) continue;
    for (const { test, reason, flaky } of failures) {
      if (!test || !reason || flaky) continue;
      const reasons = reasonsByTest.get(test) ?? new Set();
      reasons.add(reason);
      reasonsByTest.set(test, reasons);
    }
  }
  return {
    passed: counted.length ? counted.reduce((sum, section) => sum + section.counts.passed, 0) : '—',
    failed: counted.length ? counted.reduce((sum, section) => sum + section.counts.failed, 0) : '—',
    failures: [...reasonsByTest].map(([test, reasons]) => ({
      test,
      reason: [...reasons].join(' · '),
    })),
  };
}

function mergeStatus(pr) {
  if (!pr) return 'GitHub mergeability is available on the pull request.';
  if (pr.merged) return 'GitHub confirms the pull request is merged.';
  if (pr.draft) return 'GitHub blocks merging while the pull request is a draft.';
  if (pr.mergeable === false || pr.mergeable_state === 'dirty')
    return 'GitHub reports merge conflicts.';
  return (
    {
      clean: 'GitHub reports that this pull request can be merged.',
      unstable: 'GitHub reports that this pull request can be merged with unsuccessful checks.',
      blocked: 'GitHub reports an unmet merge requirement.',
      behind: 'GitHub requires the branch to be updated.',
      has_hooks: 'GitHub reports that this pull request is mergeable subject to repository hooks.',
    }[pr.mergeable_state] ??
    'GitHub has not yet determined whether this pull request can be merged.'
  );
}

const attention = jobs.filter(job => !['success', 'skipped', 'neutral'].includes(job.conclusion));
const pr =
  GITHUB_EVENT_NAME === 'pull_request'
    ? JSON.parse(readFileSync(GITHUB_EVENT_PATH, 'utf8')).pull_request
    : null;
let current;
const required = new Set();
if (pr) {
  current = await (await request(`${repoApi}/pulls/${pr.number}`)).json();
  try {
    const branch = await (
      await request(`${repoApi}/branches/${encodeURIComponent(pr.base.ref)}`)
    ).json();
    for (const name of branch.protection?.required_status_checks?.contexts ?? [])
      required.add(name);
  } catch (error) {
    console.warn(`Could not read the branch protection check list: ${error.message}`);
  }
  try {
    const rules = await (
      await request(`${repoApi}/rules/branches/${encodeURIComponent(pr.base.ref)}`)
    ).json();
    for (const rule of rules) {
      if (rule.type === 'required_status_checks') {
        for (const check of rule.parameters?.required_status_checks ?? [])
          required.add(check.context);
      }
    }
  } catch (error) {
    console.warn(`Could not read the branch ruleset check list: ${error.message}`);
  }
}

const mergeBlockers = attention.filter(job => required.has(job.name));
const failedChecks = attention.sort(
  (left, right) =>
    Number(required.has(right.name)) - Number(required.has(left.name)) ||
    left.name.localeCompare(right.name, 'en', { numeric: true })
);

const overview = [
  `**${failedChecks.length ? 'CI needs attention.' : 'All jobs that ran passed.'}**`,
  '',
  pr && current.head.sha === pr.head.sha ? `**Merge status** · ${mergeStatus(current)}` : '',
  mergeBlockers.length
    ? `**Required checks to fix** · ${mergeBlockers.map(job => `[${escape(job.name)}](${jobLink(job)})`).join(', ')}`
    : '',
  failedChecks.length
    ? '**CI recommendation** · Fix the checks below and rerun before merging.'
    : '',
  '',
  `Jobs across all suites · ${tally(jobs)}`,
  '',
].filter((line, index, entries) => line || entries[index - 1]);

const columns = [
  '| Check group | Check | Status | Successful tests | Failed tests | Duration | Required |',
  '| --- | --- | --- | ---: | ---: | ---: | --- |',
];
const groupedChecks = Object.entries(Object.groupBy(jobs, suite));
const results = new Map(jobs.map(job => [job.id, jobResults(job)]));
const aggregateOnly = new Set(['E2E Gate', 'Zero Query Performance']);

function totals(checks) {
  const reported = checks
    .filter(job => !aggregateOnly.has(job.name))
    .map(job => results.get(job.id))
    .filter(result => Number.isSafeInteger(result.passed) && Number.isSafeInteger(result.failed));
  const times = checks.map(elapsedSeconds).filter(seconds => seconds !== null);
  const requiredCount = checks.filter(job => required.has(job.name)).length;
  return {
    passed: reported.length ? reported.reduce((sum, result) => sum + result.passed, 0) : '—',
    failed: reported.length ? reported.reduce((sum, result) => sum + result.failed, 0) : '—',
    time: formatDuration(times.length ? times.reduce((sum, seconds) => sum + seconds, 0) : null),
    requiredCount,
  };
}

const attempt = Number(GITHUB_RUN_ATTEMPT);

function durationCell(elapsed, summed) {
  return `**${elapsed} elapsed**<br>${summed} summed`;
}

const groupTable = ['## By check group', '', ...columns];
const checkTable = ['## All checks', '', ...columns];
for (const [group, checks] of groupedChecks) {
  const groupTotal = totals(checks);
  const groupElapsed = workflowDuration(checks, attempt);
  const requiredInGroup = groupTotal.requiredCount ? `${groupTotal.requiredCount} required` : '—';
  groupTable.push(
    `| ${group} | ${checks.length} ${checks.length === 1 ? 'check' : 'checks'} | ${tally(checks)} | ${groupTotal.passed} | ${groupTotal.failed} | ${durationCell(groupElapsed, groupTotal.time)} | ${requiredInGroup} |`
  );
  for (const job of checks) {
    const result = results.get(job.id);
    checkTable.push(
      `| ${group} | [${escape(job.name)}](${jobLink(job)}) | ${outcome(job)} | ${result.passed} | ${result.failed} | ${duration(job)} | ${required.has(job.name) ? 'Yes' : '—'} |`
    );
  }
}
groupTable.push('');
const total = totals(jobs);
const elapsed = workflowDuration(
  jobs,
  attempt,
  (await attemptTiming)?.run_started_at
);
checkTable.push(
  `| **Total** | ${jobs.length} checks | ${tally(jobs)} | **${total.passed}** | **${total.failed}** | ${durationCell(elapsed, total.time)} | — |`,
  '',
  'Group and overall totals count reported test executions once per check and exclude gate rollups of the same results. A group’s elapsed time runs from its first check start through its last check completion in this attempt. Overall elapsed time runs from the start of the GitHub workflow attempt through its last reported check. Summed time adds the durations of the listed checks, including checks that ran in parallel.',
  '',
  '— indicates unavailable results or a check outside the required list GitHub returned.',
  ''
);

function failureTables(limit = Infinity) {
  if (!failedChecks.length) return [];
  const tables = ['## What to fix', ''];
  let shown = 0;
  let omitted = 0;
  for (const job of failedChecks) {
    const { failures } = results.get(job.id);
    const failedSteps = (job.steps ?? []).filter(step =>
      ['failure', 'timed_out', 'action_required'].includes(step.conclusion)
    );
    const rows = failures.length
      ? failures.map(failure => `| ${escape(failure.test)} | ${escape(failure.reason)} |`)
      : failedSteps.map(
          step =>
            `| [${escape(step.name)}](${jobLink(job)}#step:${step.number}:1) | ${outcome(step)}. Open the step log for the command or infrastructure error. |`
        );
    if (!rows.length)
      rows.push(
        `| [Job execution](${jobLink(job)}) | ${outcome(job)}. GitHub did not report a failing test or step. |`
      );
    const visible = rows.slice(0, Math.max(0, limit - shown));
    shown += visible.length;
    omitted += rows.length - visible.length;
    if (visible.length) {
      tables.push(
        `### [${escape(job.name)}](${jobLink(job)})${required.has(job.name) ? ' · required to merge' : ''}`,
        '',
        '| Test or step | Reason |',
        '| --- | --- |',
        ...visible,
        ''
      );
    }
  }
  if (omitted) tables.push(`${omitted} further rows are in the full CI report artifact.`, '');
  return tables;
}

const stepTables = ['## Steps by job', ''];
for (const job of jobs) {
  stepTables.push(
    '<details>',
    `<summary>${outcome(job)} · ${escape(job.name)} · ${duration(job)}</summary>`,
    '',
    `[Open job logs](${jobLink(job)})`,
    ''
  );
  if (job.steps?.length) {
    stepTables.push('| Step | Result | Duration |', '| --- | --- | ---: |');
    for (const step of job.steps) {
      const label = escape(step.name);
      const link = `${jobLink(job)}#step:${step.number}:1`;
      stepTables.push(`| [${label}](${link}) | ${outcome(step)} | ${duration(step)} |`);
    }
  } else {
    stepTables.push('No steps ran.');
  }
  stepTables.push('', '</details>', '');
}

function runSummary(limit) {
  return [
    '# CI report',
    '',
    ...overview,
    `[Workflow run and artifacts](${runUrl})`,
    '',
    ...groupTable,
    ...failureTables(limit),
    ...checkTable,
    ...stepTables,
  ].join('\n');
}

const formattedSummary = overview.map(line => line.replaceAll('**', '')).filter(Boolean);
console.log(formattedSummary.join('\n'));
for (const job of failedChecks) {
  const { failures } = results.get(job.id);
  const step = job.steps?.find(step => step.conclusion === 'failure');
  const first = failures[0];
  const cause = first ? `${first.test} · ${first.reason}` : (step?.name ?? outcome(job));
  console.log(`- ${job.name} · ${cause}`);
}
console.log(`Full report · ${runUrl}`);

const detailed = runSummary();
if (CI_FULL_REPORT_FILE) writeFileSync(CI_FULL_REPORT_FILE, detailed);
appendFileSync(
  GITHUB_STEP_SUMMARY,
  Buffer.byteLength(detailed) < 950_000 ? detailed : runSummary(200)
);

if (pr?.head?.repo?.full_name === GITHUB_REPOSITORY && current.head.sha === pr.head.sha) {
  const marker = '<!-- polity-ci-report -->';
  const commentsPath = `/issues/${pr.number}/comments`;
  let existing;
  for await (const comments of pages(commentsPath)) {
    existing = comments.find(
      comment => comment.user?.login === 'github-actions[bot]' && comment.body?.startsWith(marker)
    );
    if (existing) break;
  }

  // A previous run can finish while the same PR has already started testing a newer commit.
  const latestPR = await (await request(`${repoApi}/pulls/${pr.number}`)).json();
  if (latestPR.state === 'open' && latestPR.head.sha === pr.head.sha) {
    function commentBody(limit) {
      return [
        marker,
        '## CI summary',
        '',
        `Commit \`${pr.head.sha.slice(0, 7)}\` · Attempt ${GITHUB_RUN_ATTEMPT}`,
        '',
        ...overview,
        ...groupTable,
        ...failureTables(limit),
        ...checkTable,
        `[Full report with step results and timings](${runUrl})`,
        ...(reportJob ? [`[Open CI Report job](${jobLink(reportJob)})`] : []),
      ].join('\n');
    }
    let body = commentBody();
    for (
      let limit = 100;
      Buffer.byteLength(body) > 60_000 && limit > 0;
      limit = Math.floor(limit / 2)
    )
      body = commentBody(limit);
    if (Buffer.byteLength(body) > 60_000) body = commentBody(0);

    const target = existing ? `/issues/comments/${existing.id}` : commentsPath;
    const response = await request(`${repoApi}${target}`, {
      method: existing ? 'PATCH' : 'POST',
      body: JSON.stringify({ body }),
    });
    const { html_url: commentUrl } = await response.json();
    appendFileSync(GITHUB_STEP_SUMMARY, `\n[PR summary comment](${commentUrl})\n`);
  }
}
