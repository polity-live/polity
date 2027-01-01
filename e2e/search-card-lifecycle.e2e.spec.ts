import AxeBuilder from '@axe-core/playwright';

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

  test('continues keyboard paging after the focused search card scrolls out @pr @mobile', async ({
    e2eRun,
    e2eUser,
    isMobile,
    page,
  }) => {
    const sql = db();
    const name = `${e2eRun.prefix} keyboard result`;
    const groups = await sql<{ id: string }[]>`
      insert into public."group" (name, email, group_type, visibility, owner_id, created_at)
      select ${name}::text || ' ' || number, ${e2eRun.prefix}::text || number || '@example.test',
        'base', 'public', ${e2eUser.id}::uuid, now() - number * interval '1 second'
      from generate_series(1, 30) as number
      returning id
    `;
    const params = new URLSearchParams({ q: name, types: 'group' });
    try {
      await page.setViewportSize(
        isMobile ? { width: 320, height: 740 } : { width: 1280, height: 720 }
      );
      await page.goto(`/search?${params}`);
      await waitForAppReady(page);
      const results = page.getByRole('region', { name: 'Search results' });
      const firstTitle = results.getByRole('link', { name: `${name} 1`, exact: true });
      await expect(firstTitle).toBeVisible();
      await firstTitle.focus();

      const scrollTop = () => results.evaluate(node => node.scrollTop);
      for (let step = 0; step < 3; step++) {
        const before = await scrollTop();
        await page.keyboard.press('PageDown');
        await expect.poll(scrollTop).toBeGreaterThan(before + 60);
        await expect
          .poll(() => results.evaluate(node => node.contains(document.activeElement)))
          .toBe(true);
      }
      await expect(firstTitle).toHaveCount(0);

      const afterPaging = await scrollTop();
      await page.keyboard.press('PageUp');
      await expect.poll(scrollTop).toBeLessThan(afterPaging - 60);
      await expect(results).toBeFocused();

      await page.keyboard.press('Tab');
      await expect
        .poll(() =>
          results.evaluate(node => {
            const active = document.activeElement;
            if (!active?.closest('[data-search-document-id]') || !node.contains(active))
              return false;
            const viewport = node.getBoundingClientRect();
            const bounds = active.getBoundingClientRect();
            return bounds.bottom > viewport.top && bounds.top < viewport.bottom;
          })
        )
        .toBe(true);
    } finally {
      await sql`delete from public."group" where id in ${sql(groups.map(group => group.id))}`;
    }
  });

  test('exposes spatial selection and result links as independent accessible controls @pr @mobile', async ({
    isMobile,
    page,
    seed,
  }) => {
    await page.setViewportSize(
      isMobile ? { width: 320, height: 740 } : { width: 1280, height: 720 }
    );
    const name = `${seed.groupName} and its extended work on urban planning and public participation`;
    await db()`
      update public."group" set name = ${name}, latitude = 52.52, longitude = 13.405
      where id = ${seed.groupId}::uuid
    `;
    const params = new URLSearchParams({ q: seed.groupName, view: 'spatial' });
    await page.goto(`/search?${params}`);
    await waitForAppReady(page);

    const results = page.getByTestId('spatial-search-results-list');
    const row = results.locator(`[data-search-document-id="group:${seed.groupId}"]`);
    const title = row.getByRole('link', { name, exact: true });
    await expect(title).toBeVisible();
    await expect
      .poll(() =>
        title.evaluate(link => {
          const heading = link.closest('h3');
          return (
            heading !== null &&
            link.getBoundingClientRect().right <= heading.getBoundingClientRect().right + 1
          );
        })
      )
      .toBe(true);
    const marker = page
      .getByTestId('spatial-search-map')
      .getByRole('button', { name, exact: true });
    await expect(marker).toBeVisible();
    const accessibility = await new AxeBuilder({ page })
      .include('[data-testid="spatial-search-view"]')
      .withRules(['nested-interactive', 'aria-command-name'])
      .analyze();
    expect(accessibility.violations).toEqual([]);

    const showOnMap = row.getByRole('button', { name: `Show on map (${name})`, exact: true });
    await expect(showOnMap).toHaveAttribute('aria-pressed', 'false');
    if (isMobile) await showOnMap.tap();
    else await showOnMap.press('Enter');
    await expect(showOnMap).toHaveAttribute('aria-pressed', 'true');
    await expect(page).toHaveURL(/\/search\?/);

    await page.reload();
    await waitForAppReady(page);
    await expect(showOnMap).toHaveAttribute('aria-pressed', 'false');
    await marker.focus();
    await expect(marker).toBeFocused();
    await page.keyboard.press(isMobile ? 'Space' : 'Enter');
    await expect(showOnMap).toHaveAttribute('aria-pressed', 'true');
    await expect(page).toHaveURL(/\/search\?/);

    await marker.focus();
    await expect(marker).toBeFocused();
    const updatedName = `${name} in Berlin`;
    await db()`update public."group" set name = ${updatedName} where id = ${seed.groupId}::uuid`;
    const updatedTitle = row.getByRole('link', { name: updatedName, exact: true });
    await expect(updatedTitle).toBeVisible({ timeout: 25_000 });
    const updatedMarker = page
      .getByTestId('spatial-search-map')
      .getByRole('button', { name: updatedName, exact: true });
    await expect(updatedMarker).toBeFocused();

    if (isMobile) await updatedTitle.tap();
    else await updatedTitle.press('Enter');
    await expect(page).toHaveURL(new RegExp(`/group/${seed.groupId}(?:\\?|$)`));
  });

  test('opens grouped map results with the advertised keyboard and touch actions @pr @mobile', async ({
    isMobile,
    page,
    seed,
  }) => {
    if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
    const first = seed.groupName;
    const second = `${first} nearby`;
    const sql = db();
    if (isMobile) {
      await sql`update public.user_preference set language = 'de' where user_id = ${seed.userId}::uuid`;
    }
    await sql`update public."group" set latitude = 52.52, longitude = 13.405
      where id in (${seed.groupId}::uuid, ${seed.linkedGroupId}::uuid)`;
    await sql`update public."group" set name = ${second}, visibility = 'public'
      where id = ${seed.linkedGroupId}::uuid`;

    const params = new URLSearchParams({ q: first, view: 'spatial', types: 'group' });
    const map = page.getByTestId('spatial-search-map');
    const cluster = map.getByRole('button', {
      name: isMobile ? '2 Treffer auf der Karte anzeigen' : 'Show 2 results on the map',
      exact: true,
    });
    const firstMarker = map.getByRole('button', { name: first, exact: true });
    const secondMarker = map.getByRole('button', { name: second, exact: true });

    for (const action of ['Space', isMobile ? 'tap' : 'Enter']) {
      await page.goto(`/search?${params}`, { waitUntil: 'domcontentloaded' });
      await waitForAppReady(page);
      await expect(page.locator('html')).toHaveAttribute('lang', isMobile ? 'de' : 'en');
      await expect(cluster).toBeVisible();
      await expect(firstMarker).toBeHidden();
      await expect(secondMarker).toBeHidden();

      if (action === 'tap') {
        await cluster.tap();
      } else {
        await cluster.press(action);
        await expect(map.locator('.leaflet-container')).toBeFocused();
      }

      await expect(firstMarker).toBeVisible();
      await expect(secondMarker).toBeVisible();
    }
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
