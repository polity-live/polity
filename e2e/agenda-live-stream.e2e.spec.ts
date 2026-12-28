import type { Locator, Page } from '@playwright/test';
import { ensureE2EAuthUser } from './fixtures/auth';
import { db } from './fixtures/db';
import { seedEventParticipant } from './fixtures/domains/events';
import { governanceEntityId, seedAgendaSequence } from './fixtures/domains/governance';
import { gotoReady, openGroupActorPage, seedActiveMembership } from './fixtures/domains/groups';
import { expect, test } from './fixtures/test';

const action = (page: Page, name: string) =>
  page.locator(`[data-action-id="agendas.live-focus.${name}"]`);
const videoId = 'polityqa123';

async function stubVideoProvider(page: Page) {
  await page.route(`https://www.youtube.com/embed/${videoId}**`, route =>
    route.fulfill({ contentType: 'text/html', body: '<p>Local livestream fixture</p>' })
  );
}

async function expectLiveStream(page: Page) {
  const player = page.getByRole('dialog').locator('iframe[title="Event Live Stream"]');
  await expect(player).toHaveAttribute('src', new RegExp(`/embed/${videoId}\\?`));
  await expect(player.contentFrame().getByText('Local livestream fixture')).toBeVisible();
}

async function openLiveFocus(page: Page) {
  const launcher = page.locator('[data-action-id="event.show.open"]');
  await expect(launcher).toBeVisible({ timeout: 25_000 });
  await launcher.press('Enter');
  await page.locator('[data-action-id="agendas.event-agenda.live-focus.open"]').press('Enter');
  await expect(action(page, 'dialog.close')).toBeVisible();
}

async function expectPlayerSize(player: Locator, minimumWidth: number, minimumHeight: number) {
  const viewportWidth = await player.page().evaluate(() => window.innerWidth);
  // The dialog zooms in on open, so a visible player can still be below its final size.
  await expect(async () => {
    const size = await player.boundingBox();
    expect(size).not.toBeNull();
    expect(size!.width).toBeGreaterThanOrEqual(minimumWidth);
    expect(size!.height).toBeGreaterThanOrEqual(minimumHeight);
    expect(size!.x).toBeGreaterThanOrEqual(0);
    expect(size!.x + size!.width).toBeLessThanOrEqual(viewportWidth);
  }).toPass({ timeout: 5000 });
}

test('opens the stream in a new tab when embedded playback is unavailable @pr @mobile', async ({
  isMobile,
  page,
  seed,
}) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
  await page.context().route(`https://www.youtube.com/embed/${videoId}**`, route =>
    route.fulfill({
      contentType: 'text/html',
      body: '<p>Playback unavailable in this player</p>',
    })
  );
  await page
    .context()
    .route(watchUrl, route =>
      route.fulfill({ contentType: 'text/html', body: '<main>Provider watch page</main>' })
    );
  await db()`
    update public.event
    set status = 'active', current_agenda_item_id = ${seed.agendaItemId}::uuid, stream_url = ${watchUrl}
    where id = ${seed.eventId}::uuid;
    update public.agenda_item set status = 'active' where id = ${seed.agendaItemId}::uuid;
  `;

  await gotoReady(page, `/event/${seed.eventId}/agenda`);
  await openLiveFocus(page);
  const dialog = page.getByRole('dialog');
  const player = dialog.getByTitle('Event Live Stream', { exact: true });
  await expect(
    dialog
      .frameLocator('iframe[title="Event Live Stream"]')
      .getByText('Playback unavailable in this player')
  ).toBeVisible({ timeout: 25_000 });
  await expectPlayerSize(player, 200, 200);

  const link = dialog.getByRole('link', { name: 'Open stream in new tab' });
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute('href', watchUrl);
  const [watchPage] = await Promise.all([
    page.waitForEvent('popup'),
    isMobile ? link.tap() : link.press('Enter'),
  ]);
  try {
    await expect(watchPage).toHaveURL(watchUrl);
    await expect(watchPage.getByText('Provider watch page')).toBeVisible();
    await expect(dialog).toBeVisible();
  } finally {
    await watchPage.close();
  }
});

