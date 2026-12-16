import { db } from './fixtures/db';
import { governanceEntityId } from './fixtures/domains/governance';
import { waitForAppReady } from './fixtures/readiness';
import { expect, test } from './fixtures/test';

test('appends a choice after retained choices when editing a vote @pr @mobile', async ({
  e2eRun,
  page,
  seed,
}) => {
  const sql = db();
  const agendaItemId = governanceEntityId(e2eRun, 'edit-vote-agenda');
  const voteId = governanceEntityId(e2eRun, 'edit-vote');
  const firstChoiceId = governanceEntityId(e2eRun, 'edit-vote-first-choice');
  const secondChoiceId = governanceEntityId(e2eRun, 'edit-vote-second-choice');
  const thirdChoiceId = governanceEntityId(e2eRun, 'edit-vote-third-choice');
  const title = `${e2eRun.prefix} Editable vote`;
  await sql`
    insert into public.agenda_item (
      id, event_id, creator_id, title, type, status, order_index, created_at, updated_at
    ) values (
      ${agendaItemId}::uuid, ${seed.eventId}::uuid, ${seed.userId}::uuid, ${title},
      'vote', 'pending', 3, now(), now()
    );
    insert into public.vote (
      id, agenda_item_id, title, status, purpose, majority_type, closing_type,
      ballot_visibility, visibility, created_at, updated_at
    ) values (
      ${voteId}::uuid, ${agendaItemId}::uuid, ${title}, 'pending', 'closing', 'relative',
      'moderator', 'named', 'public', now(), now()
    );
    insert into public.vote_choice (id, vote_id, label, order_index, created_at)
    values (${firstChoiceId}::uuid, ${voteId}::uuid, 'First option', 0, now()),
           (${secondChoiceId}::uuid, ${voteId}::uuid, 'Second option', 1, now()),
           (${thirdChoiceId}::uuid, ${voteId}::uuid, 'Third option', 2, now());
  `;

  await page.goto(`/event/${seed.eventId}/agenda/${agendaItemId}`);
  await waitForAppReady(page);
  const edit = page.locator('[data-action-id="agendas.toolbar.item.edit"]');
  const dialog = page.getByRole('dialog', { name: 'Vote Settings' });
  await edit.click();
  await dialog.getByRole('combobox', { name: 'Majority type' }).press('Space');
  await page.getByRole('option', { name: 'Two-thirds' }).click();
  const closingType = dialog.getByRole('radiogroup', { name: 'Closing type' });
  await closingType.getByRole('radio', { name: 'Time-based auto-close' }).click();
  await dialog.getByRole('spinbutton', { name: 'Duration (minutes)' }).fill('6');
  await dialog.getByRole('button', { name: 'Remove choice First option' }).press('Space');
  await dialog.getByPlaceholder('New choice…').fill('Appended option');
  await dialog.getByRole('button', { name: 'Add choice' }).click();
  await expect(dialog.getByText('Appended option', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toBeHidden();

  await expect
    .poll(async () => {
      const [row] = await sql`
      select majority_type, closing_type, closing_duration_seconds
      from public.vote where id = ${voteId}::uuid
    `;
      return row;
    })
    .toEqual({
      majority_type: 'two_thirds_absolute',
      closing_type: 'time',
      closing_duration_seconds: 360,
    });
  await expect
    .poll(async () => {
      return await sql`
      select label, order_index from public.vote_choice
      where vote_id = ${voteId}::uuid order by order_index, label
    `;
    })
    .toEqual([
      { label: 'Second option', order_index: 1 },
      { label: 'Third option', order_index: 2 },
      { label: 'Appended option', order_index: 3 },
    ]);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  await edit.click();
  await expect(dialog.locator('[data-action-id="agendas.edit-vote.choice.remove"]')).toHaveCount(3);
  const choices = dialog.getByRole('button', { name: /^Remove choice / });
  await expect
    .poll(() =>
      choices.evaluateAll(buttons => buttons.map(button => button.getAttribute('aria-label')))
    )
    .toEqual([
      'Remove choice Second option',
      'Remove choice Third option',
      'Remove choice Appended option',
    ]);
});

test('labels election settings and discards changes on cancel @pr @mobile', async ({
  page,
  seed,
}) => {
  await page.goto(`/event/${seed.eventId}/agenda/${seed.agendaItemId}`);
  await waitForAppReady(page);
  const edit = page.locator('[data-action-id="agendas.toolbar.item.edit"]');
  const dialog = page.getByRole('dialog', { name: 'Election Settings' });
  await edit.click();
  const maxVotes = dialog.getByRole('spinbutton', { name: 'Max selections per voter' });
  const originalMaxVotes = await maxVotes.inputValue();
  await maxVotes.fill(String(Number(originalMaxVotes) + 1));
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
  await edit.click();
  await expect(maxVotes).toHaveValue(originalMaxVotes);
});

test('preserves the timed election duration when editing only its title @pr @mobile', async ({
  e2eRun,
  page,
  seed,
}) => {
  const sql = db();
  const title = `${e2eRun.prefix} Retitled election`;
  await sql`
    update public.election
    set closing_type = 'time', closing_duration_seconds = 347, updated_at = '2020-01-01'
    where id = ${seed.electionId}::uuid;
  `;

  await page.goto(`/event/${seed.eventId}/agenda/${seed.agendaItemId}`);
  await waitForAppReady(page);
  await page.locator('[data-action-id="agendas.toolbar.item.edit"]').click();
  const dialog = page.getByRole('dialog', { name: 'Election Settings' });
  await expect(dialog.getByRole('spinbutton', { name: 'Duration (minutes)' })).toHaveValue('6');
  await dialog.locator('#agenda-title').fill(title);
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toBeHidden();

  await expect
    .poll(async () => {
      const [row] = await sql`
      select agenda_item.title, election.closing_duration_seconds, election.updated_at > '2020-01-01' as updated
      from public.agenda_item join public.election on election.agenda_item_id = agenda_item.id
      where agenda_item.id = ${seed.agendaItemId}::uuid and election.id = ${seed.electionId}::uuid
    `;
      return row;
    })
    .toEqual({ title, closing_duration_seconds: 347, updated: true });

  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
});
