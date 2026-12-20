import { appendFileSync, readFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';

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
    throw new Error(
      `GitHub API request failed (HTTP ${response.status}, ${new URL(url).pathname}).`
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

function escape(text) {
  return text.replace(/[\n\r]/g, ' ').replace(/[&<>|[\]\\*_~`]/g, character => {
    return `&#${character.codePointAt(0)};`;
  });
}

function duration({ started_at: started, completed_at: completed }) {
  if (!started || !completed) return '—';
  const seconds = Math.max(0, Math.round((Date.parse(completed) - Date.parse(started)) / 1000));
  return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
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

const attention = jobs.filter(job => !['success', 'skipped', 'neutral'].includes(job.conclusion));
const overview = [
  `**${attention.length ? 'CI needs attention.' : 'All jobs that ran passed.'}**`,
  '',
  `Jobs across all suites · ${tally(jobs)}`,
  '',
  '| Suite | Jobs |',
  '| --- | --- |',
  ...Object.entries(Object.groupBy(jobs, suite)).map(
    ([name, group]) => `| ${name} | ${tally(group)} |`
  ),
  '',
];

if (attention.length) {
  overview.push('<details>', '<summary>Jobs requiring attention</summary>', '');
  for (const job of attention) {
    const failedSteps = (job.steps ?? [])
      .filter(step => ['failure', 'timed_out', 'action_required'].includes(step.conclusion))
      .map(step => `[${escape(step.name)}](${jobLink(job)}#step:${step.number}:1)`);
    const steps = failedSteps.length ? ` · ${failedSteps.join(', ')}` : '';
    overview.push(`- **${outcome(job)}** · [${escape(job.name)}](${jobLink(job)})${steps}`);
  }
  overview.push('', '</details>', '');
}

const summary = [
  '# CI report',
  '',
  ...overview,
  `[Workflow run and artifacts](${runUrl})`,
  '',
  '## Steps by job',
  '',
];

for (const job of jobs) {
  summary.push(
    '<details>',
    `<summary>${outcome(job)} · ${escape(job.name)} · ${duration(job)}</summary>`,
    '',
    `[Open job logs](${jobLink(job)})`,
    ''
  );
  if (job.steps?.length) {
    summary.push('| Step | Result | Duration |', '| --- | --- | ---: |');
    for (const step of job.steps) {
      const label = escape(step.name);
      const link = `${jobLink(job)}#step:${step.number}:1`;
      summary.push(`| [${label}](${link}) | ${outcome(step)} | ${duration(step)} |`);
    }
  } else {
    summary.push('No steps ran.');
  }
  summary.push('', '</details>', '');
}
appendFileSync(GITHUB_STEP_SUMMARY, summary.join('\n'));

if (GITHUB_EVENT_NAME === 'pull_request') {
  const { pull_request: pr } = JSON.parse(readFileSync(GITHUB_EVENT_PATH, 'utf8'));
  if (pr?.head?.repo?.full_name === GITHUB_REPOSITORY) {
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
    const currentResponse = await request(`${repoApi}/pulls/${pr.number}`);
    const current = await currentResponse.json();
    if (current.state === 'open' && current.head.sha === pr.head.sha) {
      const body = [
        marker,
        '## CI summary',
        '',
        `Commit \`${pr.head.sha.slice(0, 7)}\` · Attempt ${GITHUB_RUN_ATTEMPT}`,
        '',
        ...overview,
        `[Full report with step results and timings](${runUrl})`,
        ...(reportJob ? [`[Open CI Report job](${jobLink(reportJob)})`] : []),
      ].join('\n');
      const target = existing ? `/issues/comments/${existing.id}` : commentsPath;
      const response = await request(`${repoApi}${target}`, {
        method: existing ? 'PATCH' : 'POST',
        body: JSON.stringify({ body }),
      });
      const { html_url: commentUrl } = await response.json();
      appendFileSync(GITHUB_STEP_SUMMARY, `\n[PR summary comment](${commentUrl})\n`);
    }
  }
}
