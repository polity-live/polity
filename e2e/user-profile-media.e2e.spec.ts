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
    const publicAvatar = page.locator(`main img[src="${storedAvatar}"]`).last();
    await expect(publicAvatar).toBeVisible({ timeout: 25_000 });
    await expect
      .poll(() => publicAvatar.evaluate((image: HTMLImageElement) => image.naturalWidth))
      .toBe(32);
    await expect(page.locator('main video')).toHaveCount(0);
  });
});
