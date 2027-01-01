import { render } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import '@/styles.css';
import { EventLivestreamPlayer } from '../EventLivestreamPlayer';

vi.mock('../../logic/eventStreamUrl', async importOriginal => {
  const original = await importOriginal<typeof import('../../logic/eventStreamUrl')>();
  return {
    ...original,
    resolveEventStreamSource(...args: Parameters<typeof original.resolveEventStreamSource>) {
      const source = original.resolveEventStreamSource(...args);
      return source && source.provider !== 'external'
        ? { ...source, embedUrl: 'about:blank' }
        : source;
    },
  };
});

it.each([
  ['https://www.youtube.com/watch?v=polityqa123', 200],
  ['https://www.twitch.tv/polity_qa_demo', 400],
])('uses the exact layout width for the player at %s', async (streamUrl, minimumWidth) => {
  const title = 'Live stream player';
  const layout = (width: number) => (
    <div style={{ width, transform: 'scale(0.95)' }}>
      <EventLivestreamPlayer streamUrl={streamUrl} title={title} />
    </div>
  );
  const { rerender } = render(layout(minimumWidth - 0.25));

  await expect.element(page.getByTitle(title)).not.toBeInTheDocument();
  await expect.element(page.getByRole('link')).toHaveAttribute('href', streamUrl);

  rerender(layout(minimumWidth));
  await expect.element(page.getByTitle(title)).toBeInTheDocument();

  rerender(layout(minimumWidth - 0.25));
  await expect.element(page.getByTitle(title)).not.toBeInTheDocument();
  await expect.element(page.getByRole('link')).toHaveAttribute('href', streamUrl);
});
