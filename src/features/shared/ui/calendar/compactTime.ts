/** Fixed 24-hour notation keeps times on one line in narrow calendar cells. */
export const compactTime = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' });
