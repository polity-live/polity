import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

export const voteObservationPolicy = {
  id: 'browser-mutation-observation/v2',
  path: 'tools/e2e/zero-performance/mutation-browser.ts',
  inputSHA256: '78385c78d503268148127429fc18ad60726e6f33723b8410545b861b05ab9dce',
  outputSHA256: '56337d5f933a718515bfe6d6778ac901c28bca05c113079d91405483cccfb681',
};
const original = `      visibleReaction: async () => {
        await expect(page.getByText('Vote submitted', { exact: true }).first()).toBeVisible();
      },`;
const replacement = `      visibleReaction: async () => {
        await observeVoteSuccess(page.getByText('Vote submitted', { exact: true }).first());
      },`;
const membershipBefore = `    await expect(approval).toBeEnabled();
    row.uiEvidence = 'Applicant pending approval control disappears after membership activation';
    await phasesFor(row, {
      perform: () => approval.click(),
      visibleReaction: async () => {
        await expect(approval).toHaveCount(0);
      },`;
const membershipAfter = `    await expect(approval).toBeEnabled();
    await approval.focus();
    await expect(approval).toBeFocused();
    row.uiEvidence = 'Applicant pending approval control disappears after membership activation';
    await phasesFor(row, {
      perform: () => page.keyboard.press('Enter'),
      visibleReaction: () => approval.waitFor({ state: 'detached' }),`;
const helperImport = "import { observeVoteSuccess } from './mutation-browser-observation';\n";
const digest = value => createHash('sha256').update(value).digest('hex');
const canonical = value => value.replaceAll('\r\n', '\n');

/** Change only the declared observation and import; reject every unreviewed source revision. */
export function adaptVoteSuccessObserver(input) {
  const source = input.toString('utf8');
  assert.equal(Buffer.from(source).compare(input), 0, 'Observation source is not UTF-8');
  assert.equal(
    source.includes('\r\n') && /(?<!\r)\n/.test(source),
    false,
    'Observation source has mixed line endings'
  );
  const eol = source.includes('\r\n') ? '\r\n' : '\n';
  const before = original.replaceAll('\n', eol);
  const after = replacement.replaceAll('\n', eol);
  const prefix = helperImport.replaceAll('\n', eol);
  const oldMembership = membershipBefore.replaceAll('\n', eol);
  const newMembership = membershipAfter.replaceAll('\n', eol);
  assert.equal(source.split(before).length - 1, 1, 'Expected exactly one vote observer');
  assert.equal(
    source.split(oldMembership).length - 1,
    1,
    'Expected exactly one membership observer'
  );
  assert.equal(
    digest(canonical(source)),
    voteObservationPolicy.inputSHA256,
    'Unreviewed observation source'
  );
  const output = prefix + source.replace(before, after).replace(oldMembership, newMembership);
  assert.equal(
    output.slice(prefix.length).replace(after, before).replace(newMembership, oldMembership),
    source,
    'Observation changes are not reversible'
  );
  assert.equal(
    digest(canonical(output)),
    voteObservationPolicy.outputSHA256,
    'Unexpected observation output'
  );
  return {
    source: Buffer.from(output),
    provenance: {
      ...voteObservationPolicy,
      inputRawSHA256: digest(input),
      outputRawSHA256: digest(output),
      replacementEOL: eol === '\r\n' ? 'CRLF' : 'LF',
      replacements: 2,
      membershipActivation: 'focused-native-keyboard',
      membershipReaction: 'approval-control-detached',
      deadlineMs: 5_000,
      pollingMs: 16,
      criterion: 'exact-first-locator-public-isVisible',
      start: 'after-perform',
    },
  };
}

/** The same declared harness binds preparation receipts and manifested executions. */
export function bindVoteObservation(provenance, modules, harnessDigest, execution, sourceRef) {
  assert.equal(
    execution ? execution.harnessDigest : harnessDigest,
    harnessDigest,
    'Observation harness differs from execution digest'
  );
  return {
    ...provenance,
    modules,
    harnessDigest,
    execution,
    sourceRef,
    sourceIdentity: 'original-revision-with-declared-observation-transformation',
  };
}
