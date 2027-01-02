import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '@/styles.css';
import { PageFrame } from '@/layout/page-frame';
import { FeedToolbar } from '../feed/FeedSurface';

let design: string | undefined;
beforeEach(() => {
  design = document.documentElement.dataset.appDesign;
  document.documentElement.dataset.appDesign = 'glass';
});
afterEach(() => {
  cleanup();
  window.scrollTo(0, 0);
  if (design === undefined) delete document.documentElement.dataset.appDesign;
  else document.documentElement.dataset.appDesign = design;
});

it('keeps the fixed editor strip inside the page edges and above branch controls', async () => {
  const { container } = render(
    <PageFrame frame="contained">
      <div data-branch>Branch</div>
      <div data-document-editor>
        <div className="fixed top-0 right-0 left-0 h-12" data-editor-strip="format">
          Format
        </div>
      </div>
    </PageFrame>
  );
  for (const width of [390, 1000, 1680]) {
    await page.viewport(width, 840);
    const branch = container.querySelector('[data-branch]')!.getBoundingClientRect();
    const strip = container.querySelector('[data-editor-strip]')!.getBoundingClientRect();
    expect(strip.bottom).toBeLessThan(branch.top);
    expect(strip.left).toBeCloseTo(branch.left, 0);
    expect(strip.right).toBeCloseTo(branch.right, 0);
  }
});

it('only adds a glass backdrop to a pinned notification toolbar', async () => {
  await page.viewport(1200, 850);
  const { container } = render(
    <PageFrame frame="contained">
      <div data-ui-notifications="">
        <FeedToolbar>Search</FeedToolbar>
        <div style={{ height: 2100 }} />
      </div>
    </PageFrame>
  );
  const toolbar = container.querySelector<HTMLElement>('[data-slot=feed-toolbar]')!;
  expect(getComputedStyle(toolbar).backdropFilter).toBe('none');
  window.scrollTo(0, 320);
  await expect.poll(() => toolbar.hasAttribute('data-pinned')).toBe(true);
  expect(getComputedStyle(toolbar).backdropFilter).toContain('blur');
  window.scrollTo(0, 0);
  await expect.poll(() => toolbar.hasAttribute('data-pinned')).toBe(false);
  expect(getComputedStyle(toolbar).backdropFilter).toBe('none');
});
