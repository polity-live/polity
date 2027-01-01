import type { Locator, Page } from '@playwright/test';

import { expect, test, type E2ERunFixture } from './fixtures/test';
import { db } from './fixtures/db';
import { removeActorAuthState } from './fixtures/auth';
import { waitForAppReady } from './fixtures/readiness';
import type { SeedData } from './fixtures/seed';
import {
  E2E_VOTING_PIN,
  authenticateGovernanceActor,
  fixtureVotingPasswordHash,
  governanceActors,
  governanceEntityId,
  waitForVoteConfirmationAndClose,
} from './fixtures/domains/governance';

const castBallot = '[data-action-id="agendas.toolbar.ballot.cast"]';
const submissionOverlay = '[data-slot="vote-submission-overlay"]';

async function openBallotPin(page: Page, label: string) {
  await page.locator(castBallot).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button').filter({ hasText: label }).click();
  await dialog.getByRole('button', { name: /Confirm|Bestätigen/i }).click();
  await expect(dialog.locator('input[inputmode="numeric"]')).toHaveCount(4);
  return dialog;
}

async function enterBallotPin(dialog: Locator) {
  const pinInputs = dialog.locator('input[inputmode="numeric"]');
  const resolvedPinInputs = await pinInputs.all();
  for (const [digit, input] of [...E2E_VOTING_PIN].map(
    (digit, index) => [digit, resolvedPinInputs[index]] as const
  )) {
    await input.fill(digit);
  }
}

async function castChoice(page: Page, label: string) {
  const dialog = await openBallotPin(page, label);
  const [handoff] = await Promise.all([
    waitForVoteConfirmationAndClose(page),
    enterBallotPin(dialog),
  ]);
  await test.info().attach(`confirmed ballot handoff for ${label}`, {
    body: JSON.stringify(handoff),
    contentType: 'application/json',
  });
  expect(handoff.selectionReappeared).toBe(false);
}

async function prepareNamedBallot(e2eRun: E2ERunFixture, seed: SeedData) {
  const sql = db();
  const agendaItemId = governanceEntityId(e2eRun, 'named-vote-agenda');
  const voteId = governanceEntityId(e2eRun, 'named-vote');
  const ballotTitle = `${e2eRun.prefix} Named ballot`;
  const acceptChoiceId = governanceEntityId(e2eRun, 'named-vote-accept');
  const rejectChoiceId = governanceEntityId(e2eRun, 'named-vote-reject');

  await sql`
    update public.event
    set status = 'active', attendance_mode = 'online', updated_at = now()
    where id = ${seed.eventId}::uuid;
    insert into public.agenda_item (
      id, event_id, creator_id, title, description, type, status,
      order_index, voting_phase, created_at, updated_at
    ) values (
      ${agendaItemId}::uuid, ${seed.eventId}::uuid, ${seed.userId}::uuid,
      ${`${e2eRun.prefix} Named vote`}, to_jsonb('Named vote'::text), 'vote',
      'in-progress', 2, 'internal', now(), now()
    );
    insert into public.vote (
      id, agenda_item_id, title, description, status, purpose,
      majority_type, closing_type, ballot_visibility, visibility,
      created_at, updated_at
    ) values (
      ${voteId}::uuid, ${agendaItemId}::uuid, ${ballotTitle},
      to_jsonb('Named vote'::text), 'pending', 'closing', 'relative', 'moderator',
      'named', 'public', now(), now()
    );
    insert into public.vote_choice (id, vote_id, label, semantic_key, order_index, created_at)
    values
      (${acceptChoiceId}::uuid, ${voteId}::uuid, 'Accept', 'accept', 0, now()),
      (${rejectChoiceId}::uuid, ${voteId}::uuid, 'Reject', 'reject', 1, now());
    update public.voting_password
    set password_hash = ${fixtureVotingPasswordHash(E2E_VOTING_PIN)}, updated_at = now()
    where user_id = ${seed.userId}::uuid;
  `;

  return { ballotTitle, voteId, path: `/event/${seed.eventId}/agenda/${agendaItemId}` };
}

