export function formatMeetingDate(date: string | number, language = 'en'): string {
  return new Date(date).toLocaleDateString(language === 'de' ? 'de-DE' : 'en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

export function formatMeetingTime(date: string | number, language = 'en'): string {
  return new Date(date).toLocaleTimeString(language === 'de' ? 'de-DE' : 'en-US', {
    hour: language === 'de' ? '2-digit' : 'numeric',
    minute: '2-digit',
  });
}

export function formatMeetingType(type: string, t?: (key: string) => string): string {
  if (t) {
    switch (type) {
      case 'working_session':
        return t('features.meet.page.workingSession');
      case 'assembly':
        return t('features.meet.page.assembly');
      case 'one-on-one':
        return t('pages.create.event.meetingFormats.oneOnOne');
      case 'public-meeting':
        return t('pages.create.event.meetingFormats.publicMeeting');
    }
  }
  return type.replaceAll('_', ' ').replace('-', ' ');
}
