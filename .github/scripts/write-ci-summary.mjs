import { appendFileSync } from 'node:fs';

const {
  GITHUB_API_URL,
  GITHUB_REPOSITORY,
  GITHUB_RUN_ID,
  GITHUB_RUN_ATTEMPT,
  GITHUB_SERVER_URL,
  GITHUB_STEP_SUMMARY,
  GH_TOKEN,
} = process.env;

const runUrl = `${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID}`;
const jobsUrl = `${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID}/attempts/${GITHUB_RUN_ATTEMPT}/jobs`;
const jobs = [];

for (let page = 1; ; page += 1) {
  const response = await fetch(`${jobsUrl}?per_page=100&page=${page}`, {
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${GH_TOKEN}`,
      'X-GitHub-Api-Version': '2022-11-28',
    },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok)
    throw new Error(`Could not read CI jobs (HTTP ${response.status}, page ${page}).`);
  const result = await response.json();
  jobs.push(...result.jobs.filter(job => job.name !== 'CI Report'));
  if (!response.headers.get('link')?.includes('rel="next"')) break;
}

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

function jobLink(job) {
  return `${runUrl}/job/${job.id}`;
}

const counts = Object.entries(Object.groupBy(jobs, outcome))
  .map(([result, group]) => `**${group.length}** ${result.toLowerCase()}`)
  .join(' · ');
const attention = jobs.filter(job => !['success', 'skipped', 'neutral'].includes(job.conclusion));
const summary = ['# CI report', '', counts, '', `[Workflow run and artifacts](${runUrl})`, ''];

if (attention.length) {
  summary.push('## Jobs requiring attention', '');
  for (const job of attention) {
    summary.push(`- **${outcome(job)}** · [${escape(job.name)}](${jobLink(job)})`);
  }
  summary.push('');
}

summary.push('## Steps by job', '');
for (const job of jobs.sort((left, right) =>
  left.name.localeCompare(right.name, 'en', { numeric: true })
)) {
  summary.push(
    '<details>',
    `<summary>${outcome(job)} · ${escape(job.name)} · ${duration(job)}</summary>`,
    '',
    `[Open job logs](${jobLink(job)})`,
    ''
  );
  if (job.steps.length) {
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