test('runs a named vote with two actors and closes the persisted result @pr', async ({
  browser,
  e2eRun,
  page,
  seed,
}) => {
  test.setTimeout(300_000);
  const sql = db();
  const actors = governanceActors(e2eRun);
  const voterB = await authenticateGovernanceActor(browser, actors, 'voter-b');
  const { voteId, path: agendaPath } = await prepareNamedBallot(e2eRun, seed);
  const participantId = governanceEntityId(e2eRun, 'named-vote-participant-b');
  const participantRoleId = governanceEntityId(e2eRun, 'named-vote-participant-role-b');
  const passwordId = governanceEntityId(e2eRun, 'named-vote-password-b');

  await sql`
    insert into public.event_participant (
      id, event_id, user_id, group_id, status, visibility, created_at
    ) values (
      ${participantId}::uuid, ${seed.eventId}::uuid, ${voterB.id}::uuid,
      ${seed.groupId}::uuid, 'confirmed', 'public', now()
    );
    insert into public.event_participant_role (
      id, event_participant_id, role_id, assigned_at, assigned_by_id, created_at
    ) values (
      ${participantRoleId}::uuid, ${participantId}::uuid, ${seed.eventRoleId}::uuid,
      now(), ${seed.userId}::uuid, now()
    );
    insert into public.voting_password (
      id, user_id, password_hash, last_verified_at, created_at, updated_at
    ) values (
      ${passwordId}::uuid, ${voterB.id}::uuid, ${fixtureVotingPasswordHash(E2E_VOTING_PIN)},
      now(), now(), now()
    ) on conflict (user_id) do update
    set password_hash = excluded.password_hash, updated_at = now();
  `;

  const voterBContext = await browser.newContext({ storageState: voterB.storageStatePath });
  const voterBPage = await voterBContext.newPage();
  const readVotePhase = async () => {
    const [row] = await sql`
      select vote.status, agenda_item.voting_phase
      from public.vote as vote
      join public.agenda_item as agenda_item on agenda_item.id = vote.agenda_item_id
      where vote.id = ${voteId}::uuid
    `;
    return row;
  };
  try {
    await Promise.all([page.goto(agendaPath), voterBPage.goto(agendaPath)]);
    await Promise.all([waitForAppReady(page), waitForAppReady(voterBPage)]);
    await page.locator('[data-action-id="agendas.toolbar.vote.start"]').click();
    await expect.poll(readVotePhase, { timeout: 60_000 }).toEqual({
      status: expect.stringMatching(/^(indicative|indication)$/),
      voting_phase: 'indicative',
    });

    await expect(page.locator('[data-action-id="agendas.toolbar.ballot.cast"]')).toBeEnabled();

    await Promise.all([castChoice(page, 'Accept'), castChoice(voterBPage, 'Reject')]);

    await expect
      .poll(
        async () => {
          const [row] = await sql`
            select count(*)::int as count,
                   count(voter_participation_id)::int as linked
            from public.indicative_choice_decision
            where vote_id = ${voteId}::uuid
          `;
          return row;
        },
        { timeout: 45_000 }
      )
      .toMatchObject({ count: 2, linked: 2 });

    await page.locator('[data-action-id="agendas.toolbar.vote.start-final"]').click();
    await expect.poll(readVotePhase, { timeout: 60_000 }).toEqual({
      status: 'final',
      voting_phase: 'final',
    });

    const closeFinal = '[data-action-id="agendas.toolbar.vote.close-final"]';
    await expect(page.locator(closeFinal)).toBeVisible({ timeout: 45_000 });
    await castChoice(page, 'Accept');
    await expect
      .poll(
        async () => {
          const rows = await sql`
            select count(*)::int as count
            from public.final_choice_decision
            where vote_id = ${voteId}::uuid
          `;
          return rows[0]?.count ?? 0;
        },
        { timeout: 45_000 }
      )
      .toBe(1);
    await expect(voterBPage.locator(closeFinal)).toBeVisible({ timeout: 45_000 });
    await castChoice(voterBPage, 'Reject');

    await expect
      .poll(
        async () => {
          const [voteRows, decisionRows] = await Promise.all([
            sql`select status from public.vote where id = ${voteId}::uuid`,
            sql`
              select count(*)::int as count
              from public.final_choice_decision
              where vote_id = ${voteId}::uuid
            `,
          ]);
          return { status: voteRows[0]?.status, decisions: decisionRows[0]?.count };
        },
        { timeout: 45_000 }
      )
      .toEqual({ status: 'closed', decisions: 2 });

    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(page);
    await expect(page.locator('[data-action-id="agendas.vote.named-results.open"]')).toBeVisible();
  } finally {
    await voterBContext.close();
    await removeActorAuthState(voterB);
  }
});

