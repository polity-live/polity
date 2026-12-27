import type { Locator } from '@playwright/test';
import { db } from './fixtures/db';
import {
  E2E_VOTING_PIN,
  fixtureVotingPasswordHash,
  governanceEntityId,
} from './fixtures/domains/governance';
import { gotoReady } from './fixtures/domains/groups';
import type { SeedData } from './fixtures/seed';
import { expect, test, type E2ERunFixture } from './fixtures/test';

async function enterPin(dialog: Locator, pin: string) {
  const group = dialog.getByRole('group', { name: /voting PIN/i });
  const digits = group.locator('input[type="password"][inputmode="numeric"]');
  await expect(digits).toHaveCount(pin.length);
  expect(await group.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
  for (const [index, digit] of Array.from(pin).entries()) {
    await group.getByLabel(`Digit ${index + 1}`, { exact: true }).fill(digit);
  }
}

async function prepareOfflineEvent(seed: SeedData, agendaType: 'vote' | 'election') {
  const sql = db();
  await sql.begin(async tx => {
    await tx`update public.event set status='active', attendance_mode='offline',
      current_agenda_item_id=${seed.agendaItemId} where id=${seed.eventId}`;
    await tx`update public.agenda_item set type=${agendaType}, status='in-progress', voting_phase='final',
      activated_at=now() where id=${seed.agendaItemId}`;
    await tx`update public.voting_password set password_hash=${fixtureVotingPasswordHash(E2E_VOTING_PIN)}
      where user_id=${seed.userId}`;
    await tx`insert into public.event_offline_participant
      (event_id,source_type,first_name,last_name,attendance_status,participation_channel)
      values (${seed.eventId},'event_extra','Offline','One','confirmed','offline'),
             (${seed.eventId},'event_extra','Offline','Two','confirmed','offline'),
             (${seed.eventId},'event_extra','Offline','Three','confirmed','offline')`;
  });
}

async function prepareOfflineVote(seed: SeedData, e2eRun: E2ERunFixture) {
  const sql = db();
  const voteId = governanceEntityId(e2eRun, 'offline-final-vote');
  const acceptId = governanceEntityId(e2eRun, 'offline-choice-accept');
  const rejectId = governanceEntityId(e2eRun, 'offline-choice-reject');
  await prepareOfflineEvent(seed, 'vote');
  await sql.begin(async tx => {
    await tx`delete from public.election where id=${seed.electionId}`;
    await tx`insert into public.vote
      (id,agenda_item_id,title,status,purpose,majority_type,closing_type,ballot_visibility,
       visibility,offline_electorate_size,electorate_snapshotted_at)
      values (${voteId},${seed.agendaItemId},${`${e2eRun.prefix} Assembly vote`},'final',
              'closing','relative','moderator','secret','public',3,now())`;
    await tx`insert into public.vote_choice(id,vote_id,label,semantic_key,order_index)
      values (${acceptId},${voteId},'Accept','accept',0),(${rejectId},${voteId},'Reject','reject',1)`;
  });
  const savedCounts = async () =>
    Object.fromEntries(
      (
        await sql`
      select choice_id,count from public.vote_offline_tally where vote_id=${voteId} and phase='final'
    `
      ).map(row => [row.choice_id, row.count])
    );
  return { voteId, acceptId, rejectId, savedCounts };
}

test('validates, saves, and edits the final offline vote before closing it @nightly @mobile', async ({
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(300_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const activate = (item: Locator) => (isMobile ? item.tap() : item.press('Enter'));
  const sql = db();
  const { voteId, acceptId, rejectId, savedCounts } = await prepareOfflineVote(seed, e2eRun);
  const route = `/event/${seed.eventId}/agenda/${seed.agendaItemId}`;

  const open = page.locator('[data-action-id="agendas.toolbar.offline-tally.open"]');
  const dialog = page.getByRole('dialog', { name: 'Final offline tally' });
  const counts = dialog.locator('[data-action-id="agendas.offline-tally.counts.confirm"]');
  const accept = dialog.getByRole('spinbutton', { name: 'Accept', exact: true });
  const reject = dialog.getByRole('spinbutton', { name: 'Reject', exact: true });

  await gotoReady(page, route);
  await expect(open).toBeVisible({ timeout: 40_000 });
  await activate(open);
  await expect(dialog.getByText('3 participants × 1 selections = 3')).toBeVisible();
  await accept.fill('3');
  await reject.fill('1');
  await expect(counts).toBeDisabled();
  await expect(dialog.getByText(/current total exceeds the confirmed offline/i)).toBeVisible();
  expect(await savedCounts()).toEqual({});

  await reject.fill('0');
  await accept.fill('1.5');
  await expect(accept).toHaveAttribute('aria-invalid', 'true');
  await expect(accept).toHaveAccessibleDescription('Enter a whole number that is 0 or greater.');
  await expect(counts).toBeDisabled();
  await accept.fill('-1');
  await expect(accept).toHaveAttribute('aria-invalid', 'true');
  await expect(counts).toBeDisabled();

  await accept.fill('2');
  await expect(counts).toBeEnabled();
  await activate(counts);
  await enterPin(dialog, '1357');
  await expect(dialog.getByRole('alert')).toHaveText('The voting PIN is incorrect.', {
    timeout: 35_000,
  });
  expect(await savedCounts()).toEqual({});
  await expect(dialog).toBeVisible();
  await enterPin(dialog, E2E_VOTING_PIN);
  await expect(dialog).toBeHidden({ timeout: 35_000 });
  await expect.poll(savedCounts, { timeout: 25_000 }).toEqual({ [acceptId]: 2, [rejectId]: 0 });
  await expect(page.getByText(/^2 votes$/i)).toBeVisible({ timeout: 35_000 });

  await gotoReady(page, route);
  await expect(open).toBeVisible({ timeout: 35_000 });
  await activate(open);
  await expect(accept).toHaveValue('2');
  await expect(reject).toHaveValue('0');
  await reject.fill('1');
  await activate(counts);
  await enterPin(dialog, E2E_VOTING_PIN);
  await expect(dialog).toBeHidden({ timeout: 35_000 });
  await expect.poll(savedCounts, { timeout: 25_000 }).toEqual({ [acceptId]: 2, [rejectId]: 1 });
  await expect
    .poll(async () => {
      const [closed] = await sql`select status, closed_reason from public.vote where id=${voteId}`;
      return closed;
    })
    .toEqual({ status: 'closed', closed_reason: 'all_voters' });
  await gotoReady(page, route);
  await expect(page.getByText(/^3 votes$/i)).toBeVisible({ timeout: 35_000 });
  await expect(page.getByText('Closed', { exact: true })).toBeVisible({ timeout: 35_000 });
  await expect(open).toHaveCount(0);
});

test('sets and rotates a voting PIN from account settings @pr @mobile', async ({
  e2eRun,
  e2eUser,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(300_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const activate = (item: Locator) => (isMobile ? item.tap() : item.press('Enter'));
  const sql = db();
  await sql`delete from public.voting_password where user_id=${seed.userId}`;
  const { acceptId, rejectId, savedCounts } = await prepareOfflineVote(seed, e2eRun);
  const pinSavedAt = async () => {
    const [row] =
      await sql`select updated_at from public.voting_password where user_id=${seed.userId}`;
    return row?.updated_at ?? null;
  };
  const initialPin = '2468';
  const rotatedPin = '0864';
  const settings = `/user/${seed.userId}/settings?tab=passwords`;
  const form = page.locator('form[data-action-id="users.voting-password.submit"]');
  const pin = form.locator('#voting-password');
  const confirmation = form.locator('#confirm-voting-password');
  const save = form.getByRole('button', { name: 'Save Password', exact: true });
  const update = form.getByRole('button', { name: 'Update Voting Password', exact: true });
  const dialog = page.getByRole('dialog', { name: 'Confirm Change' });
  const currentPassword = dialog.getByLabel('Current Account Password', { exact: true });
  const confirm = dialog.getByRole('button', { name: 'Confirm', exact: true });
  const agenda = `/event/${seed.eventId}/agenda/${seed.agendaItemId}`;
  const openTally = page.locator('[data-action-id="agendas.toolbar.offline-tally.open"]');
  const tally = page.getByRole('dialog', { name: 'Final offline tally' });
  const accept = tally.getByRole('spinbutton', { name: 'Accept', exact: true });
  const confirmCounts = tally.locator('[data-action-id="agendas.offline-tally.counts.confirm"]');

  await gotoReady(page, settings);
  await expect(page.getByText('Not Set', { exact: true })).toBeVisible({ timeout: 35_000 });
  await expect(save).toBeDisabled();
  await pin.fill('24');
  await confirmation.fill('25');
  await expect(pin).toHaveAttribute('aria-invalid', 'true');
  await expect(confirmation).toHaveAttribute('aria-invalid', 'true');
  await confirmation.fill('24');
  await expect(confirmation).toHaveAttribute('aria-invalid', 'false');
  await expect.soft(confirmation).not.toHaveAttribute('data-valid', 'true', { timeout: 1500 });
  await expect(save).toBeDisabled();
  await pin.fill('2 468');
  await confirmation.fill('24-68');
  await expect.soft(pin).toHaveValue(initialPin, { timeout: 1500 });
  await expect.soft(confirmation).toHaveValue(initialPin, { timeout: 1500 });
  await expect(save).toBeEnabled({ timeout: 3000 });

  await activate(save);
  await expect(confirm).toBeDisabled();
  await activate(dialog.getByRole('button', { name: 'Cancel', exact: true }));
  await expect(dialog).toHaveCount(0);
  await expect(save).toBeFocused();
  await expect(pin).toHaveValue(initialPin);
  expect(await pinSavedAt()).toBeNull();

  await activate(save);
  await currentPassword.fill(`${e2eUser.password}-mistyped`);
  await activate(confirm);
  await expect(dialog.getByRole('alert')).toHaveText('Current password is incorrect');
  expect(await pinSavedAt()).toBeNull();
  await currentPassword.fill(e2eUser.password);
  await activate(confirm);
  await expect(dialog).toHaveCount(0, { timeout: 35_000 });
  await expect(pin).toHaveValue('');
  await expect(confirmation).toHaveValue('');
  await expect.poll(pinSavedAt, { timeout: 25_000 }).not.toBeNull();
  const initialSave = await pinSavedAt();

  await gotoReady(page, agenda);
  await expect(openTally).toBeVisible({ timeout: 40_000 });
  await activate(openTally);
  await accept.fill('1');
  await activate(confirmCounts);
  await enterPin(tally, initialPin);
  await expect(tally).toBeHidden({ timeout: 35_000 });
  await expect.poll(savedCounts, { timeout: 25_000 }).toEqual({ [acceptId]: 1, [rejectId]: 0 });

  await gotoReady(page, settings);
  await expect(page.getByText('Set', { exact: true })).toBeVisible({ timeout: 35_000 });
  await expect(update).toBeDisabled();
  await pin.fill('08-64');
  await confirmation.fill(rotatedPin);
  await activate(update);
  await currentPassword.fill(e2eUser.password);
  await activate(confirm);
  await expect(dialog).toHaveCount(0, { timeout: 35_000 });
  await expect(pin).toHaveValue('');
  await expect(confirmation).toHaveValue('');
  await expect.poll(pinSavedAt, { timeout: 25_000 }).not.toEqual(initialSave);

  await gotoReady(page, agenda);
  await expect(openTally).toBeVisible({ timeout: 40_000 });
  await activate(openTally);
  await expect(accept).toHaveValue('1');
  await accept.fill('2');
  await activate(confirmCounts);
  await enterPin(tally, initialPin);
  await expect(tally.getByRole('alert')).toHaveText('The voting PIN is incorrect.', {
    timeout: 35_000,
  });
  expect(await savedCounts()).toEqual({ [acceptId]: 1, [rejectId]: 0 });
  await enterPin(tally, rotatedPin);
  await expect(tally).toBeHidden({ timeout: 35_000 });
  await expect.poll(savedCounts, { timeout: 25_000 }).toEqual({ [acceptId]: 2, [rejectId]: 0 });
});

test('enforces election limits, restores the offline tally and shows the winner @nightly @mobile', async ({
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(300_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const activate = (item: Locator) => (isMobile ? item.tap() : item.press('Enter'));
  const sql = db();
  const firstId = governanceEntityId(e2eRun, 'offline-candidate-one');
  const secondId = governanceEntityId(e2eRun, 'offline-candidate-two');
  const route = `/event/${seed.eventId}/agenda/${seed.agendaItemId}`;
  await prepareOfflineEvent(seed, 'election');
  await sql.begin(async tx => {
    await tx`update public.election set status='final', offline_electorate_size=3,
      electorate_snapshotted_at=now(), max_votes=1 where id=${seed.electionId}`;
    await tx`insert into public.election_candidate(id,election_id,user_id,name,status,order_index)
      values (${firstId},${seed.electionId},${seed.userId},'Candidate A','nominated',0),
             (${secondId},${seed.electionId},${seed.extraUserId},'Candidate B','nominated',1)`;
  });

  const open = page.locator('[data-action-id="agendas.toolbar.offline-tally.open"]');
  const dialog = page.getByRole('dialog', { name: 'Final offline tally' });
  const counts = dialog.locator('[data-action-id="agendas.offline-tally.counts.confirm"]');
  const first = dialog.locator(`#offline-tally-${firstId}`);
  const second = dialog.locator(`#offline-tally-${secondId}`);
  const stored = async () =>
    Object.fromEntries(
      (
        await sql`
      select candidate_id,count from public.election_offline_tally
      where election_id=${seed.electionId} and phase='final'
    `
      ).map(row => [row.candidate_id, row.count])
    );
  await gotoReady(page, route);
  await expect(open).toBeVisible({ timeout: 40_000 });
  await activate(open);
  await expect(first).toHaveAccessibleName(/\S/);
  await expect(second).toHaveAccessibleName(/\S/);

  await first.fill('1.5');
  await expect(first).toHaveAccessibleDescription('Enter a whole number that is 0 or greater.');
  await expect(counts).toBeDisabled();
  await first.fill('4');
  await expect(first).toHaveAttribute('aria-invalid', 'true');
  await expect(counts).toBeDisabled();
  await expect(
    dialog.getByText(/^Each candidate can receive at most 3 offline selections\.$/i)
  ).toBeVisible();
  await first.fill('2');
  await second.fill('2');
  await expect(counts).toBeDisabled();
  await expect(dialog.getByText(/current total exceeds the confirmed offline/i)).toBeVisible();
  expect(await stored()).toEqual({});

  await second.fill('1');
  await activate(counts);
  const back = dialog.locator('[data-action-id="agendas.offline-tally.counts.back"]');
  await activate(back);
  await expect(first).toHaveValue('2');
  await expect(second).toHaveValue('1');
  await activate(counts);
  await enterPin(dialog, E2E_VOTING_PIN);
  await expect(dialog).toBeHidden({ timeout: 35_000 });
  await expect.poll(stored, { timeout: 25_000 }).toEqual({ [firstId]: 2, [secondId]: 1 });
  await expect(page.getByText(/^3 votes$/i)).toBeVisible({ timeout: 35_000 });
  await gotoReady(page, route);
  await expect(open).toBeVisible({ timeout: 35_000 });
  await activate(open);
  await expect(first).toHaveValue('2');
  await expect(second).toHaveValue('1');
  await activate(dialog.locator('[data-action-id="agendas.offline-tally.cancel"]'));
  await expect(dialog).toBeHidden();
  await activate(page.locator('[data-action-id="agendas.toolbar.vote.close-final"]'));
  await expect
    .poll(
      async () => {
        const [closed] = await sql`select status from public.election where id=${seed.electionId}`;
        return closed?.status;
      },
      { timeout: 30_000 }
    )
    .toBe('closed');
  await gotoReady(page, route);
  const winner = page.locator('[data-election-candidate-row][data-winner="true"]');
  await expect(winner).toContainText('E2E Test Actor', { timeout: 35_000 });
  await expect(page.getByText(/^3 votes$/i)).toBeVisible({ timeout: 35_000 });
  await expect(open).toHaveCount(0);
});

test('closes on the deadline and applies two-thirds of all eligible voters @nightly @mobile', async ({
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(240_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const sql = db();
  const voteId = governanceEntityId(e2eRun, 'deadline-majority-vote');
  const yesId = governanceEntityId(e2eRun, 'deadline-majority-yes');
  const noId = governanceEntityId(e2eRun, 'deadline-majority-no');
  const title = `${e2eRun.prefix} Timed vote`;
  const route = `/event/${seed.eventId}/agenda/${seed.agendaItemId}`;
  await prepareOfflineEvent(seed, 'vote');
  await sql.begin(async tx => {
    await tx`delete from public.election where id=${seed.electionId}`;
    await tx`insert into public.event_offline_participant
      (event_id,source_type,first_name,last_name,attendance_status,participation_channel)
      values (${seed.eventId},'event_extra','Offline','Four','confirmed','offline')`;
    await tx`insert into public.vote
      (id,agenda_item_id,title,status,purpose,majority_type,closing_type,closing_end_time,ballot_visibility,
       visibility,offline_electorate_size,electorate_snapshotted_at)
      values (${voteId},${seed.agendaItemId},${title},'final',
              'closing','two_thirds_absolute','time',now()+interval '10 minutes','secret','public',4,now())`;
    await tx`insert into public.vote_choice(id,vote_id,label,semantic_key,order_index)
      values (${yesId},${voteId},'Yes','accept',0),(${noId},${voteId},'No','reject',1)`;
    await tx`insert into public.vote_offline_tally(vote_id,choice_id,phase,count)
      values (${voteId},${yesId},'final',2),(${voteId},${noId},'final',1)`;
  });

  await gotoReady(page, route);
  const resultRows = page.locator('[data-slot="vote-result-option"]');
  await expect(page.getByText(/^3 votes$/i)).toBeVisible({ timeout: 35_000 });
  await expect(resultRows.filter({ hasText: 'Yes' })).toContainText('2');
  const winningRow = page.locator('[data-slot="vote-result-option"][data-winner="true"]');
  await expect(winningRow).toHaveCount(0);

  await sql`update public.vote set closing_end_time=now()+interval '8 seconds' where id=${voteId}`;
  const getClosure = async () => {
    const [closed] = await sql`
      select status,closed_reason,closed_at >= closing_end_time as at_or_after_deadline
      from public.vote where id=${voteId}`;
    return closed;
  };
  await expect.poll(getClosure, { timeout: 35_000 }).toEqual({
    status: 'closed',
    closed_reason: 'time_elapsed',
    at_or_after_deadline: true,
  });
  const outcome = page.getByText(
    'The motion was rejected. It needed 3 votes in favor and received 2.'
  );
  await expect(outcome).toBeVisible({ timeout: 35_000 });
  await expect(winningRow).toHaveCount(0);
  await gotoReady(page, route);
  await expect(outcome).toBeVisible({ timeout: 35_000 });
  await expect(winningRow).toHaveCount(0);
  await expect(page.locator('[data-action-id="agendas.toolbar.offline-tally.open"]')).toHaveCount(
    0
  );
  await gotoReady(page, '/home');
  await page.getByLabel('Decisions', { exact: true }).click();
  await page.getByRole('textbox', { name: 'Search decisions' }).fill(title);
  const terminalVote = page
    .getByRole('region', { name: 'All global votes and elections' })
    .locator(`[data-vote-id="${voteId}"]`);
  await expect(terminalVote.getByText(/^3 votes$/i)).toBeVisible({ timeout: 35_000 });
  await expect(terminalVote.getByText(/^(failed|rejected)$/i)).toBeVisible();
});

test('reports an accepted vote with reordered German choices in the agenda and terminal @nightly @mobile', async ({
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(240_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const sql = db();
  const voteId = governanceEntityId(e2eRun, 'reordered-vote');
  const acceptId = governanceEntityId(e2eRun, 'reordered-choice-accept');
  const rejectId = governanceEntityId(e2eRun, 'reordered-choice-reject');
  const abstainId = governanceEntityId(e2eRun, 'reordered-choice-abstain');
  const title = `${e2eRun.prefix} Assembly decision`;

  await prepareOfflineEvent(seed, 'vote');
  await sql.begin(async tx => {
    await tx`delete from public.election where id=${seed.electionId}`;
    await tx`insert into public.vote
      (id,agenda_item_id,title,status,purpose,majority_type,closing_type,ballot_visibility,
       visibility,offline_electorate_size,electorate_snapshotted_at,closed_at)
      values (${voteId},${seed.agendaItemId},${title},'closed',
              'closing','absolute','moderator','secret','public',3,now(),now())`;
    await tx`insert into public.vote_choice(id,vote_id,label,semantic_key,order_index)
      values (${rejectId},${voteId},'Nein','reject',0),
        (${abstainId},${voteId},'Enthaltung','abstain',1),(${acceptId},${voteId},'Ja','accept',2)`;
    await tx`insert into public.vote_offline_tally(vote_id,choice_id,phase,count)
      values (${voteId},${acceptId},'final',2),(${voteId},${rejectId},'final',1)`;
  });

  await gotoReady(page, `/event/${seed.eventId}/agenda/${seed.agendaItemId}`);
  const rows = page.locator('[data-slot="vote-result-option"]');
  await expect(rows).toHaveCount(3, { timeout: 35_000 });
  await expect(rows.filter({ hasText: 'No' })).toContainText('1 · 33%');
  await expect(rows.filter({ hasText: 'Yes' })).toContainText('2 · 67%');
  await expect(rows.filter({ hasText: 'Abstain' })).toContainText('0 · 0%');
  await expect(page.locator('[data-slot="vote-result-option"][data-winner="true"]')).toContainText(
    'Yes'
  );

  await gotoReady(page, '/home');
  await page.getByLabel('Decisions', { exact: true }).click();
  await page.getByRole('textbox', { name: 'Search decisions' }).fill(title);
  const terminalVote = page
    .getByRole('region', { name: 'All global votes and elections' })
    .locator(`[data-vote-id="${voteId}"]`);
  await expect(terminalVote.getByText(/^3 votes$/i)).toBeVisible({ timeout: 35_000 });
  await expect(terminalVote.getByText(/^passed$/i)).toBeVisible();
  await expect(terminalVote.getByText('Support', { exact: true }).locator('..')).toContainText(
    '2 · 67%'
  );
  await expect(terminalVote.getByText('Oppose', { exact: true }).locator('..')).toContainText(
    '1 · 33%'
  );
  await expect(terminalVote.getByText('Abstain', { exact: true }).locator('..')).toContainText(
    '0 · 0%'
  );
  const [liveSource] = await sql`
    select payload->'results'->'options' as options
    from public.studio_live_source
    where source_type = 'vote' and source_id = ${voteId}
  `;
  expect(liveSource?.options).toMatchObject([
    { id: rejectId, semantic_key: 'reject', final: 1 },
    { id: abstainId, semantic_key: 'abstain', final: 0 },
    { id: acceptId, semantic_key: 'accept', final: 2 },
  ]);

  await sql`update public.user_preference set language='de' where user_id=${seed.userId}`;
  await gotoReady(page, '/home');
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  await page.getByLabel('Entscheidungen', { exact: true }).click();
  const germanWidget = page.getByRole('region', { name: 'Alle globalen Abstimmungen und Wahlen' });
  await page.getByRole('textbox', { name: /Entscheidungen suchen/ }).fill(title);
  const germanVote = germanWidget.locator(`[data-vote-id="${voteId}"]`);
  await expect(germanVote.getByText('Dafür', { exact: true }).locator('..')).toContainText(
    '2 · 67%'
  );
  await expect(germanVote.getByText('Dagegen', { exact: true }).locator('..')).toContainText(
    '1 · 33%'
  );
  await expect(germanVote.getByText('Enthaltung', { exact: true }).locator('..')).toContainText(
    '0 · 0%'
  );
});

test('matches majority boundaries and abstentions in the agenda and terminal @nightly @mobile', async ({
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(300_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const sql = db();
  const cases = [
    { key: 'half', rule: 'absolute', snapshot: null, counts: [3, 0, 3], winner: null, required: 4 },
    { key: 'above-half', rule: 'absolute', snapshot: 6, counts: [4, 0, 2], winner: 'Yes' },
    {
      key: 'exact-two-thirds',
      rule: 'two_thirds_absolute',
      snapshot: 6,
      counts: [4, 0, 2],
      winner: 'Yes',
    },
    {
      key: 'below-two-thirds',
      rule: 'two_thirds_absolute',
      snapshot: 6,
      counts: [3, 0, 3],
      winner: null,
      required: 4,
    },
    { key: 'relative', rule: 'relative', snapshot: 6, counts: [2, 1, 3], winner: 'Yes' },
    { key: 'opposed', rule: 'relative', snapshot: 6, counts: [1, 3, 2], winner: 'No' },
  ].map(item => ({
    ...item,
    agendaId: governanceEntityId(e2eRun, `${item.key}-majority-agenda`),
    voteId: governanceEntityId(e2eRun, `${item.key}-majority-vote`),
    title: `${e2eRun.prefix} Majority ${item.key}`,
  }));

  await prepareOfflineEvent(seed, 'vote');
  await sql.begin(async tx => {
    await tx`insert into public.event_offline_participant
      (event_id,source_type,first_name,last_name,attendance_status,participation_channel)
      select ${seed.eventId}::uuid,'event_extra','Offline',participant::text,'confirmed','offline'
      from generate_series(4, 6) participant`;
    for (const [index, item] of cases.entries()) {
      await tx`insert into public.agenda_item
        (id,event_id,creator_id,title,type,status,voting_phase,order_index,created_at,updated_at)
        values (${item.agendaId},${seed.eventId},${seed.userId},${item.title},'vote','completed','closed',
          ${index + 10},now(),now())`;
      await tx`insert into public.vote
        (id,agenda_item_id,title,status,purpose,majority_type,closing_type,ballot_visibility,
         visibility,offline_electorate_size,electorate_snapshotted_at,closed_at)
        values (${item.voteId},${item.agendaId},${item.title},'closed','closing',${item.rule},
          'moderator','secret','public',${item.snapshot ?? 0},
          case when ${item.snapshot}::int is null then null else now() end,now())`;
      for (const [choiceIndex, { label, semantic }] of [
        { label: 'Yes', semantic: 'accept' },
        { label: 'No', semantic: 'reject' },
        { label: 'Abstain', semantic: 'abstain' },
      ].entries()) {
        const choiceId = governanceEntityId(e2eRun, `${item.key}-majority-${semantic}`);
        await tx`insert into public.vote_choice(id,vote_id,label,semantic_key,order_index)
          values (${choiceId},${item.voteId},${label},${semantic},${choiceIndex})`;
        await tx`insert into public.vote_offline_tally(vote_id,choice_id,phase,count)
          values (${item.voteId},${choiceId},'final',${item.counts[choiceIndex]})`;
      }
    }
  });

  for (const item of cases) {
    const [stored] = await sql`
      select array_agg(tally.count order by choice.order_index) as counts
      from public.vote_offline_tally tally join public.vote_choice choice on choice.id=tally.choice_id
      where tally.vote_id=${item.voteId} and tally.phase='final'`;
    expect(stored?.counts).toEqual(item.counts);
    const [studio] = await sql`
      select (payload #>> '{results,eligible}')::int as eligible
      from public.studio_live_source where source_type='vote' and source_id=${item.voteId}`;
    expect(studio?.eligible, item.title).toBe(6);
    await gotoReady(page, `/event/${seed.eventId}/agenda/${item.agendaId}`);
    const rows = page.locator('[data-slot="vote-result-option"]');
    await expect(rows).toHaveCount(3, { timeout: 35_000 });
    await expect(rows).toContainText(item.counts.map(count => `${count} ·`));
    const winner = page.locator('[data-slot="vote-result-option"][data-winner="true"]');
    if (item.winner) {
      await expect(winner).toContainText(item.winner);
      const result = item.winner === 'Yes' ? 'accepted' : 'rejected';
      await expect(page.getByText(`The motion was ${result}.`, { exact: true })).toBeVisible();
    } else {
      await expect(winner).toHaveCount(0);
      await expect(
        page.getByText(
          `The motion was rejected. It needed ${item.required} votes in favor and received ${item.counts[0]}.`,
          { exact: true }
        )
      ).toBeVisible();
    }
  }

  await gotoReady(page, '/home');
  await page.getByLabel('Decisions', { exact: true }).click();
  const search = page.getByRole('textbox', { name: 'Search decisions' });
  const widget = page.getByRole('region', { name: 'All global votes and elections' });
  for (const item of cases) {
    await search.fill(item.title);
    const terminalVote = widget.locator(`[data-vote-id="${item.voteId}"]`);
    await expect(terminalVote.getByText(/^6 votes$/i)).toBeVisible({ timeout: 35_000 });
    await expect(
      terminalVote.getByText(item.winner === 'Yes' ? /^passed$/i : /^(failed|rejected)$/i)
    ).toBeVisible();
  }

  await sql`update public.user_preference set language='de' where user_id=${seed.userId}`;
  await gotoReady(page, `/event/${seed.eventId}/agenda/${cases[0].agendaId}`);
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  const germanOutcome = page.getByText(
    'Der Antrag wurde abgelehnt. Er brauchte 4 Ja-Stimmen und erhielt 3.'
  );
  await expect(germanOutcome).toBeVisible({ timeout: 35_000 });
  if (isMobile) {
    expect(
      await germanOutcome.evaluate(element => {
        const { left, right } = element.getBoundingClientRect();
        return left >= 0 && right <= window.innerWidth;
      })
    ).toBe(true);
  }
});
