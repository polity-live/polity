import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { eventProtocolPreviewFn } from '../event-protocol-preview';

const mocks = vi.hoisted(() => ({
  getRequest: vi.fn(),
  setResponseHeader: vi.fn(),
  getUser: vi.fn(),
  executeRead: vi.fn(),
  run: vi.fn(),
  buildSnapshot: vi.fn(),
  hash: vi.fn(),
}));

vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => ({
    validator: (parse: (data: unknown) => unknown) => ({
      handler:
        (handler: (input: { data: unknown }) => unknown) =>
        ({ data }: { data: unknown }) =>
          handler({ data: parse(data) }),
    }),
  }),
}));
vi.mock('@tanstack/react-start/server', () => ({
  getRequest: mocks.getRequest,
  setResponseHeader: mocks.setResponseHeader,
}));
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({ auth: { getUser: mocks.getUser } }),
}));
vi.mock('@/server/zero-mutate', () => ({
  createZeroContext: (userID: string, email = '') => ({ userID, email }),
  executeZeroRead: mocks.executeRead,
}));
vi.mock('@/zero/event-protocols/snapshot.server', () => ({
  buildProtocolSnapshot: mocks.buildSnapshot,
  protocolSnapshotHash: mocks.hash,
}));

const eventId = 'c0d0f391-4414-4798-bf3a-fdea79d24d13';
const input = { data: { eventId } };
const snapshot = { title: 'Board meeting', items: [{ note: 'Saved TOP note' }] };

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('SUPABASE_URL', 'https://supabase.test');
  vi.stubEnv('SUPABASE_ANON_KEY', 'anon-key');
  mocks.executeRead.mockImplementation(work => work({ run: mocks.run }));
  mocks.buildSnapshot.mockResolvedValue(snapshot);
  mocks.hash.mockReturnValue('a'.repeat(64));
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it('denies a preview request without authentication before reading any draft data', async () => {
  mocks.getRequest.mockReturnValue(new Request('https://app.test'));

  await expect(eventProtocolPreviewFn(input)).rejects.toMatchObject({
    payload: { code: 'permission_denied' },
  });
  expect(mocks.getUser).not.toHaveBeenCalled();
  expect(mocks.executeRead).not.toHaveBeenCalled();
});

it('denies an expired bearer token before reading any draft data', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  mocks.getRequest.mockReturnValue(
    new Request('https://app.test', { headers: { Authorization: 'Bearer expired-session' } })
  );
  mocks.getUser.mockResolvedValue({ data: { user: null }, error: { message: 'Expired token' } });

  await expect(eventProtocolPreviewFn(input)).rejects.toMatchObject({
    payload: { code: 'permission_denied' },
  });
  expect(mocks.getUser).toHaveBeenCalledWith('expired-session');
  expect(mocks.executeRead).not.toHaveBeenCalled();
});

it('denies a signed-in reader when the event management query grants no access', async () => {
  mocks.getRequest.mockReturnValue(
    new Request('https://app.test', { headers: { Authorization: 'Bearer attendee-session' } })
  );
  mocks.getUser.mockResolvedValue({ data: { user: { id: 'attendee' } }, error: null });
  mocks.run.mockResolvedValue(undefined);

  await expect(eventProtocolPreviewFn(input)).rejects.toMatchObject({
    payload: { code: 'permission_denied' },
  });
  expect(mocks.run).toHaveBeenCalledTimes(3);
  expect(mocks.buildSnapshot).not.toHaveBeenCalled();
});

it('returns a private preview of the saved draft to an authenticated event manager', async () => {
  mocks.getRequest.mockReturnValue(
    new Request('https://app.test', { headers: { Authorization: 'Bearer organizer-session' } })
  );
  mocks.getUser.mockResolvedValue({ data: { user: { id: 'organizer' } }, error: null });
  mocks.run
    .mockResolvedValueOnce({ id: eventId })
    .mockResolvedValueOnce(undefined)
    .mockResolvedValueOnce({ draft_revision: 2 });

  await expect(eventProtocolPreviewFn(input)).resolves.toEqual({
    snapshot,
    revision: 2,
    hash: 'a'.repeat(64),
  });
  expect(mocks.getUser).toHaveBeenCalledWith('organizer-session');
  expect(mocks.setResponseHeader).toHaveBeenCalledWith('Cache-Control', 'private, no-store');
  expect(mocks.buildSnapshot).toHaveBeenCalledWith({ run: mocks.run }, eventId);
});
