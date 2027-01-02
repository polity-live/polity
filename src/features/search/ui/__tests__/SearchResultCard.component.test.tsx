/* @vitest-environment jsdom */

import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useLanguageStore } from '@/features/shared/global-state/language.store';

const authorLookup = vi.hoisted(() => ({
  profile: undefined as { entity_type: string; title: string } | undefined,
  byId: vi.fn((args: { id: string }) => args),
}));

vi.mock('@rocicorp/zero/react', async importOriginal => ({
  ...(await importOriginal<typeof import('@rocicorp/zero/react')>()),
  useQuery: () => [authorLookup.profile],
}));
vi.mock('@/zero/queries', async importOriginal => {
  const original = await importOriginal<typeof import('@/zero/queries')>();
  return {
    ...original,
    queries: {
      ...original.queries,
      search: { ...original.queries.search, searchDocumentById: authorLookup.byId },
    },
  };
});

vi.mock('@tanstack/react-router', () => ({
  Link: ({ to, children, ...props }: { to: string; children: React.ReactNode }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));

import { SearchResultCard } from '../SearchResultCard';
import type { SearchDocument } from '../../types/search-document.types';

vi.mock('@/features/timeline/ui/LazyCardComponents', () => ({
  DynamicTimelineCard: ({
    cardProps,
    cardType,
    className,
  }: {
    cardProps: Record<string, unknown>;
    cardType: string;
    className?: string;
  }) => (
    <div data-testid="dynamic-card" data-card-type={cardType} data-card-class={className ?? ''}>
      {JSON.stringify(cardProps)}
    </div>
  ),
}));

afterEach(() => {
  cleanup();
});

beforeEach(() => {
  useLanguageStore.setState({ language: 'en' });
  authorLookup.profile = undefined;
  authorLookup.byId.mockClear();
});

function makeSearchDocument(overrides: Partial<SearchDocument> = {}): SearchDocument {
  return {
    id: 'search-doc-1',
    entity_id: 'group-1',
    entity_type: 'group',
    title: 'Civic Assembly',
    subtitle: null,
    summary: 'A group for civic work.',
    search_text: '',
    visibility: 'public',
    image_url: null,
    location_latitude: null,
    location_longitude: null,
    location_label: null,
    location_source: null,
    location_kind: null,
    location_place_id: null,
    location_boundary_source: null,
    location_geometry: null,
    location_bounds: null,
    created_at: Date.now(),
    updated_at: Date.now(),
    owner_user_id: null,
    group_id: null,
    card_payload: { type: 'group' },
    engagement_score: 0,
    trending_score: 0,
    topics: [],
    group: null,
    ...overrides,
  } as SearchDocument;
}

function readDynamicCardProps() {
  const card = screen.getByTestId('dynamic-card');
  return {
    card,
    props: JSON.parse(card.textContent || '{}') as Record<string, unknown>,
  };
}

describe('SearchResultCard', () => {
  it('uses the accessible indexed profile name for a statement without a byline', () => {
    const document = makeSearchDocument({
      id: 'statement:statement-1',
      entity_id: 'statement-1',
      entity_type: 'statement',
      owner_user_id: 'author-1',
      card_payload: { type: 'statement' },
    });
    const { rerender } = render(<SearchResultCard document={document} />);

    expect(readDynamicCardProps().props).toMatchObject({ statement: { authorName: '' } });
    expect(authorLookup.byId).toHaveBeenCalledWith({ id: 'user:author-1' });

    authorLookup.profile = { entity_type: 'user', title: 'Ada Lovelace' };
    rerender(<SearchResultCard document={{ ...document }} />);
    expect(readDynamicCardProps().props).toMatchObject({
      statement: { authorName: 'Ada Lovelace' },
    });

    authorLookup.byId.mockClear();
    rerender(<SearchResultCard document={{ ...document, subtitle: 'Published author' }} />);
    expect(readDynamicCardProps().props).toMatchObject({
      statement: { authorName: 'Published author' },
    });
    expect(authorLookup.byId).not.toHaveBeenCalled();
  });

  it('passes readable Todo targets to the card without turning indexed IDs into links', () => {
    render(
      <SearchResultCard
        document={makeSearchDocument({
          entity_type: 'todo',
          entity_id: 'todo-1',
          card_payload: { type: 'todo', metadata: { amendment_id: 'private-amendment' } },
          todo: { event: { id: 'event-1', title: 'Linked event' }, amendment: null },
        })}
      />
    );

    const { card, props } = readDynamicCardProps();
    expect(card.getAttribute('data-card-type')).toBe('todo');
    expect(props).toMatchObject({
      href: '/todos/todo-1',
      todo: { links: { event: { id: 'event-1', title: 'Linked event' }, amendment: null } },
    });
    expect(card.textContent).not.toContain('private-amendment');
  });
  it('projects tutorial search cards immediately while preserving equal normal user data', () => {
    const { rerender } = render(
      <SearchResultCard
        document={makeSearchDocument({
          title: 'Münchner Klimarat',
          summary: 'Transparente, vernetzte Klimapolitik für München.',
          tutorial_run_id: 'tutorial-run',
        })}
      />
    );

    expect(readDynamicCardProps().props).toMatchObject({
      group: { name: 'Munich Climate Council' },
    });
    expect(readDynamicCardProps().props).toMatchObject({
      group: { description: 'Transparent, connected climate policy for Munich.' },
    });

    act(() => {
      useLanguageStore.setState({ language: 'de' });
    });
    expect(readDynamicCardProps().props).toMatchObject({ group: { name: 'Münchner Klimarat' } });

    rerender(
      <SearchResultCard
        document={makeSearchDocument({
          title: 'Münchner Klimarat',
          summary: 'Eigene Gruppe',
          tutorial_run_id: null,
        })}
      />
    );
    act(() => {
      useLanguageStore.setState({ language: 'en' });
    });
    expect(readDynamicCardProps().props).toMatchObject({ group: { name: 'Münchner Klimarat' } });
    expect(readDynamicCardProps().props).toMatchObject({ group: { description: 'Eigene Gruppe' } });
  });

  it('renders the final card immediately from indexed content', () => {
    render(
      <SearchResultCard
        document={makeSearchDocument({
          topics: [{ topic: 'democracy' }],
          card_payload: { type: 'group', stats: { members: 12 } },
        })}
      />
    );
    const { card, props } = readDynamicCardProps();
    expect(card.getAttribute('data-card-type')).toBe('group');
    expect(props).toMatchObject({
      href: '/group/group-1',
      group: { name: 'Civic Assembly', description: 'A group for civic work.', memberCount: 12 },
    });
  });

  it('passes the URL of an indexed video to its player', () => {
    render(
      <SearchResultCard
        document={makeSearchDocument({
          entity_type: 'video',
          image_url: '/poster.jpg',
          card_payload: { type: 'video', video_url: '/recording.webm' },
        })}
      />
    );

    expect(readDynamicCardProps().props).toMatchObject({
      video: { thumbnailUrl: '/poster.jpg', videoUrl: '/recording.webm' },
    });
  });

  it('uses the shared timeline surface for content and actions without stretching virtual rows', () => {
    render(
      <SearchResultCard
        document={makeSearchDocument({
          card_payload: {
            type: 'group',
            stats: { members: 12 },
            tags: ['planning'],
          },
        })}
      />
    );

    const card = screen.getByTestId('dynamic-card');

    expect(card.getAttribute('data-card-type')).toBe('group');
    expect(card.getAttribute('data-card-class')).not.toContain('h-full');
    expect(card.getAttribute('data-card-class')).toContain('entity-search-card-no-spotlight');
    expect(card.getAttribute('data-card-class')).not.toContain('shadow-none');
    expect(card.getAttribute('data-card-class')).not.toContain('[data-timeline-card-actions]');
  });

  it.each([null, '   ', ' Civic Assembly '])(
    'omits empty and repeated summaries (%s) without printing the search index',
    summary => {
      render(
        <SearchResultCard
          document={makeSearchDocument({
            entity_type: 'todo',
            card_payload: { type: 'todo', status: 'pending' },
            summary,
            search_text: 'Civic Assembly pending medium',
          })}
        />
      );
      const { card, props } = readDynamicCardProps();
      expect(card.textContent).not.toContain('pending medium');
      expect(props.todo).not.toHaveProperty('description');
    }
  );

  it('keeps the event venue separate from the organizer link', () => {
    render(
      <SearchResultCard
        document={makeSearchDocument({
          entity_type: 'event',
          owner_user_id: 'host-1',
          subtitle: 'Gemeindehaus, Berlin',
          card_payload: { type: 'event', location: 'Gemeindehaus, Berlin' },
          summary: '  We will elect a chair.  ',
        })}
      />
    );
    const { props } = readDynamicCardProps();
    expect(props.event).toMatchObject({
      organizerId: 'host-1',
      location: 'Gemeindehaus, Berlin',
      description: 'We will elect a chair.',
    });
    expect(props.event).not.toHaveProperty('organizerName', 'Gemeindehaus, Berlin');
  });

  it('does not expose indexed user search text as the card bio', () => {
    render(
      <SearchResultCard
        document={makeSearchDocument({
          id: 'user:user-1',
          entity_id: 'user-1',
          entity_type: 'user',
          title: 'Vyb Shetty',
          summary: null,
          search_text: 'Vyb Shetty vyb.shetty@example.com',
          owner_user_id: 'user-1',
          card_payload: {
            type: 'user',
            handle: 'vyb',
          },
        })}
      />
    );

    const { card, props } = readDynamicCardProps() as {
      card: HTMLElement;
      props: { user?: { bio?: string } };
    };

    expect(card.getAttribute('data-card-type')).toBe('user');
    expect(props.user?.bio).toBeUndefined();
    expect(card.textContent).not.toContain('vyb.shetty@example.com');
  });

  it('keeps an explicit user bio from the search document summary', () => {
    render(
      <SearchResultCard
        document={makeSearchDocument({
          id: 'user:user-1',
          entity_id: 'user-1',
          entity_type: 'user',
          title: 'Vyb Shetty',
          summary: 'Community organizer',
          search_text: 'Vyb Shetty vyb.shetty@example.com Community organizer',
          owner_user_id: 'user-1',
          card_payload: {
            type: 'user',
            handle: 'vyb',
          },
        })}
      />
    );

    const { props } = readDynamicCardProps() as {
      card: HTMLElement;
      props: { user?: { bio?: string } };
    };

    expect(props.user?.bio).toBe('Community organizer');
  });

  it.each([
    {
      name: 'group',
      expectedCardType: 'group',
      expectedHref: '/group/group-1',
      document: makeSearchDocument(),
    },
    {
      name: 'blog',
      expectedCardType: 'blog',
      expectedHref: '/group/group-1/blog/blog-1',
      document: makeSearchDocument({
        id: 'blog:blog-1',
        entity_id: 'blog-1',
        entity_type: 'blog',
        group_id: 'group-1',
        owner_user_id: 'user-1',
        title: 'Budget Notes',
        card_payload: { type: 'blog' },
      }),
    },
    {
      name: 'todo',
      expectedCardType: 'todo',
      expectedHref: '/todos/todo-1',
      document: makeSearchDocument({
        id: 'todo:todo-1',
        entity_id: 'todo-1',
        entity_type: 'todo',
        title: 'Prepare agenda',
        card_payload: { type: 'todo' },
      }),
    },
    {
      name: 'video source entity',
      expectedCardType: 'video',
      expectedHref: '/statement/statement-1',
      expectedNestedProps: {
        video: {
          sourceId: 'statement-1',
          sourceType: 'statement',
        },
      },
      document: makeSearchDocument({
        id: 'timeline-event:video-1',
        entity_id: 'video-1',
        entity_type: 'video',
        title: 'Statement clip',
        image_url: 'https://example.com/thumb.jpg',
        card_payload: {
          type: 'video',
          entity_type: 'statement',
          entity_id: 'statement-1',
        },
      }),
    },
    {
      name: 'image permalink fallback',
      expectedCardType: 'image',
      expectedHref: '/search?result=timeline-event%3Aimage-1',
      document: makeSearchDocument({
        id: 'timeline-event:image-1',
        entity_id: 'image-1',
        entity_type: 'image',
        title: 'Photo',
        image_url: 'https://example.com/photo.jpg',
        card_payload: { type: 'image' },
      }),
    },
  ])('passes a canonical native href for $name search cards', testCase => {
    const view = render(<SearchResultCard document={testCase.document} />);

    const { card, props } = readDynamicCardProps();

    expect(card.getAttribute('data-card-type')).toBe(testCase.expectedCardType);
    expect(props.href).toBe(testCase.expectedHref);
    if ('expectedNestedProps' in testCase && testCase.expectedNestedProps) {
      expect(props).toMatchObject(testCase.expectedNestedProps);
    }

    view.unmount();
  });

  it('links unsupported fallback cards to their search result permalink', () => {
    render(
      <SearchResultCard
        document={makeSearchDocument({
          id: 'unknown:result-1',
          entity_id: 'result-1',
          entity_type: 'unknown',
          title: 'Loose result',
          card_payload: { type: 'unknown' },
        })}
      />
    );

    const hrefs = screen.getAllByRole('link').map(link => link.getAttribute('href'));

    expect(hrefs).toContain('/search?result=unknown%3Aresult-1');
  });

  it('passes election agenda navigation context from indexed search payloads', () => {
    render(
      <SearchResultCard
        document={makeSearchDocument({
          id: 'election:election-1',
          entity_id: 'election-1',
          entity_type: 'election',
          title: 'Board election',
          subtitle: 'open',
          summary: 'Elect a board member.',
          group_id: 'group-1',
          card_payload: {
            type: 'election',
            status: 'open',
            metadata: {
              event_id: 'event-1',
              agenda_item_id: 'agenda-1',
            },
          },
          group: { id: 'group-1', name: 'Civic Assembly' },
        })}
      />
    );

    const { card, props } = readDynamicCardProps() as {
      card: HTMLElement;
      props: {
        href?: string;
        election?: { agendaEventId?: string; agendaItemId?: string; groupId?: string };
      };
    };

    expect(card.getAttribute('data-card-type')).toBe('election');
    expect(props.href).toBe('/event/event-1/agenda/agenda-1');
    expect(props.election).toMatchObject({
      agendaEventId: 'event-1',
      agendaItemId: 'agenda-1',
      groupId: 'group-1',
    });
  });

  it('shows translated Studio labels without raw index text', () => {
    const document = makeSearchDocument({
      entity_id: 'project-1',
      entity_type: 'studio',
      title: 'g4',
      subtitle: 'single',
      summary: null,
      search_text: 'g4 single',
      card_payload: { type: 'studio' },
    });
    const view = render(<SearchResultCard document={document} />);
    expect(view.container.querySelector('[data-entity-mark=studio]')).toBeTruthy();
    expect(view.container.querySelector('[data-timeline-card-content]')).toBeNull();
    expect(screen.getByText('Studio project')).toBeTruthy();
    expect(screen.getByText('Single post')).toBeTruthy();
    expect(screen.queryByText('g4 single')).toBeNull();
    view.unmount();

    act(() => useLanguageStore.setState({ language: 'de' }));
    render(<SearchResultCard document={document} />);
    expect(screen.getByText('Studio-Projekt')).toBeTruthy();
    expect(screen.getByText('Einzelpost')).toBeTruthy();
  });

  it('labels an interactive Studio fallback card without displaying raw indexed text', () => {
    render(
      <SearchResultCard
        document={makeSearchDocument({
          entity_type: 'studio',
          entity_id: crypto.randomUUID(),
          title: 'Shared campaign',
          subtitle: 'campaign',
          summary: null,
          search_text: 'INTERNAL_INDEX_SENTINEL',
          card_payload: { type: 'studio' },
        })}
      />
    );
    expect(screen.getByText('Studio project')).toBeTruthy();
    expect(screen.getByText('Campaign')).toBeTruthy();
    expect(screen.queryByText('INTERNAL_INDEX_SENTINEL')).toBeNull();
    expect(screen.getByRole('link', { name: /Shared campaign/ }).getAttribute('href')).toContain(
      '/studio/'
    );
  });
});
