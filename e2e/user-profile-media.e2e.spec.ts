import { expect, test } from './fixtures/test';
import { db } from './fixtures/db';
import { gotoReady } from './fixtures/domains/groups';

test('persists profile media, biography, contact details and topics @pr', async ({
  page,
  request,
  e2eUser,
}) => {
  test.setTimeout(150_000);
  const settings = `/user/${e2eUser.id}/settings?tab=basic-info`;
  const topic = 'transit-' + e2eUser.id.slice(0, 8);
  const biography = 'I coordinate our local transport working group.';
  const contact = 'transit-contact@polity.local';
  const videoUrl = 'https://example.test/profile-video.mp4';
  const sql = db();
  const profile = async () => {
    const [row] = await sql<
      {
        avatar: string | null;
        video_url: string | null;
        about: string | null;
        contact_email: string | null;
        tagged: boolean;
      }[]
    >`
      select u.avatar, u.video_url, u.about::text as about, u.contact_email,
        exists (
          select 1 from public.user_hashtag uh join public.hashtag h on h.id = uh.hashtag_id
          where uh.user_id = u.id and h.tag = ${topic}
        ) as tagged
      from public."user" u where u.id = ${e2eUser.id}::uuid
    `;
    return row;
  };
  const submit = page
    .locator('form[data-action-id="users.profile.save"]')
    .getByRole('button', { name: /save profile/i });

  await gotoReady(page, settings);
  await page.getByTestId('image-upload-input').setInputFiles('public/android-chrome-192x192.png');
  await expect
    .poll(async () => (await profile()).avatar, { timeout: 30_000 })
    .toContain('/avatars/' + e2eUser.id + '/avatar');
  const { avatar } = await profile();
  if (!avatar) throw new Error('The saved profile photo has no storage URL.');
  const savedImage = await request.get(avatar);
  expect(savedImage.ok()).toBe(true);
  expect(savedImage.headers()['content-type']).toContain('image/png');

  const aboutEditor = page.locator(
    '#about[contenteditable="true"], #about [contenteditable="true"]'
  );
  await aboutEditor.fill(biography);
  await page.getByRole('textbox', { name: 'Contact email', exact: true }).fill(contact);
  const hashtags = page.getByRole('textbox', { name: /hashtags/i });
  await hashtags.fill(topic);
  await hashtags.press('Enter');
  await expect(page.getByRole('button', { name: 'Remove #' + topic, exact: true })).toBeVisible();
  await submit.click();
  await expect(page).toHaveURL(url => url.pathname === '/user/' + e2eUser.id);
  await expect
    .poll(profile, { timeout: 30_000 })
    .toMatchObject({
      avatar,
      about: expect.stringContaining(biography),
      contact_email: contact,
      tagged: true,
    });

  await gotoReady(page, settings);
  await expect(page.getByTestId('image-upload-preview')).toHaveAttribute('src', avatar);
  await expect(aboutEditor).toContainText(biography);
  await expect(page.getByRole('textbox', { name: 'Contact email', exact: true })).toHaveValue(
    contact
  );
  await expect(page.getByRole('button', { name: 'Remove #' + topic, exact: true })).toBeVisible();

  await page.locator('[data-action-id="file-upload.media-tab.video"]').click();
  await page.getByTestId('video-upload-url-input').fill(videoUrl);
  await submit.click();
  await expect.poll(profile).toMatchObject({ avatar: null, video_url: videoUrl });
  await gotoReady(page, settings);
  await expect(page.getByTestId('video-upload-url-input')).toHaveValue(videoUrl);
});