async function openIndicativeBallotPin(page: Page, e2eRun: E2ERunFixture, seed: SeedData) {
  const ballot = await prepareNamedBallot(e2eRun, seed);
  await page.goto(ballot.path);
  await waitForAppReady(page);
  await page.locator('[data-action-id="agendas.toolbar.vote.start"]').click();
  await expect(page.locator(castBallot)).toBeEnabled({ timeout: 45_000 });
  return { ...ballot, dialog: await openBallotPin(page, 'Accept') };
}

async function expectNoPersistedVote(voteId: string) {
  const sql = db();
  const [counts] = await sql`
    select
      (select count(*)::int from public.indicative_choice_decision where vote_id = ${voteId}::uuid)
        as indicative,
      (select count(*)::int from public.final_choice_decision where vote_id = ${voteId}::uuid)
        as final
  `;
  expect(counts).toEqual({ indicative: 0, final: 0 });
}

test('rejects a ballot when voting rights are revoked while the PIN dialog is open @pr @mobile', async ({
  e2eRun,
  page,
  seed,
}) => {
  const { dialog, voteId } = await openIndicativeBallotPin(page, e2eRun, seed);
  const sql = db();
  await sql`
    delete from public.action_right
    where event_id = ${seed.eventId}::uuid
      and role_id = ${seed.eventRoleId}::uuid
      and resource = 'events'
      and action = 'active_voting'
  `;
  await expect(page.locator(castBallot)).toHaveAttribute('aria-disabled', 'true', {
    timeout: 30_000,
  });

  await enterBallotPin(dialog);

  const submission = page.locator(submissionOverlay);
  await expect(
    submission.getByText('Voting eligibility not confirmed', { exact: true })
  ).toBeVisible({ timeout: 45_000 });
  await expect(submission.getByText('Vote submitted', { exact: true })).toHaveCount(0);
  await expectNoPersistedVote(voteId);
});

test('reports a ballot removed from the agenda while the PIN dialog is open @pr @mobile', async ({
  e2eRun,
  page,
  seed,
}) => {
  const { ballotTitle, dialog, voteId } = await openIndicativeBallotPin(page, e2eRun, seed);
  const ballotResult = page.getByText(ballotTitle, { exact: true });
  await expect(ballotResult).toHaveCount(1);
  const sql = db();
  await sql`
    update public.vote set agenda_item_id = ${seed.agendaItemId}::uuid, updated_at = now()
    where id = ${voteId}::uuid;
  `;
  await expect(ballotResult).toHaveCount(0, { timeout: 30_000 });

  await enterBallotPin(dialog);

  const submission = page.locator(submissionOverlay);
  await expect(submission.getByText('Verification interrupted', { exact: true })).toBeVisible({
    timeout: 45_000,
  });
  await expect(submission.getByText('The requested item could not be found.')).toBeVisible();
  await expect(submission.getByText('Vote submitted', { exact: true })).toHaveCount(0);
  await expectNoPersistedVote(voteId);
});
