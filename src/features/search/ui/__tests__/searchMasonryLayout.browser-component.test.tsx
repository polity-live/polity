import { laneAttributes, rowAttributes, type LayoutHost } from '@rocicorp/zero-virtual/react';
import { render } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { handleSearchResultsKeyDown } from '../searchResultsKeyboard';
import { searchMasonryLayout } from '../../logic/searchMasonryLayout';

function Grid({ keys }: { keys: string[][] }) {
  return (
    <div style={{ display: 'flex', paddingTop: 4 }}>
      {keys.map((rows, lane) => (
        <div key={lane} {...laneAttributes(lane)}>
          {rows.map((id, index) => (
            <div key={id} {...rowAttributes(index, id)} style={{ height: 100 }}>
              {id}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

it('keeps restored offsets while landing, then aligns a settled first page and saves its new positions', () => {
  const view = render(<Grid keys={[['a'], ['b']]} />);
  const host: LayoutHost = {
    el: view.container,
    keys: ['a', 'b'],
    listContextParams: {},
    rows: {
      anchor: { kind: 'forward', index: 0 },
      pageSize: 2,
      rowAt: i => ['a', 'b'][i],
      complete: true,
      rowsEmpty: false,
      permalinkNotFound: false,
      lookup: null,
      rowsLength: 2,
      atStart: true,
      atEnd: true,
      firstRowIndex: 0,
    },
    estimate: 100,
    estimatedTotal: 2,
    lanes: 2,
    settled: true,
    landing: true,
    pendingJump: 0,
    restoreScrollTop: 0,
    scrollTop: 0,
    reportedScrollTop: 0,
    viewportTop: view.container.getBoundingClientRect().top,
    viewportHeight: 600,
    compensate: vi.fn(),
    rerender: vi.fn(),
  };
  const layout = searchMasonryLayout(host);
  layout.restore([
    { keys: ['a'], offset: 105 },
    { keys: ['b'], offset: 0 },
  ]);
  layout.lanes();
  layout.afterRender();
  const diff = () =>
    view.getByText('a').getBoundingClientRect().top -
    view.getByText('b').getBoundingClientRect().top;
  expect(diff()).toBe(105);
  Object.assign(host, {
    landing: false,
    restoreScrollTop: null,
    scrollTop: 40,
    reportedScrollTop: 40,
  });
  layout.afterRender();
  expect(diff()).toBe(105);
  Object.assign(host, { scrollTop: 0, reportedScrollTop: 0 });
  layout.afterRender();
  expect(diff()).toBe(0);
  expect(layout.save()).toEqual([
    { keys: ['a'], offset: 4 },
    { keys: ['b'], offset: 4 },
  ]);
  const version = layout.version;
  layout.afterRender();
  expect(layout.version).toBe(version);
  expect(host.compensate).not.toHaveBeenCalled();
});

it('keeps focus in the masonry when moving between uneven rows and columns', async () => {
  const preview = vi.fn();
  const view = render(
    <div
      onKeyDown={handleSearchResultsKeyDown}
      style={{ width: 460, height: 300, overflow: 'auto' }}
    >
      <div data-search-masonry={2} style={{ display: 'flex' }}>
        {[
          [80, 140, 180],
          [190, 210],
        ].map((heights, col) => (
          <div {...laneAttributes(col)} key={col} style={{ flex: 1 }}>
            {heights.map((height, index) => {
              const id = col + '-' + index;
              return (
                <div key={id} style={{ height }} data-search-document-id={id}>
                  <a data-link-surface-primary href={'/' + id}>
                    Card {id}
                  </a>
                  <div data-timeline-card-header>
                    <h3>
                      <a href={'/' + id}>Title {id}</a>
                    </h3>
                  </div>
                  <button data-workspace-preview-button onClick={preview}>
                    Preview
                  </button>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
  view.getByText('Card 0-0').focus();
  await userEvent.keyboard('{ArrowDown}{ArrowRight}');
  expect(document.activeElement).toBe(view.getByText('Title 1-0'));
  await userEvent.keyboard('{ArrowRight}');
  expect(document.activeElement).toBe(view.getByText('Title 1-0'));
  await userEvent.keyboard('{ArrowDown}{ArrowLeft}');
  expect(document.activeElement).toBe(view.getByText('Title 0-2'));
  expect(view.container.firstElementChild!.scrollTop).toBeGreaterThan(0);
  await userEvent.keyboard('{ArrowUp} ');
  expect(document.activeElement).toBe(view.getByText('Title 0-1'));
  expect(preview).toHaveBeenCalledTimes(1);
  const control = view.getAllByRole('button')[1];
  control.focus();
  await userEvent.keyboard('{ArrowUp}');
  expect(document.activeElement).toBe(control);
});
