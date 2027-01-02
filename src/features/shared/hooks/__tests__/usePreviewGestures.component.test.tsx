/* @vitest-environment jsdom */
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { usePreviewGestures } from '../usePreviewGestures';

function Example({ open }: { open: () => void }) {
  const gestures = usePreviewGestures();
  return (
    <section {...gestures}>
      <article data-timeline-item-id="note">
        <p>Text</p>
        <a href="/home">Link</a>
        <a data-link-surface-primary href="/search">
          Card surface
        </a>
        <button data-workspace-preview-button onClick={open}>
          Preview
        </button>
      </article>
    </section>
  );
}
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
function start(target: Element) {
  const event = new Event('pointerdown', { bubbles: true });
  Object.assign(event, {
    pointerType: 'touch',
    pointerId: 2,
    isPrimary: true,
    clientX: 21,
    clientY: 45,
    button: 0,
  });
  fireEvent(target, event);
}
it('delegates one stationary hold to the mounted preview', () => {
  vi.useFakeTimers();
  const open = vi.fn();
  const view = render(<Example open={open} />);
  start(view.getByText('Text'));
  vi.advanceTimersByTime(510);
  expect(open).toHaveBeenCalledTimes(1);
  const surface = view.getByText('Card surface');
  start(surface);
  vi.advanceTimersByTime(510);
  expect(open).toHaveBeenCalledTimes(2);
  expect(fireEvent.click(surface, { detail: 1 })).toBe(false);
});
it('leaves scrolling, links, short taps and recycled rows alone', () => {
  vi.useFakeTimers();
  const open = vi.fn();
  const view = render(<Example open={open} />);
  const target = view.getByText('Text');
  start(view.getByText('Link'));
  vi.advanceTimersByTime(600);
  start(target);
  fireEvent.pointerUp(target);
  vi.advanceTimersByTime(600);
  start(target);
  fireEvent.scroll(target);
  vi.advanceTimersByTime(600);
  start(target);
  fireEvent.pointerCancel(target);
  vi.advanceTimersByTime(600);
  start(target);
  target.parentElement?.setAttribute('data-timeline-item-id', 'different');
  vi.advanceTimersByTime(600);
  start(target);
  view.unmount();
  vi.advanceTimersByTime(600);
  expect(open).not.toHaveBeenCalled();
});
it('opens an existing notification preview on hold and ignores a recycled row', () => {
  vi.useFakeTimers();
  const open = vi.fn();
  const view = render(<Example open={open} />);
  const target = view.getByText('Card surface');
  const row = target.closest('article')!;
  row.removeAttribute('data-timeline-item-id');
  row.setAttribute('data-notification-id', 'first');
  start(target);
  vi.advanceTimersByTime(510);
  expect(open).toHaveBeenCalledTimes(1);
  start(target);
  row.setAttribute('data-notification-id', 'second');
  vi.advanceTimersByTime(510);
  expect(open).toHaveBeenCalledTimes(1);
});
