/* @vitest-environment jsdom */

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventLivestreamPlayer } from '../EventLivestreamPlayer';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('EventLivestreamPlayer', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(720);
  });

  it('renders an embedded player and a direct link for supported providers', () => {
    render(<EventLivestreamPlayer streamUrl="https://twitch.tv/polity_live" title="Live" />);

    const iframe = screen.getByTitle('Live');
    expect(iframe.getAttribute('src')).toContain('player.twitch.tv');
    expect(iframe.getAttribute('src')).toContain('parent=localhost');
    const link = screen.getByRole('link', { name: 'Open stream in new tab' });
    expect(link.getAttribute('href')).toBe('https://twitch.tv/polity_live');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('uses the translated iframe title and forwards container classes', () => {
    const { container } = render(
      <EventLivestreamPlayer
        streamUrl="https://youtube.com/watch?v=dQw4w9WgXcQ"
        containerClassName="custom-player"
      />
    );
    expect(container.querySelector('.custom-player')).toBeTruthy();
    expect(document.querySelector('iframe')?.getAttribute('title')).toBe('Event Live Stream');
  });

  it('renders a secure external link for unsupported providers', () => {
    render(<EventLivestreamPlayer streamUrl="https://video.example/live" />);

    const link = document.querySelector('a');
    expect(link?.getAttribute('href')).toBe('https://video.example/live');
    expect(link?.getAttribute('target')).toBe('_blank');
    expect(link?.getAttribute('rel')).toBe('noopener noreferrer');
    expect(link?.getAttribute('data-action-id')).toBe('events.livestream.open-external');
    expect(document.querySelector('iframe')).toBeNull();
  });

  it.each([
    ['https://twitch.tv/polity_live', 399],
    ['https://www.youtube.com/watch?v=polityqa123', 199],
  ])('links to %s when there is only %d px available', (streamUrl, width) => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width);
    render(<EventLivestreamPlayer streamUrl={streamUrl} />);

    expect(screen.queryByTitle('Event Live Stream')).toBeNull();
    expect(screen.getByText('This view is too narrow for the embedded player.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open stream in new tab' }).getAttribute('href')).toBe(
      streamUrl
    );
  });

  it('renders nothing without a valid stream URL', () => {
    const { container } = render(<EventLivestreamPlayer streamUrl="javascript:alert(1)" />);
    expect(container.childElementCount).toBe(0);
  });
});
