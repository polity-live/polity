import { appendFileSync, readFileSync } from 'node:fs';

const { CI_JOB_STATUS, CI_CHECK_OUTCOMES, CI_REPORT_FILES, GITHUB_STEP_SUMMARY } = process.env;

function label(text) {
  return String(text).replace(/[\u0000-\u001f\u007f]/g, ' ');
}

function markdown(text) {
  return label(text).replace(/[&<>[\]\\*_~`]/g, character => `&#${character.codePointAt(0)};`);
}

function points(counts) {
  return Object.entries(counts)
    .filter(([, count]) => Number.isSafeInteger(count))
    .map(([name, count]) => `${count} ${name}`)
    .join(' · ');
}

function playwrightCases(suites) {
  return suites.flatMap(suite => [
    ...(suite.suites ? playwrightCases(suite.suites) : []),
    ...(suite.specs ?? []).flatMap(spec =>
      spec.tests
        .filter(test => test.status === 'unexpected' || test.status === 'flaky')
        .map(
          test => `${test.status === 'flaky' ? 'Flaky' : 'Failed'} · ${spec.file} · ${spec.title}`
        )
    ),
  ]);
}

function describe(data) {
  if (Number.isSafeInteger(data.numTotalTests)) {
    return {
      result: points({
        passed: data.numPassedTests,
        failed: data.numFailedTests,
        skipped: data.numPendingTests,
        todo: data.numTodoTests,
        'failed suites': data.numFailedTestSuites,
      }),
      cases: data.testResults.flatMap(file => {
        const failed = file.assertionResults
          .filter(test => test.status === 'failed')
          .map(test => `Failed · ${test.fullName || test.title}`);
        if (!failed.length && file.status === 'failed') {
          return [`Suite failed to run · ${file.name}`];
        }
        return failed;
      }),
    };
  }
  if (data.stats && Array.isArray(data.suites)) {
    return {
      result: points({
        passed: data.stats.expected,
        failed: data.stats.unexpected,
        flaky: data.stats.flaky,
        skipped: data.stats.skipped,
        'runner errors': data.errors?.length ?? 0,
      }),
      cases: playwrightCases(data.suites),
    };
  }
  if (data.total?.lines) {
    return {
      result: ['lines', 'statements', 'functions', 'branches']
        .map(metric => `${metric} ${data.total[metric].pct}%`)
        .join(' · '),
    };
  }
  if (data.sections?.head) {
    const head = data.sections.head;
    return {
      result: points({
        'query measurements': head.catalogMeasured,
        'mutation cases': head.mutationsMeasured,
        'security cases': head.securityMeasured,
        'browser scenarios': head.browserScenarios,
        'browser mutations': head.browserMutationActions,
      }),
      cases: (head.mutationsFailures ?? []).map(row => row.key),
    };
  }
  if (Array.isArray(data.measurements)) {
    const rows = [...data.measurements, ...(data.mutations ?? [])];
    return {
      result: points({
        'query measurements': data.measurements.length,
        'mutation cases': data.mutations?.length ?? 0,
        'browser scenarios': data.journeys?.length ?? 0,
        'browser mutations': data.browserMutations?.length ?? 0,
        'cases with failures': rows.filter(row => row.failures?.length).length,
        'slow-query warnings': data.serverWarnings?.length ?? 0,
      }),
      cases: rows.filter(row => row.failures?.length).map(row => row.key),
    };
  }
  if (Array.isArray(data.runs) && Array.isArray(data.failures)) {
    return {
      result: points({ 'completed phases': data.runs.length, failures: data.failures.length }),
    };
  }
  throw new Error('Unrecognized test report format.');
}

const jobResult = { success: 'Passed', failure: 'Failed', cancelled: 'Cancelled' };
const title = `Result · ${jobResult[CI_JOB_STATUS] ?? 'Unknown'}`;
const lines = [title, ''];
const summary = [`## ${title}`, ''];

for (const [step, { outcome }] of Object.entries(JSON.parse(CI_CHECK_OUTCOMES || '{}'))) {
  const name = step.replaceAll('-', ' ');
  lines.push(`- ${name} · ${outcome}`);
  summary.push(`- ${markdown(name)} · ${outcome}`);
}

for (const entry of (CI_REPORT_FILES ?? '').split('\n').filter(Boolean)) {
  const [name, file] = entry.split('|');
  const optional = file.startsWith('?');
  const path = optional ? file.slice(1) : file;
  let result;
  let cases = [];
  try {
    const raw = readFileSync(path, 'utf8');
    if (path.endsWith('.tap')) {
      const match = raw.match(/Files=(\d+),\s*Tests=(\d+)/);
      const conclusion = raw.match(/^Result:\s*(\S+)/m)?.[1];
      result =
        match && conclusion
          ? `${match[2]} assertions across ${match[1]} files · ${conclusion}`
          : 'No final TAP count. See the pgTAP step log.';
    } else {
      ({ result, cases = [] } = describe(JSON.parse(raw)));
    }
  } catch (error) {
    if (optional && error.code === 'ENOENT') continue;
    result =
      error.code === 'ENOENT'
        ? 'No test report was produced.'
        : 'The test report could not be read.';
  }

  lines.push('', `${label(name)} · ${result}`);
  summary.push('', `**${markdown(name)}** · ${result}`, '');
  for (const test of cases.slice(0, 15)) {
    lines.push(`  - ${label(test)}`);
    summary.push(`- ${markdown(test)}`);
  }
  if (cases.length > 15) {
    const remaining = `${cases.length - 15} more. See the original test step or artifact.`;
    lines.push(`  - ${remaining}`);
    summary.push(`- ${remaining}`);
  }
}

console.log(lines.join('\n'));
if (GITHUB_STEP_SUMMARY) appendFileSync(GITHUB_STEP_SUMMARY, `${summary.join('\n')}\n`);
