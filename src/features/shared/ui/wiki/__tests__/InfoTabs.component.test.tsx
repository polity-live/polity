/* @vitest-environment jsdom */

import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { InfoTabs } from '../InfoTabs';

vi.mock('@/features/shared/hooks/use-translation', () => ({
  useTranslation: () => ({
    language: 'en',
    t: (key: string) => key,
  }),
}));

describe('InfoTabs contact cards', () => {
  it('allows linked contact and social cards to shrink and wrap long values', () => {
    const email = 'averylongunbrokenemailaddress@averylongunbrokendomain.example';
    const website = 'https://example.test/averylongunbrokenwebsitepathwithoutseparators';
    const instagram = 'averylongunbrokeninstagramhandlewithoutseparators';

    render(
      <InfoTabs
        contact={{
          email,
          website,
          instagram,
        }}
      />
    );

    for (const value of [email, website, instagram]) {
      const valueElement = screen.getByText(value);
      const card = valueElement.closest('a');

      expect(valueElement.className).toContain('[overflow-wrap:anywhere]');
      expect(card?.className).toContain('w-full');
      expect(card?.className).toContain('min-w-0');
      expect(card?.firstElementChild?.className).toContain('shrink-0');
    }
  });

  it('allows unlinked location cards to shrink and wrap long values', () => {
    const country = 'AveryLongUnbrokenCountryOrLocationValueWithoutSeparators';

    render(<InfoTabs contact={{ country }} />);

    const valueElement = screen.getByText(country);
    const card = valueElement.parentElement?.parentElement;

    expect(valueElement.className).toContain('[overflow-wrap:anywhere]');
    expect(card?.tagName).toBe('DIV');
    expect(card?.className).toContain('w-full');
    expect(card?.className).toContain('min-w-0');
    expect(card?.firstElementChild?.className).toContain('shrink-0');
  });
});

describe('InfoTabs online participation', () => {
  const meetingHref = 'https://meet.example.test/session?code=123';
  const livestreamHref = 'https://video.example.test/live';

  it('shows both external actions only in the Location & Date panel', () => {
    render(<InfoTabs about="Hybrid event" eventDetails={{ meetingHref, livestreamHref }} />);

    const heading = 'components.infoTabs.joinOnline';
    expect(screen.queryByRole('heading', { name: heading })).toBeNull();
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'components.infoTabs.locationAndDate' }), {
      button: 0,
    });

    const panel = within(
      screen.getByRole('tabpanel', { name: 'components.infoTabs.locationAndDate' })
    );
    expect(panel.getByRole('heading', { name: heading })).toBeTruthy();
    const links = panel.getAllByRole('link');
    expect(links.map(link => link.getAttribute('href'))).toEqual([meetingHref, livestreamHref]);
    for (const link of links) {
      expect(link.getAttribute('data-action-id')).toBe('shared.info-tabs.online.open-link');
      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    }
    expect(panel.queryByText('components.infoTabs.noLocation')).toBeNull();
  });

  it.each([
    [{ meetingHref }, 'components.infoTabs.joinMeeting'],
    [{ livestreamHref }, 'components.infoTabs.watchLivestream'],
  ])('shows a single action for %j', (eventDetails, label) => {
    render(<InfoTabs eventDetails={eventDetails} />);

    expect(screen.getAllByRole('link')).toEqual([screen.getByRole('link', { name: label })]);
  });

  it('omits the section when neither link is available', () => {
    render(<InfoTabs eventDetails={{ startDate: Date.UTC(2026, 11, 13) }} />);

    expect(screen.queryByRole('heading', { name: 'components.infoTabs.joinOnline' })).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });
});
