import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';

import '@/styles.css';
import { InfoTabs } from '../InfoTabs';

vi.mock('@/features/shared/hooks/use-translation.ts', async () => {
  const { componentsTranslations } = await import('@/i18n/locales/de/components');
  const translations: Record<string, unknown> = componentsTranslations.infoTabs;
  return {
    useTranslation: () => ({
      language: 'de',
      t: (key: string) => translations[key.replace('components.infoTabs.', '')] ?? key,
    }),
  };
});

it.each([375, 1024])('fits hybrid event links into a %i px viewport', async width => {
  await page.viewport(width, 800);
  render(
    <div className="p-4">
      <InfoTabs
        about="Hybrides Event"
        contact={{ city: 'Berlin' }}
        eventDetails={{
          startDate: Date.UTC(2026, 11, 13, 16),
          meetingHref: 'https://meet.example.test/session',
          livestreamHref: 'https://video.example.test/live',
        }}
      />
    </div>
  );

  fireEvent.mouseDown(screen.getByRole('tab', { name: 'Ort & Zeit' }), { button: 0 });
  expect(screen.getByText('Berlin')).toBeTruthy();
  const meeting = screen.getByRole('link', { name: 'Meeting beitreten' }).getBoundingClientRect();
  const livestream = screen
    .getByRole('link', { name: 'Livestream ansehen' })
    .getBoundingClientRect();

  expect(meeting.left).toBeGreaterThanOrEqual(0);
  expect(livestream.right).toBeLessThanOrEqual(width);
  if (width < 768) {
    expect(livestream.top).toBeGreaterThan(meeting.bottom);
    expect(livestream.left).toBe(meeting.left);
  } else {
    expect(livestream.left).toBeGreaterThan(meeting.right);
    expect(livestream.top).toBe(meeting.top);
  }
});
