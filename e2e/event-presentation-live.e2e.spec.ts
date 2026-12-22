import type { Locator, Page } from '@playwright/test';
import { db } from './fixtures/db';
import { gotoReady, openGroupActorPage } from './fixtures/domains/groups';
import { expect, test } from './fixtures/test';

test.use({ launchOptions: { args: ['--mute-audio'] } });

const action = (page: Page, id: string) => page.locator(`[data-action-id="event.show.${id}"]`);

test('shares the live agenda and switches playback to and from an audience device @nightly @mobile', async ({
  browser,
  e2eRun,
  isMobile,
  page,
  seed,
}) => {
  test.setTimeout(300_000);
  page.setDefaultTimeout(25_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  const activate = (item: Locator) => (isMobile ? item.tap() : item.click());
  const sql = db();
  const recipient = e2eRun.actor('presentation-audience-output');
  const audience = await openGroupActorPage(
    browser,
    recipient,
    isMobile ? { hasTouch: true, isMobile: true, viewport: { width: 320, height: 740 } } : undefined
  );
  await audience.context.addInitScript(() => {
    const playbackUrls: string[] = [];
    Object.assign(window, { qaPresentationPlaybackUrls: playbackUrls });
    const nativePlay = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      const source = this.currentSrc || this.src;
      return nativePlay.call(this).then(() => {
        playbackUrls.push(source);
      });
    };
  });
  const readState = async () =>
    (
      await sql`select controller_id,frame_id,follow_agenda,mode,audio_device_id,audio from public.event_presentation where event_id=${seed.eventId}`
    )[0];
  const readDevice = async (id: string) =>
    (
      await sql`select id from public.event_presentation_device where event_id=${seed.eventId} and user_id=${id}`
    )[0]?.id;
  const stateMatches = (partial: Record<string, unknown>) =>
    expect.poll(readState, { timeout: 30_000 }).toMatchObject(partial);
  const route = `/event/${seed.eventId}/presentation`;

  try {
    await sql`update public.event set visibility='public' where id=${seed.eventId}`;
    await gotoReady(page, `/event/${seed.eventId}/agenda/${seed.agendaItemId}`);
    await activate(page.locator('[data-action-id="agendas.toolbar.item.start"]'));
    await expect
      .poll(
        async () =>
          (await sql`select current_agenda_item_id from public.event where id=${seed.eventId}`)[0]
            ?.current_agenda_item_id,
        { timeout: 25_000 }
      )
      .toBe(seed.agendaItemId);
    await gotoReady(audience.page, route);
    await gotoReady(page, `${route}?regie=true`);
    await expect(action(audience.page, 'claim')).toBeHidden();
    await page.bringToFront();
    await activate(action(page, 'claim'));
    await stateMatches({ controller_id: seed.userId });

    const frame = action(page, 'select2.change');
    await expect(frame.locator('option')).toHaveCount(2, { timeout: 25_000 });
    const [cover, agendaFrame] = await frame
      .locator('option')
      .evaluateAll(options => options.map(option => (option as HTMLOptionElement).value));
    await frame.selectOption(cover);
    await stateMatches({ frame_id: cover, follow_agenda: false });
    await expect(frame).toHaveValue(cover, { timeout: 25_000 });
    await expect(action(page, 'previous')).toBeDisabled();
    await activate(action(page, 'next'));
    await stateMatches({ frame_id: agendaFrame });
    await expect(frame).toHaveValue(agendaFrame, { timeout: 25_000 });
    await expect(action(page, 'next')).toBeDisabled();
    await activate(action(page, 'previous'));
    await stateMatches({ frame_id: cover });
    await expect(frame).toHaveValue(cover, { timeout: 25_000 });
    await activate(action(page, 'follow'));
    await stateMatches({ frame_id: agendaFrame, follow_agenda: true });
    await action(page, 'select1.change').selectOption('agenda');
    await stateMatches({ mode: 'agenda' });
    const audienceSurface = audience.page.getByRole('region', { name: 'Event presentation' });
    await expect(
      audienceSurface.getByText(seed.agendaItemTitle, { exact: true }).filter({ visible: true })
    ).not.toHaveCount(0, { timeout: 25_000 });

    await expect
      .poll(() => readDevice(recipient.id), { timeout: 30_000 })
      .toEqual(expect.any(String));
    const device = await readDevice(recipient.id);
    const output = action(page, 'select4.change');
    await expect(output.locator(`option[value="${device}"]`)).toHaveCount(1, { timeout: 25_000 });
    await output.selectOption(device);
    await stateMatches({ audio_device_id: device });
    await audience.page.bringToFront();
    const activateAudio = action(audience.page, 'audio.activate');
    const audioReady = audience.page.getByRole('status').filter({ hasText: 'Audio ready' });
    await expect(activateAudio.or(audioReady)).toBeVisible({ timeout: 30_000 });
    if (await activateAudio.isVisible()) await activate(activateAudio);
    await expect(audioReady).toBeVisible({ timeout: 25_000 });

    await page.bringToFront();
    await action(page, 'select5.change').selectOption('builtin:cinematic-hope');
    await stateMatches({ audio: { builtin: 'cinematic-hope', status: 'playing', loop: true } });
    await expect
      .poll(
        () =>
          audience.page.evaluate(
            () =>
              (
                window as Window & { qaPresentationPlaybackUrls?: string[] }
              ).qaPresentationPlaybackUrls?.some(url =>
                url.endsWith('/audio/cinematic/eternal-hope.mp3')
              ) ?? false
          ),
        { timeout: 30_000 }
      )
      .toBe(true);
    await activate(action(page, 'audio.loop'));
    await stateMatches({ audio: { loop: false } });
    await activate(action(page, 'audio.paused'));
    await stateMatches({ audio: { status: 'paused' } });
    await page.getByRole('slider', { name: /^Volume/ }).press('Home');
    await stateMatches({ audio: { volume: 0 } });
    await activate(action(page, 'audio.playing'));
    await stateMatches({ audio: { status: 'playing' } });
    await activate(action(page, 'audio.stopped'));
    await stateMatches({ audio: { status: 'stopped' } });
    await activate(action(page, 'audio.here'));
    await stateMatches({ audio_device_id: await readDevice(seed.userId) });
    await expect(audioReady).toBeHidden({ timeout: 25_000 });
    await activate(action(page, 'release'));
    await stateMatches({ controller_id: null });
    await expect(action(page, 'claim')).toBeVisible();
  } finally {
    await audience.close();
  }
});