test('switches between a Twitch player and the direct stream link as available width changes @pr @mobile', async ({
  isMobile,
  page,
  seed,
}) => {
  await page.setViewportSize({ width: isMobile ? 320 : 1366, height: 800 });
  const streamUrl = 'https://www.twitch.tv/polity_qa_demo';
  await page
    .context()
    .route('https://player.twitch.tv/**', route =>
      route.fulfill({ contentType: 'text/html', body: '<p>Twitch stream fixture</p>' })
    );
  await db()`
    update public.event
    set status = 'active', current_agenda_item_id = ${seed.agendaItemId}::uuid, stream_url = ${streamUrl}
    where id = ${seed.eventId}::uuid;
    update public.agenda_item set status = 'active' where id = ${seed.agendaItemId}::uuid;
  `;

  await gotoReady(page, `/event/${seed.eventId}/agenda`);
  await openLiveFocus(page);
  const dialog = page.getByRole('dialog');
  const player = dialog.getByTitle('Event Live Stream', { exact: true });
  const watchLink = dialog.getByRole('link', { name: 'Open stream in new tab' });
  const expectLink = async () => {
    await expect(watchLink).toBeVisible();
    await expect(watchLink).toHaveAttribute('href', streamUrl);
  };
  const expectEmbed = async () => {
    await expect(player).toHaveAttribute('src', /parent=localhost/);
    await expect(player.contentFrame().getByText('Twitch stream fixture')).toBeVisible();
    await expectPlayerSize(player, 400, 300);
    await expectLink();
  };
  const expectFallback = async () => {
    await expectLink();
    await expect(player).toHaveCount(0);
    await expect(
      dialog.getByText('This view is too narrow for the embedded player.')
    ).toBeVisible();
    const agendaTitle = dialog.getByRole('heading', { name: seed.agendaItemTitle, exact: true });
    await expect(agendaTitle).toBeVisible();
    const titleSize = await agendaTitle.boundingBox();
    expect(titleSize).not.toBeNull();
    expect(titleSize!.x + titleSize!.width).toBeLessThanOrEqual(
      await page.evaluate(() => window.innerWidth)
    );
    await expect
      .poll(() => agendaTitle.evaluate(title => title.scrollWidth - title.clientWidth))
      .toBe(0);
  };

  if (!isMobile) {
    await expectEmbed();
    await page.setViewportSize({ width: 320, height: 800 });
  }
  await expectFallback();
  await page.setViewportSize({ width: 1366, height: 800 });
  await expectEmbed();
});

