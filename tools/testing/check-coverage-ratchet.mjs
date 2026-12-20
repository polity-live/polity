import fs from 'node:fs';
import path from 'node:path';
import policy from './coverage-ratchet.json' with { type: 'json' };

const summaryPath = path.resolve('coverage/coverage-summary.json');
const policyPath = path.join(import.meta.dirname, 'coverage-ratchet.json');
const metrics = ['lines', 'statements', 'functions', 'branches'];

if (!fs.existsSync(summaryPath)) {
  console.error('Missing coverage/coverage-summary.json. Run pnpm run test:coverage first.');
  process.exit(1);
}

const { total } = JSON.parse(fs.readFileSync(summaryPath, 'utf8'));
const current = {};
const rows = [];
let failed = false;

for (const metric of metrics) {
  const { covered, total: count } = total?.[metric] ?? {};
  if (
    !Number.isSafeInteger(covered) ||
    !Number.isSafeInteger(count) ||
    count <= 0 ||
    covered < 0 ||
    covered > count
  ) {
    console.error(`Invalid or missing repository coverage counts for ${metric}.`);
    process.exit(1);
  }

  current[metric] = { covered, total: count };
  const percentage = (covered / count) * 100;
  const meetsMinimum = covered * 100 >= policy.minimumPercent * count;
  if (!meetsMinimum) failed = true;
  const display = `${percentage.toFixed(2)}% (${covered}/${count})`;
  console.info(`${metric}: ${display}, minimum ${policy.minimumPercent}%`);
  rows.push(`| ${metric} | ${display} | ${meetsMinimum ? 'Passed' : 'Failed'} |`);
}

if (process.env.GITHUB_STEP_SUMMARY) {
  fs.appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    [
      '## Repository coverage',
      '',
      `Minimum for each metric: **${policy.minimumPercent}%**.`,
      '',
      '| Metric | Covered | Result |',
      '| --- | ---: | --- |',
      ...rows,
      '',
      '',
    ].join('\n')
  );
}

if (failed) process.exit(1);

if (process.argv.includes('--update')) {
  fs.writeFileSync(policyPath, `${JSON.stringify({ ...policy, metrics: current }, null, 2)}\n`);
  console.info('Coverage reference counts updated.');
}
