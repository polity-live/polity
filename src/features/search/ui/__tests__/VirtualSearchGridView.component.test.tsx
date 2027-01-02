/* @vitest-environment jsdom */

import { createRef } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { SearchDocument } from '../../types/search-document.types';
import { studioCover } from '@/features/shared/logic/studioCover';
import { VirtualSearchGridView } from '../VirtualSearchGridView';
import { handleSearchResultsKeyDown } from '../searchResultsKeyboard';
import { useCompactCard } from '@/features/shared/ui/collections/CollectionCard';
import { EntityListRow } from '@/features/shared/ui/collections/EntityListRow';

vi.mock('../SearchResultCard', () => ({
  SearchResultCard: ({ document }: { document: SearchDocument }) => {
    const compact = useCompactCard();
    return compact ? (
      <EntityListRow {...compact} />
    ) : (
      <div data-testid="search-result-card">{document.title}</div>
    );
  },
}));
vi.mock('@/features/shared/ui/navigation/SmartLink', () => ({
  SmartLink: ({ href, children }: any) => <a href={href}>{children}</a>,
}));
vi.mock('@/features/shared/ui/preview/WorkspacePreview', () => ({
  PreviewButton: () => <button>Preview</button>,
}));

afterEach(() => {
  cleanup();
});

describe('search results keyboard paging', () => {
  it('keeps focus in the results while paging and tabs to the first visible control', () => {
    render(
      <div role="region" aria-label="Results" tabIndex={0} onKeyDown={handleSearchResultsKeyDown}>
        <div data-search-document-id="previous">
          <a href="/group/previous">Previous result</a>
        </div>
        <div data-search-document-id="visible">
          <a href="/group/visible">Visible result</a>
        </div>
        <input aria-label="Edit result" />
      </div>
    );

    const region = screen.getByRole('region', { name: 'Results' });
    const previous = screen.getByRole('link', { name: 'Previous result' });
    const visible = screen.getByRole('link', { name: 'Visible result' });
    const editor = screen.getByRole('textbox', { name: 'Edit result' });
    vi.spyOn(region, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 100, 300, 250));
    vi.spyOn(previous, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 20, 200, 30));
    vi.spyOn(visible, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 120, 200, 30));

    editor.focus();
    fireEvent.keyDown(editor, { key: 'PageDown' });
    expect(document.activeElement).toBe(editor);

    previous.focus();
    fireEvent.keyDown(previous, { key: 'PageDown', shiftKey: true });
    expect(document.activeElement).toBe(previous);
    expect(fireEvent.keyDown(previous, { key: 'PageDown' })).toBe(true);
    expect(document.activeElement).toBe(region);
    expect(fireEvent.keyDown(region, { key: 'Tab' })).toBe(false);
    expect(document.activeElement).toBe(visible);
  });
});

