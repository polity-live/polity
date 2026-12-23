import { db } from './fixtures/db';
import { gotoReady } from './fixtures/domains/groups';
import { mediaUrl } from './fixtures/media-url';
import { test, expect } from './fixtures/test';

test.describe('user profile media', () => {
  test('accepts a title video URL in user settings', async ({ page, e2eUser }) => {
    await page.goto(`/user/${e2eUser.id}/settings?tab=basic-info`);
    await page.getByRole('tab', { name: /video/i }).click();

    const videoUrl = page.getByTestId('video-upload-url-input');
    await expect(videoUrl).toBeVisible();
    await videoUrl.fill('https://example.test/profile-video.mp4');
    await expect(videoUrl).toHaveValue('https://example.test/profile-video.mp4');
  });

  test('restarts video upload progress after a network failure @pr @mobile', async ({
    e2eUser,
    isMobile,
    page,
  }) => {
    if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
    const uploadRoute = '**/storage/v1/object/uploads/editor-uploads/*-upload-retry.mp4';
    let rejectFirst!: () => void;
    let finishRetry!: () => void;
    const firstUpload = new Promise<void>(resolve => {
      rejectFirst = resolve;
    });
    const retryUpload = new Promise<void>(resolve => {
      finishRetry = resolve;
    });
    let attempts = 0;
    await page.route(uploadRoute, async route => {
      attempts++;
      if (attempts === 1) {
        await firstUpload;
        await route.abort('failed');
        return;
      }

      await retryUpload;
      const path = new URL(route.request().url()).pathname.split('/object/')[1];
      await route.fulfill({
        headers: { 'access-control-allow-origin': '*' },
        json: { Id: 'qa-upload-retry', Key: path },
      });
    });

    await gotoReady(page, `/user/${e2eUser.id}/settings?tab=basic-info`);
    await page.getByRole('tab', { name: /video/i }).click();
    const video = page.getByTestId('video-upload');
    const input = video.getByTestId('video-upload-input');
    const url = video.getByTestId('video-upload-url-input');
    await expect(url).toBeVisible();
    const file = {
      name: 'upload-retry.mp4',
      mimeType: 'video/mp4',
      buffer: Buffer.from('Test upload'),
    };
    const startUpload = async () => {
      const request = page.waitForRequest(uploadRoute);
      await input.setInputFiles(file);
      await request;
    };

    try {
      await page.clock.install();
      await page.clock.pauseAt(new Date(Date.now() + 10_000));
      await startUpload();
      await expect(video.getByText('Uploading... 0%', { exact: true })).toBeVisible();
      await page.clock.runFor(100);
      await expect(video.getByText('Uploading... 10%', { exact: true })).toBeVisible();
      rejectFirst();
      await expect(url).toBeEnabled();
      await expect(url).toHaveValue('');
      await page.clock.runFor(50);
      await expect(page.getByText('Video upload failed.', { exact: true })).toBeVisible();

      await startUpload();
      await expect(video.getByText('Uploading... 0%', { exact: true })).toBeVisible();
      await page.clock.runFor(100);
      await expect(video.getByText('Uploading... 10%', { exact: true })).toBeVisible();
      finishRetry();
      await expect(url).toHaveValue(/\/editor-uploads\/\d+-upload-retry\.mp4$/);
      await expect(url).toBeEnabled();
      expect(attempts).toBe(2);
    } finally {
      rejectFirst();
      finishRetry();
    }
  });

  test('discards an uploaded avatar on cancel and publishes it only after saving @nightly @mobile', async ({
    e2eRun,
    e2eUser,
    isMobile,
    page,
  }) => {
    test.setTimeout(300_000);
    if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
    const sql = db();
    const path = `/user/${e2eUser.id}`;
    const settings = `${path}/settings?tab=basic-info`;
    const video = mediaUrl(e2eRun.prefix, 'video');
    const readMedia = async () => {
      const [row] = await sql<{ avatar: string | null; video_url: string | null }[]>`
        select avatar, video_url from public."user" where id = ${e2eUser.id}::uuid
      `;
      return row;
    };
    await page.route(video, route => route.fulfill({ status: 404 }));
    await gotoReady(page, settings);
    await page.getByRole('tab', { name: 'Video', exact: true }).click();
    await page.getByTestId('video-upload-url-input').fill(video);
    await page.getByRole('button', { name: 'Save Profile', exact: true }).click();
    await expect.poll(readMedia, { timeout: 30_000 }).toEqual({ avatar: null, video_url: video });
    await expect(page).toHaveURL(url => url.pathname === path);
    await expect(page.locator('main video')).toHaveAttribute('src', video);

    const avatarUploads: string[] = [];
    page.on('request', request => {
      if (request.method() === 'POST' && request.url().includes('/storage/v1/object/avatars/')) {
        avatarUploads.push(request.url());
      }
    });
    const stageAvatar = async (size: 16 | 32 = 32) => {
      await gotoReady(page, settings);
      await page.getByRole('tab', { name: 'Image', exact: true }).click();
      await page
        .getByTestId('image-upload-input')
        .setInputFiles(`public/favicon-${size}x${size}.png`);
      const preview = page.getByTestId('image-upload-preview');
      await expect(preview).toBeVisible({ timeout: 25_000 });
      await expect
        .poll(() => preview.evaluate((image: HTMLImageElement) => image.naturalWidth))
        .toBe(size);
    };

    await stageAvatar();
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(page).toHaveURL(url => url.pathname === path);
    await expect.soft(page.locator('main video')).toHaveAttribute('src', video);
    expect(await readMedia()).toEqual({ avatar: null, video_url: video });
    expect(avatarUploads).toHaveLength(0);

    await stageAvatar();
    await page.getByRole('button', { name: 'Save Profile', exact: true }).click();
    await expect.poll(readMedia, { timeout: 30_000 }).toEqual({
      avatar: expect.stringContaining('/storage/v1/object/public/avatars/'),
      video_url: null,
    });
    expect(avatarUploads).toHaveLength(1);
    const storedAvatar = (await readMedia()).avatar!;
    await expect(page).toHaveURL(url => url.pathname === path);
    await stageAvatar(16);
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(page).toHaveURL(url => url.pathname === path);
    expect(await readMedia()).toEqual({ avatar: storedAvatar, video_url: null });
    expect(avatarUploads).toHaveLength(1);

    await page.reload();
    const publicAvatar = page.locator(`main img[src="${storedAvatar}"]:visible`);
    await expect(publicAvatar).not.toHaveCount(0, { timeout: 25_000 });
    await expect
      .poll(() =>
        publicAvatar.evaluateAll(images =>
          images.map(image => (image as HTMLImageElement).naturalWidth)
        )
      )
      .toContain(32);
    await expect(page.locator('main video')).toHaveCount(0);
  });
});
