import { beforeEach, expect, it, vi } from 'vitest';
import { eventCohostInvitationPreviewsFn } from '../event-cohost-invitation-previews';

const mocks = vi.hoisted(() => ({
  getRequest: vi.fn(),
  getSession: vi.fn(),
  setResponseHeader: vi.fn(),
  executeRead: vi.fn(),
  managedCohosts: vi.fn(),
  applyEventAccess: vi.fn(),
  run: vi.fn(),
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
vi.mock('@/lib/supabase/server', () => ({ getSession: mocks.getSession }));
vi.mock('@/zero/events/queries', () => ({ cohostGroupsManagedByGroup: mocks.managedCohosts }));
vi.mock('@/zero/rbac/query-access', () => ({ applyEventQueryAccess: mocks.applyEventAccess }));
vi.mock('@/server/zero-mutate', () => ({ executeZeroRead: mocks.executeRead }));

const groupId = 'c95afd7d-e99b-4bfc-b0ef-342787549afb';

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getRequest.mockReturnValue(
    new Request('https://app.test', {
      headers: { Authorization: 'Bearer manager-session' },
    })
  );
  mocks.executeRead.mockImplementation(work => work({ run: mocks.run }));
  mocks.getSession.mockResolvedValue({ user: { id: 'manager' } });
});

it('returns a permission error without accessing invitations when the request is unauthenticated', async () => {
  mocks.getSession.mockResolvedValue(null);

  await expect(eventCohostInvitationPreviewsFn({ data: { groupId } })).rejects.toMatchObject({
    payload: { code: 'permission_denied' },
  });
  expect(mocks.executeRead).not.toHaveBeenCalled();
});

it('uses the group management query and returns only the details needed for an invitation', async () => {
  const query = { related: vi.fn().mockReturnThis() };
  mocks.managedCohosts.mockReturnValue(query);
  mocks.run.mockResolvedValue([
    {
      id: 'invitation',
      event: { title: 'Cohosted event', start_date: 123, description: 'Private description' },
      inviting_group: { name: 'Inviting group', description: 'Private group description' },
    },
    { id: 'incomplete', event: null, inviting_group: { name: 'Inviting group' } },
  ]);

  await expect(eventCohostInvitationPreviewsFn({ data: { groupId } })).resolves.toEqual([
    {
      id: 'invitation',
      title: 'Cohosted event',
      imageUrl: null,
      startDate: 123,
      primaryGroupName: 'Inviting group',
    },
  ]);
  expect(mocks.getSession).toHaveBeenCalledWith(mocks.getRequest.mock.results[0].value);
  expect(mocks.managedCohosts).toHaveBeenCalledWith(groupId, 'manager');
  expect(query.related.mock.calls).toEqual([['event'], ['inviting_group']]);
  expect(mocks.setResponseHeader).toHaveBeenCalledWith('Cache-Control', 'private, no-store');
});

it('includes event images only for events readable by the manager', async () => {
  const query = { related: vi.fn().mockReturnThis() };
  const accessQuery = {};
  mocks.managedCohosts.mockReturnValue(query);
  mocks.applyEventAccess.mockReturnValue(accessQuery);
  mocks.run
    .mockResolvedValueOnce([
      {
        id: 'readable-invitation',
        event: { id: 'readable', title: 'Readable event', image_url: '/readable.png' },
        inviting_group: { name: 'Inviting group' },
      },
      {
        id: 'restricted-invitation',
        event: { id: 'restricted', title: 'Restricted event', image_url: '/restricted.png' },
        inviting_group: { name: 'Inviting group' },
      },
    ])
    .mockResolvedValueOnce([{ id: 'readable', image_url: '/readable.png' }]);

  await expect(eventCohostInvitationPreviewsFn({ data: { groupId } })).resolves.toMatchObject([
    { id: 'readable-invitation', title: 'Readable event', imageUrl: '/readable.png' },
    { id: 'restricted-invitation', title: 'Restricted event', imageUrl: null },
  ]);
  expect(mocks.applyEventAccess).toHaveBeenCalledWith(expect.anything(), 'manager');
  expect(mocks.run).toHaveBeenNthCalledWith(2, accessQuery);
});
