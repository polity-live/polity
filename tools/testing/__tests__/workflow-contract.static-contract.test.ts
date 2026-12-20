import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';

const root = path.resolve(import.meta.dirname, '../../..');

function workflow(name: string) {
  return fs.readFileSync(path.join(root, '.github', 'workflows', name), 'utf8');
}

function repositoryFile(...segments: string[]) {
  return fs.readFileSync(path.join(root, ...segments), 'utf8');
}

describe('GitHub workflow contracts', () => {
  it('installs browser dependencies from the official HTTPS mirror with bounded network waits', () => {
    const ci = workflow('ci.yml');
    for (const job of ['browser-component-tests', 'e2e-tests']) {
      const start = ci.indexOf(`  ${job}:`);
      const section = ci.slice(start).split(/\r?\n {2}\S/)[0];
      expect(section).toContain('https://archive.ubuntu.com/ubuntu');
      expect(section).toContain('/etc/apt/apt-mirrors.txt');
      expect(section).toContain('Acquire::http::Timeout "30";');
      expect(section).toContain('Acquire::https::Timeout "30";');
      expect(section).toContain('Acquire::Retries "2";');
      expect(section).toContain('pnpm exec playwright install --with-deps chromium');
    }
  });
  it('requires complete per-file coverage for new Studio Zero code in CI', () => {
    const ci = workflow('ci.yml');
    const unit = ci.slice(ci.indexOf('  unit-tests:'), ci.indexOf('  component-tests:'));
    const coverage = repositoryFile('vitest.studio-coverage.config.ts');
    expect(unit).toContain('run: pnpm run studio:test:coverage');
    expect(unit).toContain('path: coverage-studio/');
    expect(coverage).toContain(
      'perFile: true, statements: 100, branches: 100, functions: 100, lines: 100'
    );
  });
  it('uses one pinned pnpm setup and bounded registry retries', () => {
    const setup = repositoryFile('.github', 'actions', 'setup-project', 'action.yml');
    const workspace = repositoryFile('pnpm-workspace.yaml');

    expect(setup).toContain('pnpm/action-setup@v6');
    expect(setup).toContain('actions/setup-node@v7');
    expect(setup).toContain('version: 10.34.6');
    expect(setup).toContain('node-version: 24.24.0');
    expect(setup).toContain("cache: ${{ inputs.cache == 'true' && 'pnpm' || '' }}");
    expect(setup).toContain('pnpm install --frozen-lockfile');
    expect(workspace).toContain('fetchRetries: 5');
    expect(workspace).toContain('fetchRetryFactor: 2');
    expect(workspace).toContain('fetchRetryMintimeout: 20000');
    expect(workspace).toContain('fetchRetryMaxtimeout: 120000');
    expect(workspace).toContain('fetchTimeout: 300000');

    const workflows = [
      'ci.yml',
      'e2e-acceptance.yml',
      'e2e-agent1-promotion.yml',
      'nightly-tests.yml',
    ];
    for (const name of workflows) {
      const contents = workflow(name);
      expect(contents).toContain('uses: ./.github/actions/setup-project');
      expect(contents).not.toContain('actions/setup-node@v6');
    }
    const combined = workflows.map(workflow).join('\n');
    const manifest = JSON.parse(repositoryFile('package.json'));
    const supabaseVersions = [
      ...combined.matchAll(/uses: supabase\/setup-cli@[^\n]+\n\s+with:\s*\n\s+version: ([^\s]+)/g),
    ];
    expect(supabaseVersions).toHaveLength(9);
    for (const [, version] of supabaseVersions) {
      expect(version).toBe(manifest.devDependencies.supabase);
    }
    expect(combined).toContain('supabase/setup-cli@v3');
    expect(combined).toContain('actions/upload-artifact@v7');
    expect(combined).toContain('actions/download-artifact@v8');
    expect(combined).not.toContain('supabase/setup-cli@v1');
    expect(combined).not.toContain('actions/upload-artifact@v6');
    expect(combined).not.toContain('actions/download-artifact@v7');
  });

  it('uses valid Supabase startup syntax and the published dependency-review ref', () => {
    const ci = workflow('ci.yml');
    const staticAnalysis = ci.slice(ci.indexOf('  static-analysis:'), ci.indexOf('  unit-tests:'));

    const database = ci.slice(ci.indexOf('  database-tests:'), ci.indexOf('  build:'));
    expect(ci).not.toContain('supabase db start');
    expect(database).toContain('if supabase start; then');
    expect(database).toContain('run: supabase db reset --no-seed');
    expect(ci).toContain('actions/dependency-review-action@v5.0.0');
    expect(ci).not.toContain('actions/dependency-review-action@v5\n');
    expect(staticAnalysis).toContain('fetch-depth: 0');
  });

  it('collects every static-analysis outcome even when an earlier audit fails', () => {
    const ci = workflow('ci.yml');
    const staticAnalysis = ci.slice(ci.indexOf('  static-analysis:'), ci.indexOf('  unit-tests:'));

    for (const id of ['static', 'accountability', 'format', 'lint', 'typecheck']) {
      expect(staticAnalysis).toContain(`- id: ${id}`);
      expect(staticAnalysis).toMatch(
        new RegExp(`- id: ${id}\\r?\\n(?:.*\\r?\\n){1,4}\\s+continue-on-error: true`, 'u')
      );
    }
    expect(staticAnalysis.match(/if: always\(\)/gu)).toHaveLength(6);
    expect(staticAnalysis).toContain('STATIC_OUTCOME: ${{ steps.static.outcome }}');
    expect(staticAnalysis).toContain('ACCOUNTABILITY_OUTCOME: ${{ steps.accountability.outcome }}');
    expect(staticAnalysis).toContain(
      'static=$STATIC_OUTCOME accountability=$ACCOUNTABILITY_OUTCOME format=$FORMAT_OUTCOME lint=$LINT_OUTCOME typecheck=$TYPECHECK_OUTCOME'
    );
  });

  it('keeps seven isolated desktop shards and two isolated mobile PR jobs', () => {
    const ci = workflow('ci.yml');
    const e2e = ci.slice(ci.indexOf('  e2e-tests:'), ci.indexOf('  e2e-gate:'));
    const gate = ci.slice(ci.indexOf('  e2e-gate:'), ci.indexOf('  dependency-review:'));

    expect(e2e.match(/shard: [1-7]\/7/gu)).toHaveLength(7);
    expect(e2e.match(/shard: [12]\/2/gu)).toHaveLength(2);
    expect(e2e.match(/project: chromium-desktop/gu)).toHaveLength(7);
    expect(e2e.match(/project: chromium-mobile/gu)).toHaveLength(2);
    expect(ci).toContain('E2E_APP_COMMAND: pnpm run start:e2e');
    expect(ci).toContain('run: pnpm run build:e2e');
    expect(e2e).toContain('timeout-minutes: 25');
    expect(e2e).toContain('for attempt in 1 2 3; do');
    expect(e2e).toContain('if supabase start && supabase db reset --no-seed; then');
    expect(e2e).toContain('Supabase start/reset failed after $attempt attempts');
    expect(e2e).toContain('supabase stop --no-backup || true');
    expect(e2e).toContain('sleep "$delay_seconds"');
    expect(e2e).toContain('- id: e2e');
    expect(e2e).toContain('name: Upload shard blob report');
    expect(e2e).toContain("if: always() && steps.e2e.outcome != 'skipped'");
    expect(e2e).toContain('if-no-files-found: error');
    expect(gate).toContain('name: E2E Gate');
    expect(gate).toContain('name: Validate E2E blob reports');
    expect(gate).toContain("find all-blob-reports -type f -name 'report-*.zip'");
    expect(gate).toContain('Expected nine E2E blob reports, received $blob_count');
    expect(gate).toContain(
      'pnpm exec playwright merge-reports --reporter html,json all-blob-reports'
    );
    expect(gate).toContain('name: Require successful E2E shards');
    expect(gate).toContain('E2E_SHARDS_RESULT: ${{ needs.e2e-tests.result }}');
    expect(gate).toContain('if [[ "$E2E_SHARDS_RESULT" != "success" ]]');
  });

  it.each([
    {
      name: 'immediate success',
      startFailures: 0,
      resetFailures: 0,
      expected: ['start', 'db reset --no-seed'],
      status: 0,
    },
    {
      name: 'transient initial start failure',
      startFailures: 1,
      resetFailures: 0,
      expected: ['start', 'stop --no-backup', 'sleep 10', 'start', 'db reset --no-seed'],
      status: 0,
    },
    {
      name: 'transient reset failure',
      startFailures: 0,
      resetFailures: 1,
      expected: [
        'start',
        'db reset --no-seed',
        'stop --no-backup',
        'sleep 10',
        'start',
        'db reset --no-seed',
      ],
      status: 0,
    },
    {
      name: 'start then reset failure',
      startFailures: 1,
      resetFailures: 1,
      expected: [
        'start',
        'stop --no-backup',
        'sleep 10',
        'start',
        'db reset --no-seed',
        'stop --no-backup',
        'sleep 20',
        'start',
        'db reset --no-seed',
      ],
      status: 0,
    },
    {
      name: 'permanent start failure',
      startFailures: 3,
      resetFailures: 0,
      expected: [
        'start',
        'stop --no-backup',
        'sleep 10',
        'start',
        'stop --no-backup',
        'sleep 20',
        'start',
      ],
      status: 1,
    },
    {
      name: 'permanent reset failure',
      startFailures: 0,
      resetFailures: 3,
      expected: [
        'start',
        'db reset --no-seed',
        'stop --no-backup',
        'sleep 10',
        'start',
        'db reset --no-seed',
        'stop --no-backup',
        'sleep 20',
        'start',
        'db reset --no-seed',
      ],
      status: 1,
    },
  ])(
    'keeps Supabase setup bounded and fail-closed: $name',
    ({ startFailures, resetFailures, expected, status }) => {
      const ci = parse(workflow('ci.yml'));
      const setup = ci.jobs['e2e-tests'].steps.find(
        (step: { name?: string }) => step.name === 'Start and reset isolated Supabase stack'
      );
      const bash =
        process.platform === 'win32'
          ? path.join(process.env.ProgramFiles ?? 'C:/Program Files', 'Git/bin/bash.exe')
          : '/bin/bash';
      // Execute the actual workflow body under GitHub's errexit/pipefail semantics.
      // Stub only external effects; never start containers or bind local application ports.
      const result = spawnSync(
        bash,
        [
          '--noprofile',
          '--norc',
          '-e',
          '-o',
          'pipefail',
          '-c',
          `
      starts=0
      resets=0
      supabase() {
        printf 'CALL %s\n' "$*"
        case "$*" in
          start) starts=$(( starts + 1 )); [[ "$starts" -gt ${startFailures} ]] ;;
          'db reset --no-seed') resets=$(( resets + 1 )); [[ "$resets" -gt ${resetFailures} ]] ;;
          'stop --no-backup') return 0 ;;
          *) return 99 ;;
        esac
      }
      sleep() { printf 'CALL sleep %s\n' "$1"; }
      ${setup.run}
      printf 'SETUP_READY\n'
    `,
        ],
        { encoding: 'utf8', timeout: process.platform === 'win32' ? 20_000 : 5_000 }
      );
      expect(result.error).toBeUndefined();
      expect(result.status).toBe(status);
      expect(
        result.stdout
          .split(/\r?\n/u)
          .filter(line => line.startsWith('CALL '))
          .map(line => line.slice(5))
      ).toEqual(expected);
      expect(result.stdout.includes('SETUP_READY')).toBe(status === 0);
    },
    25_000
  );

  it('gates component flows and service integrations through fail-closed matrices', () => {
    const ci = workflow('ci.yml');
    const componentFlow = ci.slice(
      ci.indexOf('  component-flow-shards:'),
      ci.indexOf('  browser-component-tests:')
    );
    const serviceIntegration = ci.slice(
      ci.indexOf('  service-integration-shards:'),
      ci.indexOf('  database-tests:')
    );

    expect(componentFlow).toContain('shard: [1, 2, 3, 4]');
    expect(componentFlow).toContain('pnpm run test:component-flow --shard=${{ matrix.shard }}/4');
    expect(componentFlow).toContain('fail-fast: false');
    expect(componentFlow).toContain('name: Component Flow Tests');
    expect(componentFlow).toContain('if: always()');
    expect(componentFlow).toContain('needs: [test-selection, component-flow-shards]');
    expect(componentFlow).toContain('markers=$marker_count/4');
    expect(serviceIntegration).toContain('shard: [1, 2]');
    expect(serviceIntegration).toContain(
      'pnpm run test:service-integration --shard=${{ matrix.shard }}/2'
    );
    expect(serviceIntegration).toContain('fail-fast: false');
    expect(serviceIntegration).toContain('name: Service Integration Tests');
    expect(serviceIntegration).toContain('needs: [test-selection, service-integration-shards]');
    expect(serviceIntegration).toContain('markers=$marker_count/2');
  });

  it('runs eight isolated coverage shards and gates the complete merged report', () => {
    const ci = workflow('ci.yml');
    const shards = ci.slice(ci.indexOf('  coverage-shards:'), ci.indexOf('  coverage-ratchet:'));
    const ratchet = ci.slice(ci.indexOf('  coverage-ratchet:'), ci.indexOf('  security-tests:'));

    expect(ci).toContain('coverage-shards:');
    expect(shards).toContain('shard: [1, 2, 3, 4, 5, 6, 7, 8]');
    expect(shards).toContain('timeout-minutes: 20');
    expect(shards).toContain('COVERAGE_SHARD_MAX_WORKERS: "2"');
    expect(ci).toContain('COVERAGE_SHARD_ARTIFACT_DIR="$RUNNER_TEMP/polity-coverage-shards"');
    expect(ci).not.toContain('COVERAGE_SHARD_ARTIFACT_DIR: ${{ runner.temp }}');
    expect(ci).toContain('pnpm run test:coverage:shard "${{ matrix.shard }}/8"');
    expect(ci).toContain('path: .vitest-reports/blob-${{ matrix.shard }}-8.json');
    expect(shards).toContain('polity-coverage-shards/${{ matrix.shard }}-of-8/');
    expect(ci).not.toContain('\n  coverage-tests:');
    expect(ratchet).toContain('name: Coverage Ratchet');
    expect(ratchet).toContain('if: always()');
    expect(ratchet).toContain(
      'needs: [test-selection, coverage-shards, browser-component-tests, database-tests]'
    );
    expect(ratchet).toContain('COVERAGE_SHARDS_RESULT: ${{ needs.coverage-shards.result }}');
    expect(ratchet).toContain('if [[ "$COVERAGE_SHARDS_RESULT" != "success" ]]');
    expect(ratchet).toContain('BROWSER_RESULT: ${{ needs.browser-component-tests.result }}');
    expect(ratchet).toContain('DATABASE_RESULT: ${{ needs.database-tests.result }}');
    expect(ratchet).toContain(
      'if [[ "$BROWSER_RESULT" != "success" || "$DATABASE_RESULT" != "success" ]]'
    );
    expect(ratchet).toContain('coverage-browser/coverage-final.json');
    expect(ratchet).toContain('coverage-database/coverage-final.json');
    expect(ratchet).toContain('node tools/testing/merge-coverage-projects.mjs coverage');
    expect(ratchet).toContain('fetch-depth: 0');
    expect(ratchet).toContain('--merge-reports "$RUNNER_TEMP/coverage-blobs"');
    expect(ratchet).toContain("-name 'blob-*-8.json'");
    expect(ratchet).toContain('if [[ "$blob_count" -ne 8 ]]');
    expect(ratchet).toContain('"--coverage.reportsDirectory=coverage"');
    expect(ratchet).toContain('node tools/testing/check-coverage-ratchet.mjs');
    expect(ratchet).toContain('pnpm run test:coverage:changed');
    expect(ratchet).not.toContain('pnpm run test:coverage:branches:check');
    expect(ratchet).toContain('pnpm run test:accountability:coverage');
    expect(ratchet).not.toContain('coverage-baseline');
    expect(ratchet).not.toContain('compare-coverage-reports.mjs');
  });

  it('runs deep checks nightly and cold-stack acceptance without retries', () => {
    const nightly = workflow('nightly-tests.yml');
    const acceptance = workflow('e2e-acceptance.yml');

    expect(nightly).toContain('pnpm run test:mutation');
    expect(nightly).toContain('--repeat-each=20');
    const golden = nightly.slice(
      nightly.indexOf('  browser-golden-journeys:'),
      nightly.indexOf('  browser-performance:')
    );
    const stability = nightly.slice(nightly.indexOf('  browser-stability:'));
    expect(golden).toContain('E2E_GLOBAL_TIMEOUT_MS: "4500000"');
    expect(golden).toContain('pw:test,pw:webserver,pw:browser');
    expect(golden).toContain('set -o pipefail');
    expect(golden).toContain('tee "e2e-diagnostics/${PROJECT}.log"');
    expect(golden).toContain('            e2e-diagnostics/');
    expect(stability).toContain('E2E_GLOBAL_TIMEOUT_MS: "19800000"');
    expect(nightly.match(/project: chromium-desktop/gu)).toHaveLength(3);
    expect(nightly.match(/project: chromium-mobile/gu)).toHaveLength(2);
    expect(nightly).toContain('--shard=1/3');
    expect(nightly).toContain('--shard=2/3');
    expect(nightly).toContain('--shard=3/3');
    expect(nightly).toContain('--shard=1/2');
    expect(nightly).toContain('--shard=2/2');
    expect(nightly).toContain('firefox-nightly');
    expect(nightly).toContain('webkit-nightly');
    expect(acceptance).toContain('cron: "23 3 * * 0"');
    expect(acceptance).not.toContain('pull_request:');
    expect(acceptance).toContain('shard: [1, 2, 3, 4]');
    expect(acceptance).toContain('shard: [1, 2, 3, 4, 5]');
    expect(acceptance).toContain('first_iteration=$(( (ACCEPTANCE_SHARD - 1) * 5 + 1 ))');
    expect(acceptance).toContain('first_iteration=$(( (ACCEPTANCE_SHARD - 1) * 6 + 1 ))');
    expect(acceptance).toContain('supabase db reset --no-seed');
    expect(acceptance).toContain('supabase stop --no-backup');
    expect(acceptance).toContain('E2E_REUSE_SERVER: "0"');
    expect(acceptance.match(/--workers=1 --retries=0/gu)).toHaveLength(2);
    expect(acceptance).toContain('--suite critical-repeat');
    expect(acceptance).toContain('--suite cold-stack');
    expect(acceptance.match(/--grep '@acceptance'/gu)).toHaveLength(2);
    expect(acceptance).toContain('Verify exactly 20 critical repetitions');
    expect(acceptance).toContain('Verify exactly 30 independent cold stacks');
    expect(acceptance).toContain('retention-days: 90');
    expect(`${nightly}\n${acceptance}`).not.toMatch(/retries?:\s*[1-9]/u);
  });

  it('promotes all Agent 1 flows through ten same-stack and three cold-stack runs', () => {
    const promotion = workflow('e2e-agent1-promotion.yml');

    expect(promotion).toContain('workflow_dispatch:');
    expect(promotion).not.toContain('pull_request:');
    expect(repositoryFile('.github', 'actions', 'setup-project', 'action.yml')).toContain(
      'node-version: 24.24.0'
    );
    expect(promotion).toContain('for iteration in $(seq 1 10); do');
    expect(promotion).toContain('stack: [1, 2, 3]');
    expect(promotion.match(/--grep '@agent1-promotion'/gu)).toHaveLength(2);
    expect(promotion.match(/--workers=1 --retries=0/gu)).toHaveLength(2);
    expect(promotion).toContain('--suite agent1-repeat');
    expect(promotion).toContain('--suite agent1-cold-stack');
    expect(promotion).toContain('name: Agent 1 Promotion Gate');
    expect(promotion).toContain('if: always()');
    expect(promotion).toContain('needs: [same-stack, fresh-stack]');
    expect(promotion).toContain('SAME_STACK_RESULT: ${{ needs.same-stack.result }}');
    expect(promotion).toContain('FRESH_STACK_RESULT: ${{ needs.fresh-stack.result }}');
    expect(promotion).not.toMatch(/retries?:\s*[1-9]/u);
  });
});
