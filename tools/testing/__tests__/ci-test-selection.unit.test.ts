import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse } from 'yaml';
import {
  duration,
  formatDuration,
  workflowDuration,
} from '../../../.github/scripts/ci-report-timing.mjs';
import { CI_TEST_FLAGS, selectCITests } from '../ci-test-selection.mjs';

describe('CI test selection', () => {
  it('applies flags to every workflow job and keeps manual runs defaulting to all', () => {
    const workflow = parse(readFileSync('.github/workflows/ci.yml', 'utf8'));
    expect(workflow.on.workflow_dispatch.inputs.tests.default).toBe('all');
    for (const [id, job] of Object.entries(workflow.jobs) as [string, any][]) {
      if (id === 'test-selection' || id === 'ci-report') continue;
      expect(job.needs).toContain('test-selection');
      expect(job.if).toMatch(
        /fromJSON\(needs\.test-selection\.outputs\.enabled \|\| '\{\}'\)\.([a-z0-9]+) == true/
      );
      const flag = job.if.match(/\)\.([a-z0-9]+) == true/)[1];
      expect(CI_TEST_FLAGS).toContain(flag);
      if (id.startsWith('zero-')) expect(flag).toBe('performance');
      else expect(flag).not.toBe('performance');
    }
  });
  it('runs the report after every check, including failures and skipped jobs', () => {
    const { jobs } = parse(readFileSync('.github/workflows/ci.yml', 'utf8'));
    expect(jobs['ci-report'].if).toBe('always()');
    expect(jobs['ci-report'].permissions).toEqual({
      actions: 'read',
      contents: 'read',
      'pull-requests': 'write',
    });
    expect([...jobs['ci-report'].needs].sort()).toEqual(
      Object.keys(jobs)
        .filter(id => id !== 'ci-report')
        .sort()
    );
  });

  it('shows a result step even when a test job fails', () => {
    const { jobs } = parse(readFileSync('.github/workflows/ci.yml', 'utf8'));
    for (const [id, job] of Object.entries(jobs) as [
      string,
      { steps: { name?: string; if?: string; run?: string; env?: Record<string, string> }[] },
    ][]) {
      if (id === 'ci-report') continue;
      const report = job.steps.find(step => step.name === 'Report results');
      expect(report, id).toMatchObject({
        if: 'always()',
        run: 'node .github/scripts/report-job-result.mjs',
        env: { CI_REPORT_FILES: expect.any(String) },
      });
      expect(job.steps.at(-1), id).toMatchObject({
        name: 'Upload check result for CI Report',
        if: 'always()',
      });
    }
  });

  it('shares each job result with the overall report under the check run identity', () => {
    const { jobs } = parse(readFileSync('.github/workflows/ci.yml', 'utf8'));
    const action = parse(readFileSync('.github/actions/report-result/action.yml', 'utf8'));
    expect(action.runs.steps.find((step: { uses?: string }) => step.uses)?.with.name).toBe(
      'ci-job-result-${{ github.run_attempt }}-${{ job.check_run_id }}'
    );
    expect(
      jobs['ci-report'].steps.find(
        (step: { name?: string }) => step.name === 'Download individual check results'
      )?.with.pattern
    ).toBe('ci-job-result-*');
  });

  it('prints coverage numerator and denominator with test counts and failure reasons', () => {
    const dir = mkdtempSync(join(tmpdir(), 'polity-ci-report-'));
    const result = join(dir, 'ci-job-result.json');
    const coverage = join(dir, 'coverage-summary.json');
    const vitest = join(dir, 'vitest.json');
    try {
      writeFileSync(
        coverage,
        JSON.stringify({
          total: {
            statements: { pct: 19.93, covered: 22456, total: 112632 },
            branches: { pct: 18.19, covered: 18792, total: 103255 },
            functions: { pct: 19.05, covered: 5908, total: 31006 },
            lines: { pct: 20.2, covered: 20908, total: 103467 },
          },
        })
      );
      writeFileSync(
        vitest,
        JSON.stringify({
          numTotalTests: 2,
          numPassedTests: 1,
          numFailedTests: 1,
          testResults: [
            {
              name: 'widget.test.ts',
              assertionResults: [
                {
                  status: 'failed',
                  fullName: 'opens the selected widget',
                  failureMessages: ['Expected the widget to be visible'],
                },
              ],
            },
          ],
        })
      );
      const log = execFileSync(process.execPath, ['.github/scripts/report-job-result.mjs'], {
        encoding: 'utf8',
        env: {
          ...process.env,
          CI_JOB_STATUS: 'failure',
          CI_PARTIAL_COVERAGE: 'true',
          CI_CHECK_RUN_ID: '12345',
          CI_CHECK_OUTCOMES: '{"run-tests":"failure","upload-artifacts":"success"}',
          CI_RESULT_FILE: result,
          CI_REPORT_FILES: 'Tests|' + vitest + '\nCoverage contribution of shard 1/8|' + coverage,
          GITHUB_STEP_SUMMARY: join(dir, 'summary.md'),
        },
      });
      expect(log).toContain('1 passed · 1 failed');
      expect(log).toContain('opens the selected widget · Expected the widget to be visible');
      expect(log).toContain(
        'Coverage Ratchet → Report results shows the combined coverage and the 90% minimum.'
      );
      expect(log).toContain('Statements · 19.93% (22456/112632)');
      expect(log).toContain('Branches · 18.19% (18792/103255)');
      expect(log).toContain('Functions · 19.05% (5908/31006)');
      expect(log).toContain('Lines · 20.2% (20908/103467)');
      expect(log).not.toContain('upload artifacts');
      expect(JSON.parse(readFileSync(result, 'utf8'))).toMatchObject({
        checkRunId: 12345,
        suites: [expect.objectContaining({ counts: { passed: 1, failed: 1 } }), expect.any(Object)],
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('renders durations as hours, minutes, and seconds, including long workflow totals', () => {
    expect(
      duration({
        started_at: '2026-01-01T00:00:10Z',
        completed_at: '2026-01-01T00:01:14Z',
      })
    ).toBe('00:01:04');
    expect(duration({ started_at: null, completed_at: null })).toBe('—');
    expect(formatDuration(90_061)).toBe('25:01:01');
    expect(formatDuration(0)).toBe('00:00:00');
  });

  it('uses the elapsed time of the current attempt for checks that overlap or were rerun', () => {
    const jobs = [
      { run_attempt: 1, started_at: '2026-01-01T10:00:00Z', completed_at: '2026-01-01T10:20:00Z' },
      { run_attempt: 2, started_at: '2026-01-01T11:01:00Z', completed_at: '2026-01-01T11:05:00Z' },
      { run_attempt: 2, started_at: '2026-01-01T11:02:00Z', completed_at: '2026-01-01T11:07:00Z' },
      { run_attempt: 2, started_at: '2026-01-01T11:02:00Z', completed_at: null },
    ];
    expect(workflowDuration(jobs, 2, '2026-01-01T11:00:00Z')).toBe('00:07:00');
    expect(workflowDuration(jobs, 2)).toBe('00:06:00');
    expect(workflowDuration(jobs, 3)).toBe('—');
  });

  it('runs every test by default', () => {
    expect(selectCITests()).toEqual(Object.fromEntries(CI_TEST_FLAGS.map(name => [name, true])));
    expect(selectCITests('all')).toEqual(selectCITests());
  });
  it('runs only the performance gate when selected', () => {
    expect(Object.entries(selectCITests('performance')).filter(([, enabled]) => enabled)).toEqual([
      ['performance', true],
    ]);
  });
  it('supports individual flags and retains coverage artifact dependencies', () => {
    const flags = selectCITests(' unit, coverage ');
    expect(flags).toMatchObject({
      unit: true,
      coverage: true,
      browser: true,
      database: true,
      performance: false,
      e2e: false,
    });
  });
  it('rejects typos and empty selections instead of silently skipping checks', () => {
    for (const selection of ['', ' ', 'all,unit', 'performance,unknown', 'unit,', false])
      expect(() => selectCITests(selection as string)).toThrow();
  });
});