describe('VirtualSearchGridView', () => {
  it('uses the same project artwork as Studio after a search reorders lanes', () => {
    const row = {
      id: 'hit-15',
      entity_id: 'p-6',
      entity_type: 'studio',
      title: 'Poster',
    } as SearchDocument;
    const props = {
      parentRef: createRef<HTMLDivElement>(),
      cells: [],
      totalHeight: 0,
      showNewResults: false,
      rowsEmpty: false,
      isComplete: true,
      newResultsLabel: 'New',
      emptyLabel: 'Empty',
      onJumpToTop: vi.fn(),
    };
    const grid = (lane: number) => (
      <VirtualSearchGridView
        {...props}
        masonry={{
          lanes: 2,
          items: [
            { key: row.id, index: lane, lane, row },
            {
              key: 'person',
              index: 1 - lane,
              lane: 1 - lane,
              row: { ...row, id: 'person', entity_type: 'user' },
            },
          ],
        }}
      />
    );
    const { container, rerender } = render(grid(0));
    const cover = studioCover('p-6');
    for (const lane of [0, 1]) {
      rerender(grid(lane));
      const match = container.querySelectorAll<HTMLElement>('[data-studio-tile]');
      expect(match).toHaveLength(1);
      expect(match[0].dataset.searchDocumentId).toBe(row.id);
      expect(match[0].dataset.studioTile).toBe(String(cover['data-studio-tile']));
      expect(match[0].dataset.studioMotif).toBe(String(cover['data-studio-motif']));
    }
    rerender(
      <VirtualSearchGridView
        {...props}
        cells={[{ key: row.id, index: 0, left: 0, top: 0, width: 400, document: row }]}
      />
    );
    expect(container.querySelector('[data-studio-tile]')).toBeNull();
  });
  it('renders compact placeholders and interactive compact results at the compact row height', () => {
    const { container } = render(
      <VirtualSearchGridView
        compact
        rowHeight={76}
        parentRef={createRef<HTMLDivElement>()}
        cells={[
          {
            key: 'placeholder',
            index: 0,
            top: 0,
            left: 0,
            width: 500,
            document: undefined,
          },
          {
            key: 'loaded',
            index: 1,
            top: 84,
            left: 0,
            width: 500,
            document: {
              id: 'task',
              entity_type: 'todo',
              entity_id: 'one',
              title: 'Plan meeting',
            } as SearchDocument,
          },
        ]}
        totalHeight={168}
        showNewResults={false}
        rowsEmpty={false}
        isComplete={false}
        newResultsLabel="New"
        emptyLabel="Empty"
        onJumpToTop={vi.fn()}
      />
    );
    expect(container.querySelector('[aria-hidden]')).toBeTruthy();
    expect(screen.getByRole('link').getAttribute('href')).toBe('/todos/one');
    expect(container.querySelector('[data-index="1"]')?.getAttribute('style')).toContain(
      'height: 76px'
    );
  });
  it('positions fixed-height search cards without entrance animations or measurements', () => {
    const document = {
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
      comment_count: 0,
      tutorial_run_id: null,
      topics: [],
      group: null,
    } as SearchDocument;

    const { container } = render(
      <VirtualSearchGridView
        parentRef={createRef<HTMLDivElement>()}
        cells={[
          {
            key: 'cell-4',
            index: 4,
            top: 20,
            left: 40,
            width: 320,
            document,
          },
        ]}
        totalHeight={400}
        showNewResults={false}
        rowsEmpty={false}
        isComplete
        newResultsLabel="New results"
        emptyLabel="No results"
        onJumpToTop={vi.fn()}
      />
    );

    const positionWrapper = container.querySelector('[data-index="4"]') as HTMLElement | null;
    const scrollContainer = container.querySelector('.overflow-auto') as HTMLElement | null;

    expect(scrollContainer?.dataset.testid).toBe('search-results-scroll');
    expect(scrollContainer?.className).toContain('scrollbar-hide');
    expect(scrollContainer?.className).toContain('h-full');
    expect(scrollContainer?.className).toContain('min-h-0');
    expect(scrollContainer?.className).not.toContain('100dvh');
    expect(positionWrapper).toBeTruthy();
    expect(positionWrapper?.style.left).toBe('40px');
    expect(positionWrapper?.style.top).toBe('20px');
    expect(positionWrapper?.style.height).toBe('360px');
    expect(positionWrapper?.dataset.searchDocumentId).toBe('search-doc-1');
    expect(screen.getByTestId('search-result-card').textContent).toBe('Civic Assembly');
    expect(container.querySelector('.civic-load-card-reveal')).toBeNull();
    expect(container.querySelector('.civic-page-reveal')).toBeNull();
  });

  it('jumps to newly available results through a stable focusable action', () => {
    const onJumpToTop = vi.fn();

    render(
      <VirtualSearchGridView
        parentRef={createRef<HTMLDivElement>()}
        cells={[]}
        totalHeight={0}
        showNewResults
        rowsEmpty={false}
        isComplete={false}
        newResultsLabel="New results"
        emptyLabel="No results"
        onJumpToTop={onJumpToTop}
      />
    );

    const action = screen.getByRole('button', { name: 'New results' });
    expect(action.getAttribute('data-action-id')).toBe('search.virtual-grid.jump-to-top');
    action.focus();
    expect(document.activeElement).toBe(action);
    fireEvent.click(action);

    expect(onJumpToTop).toHaveBeenCalledTimes(1);
  });
});