test('embeds a stream, shares the live speaker queue and advances both participants @nightly @mobile', async ({
  browser,
  page,
  e2eRun,
  isMobile,
  seed,
}) => {
  test.setTimeout(270_000);
  page.setDefaultTimeout(15_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  await stubVideoProvider(page);
  const sql = db();
  const speaker = e2eRun.actor('live-focus-speaker');
  await ensureE2EAuthUser(speaker);
  await seedActiveMembership(e2eRun.prefix, seed.groupId, speaker.id);
  const [discussion, following] = await seedAgendaSequence(sql, e2eRun, seed, [
    'QA live discussion',
    'QA following discussion',
  ]);
  const participantId = await seedEventParticipant(
    e2eRun.prefix,
    seed.eventId,
    seed.groupId,
    speaker.id
  );
  const roleId = governanceEntityId(e2eRun, 'live-focus-speaker-role');
  const assignmentId = governanceEntityId(e2eRun, 'live-focus-speaker-assignment');
  const speakRightId = governanceEntityId(e2eRun, 'live-focus-speaker-right');
  const manageRightId = governanceEntityId(e2eRun, 'live-focus-organizer-right');
  e2eRun.registerEntityId(participantId);
  await sql`
    update public.event set status='active', gender_quota_enabled=false,
      stream_url=${`https://www.youtube.com/watch?v=${videoId}`} where id=${seed.eventId}::uuid;
    update public.agenda_item set status='completed', completed_at=now() where id=${seed.agendaItemId}::uuid;
    insert into public.role (id, name, scope, event_id, created_at)
    values (${roleId}::uuid, 'QA Live Focus Speaker', 'event', ${seed.eventId}::uuid, now());
    insert into public.action_right (id, resource, action, role_id, event_id, created_at)
    values (${speakRightId}::uuid, 'events', 'speak', ${roleId}::uuid, ${seed.eventId}::uuid, now()),
      (${manageRightId}::uuid, 'events', 'manage_speakers', ${seed.eventRoleId}::uuid, ${seed.eventId}::uuid, now());
    insert into public.event_participant_role (id, event_participant_id, role_id, created_at)
    values (${assignmentId}::uuid, ${participantId}::uuid, ${roleId}::uuid, now());
  `;

  const agenda = `/event/${seed.eventId}/agenda`;
  const entry = async () => {
    const [row] = await sql`select completed, end_time is not null as ended
      from public.speaker_list where agenda_item_id=${discussion!.id}::uuid and user_id=${speaker.id}::uuid`;
    return row ?? null;
  };
  const current = async () => {
    const [row] =
      await sql`select current_agenda_item_id as current from public.event where id=${seed.eventId}::uuid`;
    return row?.current ?? null;
  };
  await gotoReady(page, `${agenda}/${discussion!.id}`);
  const start = page.locator('[data-action-id="agendas.toolbar.item.start"]');
  await expect(start).toBeEnabled({ timeout: 25_000 });
  if (isMobile) await start.tap();
  else await start.click();
  await expect.poll(current, { timeout: 25_000 }).toBe(discussion!.id);
  await gotoReady(page, agenda);
  await openLiveFocus(page);
  const peer = await openGroupActorPage(browser, speaker);
  try {
    await stubVideoProvider(peer.page);
    peer.page.setDefaultTimeout(15_000);
    const viewport = page.viewportSize();
    if (viewport) await peer.page.setViewportSize(viewport);
    const [entitlement] = await sql`select ep.status, ar.action
      from public.event_participant ep
      join public.event_participant_role assignment on assignment.event_participant_id=ep.id
      join public.action_right ar on ar.role_id=assignment.role_id and ar.event_id=ep.event_id
      where ep.id=${participantId}::uuid and ar.action='speak' and ar.resource='events'`;
    expect(entitlement).toEqual({ status: 'confirmed', action: 'speak' });
    await gotoReady(peer.page, `${agenda}/${discussion!.id}`);
    await peer.page.getByRole('tab', { name: 'Speaker list', exact: true }).click();
    await expect(
      peer.page.locator('[data-action-id="agendas.speakers.membership.join"]')
    ).toBeVisible({ timeout: 25_000 });
    await gotoReady(peer.page, `/event/${seed.eventId}/stream`);
    await expect(peer.page).toHaveURL(new RegExp(`${agenda}/?$`));
    await openLiveFocus(peer.page);
    await expectLiveStream(page);
    await expectLiveStream(peer.page);
    const queueTitle = page.getByRole('heading', { name: /^Speaker list \(/ });
    await expect(queueTitle).toHaveText('Speaker list (0)');
    if (!isMobile) {
      await action(page, 'speakers.collapse').press('Enter');
      await expect(queueTitle).toBeHidden();
      const expand = action(page, 'speakers.expand').filter({ visible: true });
      await expect(expand).toHaveCount(2);
      await expand.and(page.locator('[data-slot="button"]')).press('Enter');
      await expect(queueTitle).toBeVisible();
      await action(page, 'speakers.collapse').click();
      await expand.and(page.locator('button:not([data-slot])')).click();
      await expect(queueTitle).toBeVisible();
    } else {
      await expect(action(page, 'speakers.collapse')).toBeHidden();
      await expect(queueTitle).toBeVisible();
    }

    await action(peer.page, 'speaker.join').press('Enter');
    await expect.poll(entry, { timeout: 25_000 }).toEqual({ completed: false, ended: false });
    await expect(queueTitle).toHaveText('Speaker list (1)', { timeout: 25_000 });
    await expect(action(peer.page, 'speaker.complete')).toHaveCount(0);
    await action(peer.page, 'speaker.leave').click();
    await expect.poll(entry, { timeout: 25_000 }).toBeNull();
    await expect(queueTitle).toHaveText('Speaker list (0)', { timeout: 25_000 });

    await action(peer.page, 'speaker.join').click();
    await expect.poll(entry, { timeout: 25_000 }).toEqual({ completed: false, ended: false });
    await action(page, 'speaker.complete').filter({ visible: true }).press('Enter');
    await expect.poll(entry, { timeout: 25_000 }).toEqual({ completed: true, ended: true });
    await expect(action(peer.page, 'speaker.leave')).toBeHidden({ timeout: 25_000 });
    await peer.page.reload({ waitUntil: 'domcontentloaded' });
    await openLiveFocus(peer.page);
    await expect(action(peer.page, 'speaker.join')).toBeVisible();
    await expect(action(peer.page, 'speaker.leave')).toBeHidden();

    await expect(action(page, 'item.next')).toBeDisabled();
    await action(page, 'item.complete').click();
    await expect
      .poll(
        async () => {
          const [row] =
            await sql`select status, completed_at is not null as completed from public.agenda_item where id=${discussion!.id}::uuid`;
          return row;
        },
        { timeout: 25_000 }
      )
      .toEqual({ status: 'completed', completed: true });
    await expect(action(page, 'item.complete')).toBeDisabled();
    await expect(action(page, 'item.next')).toBeEnabled({ timeout: 12_000 });
    await action(page, 'item.next').click();
    await expect.poll(current, { timeout: 25_000 }).toBe(following!.id);
    const followingTitle = peer.page
      .getByRole('dialog')
      .getByText(following!.title, { exact: true })
      .filter({ visible: true });
    await expect(followingTitle).not.toHaveCount(0, { timeout: 25_000 });
    await peer.page.reload({ waitUntil: 'domcontentloaded' });
    await openLiveFocus(peer.page);
    await expect(followingTitle).not.toHaveCount(0);
    await expectLiveStream(peer.page);
  } finally {
    await peer.close();
  }
});
