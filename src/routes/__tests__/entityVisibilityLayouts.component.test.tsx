/* @vitest-environment jsdom */

import { cleanup, render } from '@testing-library/react';
import { isNotFound, isRedirect } from '@tanstack/react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  access: vi.fn(),
  ownerEvidence: vi.fn(),
  query: vi.fn(),
  authUser: null as null | { id: string },
  guard: vi.fn(),
  params: { id: 'entity-1', entryId: 'entry-1' },
  preloadAmendment: vi.fn(),
  preloadBlog: vi.fn(),
  preloadEvent: vi.fn(),
  preloadGroup: vi.fn(),
  preloadUser: vi.fn(),
  zeroReady: true,
  pathname: '/group/entity-1',
}));

vi.mock('@tanstack/react-router', async importOriginal => ({
  ...(await importOriginal<typeof import('@tanstack/react-router')>()),
  useRouterState: ({ select }: { select: (state: unknown) => unknown }) =>
    select({ location: { pathname: mocks.pathname } }),
  createFileRoute: () => (options: Record<string, unknown>) => ({
    ...options,
    useParams: () => mocks.params,
  }),
  Outlet: () => <span data-testid="outlet" />,
}));
vi.mock('@/features/auth/EntityVisibilityGuard', () => ({
  EntityVisibilityGuard: (props: Record<string, unknown>) => {
    mocks.guard(props);
    return <div data-testid="guard">{props.children as React.ReactNode}</div>;
  },
}));
vi.mock('@/features/auth/hooks/useEntityRouteAccess', () => ({
  useEntityRouteAccess: (input: unknown, owner: unknown) => {
    mocks.ownerEvidence(owner);
    return mocks.access(input);
  },
}));
vi.mock('@/zero/observed-query', () => ({ useQuery: (query: unknown) => mocks.query(query) }));
vi.mock('@/providers/auth-provider', () => ({
  useAuth: () => ({ user: mocks.authUser }),
}));
vi.mock('@/providers/zero-ready-context', () => ({
  useZeroReady: () => mocks.zeroReady,
}));
vi.mock('@/zero/preloads', () => ({
  useAmendmentRouteFamilyPreloads: (id: string) => mocks.preloadAmendment(id),
  useBlogRouteFamilyPreloads: (id: string) => mocks.preloadBlog(id),
  useEventRouteFamilyPreloads: (id: string) => mocks.preloadEvent(id),
  useGroupRouteFamilyPreloads: (id: string) => mocks.preloadGroup(id),
  useUserRouteFamilyPreloads: (id: string, ownProfile: boolean) =>
    mocks.preloadUser(id, ownProfile),
}));

import { Route as AmendmentRoute } from '../_authed/amendment/$id';
import { Route as BlogRoute } from '../_authed/blog/$id';
import { Route as EventRoute } from '../_authed/event/$id';
import { Route as GroupRoute } from '../_authed/group/$id';
import { Route as GroupBlogRoute } from '../_authed/group/$id/blog/$entryId';
import { Route as UserRoute } from '../_authed/user/$id';
import { Route as UserBlogRoute } from '../_authed/user/$id/blog/$entryId';

interface TestRoute {
  component: React.ComponentType;
}

const eventId = 'a2fcc138-cf2d-4174-a2c4-131437a54734';
const eventBeforeLoad = (
  EventRoute as unknown as {
    beforeLoad: (context: { params: { id: string }; location: { href: string } }) => void;
  }
).beforeLoad;

const entityRoutes = [
  [AmendmentRoute, 'amendment', mocks.preloadAmendment, 'entity-1', undefined],
  [BlogRoute, 'blog', mocks.preloadBlog, 'entity-1', undefined],
  [EventRoute, 'event', mocks.preloadEvent, 'entity-1', undefined],
  [GroupRoute, 'group', mocks.preloadGroup, 'entity-1', undefined],
  [GroupBlogRoute, 'blog', mocks.preloadBlog, 'entry-1', 'group'],
  [UserBlogRoute, 'blog', mocks.preloadBlog, 'entry-1', 'user'],
] as const;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.authUser = null;
  mocks.zeroReady = true;
  mocks.pathname = '/group/entity-1';
  mocks.access.mockReturnValue({ data: undefined, isLoading: false, error: null });
  mocks.query.mockReturnValue([undefined, { type: 'unknown' }]);
});

afterEach(() => cleanup());

describe('event route IDs', () => {
  it.each(['', '/agenda/item-1?tab=notes&filter=a%2Bb#item'])(
    'redirects an occurrence link%s',
    suffix => {
      const occurrenceId = `${eventId}_rrule_1`;

      expect.assertions(3);
      try {
        eventBeforeLoad({
          params: { id: occurrenceId },
          location: { href: `/event/${occurrenceId}${suffix}` },
        });
      } catch (error) {
        if (!isRedirect(error)) throw error;
        expect(error.status).toBe(307);
        expect(error.headers.get('Location')).toBe(`/event/${eventId}${suffix}`);
        expect(error.options.replace).toBe(true);
      }
    }
  );

  it('continues normally for a stored event ID', () => {
    expect(() =>
      eventBeforeLoad({ params: { id: eventId }, location: { href: `/event/${eventId}` } })
    ).not.toThrow();
  });

  it('handles a malformed event ID as not found', () => {
    expect.assertions(1);
    try {
      eventBeforeLoad({ params: { id: 'invalid' }, location: { href: '/event/invalid' } });
    } catch (error) {
      expect(isNotFound(error)).toBe(true);
    }
  });
});

