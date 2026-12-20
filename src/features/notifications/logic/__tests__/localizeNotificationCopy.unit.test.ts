import { describe, expect, it } from 'vitest';

import { translateWithLanguage } from '@/features/shared/hooks/use-translation';
import {
  localizeNotificationCopy,
  localizeNotificationItemCopy,
} from '../localizeNotificationCopy';

const titleKey = 'generated.inline.0201_group_invitation_3afe15fe';
const messageKey = 'generated.inline.0202_you_ve_been_invited_to_join_groupname_c44a7ef2';

describe('localizeNotificationCopy', () => {
  it('re-localizes fixed system copy for the recipient language', () => {
    const english = translateWithLanguage('en', titleKey);

    expect(localizeNotificationCopy(english, 'de')).toBe(translateWithLanguage('de', titleKey));
  });

  it('retains interpolation parameters while changing language', () => {
    const params = { groupName: 'Kiezrat' };
    const english = translateWithLanguage('en', messageKey, params);

    expect(localizeNotificationCopy(english, 'de')).toBe(
      translateWithLanguage('de', messageKey, params)
    );
  });

  it('does not modify user-authored copy', () => {
    expect(localizeNotificationCopy('Eigener Titel', 'en')).toBe('Eigener Titel');
  });

  it('accepts notification keys directly and preserves empty values', () => {
    expect(localizeNotificationCopy(titleKey, 'de')).toBe(translateWithLanguage('de', titleKey));
    expect(localizeNotificationCopy('', 'en')).toBe('');
    expect(localizeNotificationCopy(undefined, 'en')).toBeUndefined();
  });
});

describe('localizeNotificationItemCopy', () => {
  it('localizes a withdrawn group invitation for the invited user and group managers', () => {
    const title = 'Group invitation withdrawn';
    const messages = [
      [
        'Your invitation to join Kiezrat was withdrawn.',
        'Deine Einladung zum Beitritt zur Gruppe Kiezrat wurde zurückgezogen.',
      ],
      [
        'An invitation to join Kiezrat was withdrawn.',
        'Eine Einladung zum Beitritt zur Gruppe Kiezrat wurde zurückgezogen.',
      ],
    ];

    for (const [source, translated] of messages) {
      expect(
        localizeNotificationItemCopy(
          { type: 'group_invitation_withdrawn', title, message: source },
          'de'
        )
      ).toEqual({ title: 'Gruppeneinladung zurückgezogen', message: translated });
    }
  });

  it('reuses old German invitation copy when switching to English', () => {
    const params = { groupName: 'SPD Rosbach-Rodheim' };
    expect(
      localizeNotificationItemCopy(
        {
          type: 'membership_invite',
          title: translateWithLanguage('de', titleKey),
          message: translateWithLanguage('de', messageKey, params),
        },
        'en'
      )
    ).toEqual({
      title: translateWithLanguage('en', titleKey),
      message: translateWithLanguage('en', messageKey, params),
    });
  });

  it('leaves invitation copy in free-text notifications untouched', () => {
    const copy = {
      title: 'Group Invitation',
      message: "You've been invited to join SPD Rosbach-Rodheim",
    };
    expect(localizeNotificationItemCopy({ type: 'system', ...copy }, 'de')).toEqual(copy);
    expect(localizeNotificationItemCopy({ type: 'direct_message', ...copy }, 'de')).toEqual(copy);
  });
});
