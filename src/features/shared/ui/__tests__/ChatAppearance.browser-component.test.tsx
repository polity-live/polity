import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '@/styles.css';
import { Button } from '../ui/button';

const root = document.documentElement;
const previous = root.dataset.appDesign;
afterEach(() => {
  cleanup();
  if (previous === undefined) delete root.dataset.appDesign;
  else root.dataset.appDesign = previous;
});

it('lets the canvas show through hovered chats and keeps solid actions distinct in Glass', async () => {
  root.dataset.appDesign = 'glass';
  const { getByRole } = render(
    <div data-ui-messages="">
      <Button
        variant="ghost"
        data-conversation-id="sample"
        aria-pressed={false}
        className="hover:bg-accent"
      >
        Chat
      </Button>
      <Button>Compose</Button>
    </div>
  );
  const row = getByRole('button', { name: 'Chat' });
  await page.getByRole('button', { name: 'Chat' }).hover();
  await expect.poll(() => getComputedStyle(row).backgroundColor).toBe('rgba(0, 0, 0, 0)');
  expect(getComputedStyle(row).backgroundImage).toContain('linear-gradient');
  expect(getComputedStyle(row).boxShadow).toContain('inset');
  await page.getByRole('button', { name: 'Compose' }).hover();
  expect(getComputedStyle(getByRole('button', { name: 'Compose' })).backgroundImage).toBe('none');
});

it('only fills the selected filter in White', () => {
  root.dataset.appDesign = 'white';
  const { container, getByRole } = render(
    <div className="bg-muted" data-slot="conversation-filters">
      <Button variant="secondary" aria-pressed>
        All
      </Button>
      <Button variant="ghost" aria-pressed={false}>
        Direct
      </Button>
    </div>
  );
  const transparent = 'rgba(0, 0, 0, 0)';
  expect(getComputedStyle(container.firstElementChild!).backgroundColor).toBe(transparent);
  expect(getComputedStyle(getByRole('button', { name: 'Direct' })).backgroundColor).toBe(
    transparent
  );
  expect(getComputedStyle(getByRole('button', { name: 'All' })).backgroundColor).not.toBe(
    transparent
  );
});