describe('entity visibility route layouts', () => {
  it.each([
    [GroupRoute, 'group', 'owner_id', true],
    [EventRoute, 'event', 'creator_id', false],
    [AmendmentRoute, 'amendment', 'created_by_id', false],
  ] as const)(
    'passes authoritative ownership evidence through the %s layout',
    (route, entityType, ownerField, array) => {
      const row = { id: 'entity-1', visibility: 'private', [ownerField]: 'owner' };
      mocks.query.mockReturnValue([array ? [row] : row, { type: 'complete' }]);
      const Component = (route as unknown as TestRoute).component;
      render(<Component />);
      expect(mocks.ownerEvidence).toHaveBeenLastCalledWith({
        entityType,
        entityId: 'entity-1',
        ownerId: 'owner',
        visibility: 'private',
        complete: true,
      });
    }
  );
  it.each(entityRoutes)(
    'passes safe defaults through the %s route',
    (route, entityType, preload, entityId, parentType) => {
      const Component = (route as unknown as TestRoute).component;
      render(<Component />);

      expect(preload).toHaveBeenCalledWith(entityId);
      expect(mocks.access).toHaveBeenCalledWith({
        entityType,
        entityId,
        ...(parentType ? { parentType, parentId: 'entity-1' } : {}),
      });
      expect(mocks.guard).toHaveBeenLastCalledWith(
        expect.objectContaining({
          entityExists: false,
          hasError: false,
          isLoading: false,
          visibilities: [],
          canAccessPrivate: false,
        })
      );
    }
  );

  it.each(entityRoutes)(
    'forwards loaded private state and waits for Zero through the %s route',
    route => {
      mocks.zeroReady = false;
      mocks.access.mockReturnValue({
        data: { exists: true, visibilities: ['private'], canAccessPrivate: true },
        isLoading: false,
        error: new Error('offline'),
        recoveryDraft: { id: 'draft-1' },
      });
      const Component = (route as unknown as TestRoute).component;
      render(<Component />);

      expect(mocks.guard).toHaveBeenLastCalledWith(
        expect.objectContaining({
          entityExists: true,
          hasError: true,
          isLoading: true,
          visibilities: ['private'],
          canAccessPrivate: true,
          recoveryDraft: { id: 'draft-1' },
        })
      );
    }
  );

  it('handles anonymous, foreign and own user profiles', () => {
    const Component = (UserRoute as unknown as TestRoute).component;
    render(<Component />);
    expect(mocks.preloadUser).toHaveBeenLastCalledWith('entity-1', false);
    expect(mocks.guard).toHaveBeenLastCalledWith(
      expect.objectContaining({ canAccessPrivate: false })
    );
    cleanup();

    mocks.authUser = { id: 'other-user' };
    render(<Component />);
    expect(mocks.preloadUser).toHaveBeenLastCalledWith('entity-1', false);
    cleanup();

    mocks.authUser = { id: 'other-user' };
    mocks.zeroReady = true;
    mocks.access.mockReturnValue({
      data: { exists: true, visibilities: [] },
      isLoading: false,
      error: null,
    });
    render(<Component />);
    expect(mocks.guard).toHaveBeenLastCalledWith(expect.objectContaining({ isLoading: false }));
    cleanup();

    mocks.authUser = { id: 'entity-1' };
    mocks.zeroReady = false;
    mocks.access.mockReturnValue({
      data: { exists: true, visibilities: ['members'] },
      isLoading: true,
      error: new Error('failed'),
    });
    render(<Component />);
    expect(mocks.preloadUser).toHaveBeenLastCalledWith('entity-1', true);
    expect(mocks.guard).toHaveBeenLastCalledWith(
      expect.objectContaining({
        entityExists: true,
        hasError: true,
        isLoading: true,
        visibilities: ['members'],
        canAccessPrivate: true,
      })
    );
  });

  it.each(['/group/entity-1/studio', '/group/entity-1/studio/project-1'])(
    'lets the Studio route check project visibility independently at %s',
    pathname => {
      mocks.pathname = pathname;
      mocks.access.mockReturnValue({
        data: { exists: true, visibilities: ['private'], canAccessPrivate: false },
        isLoading: false,
        error: null,
      });
      const Component = (GroupRoute as unknown as TestRoute).component;
      const view = render(<Component />);
      expect(view.getByTestId('outlet')).toBeTruthy();
      expect(mocks.guard).not.toHaveBeenCalled();
    }
  );
});
