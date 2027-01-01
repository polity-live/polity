const inbox = process.env.INBUCKET_URL ?? 'http://127.0.0.1:54324';
const authOrigin = new URL(
  process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL ?? 'http://127.0.0.1:54321'
);

const subjects = {
  signup: /confirm your email address for polity|bestätige deine e-mail-adresse für polity/i,
  recovery: /reset your polity password|setze dein polity-passwort zurück/i,
  email_change:
    /confirm your new email address for polity|bestätige deine neue e-mail-adresse für polity/i,
  sign_in: /^\d{6} (?:is your Polity sign-in code|ist dein Polity-Anmeldecode)$/i,
};

async function findAuthMail(email: string, subject: RegExp) {
  const search = new URL('/api/v1/search', inbox);
  search.searchParams.set('query', 'to:' + email);
  const response = await fetch(search);
  if (!response.ok) return null;
  const results = (await response.json()) as {
    messages?: { ID: string; Subject: string; To: { Address: string }[] }[];
  };
  return (
    results.messages?.find(
      message =>
        subject.test(message.Subject) && message.To.some(recipient => recipient.Address === email)
    ) ?? null
  );
}

export async function localAuthEmailLink(
  email: string,
  type: Exclude<keyof typeof subjects, 'sign_in'>
) {
  const found = await findAuthMail(email, subjects[type]);
  if (!found) return null;
  const response = await fetch(new URL('/api/v1/message/' + found.ID, inbox));
  if (!response.ok) return null;
  const message = (await response.json()) as { HTML?: string };
  for (const match of message.HTML?.matchAll(/href="(https?:\/\/[^"\s]+)"/g) ?? []) {
    const url = new URL(match[1].replaceAll('&amp;', '&'));
    if (
      url.protocol === 'http:' &&
      ['localhost', '127.0.0.1'].includes(url.hostname) &&
      url.port === authOrigin.port &&
      url.pathname === '/auth/v1/verify' &&
      url.searchParams.get('type') === type
    ) {
      return url.href;
    }
  }
  return null;
}

export async function localSignInCode(email: string) {
  const found = await findAuthMail(email, subjects.sign_in);
  return found?.Subject.match(/^\d{6}/)?.[0] ?? null;
}
