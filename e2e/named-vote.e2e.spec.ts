import type { Page } from '@playwright/test';

import { expect, test } from './fixtures/test';
import { db } from './fixtures/db';
import { removeActorAuthState } from './fixtures/auth';
import { waitForAppReady } from './fixtures/readiness';
import {
  E2E_VOTING_PIN,
  authenticateGovernanceActor,
  fixtureVotingPasswordHash,
  governanceActors,
  governanceEntityId,
} from './fixtures/domains/governance';

async function castChoice(page: Page, label: string) {
  await page.locator('[data-action-id="agendas.toolbar.ballot.cast"]').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button').filter({ hasText: label }).click();
  await dialog.getByRole('button', { name: /Confirm|Bestätigen/i }).click();
  const pinInputs = dialog.locator('input[inputmode="numeric"]');
  await expect(pinInputs).toHaveCount(4);
  const resolvedPinInputs = await pinInputs.all();
  for (const [digit, input] of [...E2E_VOTING_PIN].map(
    (digit, index) => [digit, resolvedPinInputs[index]] as const
  )) {
    await input.fill(digit);
  }
  const submission = page.locator('[data-slot="vote-submission-overlay"]');
  await expect(submission.getByText('Vote submitted', { exact: true })).toBeVisible({
    timeout: 60_000,
  });
  await expect(submission).toBeHidden();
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
  const agendaItemId = governanceEntityId(e2eRun, 'named-vote-agenda');
  const voteId = governanceEntityId(e2eRun, 'named-vote');
  const acceptChoiceId = governanceEntityId(e2eRun, 'named-vote-accept');
  const rejectChoiceId = governanceEntityId(e2eRun, 'named-vote-reject');
  const participantId = governanceEntityId(e2eRun, 'named-vote-participant-b');
  const participantRoleId = governanceEntityId(e2eRun, 'named-vote-participant-role-b');
  const passwordId = governanceEntityId(e2eRun, 'named-vote-password-b');

  await sql`
    update public.event
    set status = 'active', attendance_mode = 'online', updated_at = now()
    where id = ${seed.eventId}::uuid;
    insert into public.agenda_item (
      id, event_id, creator_id, title, description, type, status,
      order_index, voting_phase, created_at, updated_at
    ) values (
      ${agendaItemId}::uuid, ${seed.eventId}::uuid, ${seed.userId}::uuid,
      ${`${e2eRun.prefix} Named vote`}, to_jsonb('Two-actor named vote'::text), 'vote',
      'in-progress', 2, 'internal', now(), now()
    );
    insert into public.vote (
      id, agenda_item_id, title, description, status, purpose,
      majority_type, closing_type, ballot_visibility, visibility,
      created_at, updated_at
    ) values (
      ${voteId}::uuid, ${agendaItemId}::uuid, ${`${e2eRun.prefix} Named vote`},
      to_jsonb('Two-actor named vote'::text), 'pending', 'closing', 'relative', 'moderator',
      'named', 'public', now(), now()
    );
    insert into public.vote_choice (id, vote_id, label, semantic_key, order_index, created_at)
    values
      (${acceptChoiceId}::uuid, ${voteId}::uuid, 'Accept', 'accept', 0, now()),
      (${rejectChoiceId}::uuid, ${voteId}::uuid, 'Reject', 'reject', 1, now());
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
    update public.voting_password
    set password_hash = ${fixtureVotingPasswordHash(E2E_VOTING_PIN)}, updated_at = now()
    where user_id = ${seed.userId}::uuid;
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
    const agendaPath = `/event/${seed.eventId}/agenda/${agendaItemId}`;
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
