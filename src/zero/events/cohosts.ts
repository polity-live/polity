export function supportsEventCohosts(eventType: string | null | undefined): boolean {
  return eventType === 'open' || eventType === 'on_invite';
}
