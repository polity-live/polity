import { pbkdf2Sync } from 'node:crypto';
import type { Locator, Route } from '@playwright/test';
import { expect, test } from './fixtures/test';
import { waitForAppReady } from './fixtures/readiness';
import { db } from './fixtures/db';
import { authenticateActor, removeActorAuthState } from './fixtures/auth';

test.beforeEach(async ({ isMobile, page }) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
});

async function openSuggestionCard(trigger: Locator, action: Locator) {
  await expect(async () => {
    if (await action.isVisible()) return;
    if ((await trigger.getAttribute('aria-expanded', { timeout: 1_000 })) !== 'true') {
      await trigger.click({ timeout: 1_000 });
    }
    await expect(action).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
}

async function moveToEndOfText(editor: Locator, text: string) {
  const leaf = editor.locator('[data-slate-string]').filter({ hasText: text });
  await leaf.click();
  await leaf.evaluate(element => {
    const textNode = element.firstChild!;
    element.ownerDocument.getSelection()!.collapse(textNode, textNode.textContent!.length);
  });
  await expect
    .poll(() =>
      editor.evaluate(element => {
        const selection = element.ownerDocument.getSelection();
        return [selection?.focusNode?.textContent, selection?.focusOffset];
      })
    )
    .toEqual([text, text.length]);
}

async function pasteSuggestion(editor: Locator, text: string, after?: string) {
  await editor.page().context().grantPermissions(['clipboard-write']);
  await editor.evaluate(
    (element, value) => element.ownerDocument.defaultView!.navigator.clipboard.writeText(value),
    text
  );
  if (after) await moveToEndOfText(editor, after);
  await editor.page().keyboard.press('ControlOrMeta+v');
}

function rejectProtocolWrite(route: Route, marker: string) {
  return route.request().postData()?.includes(marker)
    ? route.fulfill({
        status: 503,
        contentType: 'text/plain',
        body: 'Protocol storage unavailable',
      })
    : route.fallback();
}

async function selectEndOfText(text: Locator, length = 0) {
  await text.evaluate((element, selectionLength) => {
    const editable = element.closest<HTMLElement>('[contenteditable="true"]');
    if (!editable) throw new Error('The editor block is not editable.');
    editable.focus();
    const walker = element.ownerDocument.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    let lastText = walker.nextNode();
    if (!lastText) throw new Error('The editor block has no text.');
    for (let next = walker.nextNode(); next; next = walker.nextNode()) {
      lastText = next;
    }
    const end = lastText.textContent?.length ?? 0;
    element.ownerDocument
      .getSelection()
      ?.setBaseAndExtent(lastText, end - selectionLength, lastText, end);
  }, length);
}

test('lets the event creator review a saved agenda note in the minutes @pr', async ({
  page,
  seed,
}) => {
  test.setTimeout(180_000);
  const note = 'Record the decision for the next meeting.';
  const formatted = ' Confirmed.';
  await page.goto(`/event/${seed.eventId}/agenda/${seed.agendaItemId}`);
  await waitForAppReady(page);
  await page.getByRole('textbox', { name: 'Minutes note' }).fill(note);
  await page.locator('[data-action-id="events.protocol.note.save"]').click();
  await expect(page.getByText('Note saved.', { exact: true })).toBeVisible();

  await page.getByRole('link', { name: 'Open meeting minutes' }).click();
  await expect(page).toHaveURL(new RegExp(`/event/${seed.eventId}/protocol$`));
  const editor = page.getByRole('textbox', { name: 'Minutes note' });
  const image = page.getByRole('button', { name: 'Image', exact: true });
  const toolbar = page.getByRole('toolbar').filter({ has: image });
  await expect(editor).toContainText(note);
  const share = page.locator('[data-action-id="events.protocol.editor.open-share"]');
  await share.focus();
  await expect(share).toBeFocused();
  await share.press('Enter');
  await expect(page.getByRole('menuitem', { name: 'Copy link' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(share).toBeFocused();
  await editor.getByText(note, { exact: true }).click();
  await page.keyboard.press('End');
  await toolbar.getByRole('button', { name: 'Turn into' }).click();
  await page.getByRole('menuitemradio', { name: 'Heading 2' }).click();
  const plainHeading = editor.getByRole('heading', { name: note, level: 2 });
  await selectEndOfText(plainHeading);
  await page.keyboard.type(formatted);
  const heading = editor.getByRole('heading', { name: note + formatted, level: 2 });
  await selectEndOfText(heading, formatted.trim().length);
  const selectionToolbar = page
    .locator(
      '[data-action-id="shared.floating-toolbar-buttons-view.activate.plate-js-toolbar-ask-ai"]'
    )
    .locator('xpath=ancestor::*[@role="toolbar"][1]');
  await expect(selectionToolbar).toBeVisible();
  await expect
    .poll(() =>
      selectionToolbar.evaluate(toolbar => {
        const { left, right } = toolbar.getBoundingClientRect();
        return left >= -1 && right <= toolbar.ownerDocument.documentElement.clientWidth + 1;
      })
    )
    .toBe(true);
  await selectionToolbar.getByRole('button', { name: 'Bold', exact: true }).click();
  await expect(heading.locator('strong, b')).toHaveText(formatted.trim());
  await expect(image).toBeVisible();
  const imageUrl = new URL('/e2e-minutes-image.png', page.url()).href;
  await page.route(imageUrl, route =>
    route.fulfill({
      contentType: 'image/png',
      body: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR42mMAAQAABQABoZWaCgAAAABJRU5ErkJggg==',
        'base64'
      ),
    })
  );
  await selectEndOfText(heading);
  await editor.press('Enter');
  await toolbar.getByRole('button', { name: 'Image: More' }).click();
  await page.getByRole('menuitem', { name: 'Insert via URL' }).click();
  const imageDialog = page.getByRole('alertdialog', { name: 'Insert Image' });
  await imageDialog.locator('input[type="url"]').fill(imageUrl);
  await imageDialog.locator('input[type="url"]').press('Enter');
  await expect(editor.locator(`img[src="${imageUrl}"]`)).toBeVisible();
  await expect
    .poll(async () => {
      const [row] =
        await db()`SELECT content FROM public.event_protocol_note WHERE agenda_item_id = ${seed.agendaItemId}`;
      return JSON.stringify(row?.content);
    })
    .toContain(imageUrl);
  await page.reload();
  await waitForAppReady(page);
  await expect(heading.locator('strong, b')).toHaveText(formatted.trim(), { timeout: 15_000 });
  await expect(editor.locator(`img[src="${imageUrl}"]`)).toBeVisible();

  await page.getByRole('button', { name: 'Save Version', exact: true }).click();
  const createVersion = page.getByRole('dialog', { name: 'Create Version' });
  await createVersion.getByLabel('Version Title').fill('Formatted minutes');
  await createVersion.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('button', { name: /^History/ }).click();
  await expect(
    page.getByRole('dialog', { name: 'Version History' }).getByText('Formatted minutes')
  ).toBeVisible();
  await page.keyboard.press('Escape');

  const formattedText = heading.locator('strong, b');
  await selectEndOfText(formattedText, formatted.trim().length);
  await toolbar.getByRole('button', { name: 'Comment', exact: true }).click();
  const reply = page.getByRole('textbox', { name: 'Reply...' });
  await reply.fill('The decision is confirmed.');
  await reply.press('Enter');
  await expect
    .poll(async () => {
      const [row] =
        await db()`SELECT content FROM public.event_protocol_entry WHERE event_id = ${seed.eventId} AND kind = 'comment'`;
      return JSON.stringify(row?.content);
    })
    .toContain('The decision is confirmed.');
});

test('votes on a proposed change and publishes the frozen minutes after the agenda changes @pr', async ({
  browser,
  e2eRun,
  page,
  seed,
}) => {
  const original = 'Original minutes text.';
  const amendment = ' Approved addition.';
  const amended = original + amendment;
  const newTitle = 'Title changed during the final vote';
  const pin = '2468';
  const salt = Buffer.alloc(16, 11);
  const hash = `${salt.toString('base64')}:${pbkdf2Sync(pin, salt, 100_000, 32, 'sha256').toString('base64')}`;
  const sql = db();
  const participant = e2eRun.actor('minutes-participant');
  const agendaPath = `/event/${seed.eventId}/agenda/${seed.agendaItemId}`;
  await authenticateActor(browser, participant);
  const participantContext = await browser.newContext({
    storageState: participant.storageStatePath,
  });
  try {
    const participantPage = await participantContext.newPage();
    const participantId = crypto.randomUUID();
    e2eRun.registerEntityId(participantId);
    await sql`INSERT INTO public.event_participant (id, event_id, user_id, status, visibility)
     VALUES (${participantId}, ${seed.eventId}, ${participant.id}, 'confirmed', 'public')`;
    await sql`UPDATE public.event SET attendance_mode = 'online' WHERE id = ${seed.eventId}`;
    await sql`UPDATE public.voting_password SET password_hash = ${hash} WHERE user_id = ${seed.userId}`;
    await page.goto(agendaPath);
    await waitForAppReady(page);
    await page.getByRole('textbox', { name: 'Minutes note' }).fill(original);
    await page.locator('[data-action-id="events.protocol.note.save"]').click();
    await expect(page.getByText('Note saved.', { exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'Open meeting minutes' }).click();

    await page.getByRole('button', { name: 'Open suggestions' }).click();
    await expect(
      page.getByRole('button', { name: 'Event Suggestions', exact: true })
    ).toBeVisible();
    await participantPage.goto(new URL(agendaPath, page.url()).href);
    await waitForAppReady(participantPage);
    const document = participantPage
      .getByTestId('agenda-protocol')
      .getByRole('textbox', { name: 'Minutes note' });
    await pasteSuggestion(document, amendment, original);
    await expect(document).toContainText(amended);
    await expect(page.getByRole('textbox', { name: 'Minutes note' })).not.toContainText(
      amendment.trim()
    );
    const confirm = participantPage
      .locator('[data-suggestion-confirm-actions]')
      .getByRole('button', { name: 'Confirm', exact: true });
    if (!(await confirm.isVisible()))
      await document.getByRole('button', { name: '1', exact: true }).click();
    await confirm.click();
    await expect
      .poll(async () => {
        const [entry] =
          await sql`SELECT content ? 'markup' AS marked FROM public.event_protocol_entry
      WHERE event_id = ${seed.eventId} AND kind = 'suggestion'`;
        return entry?.marked;
      })
      .toBe(true);
    await expect(page.getByRole('button', { name: 'All Suggestions' })).toBeVisible();
    const agendaSection = page.locator(
      `[data-action-id="events.protocol.section.open.agenda-item"][href="/event/${seed.eventId}/agenda/${seed.agendaItemId}"]`
    );
    await agendaSection.click();
    await expect(page).toHaveURL(new RegExp(`/event/${seed.eventId}/agenda/${seed.agendaItemId}$`));
    const topic = page.getByTestId('agenda-protocol');
    await expect(topic.getByRole('textbox', { name: 'Minutes note' })).toContainText(
      amendment.trim()
    );
    const start = page.getByRole('button', { name: 'Put proposal to a vote' });
    await openSuggestionCard(topic.locator('button[data-suggestion-ids]'), start);
    await start.click();
    await page.getByLabel('Voting PIN').fill(pin);
    await page.getByRole('button', { name: 'Yes', exact: true }).click();
    await expect(page.getByText('Your vote was recorded.')).toBeVisible();
    await page.getByRole('button', { name: 'Close vote' }).click();
    await expect(topic.locator('button[data-suggestion-ids]')).toHaveCount(0);
    await expect(topic).toContainText(amended);
    await expect(
      participantPage.getByTestId('agenda-protocol').locator('button[data-suggestion-ids]')
    ).toHaveCount(0);
    await expect(document).toContainText(amended);
    await topic.getByRole('link', { name: 'Open meeting minutes' }).click();

    await page.getByRole('button', { name: 'Submit version for final vote' }).click();
    await expect(page.getByRole('heading', { name: 'Final vote', exact: true })).toBeVisible();
    await expect(participantPage.getByTestId('agenda-protocol')).toContainText(
      'This version was submitted for a vote.'
    );
    await expect(participantPage.getByTestId('agenda-protocol')).toContainText(amended);
    await expect(document).toHaveCount(0);
    await sql`UPDATE public.agenda_item SET title = ${newTitle} WHERE id = ${seed.agendaItemId}`;
    await page.getByLabel('Voting PIN').fill(pin);
    await page.getByRole('button', { name: 'Yes', exact: true }).click();
    await expect(page.getByText('Your vote was recorded.')).toBeVisible();
    await expect(page.getByRole('link', { name: new RegExp(seed.agendaItemTitle) })).toBeVisible();
    await page.getByRole('button', { name: 'Close vote' }).click();
    await page.getByRole('button', { name: 'Publish minutes' }).click();
    await expect(participantPage.getByTestId('agenda-protocol')).toContainText('Published version');
    await expect(participantPage.getByTestId('agenda-protocol')).toContainText(amended);

    const published = page.locator('[data-event-protocol-print]');
    await expect(published).toContainText(amended);
    await expect(published).toContainText(seed.agendaItemTitle);
    await expect(published).not.toContainText(newTitle);
    await page.emulateMedia({ media: 'print' });
    await expect(published).toBeVisible();
    await expect(published).toContainText(seed.agendaItemTitle);
    expect((await page.pdf()).subarray(0, 4).toString()).toBe('%PDF');
    await page.emulateMedia({ media: 'screen' });

    await page.getByRole('button', { name: 'Open meeting minutes' }).click();
    await expect(page.getByRole('link', { name: new RegExp(newTitle) })).toBeVisible();
  } finally {
    await participantContext.close();
    await removeActorAuthState(participant);
  }
});

test('allows direct minutes editing in both views only with the explicit right @pr', async ({
  page,
  seed,
  e2eRun,
}) => {
  test.setTimeout(180_000);
  const original = 'Original minutes text.';
  const revised = original + ' Edited in the minutes.';
  const onAgenda = revised + ' Edited at the agenda item.';
  const rightId = crypto.randomUUID();
  e2eRun.registerEntityId(rightId);
  const sql = db();
  const editor = page.getByRole('textbox', { name: 'Minutes note' });
  const editText = page.getByRole('button', { name: 'Edit text', exact: true });
  const propose = page.getByRole('button', { name: 'Suggest changes', exact: true });
  const proposalMode = page.getByRole('button', { name: 'Event Suggestions', exact: true });

  await page.goto(`/event/${seed.eventId}/agenda/${seed.agendaItemId}`);
  await waitForAppReady(page);
  await expect(editor).toBeEnabled({ timeout: 35_000 });
  await editor.fill(original);
  await page.locator('[data-action-id="events.protocol.note.save"]').click();
  await expect(page.getByText('Note saved.', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Open meeting minutes' }).click();
  await page.getByRole('button', { name: 'Open suggestions' }).click();
  await expect(proposalMode).toBeVisible();
  await expect(editText).toHaveCount(0);

  await sql`INSERT INTO public.action_right (id, resource, action, role_id, event_id)
    VALUES (${rightId}, 'events', 'minutes', ${seed.eventRoleId}, ${seed.eventId})`;
  await expect(editText).toBeVisible({ timeout: 25_000 });
  await editText.focus();
  await expect(editText).toBeFocused();
  await editText.press('Enter');
  await selectEndOfText(editor.getByText(original, { exact: true }));
  await page.keyboard.insertText(' Edited in the minutes.');
  await expect(editor).toContainText(revised);
  await expect(propose).toBeEnabled({ timeout: 15_000 });
  await propose.click();
  await expect(proposalMode).toBeVisible();

  await page.getByRole('link', { name: new RegExp(seed.agendaItemTitle) }).click();
  await expect(editor).toContainText(revised, { timeout: 25_000 });
  await expect(proposalMode).toBeVisible();
  await editText.click();
  await selectEndOfText(editor.getByText(revised, { exact: true }));
  await page.keyboard.insertText(' Edited at the agenda item.');
  await expect(editor).toContainText(onAgenda);
  await expect(propose).toBeEnabled({ timeout: 15_000 });
  await propose.click();
  await page.getByRole('link', { name: 'Open meeting minutes' }).click();
  await expect(editor).toContainText(onAgenda, { timeout: 25_000 });
  await expect(proposalMode).toBeVisible();
  await sql`DELETE FROM public.action_right WHERE id = ${rightId}`;
  await expect(editText).toHaveCount(0, { timeout: 25_000 });
});

test('recovers private drafts and keeps two suggestions inline in the same paragraph @pr @mobile', async ({
  browser,
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(300_000);
  const sql = db();
  const pin = '2468';
  const salt = Buffer.alloc(16, 11);
  const hash = `${salt.toString('base64')}:${pbkdf2Sync(pin, salt, 100_000, 32, 'sha256').toString('base64')}`;
  await sql`UPDATE public.event SET attendance_mode = 'online' WHERE id = ${seed.eventId}`;
  await sql`UPDATE public.voting_password SET password_hash = ${hash} WHERE user_id = ${seed.userId}`;
  const original = 'Original paragraph.';
  const adjacentId = crypto.randomUUID();
  const adjacentTitle = 'Linked amendment topic';
  e2eRun.registerEntityId(adjacentId);
  await sql`INSERT INTO public.agenda_item (id, event_id, creator_id, type, status, title, order_index, amendment_id)
     VALUES (${adjacentId}, ${seed.eventId}, ${seed.userId}, 'vote', 'planned', ${adjacentTitle}, 2, ${seed.amendmentId})`;
  const firstText = ' First proposed addition.';
  const secondText = 'Second proposal. ';
  await page.goto(`/event/${seed.eventId}/agenda/${seed.agendaItemId}`);
  await waitForAppReady(page);
  await page.getByRole('textbox', { name: 'Minutes note' }).fill(original);
  await page.locator('[data-action-id="events.protocol.note.save"]').click();
  await expect(page.getByText('Note saved.', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Open meeting minutes' }).click();
  await page.getByRole('button', { name: 'Open suggestions' }).click();
  await expect(page.getByRole('button', { name: 'Event Suggestions', exact: true })).toBeVisible();
  await page.getByRole('link', { name: new RegExp(seed.agendaItemTitle) }).click();

  const editor = page.getByRole('textbox', { name: 'Minutes note' });
  const triggers = editor.locator('button[data-suggestion-ids]');
  const confirm = page
    .locator('[data-suggestion-confirm-actions]')
    .getByRole('button', { name: 'Confirm', exact: true });
  const blockAutosave = (route: Route) => rejectProtocolWrite(route, 'updatedAt');
  await page.route('**/*', blockAutosave);
  await editor.getByText(original, { exact: true }).click();
  await editor.press('Control+End');
  await expect
    .poll(() => editor.evaluate(element => element.ownerDocument.getSelection()?.focusOffset))
    .toBe(original.length);
  await pasteSuggestion(editor, firstText);
  await expect(editor).toContainText(original + firstText);
  const draftBufferKey = `polity:protocol:suggestions:${seed.userId}:${seed.eventId}`;
  await expect
    .poll(() => page.evaluate(key => sessionStorage.getItem(key) ?? '', draftBufferKey))
    .toContain(firstText.trim());
  await page.getByRole('link', { name: 'Open meeting minutes' }).click();
  await expect(editor).toContainText(firstText.trim(), { timeout: 30_000 });
  await page.reload();
  await waitForAppReady(page);
  await expect(editor).toContainText(firstText.trim(), { timeout: 30_000 });
  await page.unroute('**/*', blockAutosave);
  await page.getByRole('link', { name: new RegExp(seed.agendaItemTitle) }).click();
  await expect(editor).toContainText(firstText.trim(), { timeout: 30_000 });
  const retrySave = page.getByRole('button', { name: 'Retry' });

  // Open the editor in another tab context with only the account session.
  const draftRow = async () =>
    (
      await sql`SELECT native_id FROM public.event_protocol_suggestion_draft
    WHERE event_id = ${seed.eventId} AND markup IS NOT NULL`
    )[0]?.native_id as string | undefined;
  await expect(async () => {
    if (await draftRow()) return;
    if (await retrySave.isVisible()) await retrySave.click({ timeout: 1_000 });
    expect(await draftRow()).toBeTruthy();
  }).toPass({ timeout: 45_000 });
  const firstId = (await draftRow())!;
  const firstCard = editor.locator(`button[data-suggestion-ids~="${firstId}"]`);
  const secondContext = await browser.newContext({
    storageState: await page.context().storageState(),
  });
  try {
    const otherPage = await secondContext.newPage();
    await otherPage.goto(page.url());
    await waitForAppReady(otherPage);
    await expect(otherPage.getByRole('textbox', { name: 'Minutes note' })).toContainText(
      firstText.trim(),
      { timeout: 30_000 }
    );
  } finally {
    await secondContext.close();
  }

  await openSuggestionCard(firstCard, confirm);
  const actions = page.locator('[data-suggestion-confirm-actions]');
  await expect(actions.getByRole('button', { name: 'Cancel', exact: true })).toBeVisible();
  const actionOverflow = () =>
    actions.evaluate(element => element.scrollWidth - element.clientWidth);
  expect(await actionOverflow()).toBeLessThanOrEqual(1);
  const desktop = page.viewportSize()!;
  await page.setViewportSize({ width: 430, height: 840 });
  await openSuggestionCard(firstCard, confirm);
  expect(await actionOverflow()).toBeLessThanOrEqual(1);
  await page.setViewportSize(desktop);
  await openSuggestionCard(firstCard, confirm);
  const failConfirm = (route: Route) => rejectProtocolWrite(route, '"suggest"');
  await page.route('**/*', failConfirm);
  await confirm.click();
  await expect(
    page.getByText('The proposal could not be confirmed. Your draft is still available.')
  ).toBeVisible();
  await page.unroute('**/*', failConfirm);
  await confirm.click();
  const start = page.getByRole('button', { name: 'Put proposal to a vote' });
  await openSuggestionCard(firstCard, start);
  await start.click();
  await expect(page.getByRole('button', { name: 'Close vote' })).toBeVisible();
  if (isMobile) {
    const discussion = page.getByRole('dialog', { name: 'Open change requests' });
    const close = discussion.locator('[data-action-id="shared.block-discussion.dialog.close"]');
    await expect(close).toHaveAccessibleName('Close');
    await expect(close).toBeInViewport();
    await close.tap();
    await expect(discussion).toBeHidden();
  }

  const originalStart = editor.locator('[data-slate-string]').filter({ hasText: /^Original p/ });
  await originalStart.click({ position: { x: 1, y: 5 } });
  await expect
    .poll(() =>
      originalStart.evaluate(element => {
        const selection = element.ownerDocument.getSelection();
        return selection?.focusOffset === 0 && selection.focusNode === element.firstChild;
      })
    )
    .toBe(true);
  await pasteSuggestion(editor, secondText);
  await expect(editor).toContainText(secondText.trim());
  const newProposal = editor.locator(
    `button[data-suggestion-ids]:not([data-suggestion-ids="${firstId}"])`
  );
  await expect(async () => {
    await openSuggestionCard(newProposal, confirm);
    await confirm.click({ timeout: 1_500 });
  }).toPass({ timeout: 10_000 });
  const submitted = async () => sql`SELECT content->'thread'->>'nativeId' AS native_id
    FROM public.event_protocol_entry WHERE event_id = ${seed.eventId} AND state = 'pending' ORDER BY created_at`;
  await expect.poll(async () => (await submitted()).length).toBe(2);
  const secondId = (await submitted()).find(entry => entry.native_id !== firstId)
    ?.native_id as string;
  await page
    .getByTestId('agenda-protocol')
    .getByRole('button', { name: 'All Suggestions' })
    .click();
  await expect(page.getByRole('option', { name: /CR-1/ })).toBeVisible();
  await expect(page.getByRole('option', { name: /CR-2/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await page
    .getByTestId('agenda-protocol')
    .getByRole('link', { name: 'Open meeting minutes' })
    .click();
  await page.reload();
  await waitForAppReady(page);
  await expect(editor).toContainText(firstText.trim(), { timeout: 25_000 });
  const secondCard = editor.locator(`button[data-suggestion-ids~="${secondId}"]`);
  await expect(firstCard).toBeVisible();
  await expect(secondCard).toBeVisible();
  await expect(triggers).toHaveCount(1);
  const paragraphText = () =>
    editor
      .locator('[data-slate-node="element"]')
      .evaluateAll(blocks =>
        blocks.map(block =>
          Array.from(block.querySelectorAll('[data-slate-string]'), leaf => leaf.textContent).join(
            ''
          )
        )
      );
  await expect.poll(paragraphText).toContain(secondText + original + firstText);
  await page.getByRole('button', { name: 'All Suggestions' }).click();
  await page.getByRole('option', { name: /CR-2/ }).click();
  await expect(firstCard).toHaveCount(0);
  await expect(secondCard).toBeVisible();
  await page.getByRole('button', { name: 'CR-2' }).click();
  await page.getByRole('option', { name: 'All Suggestions' }).click();
  await openSuggestionCard(firstCard, page.getByRole('button', { name: 'Close vote' }));
  await page.getByLabel('Voting PIN').fill(pin);
  await page.getByRole('button', { name: 'Yes', exact: true }).click();
  await expect(page.getByText('Your vote was recorded.')).toBeVisible();
  await page.getByRole('button', { name: 'Close vote' }).click();
  await expect(firstCard).toHaveCount(0);
  await expect(secondCard).toBeVisible({ timeout: 25_000 });
  await expect.poll(paragraphText).toContain(secondText + original + firstText);
  await expect.poll(async () => (await submitted()).map(row => row.native_id)).toEqual([secondId]);
  await page.getByRole('link', { name: new RegExp(adjacentTitle) }).click();
  await expect(page).toHaveURL(new RegExp(`/event/${seed.eventId}/agenda/${adjacentId}$`));
  const adjacent = page.getByTestId('agenda-protocol');
  await expect(adjacent.getByRole('textbox', { name: 'Minutes note' })).toBeVisible({
    timeout: 25_000,
  });
  await expect(adjacent).not.toContainText(secondText.trim());
  await expect(adjacent.getByRole('button', { name: 'All Suggestions' })).toHaveCount(0);
  const linkedAmendment = page.locator(`a[href="/amendment/${seed.amendmentId}"]:visible`);
  await expect.poll(() => linkedAmendment.count()).toBeGreaterThan(0);
});
