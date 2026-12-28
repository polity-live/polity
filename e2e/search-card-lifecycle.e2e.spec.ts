import { expect, test } from './fixtures/test';
import { db } from './fixtures/db';
import { holdZeroSubscription, waitForAppReady } from './fixtures/readiness';

test.describe('final search cards', () => {
  test('opens general assembly participation while delegations are loading @pr @mobile', async ({
    isMobile,
    page,
    seed,
  }) => {
    if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
    const subscription = await holdZeroSubscription(page, 'events.viewerDelegations');
    try {
      await page.goto(`/search?types=event&q=${encodeURIComponent(seed.eventTitle)}`);
      await waitForAppReady(page);
      await expect.poll(subscription.pending, { timeout: 45_000 }).toBeGreaterThan(0);

      const card = page.locator(`[data-search-document-id="event:${seed.eventId}"]`);
      const participation = card.locator(
        '[data-action-id="timeline.event.participation.menu.open"]'
      );
      await expect(participation).toBeEnabled({ timeout: 15_000 });
      if (isMobile) await participation.tap();
      else await participation.press('Enter');
      await expect(participation).toHaveAttribute('aria-expanded', 'true');
      expect(subscription.pending()).toBeGreaterThan(0);
    } finally {
      subscription.release();
    }
  });

  test('opens amendment collaboration while event participation is loading @pr @mobile', async ({
    e2eRun,
    isMobile,
    page,
    seed,
  }) => {
    if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
    const subscription = await holdZeroSubscription(page, 'rbac.viewerParticipations');
    try {
      const params = new URLSearchParams({ types: 'amendment,event', q: e2eRun.prefix });
      await page.goto(`/search?${params}`);
      await waitForAppReady(page);
      await expect.poll(subscription.pending, { timeout: 45_000 }).toBeGreaterThan(0);

      const event = page.locator(`[data-search-document-id="event:${seed.eventId}"]`);
      const amendment = page.locator(`[data-search-document-id="amendment:${seed.amendmentId}"]`);
      const participation = event.locator(
        '[data-action-id="timeline.event.participation.menu.open"]'
      );
      const collaboration = amendment.locator(
        '[data-action-id="timeline.amendment.collaboration.menu.open"]'
      );
      await expect(collaboration).toBeEnabled({ timeout: 15_000 });
      await expect(participation).toBeDisabled();
      if (isMobile) await collaboration.tap();
      else await collaboration.press('Enter');
      await expect(collaboration).toHaveAttribute('aria-expanded', 'true');
      expect(subscription.pending()).toBeGreaterThan(0);
    } finally {
      subscription.release();
    }
  });

  test('keeps the final card and navigation while viewer actions load @pr', async ({
    page,
    seed,
  }) => {
    await page.addInitScript(() => {
      const requestIdle = window.requestIdleCallback.bind(window);
      const cancelIdle = window.cancelIdleCallback.bind(window);
      const callbacks = new Map<number, IdleRequestCallback>();
      let nextHandle = 0;
      window.requestIdleCallback = callback => {
        const handle = ++nextHandle;
        callbacks.set(handle, callback);
        return handle;
      };
      window.cancelIdleCallback = handle => {
        callbacks.delete(handle);
      };
      window.__releaseSearchIdle = () => {
        window.requestIdleCallback = requestIdle;
        window.cancelIdleCallback = cancelIdle;
        for (const callback of callbacks.values()) {
          callback({ didTimeout: false, timeRemaining: () => 50 });
        }
        callbacks.clear();
      };
    });
    await page.goto(`/search?types=group&view=list&q=${encodeURIComponent(seed.groupName)}`);
    await waitForAppReady(page);
    const card = page.locator(`[data-search-document-id="group:${seed.groupId}"]`);
    await expect(card).toBeVisible();
    const title = card.getByRole('link', { name: seed.groupName, exact: true });
    await expect(title).toBeVisible();
    await expect(title).toHaveAttribute('href', `/group/${seed.groupId}`);
    const membership = card.locator('[data-action-id="timeline.group.membership.menu.open"]');
    const subscription = card.locator('[data-action-id="timeline.group.subscription.toggle"]');
    await expect(membership).toBeDisabled();
    await expect(subscription).toBeDisabled();
    await expect(page.locator('[data-search-card-mode="preview"]')).toHaveCount(0);
    await title.evaluate(element => {
      element.setAttribute('data-lifecycle-token', 'original');
    });
    await title.focus();
    const initialBox = await card.boundingBox();
    await page.evaluate(() => window.__releaseSearchIdle());
    await expect(membership).toBeEnabled();
    await expect(subscription).toBeEnabled();
    await expect(title).toHaveAttribute('data-lifecycle-token', 'original');
    await expect(title).toBeFocused();
    expect(await card.boundingBox()).toEqual(initialBox);
    await expect(card.locator('[data-search-card-loading]')).toHaveCount(0);
    await title.click();
    await expect(page).toHaveURL(new RegExp(`/group/${seed.groupId}(?:\\?|$)`));
  });

  test('preserves native results through filters, scrolling and every search view @pr', async ({
    page,
    seed,
  }) => {
    await db()`update public."group" set latitude = 52.52, longitude = 13.405 where id = ${seed.groupId}::uuid`;
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto(`/search?view=list&q=${encodeURIComponent(seed.groupName)}`);
    await waitForAppReady(page);
    const groupLink = page.getByRole('link', { name: seed.groupName, exact: true });
    await expect(groupLink).toBeVisible();
    await page.getByRole('button', { name: 'Compact view', exact: true }).click();
    await expect(page.getByRole('link', { name: seed.groupName, exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Spatial view', exact: true }).click();
    await expect(page.getByRole('link', { name: seed.groupName, exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Cards', exact: true }).click();
    await expect(groupLink).toBeVisible();
    const query = page.getByRole('searchbox');
    await query.fill(seed.amendmentTitle);
    await expect(page.getByRole('link', { name: seed.amendmentTitle, exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await expect(groupLink).toHaveCount(0);
    await query.fill('');
    const scroll = page.getByTestId('search-results-scroll');
    const initialCard = page.locator('[data-search-document-id][data-index="0"]');
    await expect(initialCard).toBeVisible();
    await scroll.evaluate(element => {
      element.scrollTop = 500;
    });
    await expect
      .poll(async () => {
        const cards = page.locator('[data-search-document-id]');
        for (const card of await cards.all()) {
          if (await card.isVisible()) return true;
        }
        return false;
      })
      .toBe(true);
    await expect(page.locator('[data-search-card-mode="preview"]')).toHaveCount(0);
  });

  test('removes a topic from an older hashtag link and restores it through browser history @nightly @mobile', async ({
    isMobile,
    page,
    seed,
  }) => {
    test.setTimeout(150_000);
    if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
    const topic = `qa-${seed.groupId}`;
    await db()`
      with tag as (insert into public.hashtag (tag) values (${topic}) returning id)
      insert into public.group_hashtag (group_id, hashtag_id)
      select ${seed.groupId}, tag.id from tag
    `;

    const params = new URLSearchParams({
      types: 'group',
      q: seed.groupName.replace(/ Base Group$/, ''),
      hashtag: topic,
      view: 'list',
    });
    try {
      await page.goto(`/search?${params}`);
      await waitForAppReady(page);
      const group = page.locator(`[data-search-document-id="group:${seed.groupId}"]`);
      const otherGroup = page.locator(`[data-search-document-id="group:${seed.linkedGroupId}"]`);
      await expect(group).toBeVisible({ timeout: 30_000 });
      await expect(otherGroup).toHaveCount(0);
      const filterButton = page.locator('[data-action-id="search.header.filters.toggle"]');
      if (isMobile) await filterButton.tap();
      else await filterButton.press('Enter');
      const filters = page.getByRole('dialog');
      const topicChoice = filters
        .locator('[data-action-id="timeline.filters.topic.toggle"]')
        .filter({ hasText: topic });
      await expect(topicChoice).toHaveAttribute('aria-pressed', 'true', { timeout: 25_000 });
      if (isMobile) await topicChoice.tap();
      else await topicChoice.press('Enter');

      await expect(page).toHaveURL(
        url => !url.searchParams.has('hashtag') && !url.searchParams.has('topics'),
        { timeout: 8000 }
      );
      await expect(topicChoice).toHaveAttribute('aria-pressed', 'false');
      await filters.locator('[data-action-id="timeline.filters.close"]').click();
      await expect(otherGroup).toBeVisible({ timeout: 25_000 });

      await page.goBack();
      await expect(page).toHaveURL(url => url.searchParams.get('hashtag') === topic);
      await expect(group).toBeVisible();
      await expect(otherGroup).toHaveCount(0);

      await page.goForward();
      await expect(page).toHaveURL(url => !url.searchParams.has('hashtag'));
      await expect(otherGroup).toBeVisible({ timeout: 25_000 });

      await page.goBack();
      await expect(page).toHaveURL(url => url.searchParams.get('hashtag') === topic);
      if (isMobile) await filterButton.tap();
      else await filterButton.press('Enter');
      await filters.locator('[data-action-id="timeline.filters.reset"]').click();
      await expect(page).toHaveURL(url =>
        ['q', 'types', 'hashtag', 'topics'].every(key => !url.searchParams.has(key))
      );
    } finally {
      await db()`delete from public.hashtag where tag = ${topic}`;
    }
  });

  test('keeps a numeric search term as text after the URL updates and reloads @nightly @mobile', async ({
    isMobile,
    page,
    seed,
  }) => {
    test.setTimeout(150_000);
    if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
    const term = '471925';
    const title = `${seed.groupName} ${term}`;
    await db()`update public."group" set name = ${title} where id = ${seed.groupId}`;
    await page.goto(`/search?types=group&q=${encodeURIComponent(seed.linkedGroupName)}`);
    await waitForAppReady(page);
    const result = page.getByRole('link', { name: title, exact: true });
    const previousResult = page.getByRole('link', { name: seed.linkedGroupName, exact: true });
    const query = page.getByRole('searchbox');
    await expect(previousResult).toBeVisible({ timeout: 25_000 });
    await query.fill(term);
    await expect(page).toHaveURL(
      url => [term, JSON.stringify(term)].includes(url.searchParams.get('q') ?? ''),
      { timeout: 8000 }
    );
    await expect(result).toBeVisible({ timeout: 25_000 });
    await expect(previousResult).toHaveCount(0);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(query).toHaveValue(term, { timeout: 20_000 });
    await expect(result).toBeVisible({ timeout: 25_000 });

    await page.goto(`/search?types=group&q=${term}`);
    await expect(query).toHaveValue(term, { timeout: 20_000 });
    await expect(result).toBeVisible({ timeout: 25_000 });
  });
});

declare global {
  interface Window {
    __releaseSearchIdle: () => void;
  }
}
