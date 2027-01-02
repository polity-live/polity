/* @vitest-environment jsdom */

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  reveal: vi.fn(),
  headerProps: undefined as Record<string, any> | undefined,
  filterProps: undefined as Record<string, any> | undefined,
  railProps: undefined as Record<string, any> | undefined,
  mapProps: undefined as Record<string, any> | undefined,
}));

vi.mock('@/features/shared/hooks/use-translation', () => ({
  useTranslation: () => ({
    t: (key: string, values?: any) =>
      values?.count !== undefined ? `${key}:${values.count}` : key,
  }),
}));
vi.mock('@/features/shared/hooks/useSwipeNavigation', () => ({
  useSwipeNavigation: () => ({ handlers: { 'data-swipe-handler': 'yes' } }),
}));
vi.mock('@/features/decision-terminal/ui/DecisionTerminal', () => ({
  DecisionTerminal: () => <div>Decision terminal</div>,
}));
vi.mock('@/features/statements/ui/StatementStoryCarousel', () => ({
  StatementStoryCarousel: () => <div>Stories</div>,
}));
vi.mock('../TimelineHeader', () => ({
  TimelineHeader: (props: Record<string, any>) => {
    mocks.headerProps = props;
    return <div>Header{props.actions}</div>;
  },
}));
vi.mock('../TimelineFilterPanel', () => ({
  TimelineFilterPanel: (props: Record<string, any>) => {
    mocks.filterProps = props;
    return <div>Filters</div>;
  },
}));
vi.mock('../../logic/scrollRailItemIntoView', () => ({ scrollRailItemIntoView: mocks.reveal }));
vi.mock('../CivicTimelineRail', () => ({
  CivicTimelineRail: (props: Record<string, any>) => {
    mocks.railProps = props;
    return <div>Rail</div>;
  },
}));
vi.mock('../CivicTimelineMap', () => ({
  CivicTimelineMap: (props: Record<string, any>) => {
    mocks.mapProps = props;
    return <div>Map</div>;
  },
}));
vi.mock('@/features/shared/ui/navigation/SmartLink', () => ({
  SmartLink: ({ children, href, ...props }: any) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
vi.mock('@/features/shared/ui/ui/button', () => ({
  Button: ({ children, ...props }: any) => <button {...props}>{children}</button>,
}));
vi.mock('@/features/shared/ui/status', () => ({
  BadgeControl: ({ children }: any) => <span>{children}</span>,
}));

import { ModernTimelineView } from '../ModernTimelineView';

function props(overrides: Record<string, any> = {}) {
  return {
    userId: 'user-1',
    mode: 'timeline',
    setMode: vi.fn(),
    filters: {
      sortBy: 'recent',
      contentTypes: ['event'],
      dateRange: 'all',
      topics: [],
      engagement: 'all',
    },
    setContentTypes: vi.fn(),
    toggleContentType: vi.fn(),
    setDateRange: vi.fn(),
    toggleTopic: vi.fn(),
    setEngagement: vi.fn(),
    showFilterPanel: false,
    setShowFilterPanel: vi.fn(),
    radiusKm: 25,
    setRadiusKm: vi.fn(),
    activeItemId: null,
    setActiveItemId: vi.fn(),
    decisionTerminal: { urgentCount: 2, decisions: [], isLoading: false },
    civicTimeline: {
      availableTopics: [],
      followedEntityIds: new Set<string>(),
      mapItems: [],
      discoverCount: 0,
      userCoordinates: { lat: 1, lng: 2 },
      sections: [],
      isLoading: false,
      items: [],
    },
    activeFilterCount: 0,
    hasActiveFilters: false,
    handleSortChange: vi.fn(),
    handleResetFilters: vi.fn(),
    handleMapItemSelect: vi.fn(),
    handleRailItemSelect: vi.fn(),
    ...overrides,
  };
}

beforeEach(() => {
  mocks.headerProps = undefined;
  mocks.filterProps = undefined;
  mocks.railProps = undefined;
  mocks.mapProps = undefined;
});
afterEach(cleanup);

describe('ModernTimelineView', () => {
  it('renders nothing without a user', () => {
    const { container } = render(
      <ModernTimelineView mapVisible {...(props({ userId: undefined }) as any)} />
    );
    expect(container.firstChild).toBeNull();
  });

  it('renders decisions mode', () => {
    render(
      <ModernTimelineView
        mapVisible
        {...(props({ mode: 'decisions', className: 'custom' }) as any)}
      />
    );
    expect(screen.getByText('Decision terminal')).toBeTruthy();
    expect(mocks.headerProps?.showTitle).toBe(false);
  });

  it('renders rich timeline state, filters, discovery, and virtualized query context', () => {
    const viewProps = props({
      showFilterPanel: true,
      civicTimeline: {
        availableTopics: ['climate'],
        followedEntityIds: new Set(['followed-group']),
        mapItems: [{ id: 'one' }],
        discoverCount: 3,
        userCoordinates: undefined,
        sections: [],
        isLoading: true,
        items: [{ id: 'one' }],
      },
      activeFilterCount: 2,
      hasActiveFilters: true,
      virtualizeTimeline: true,
    });
    render(<ModernTimelineView mapVisible {...(viewProps as any)} />);
    expect(screen.getByText('Filters')).toBeTruthy();
    expect(screen.getByText('features.timeline.around.discoverCount:3')).toBeTruthy();
    expect(screen.getByText('features.timeline.around.noUserLocation')).toBeTruthy();
    expect(screen.getByRole('link').getAttribute('href')).toBe('/search');
    expect(mocks.railProps?.queryContext).toEqual({
      contentTypes: ['event'],
      dateRange: 'all',
      followedEntityIds: new Set(['followed-group']),
    });
    mocks.headerProps?.onFilterClick();
    expect(viewProps.setShowFilterPanel).toHaveBeenCalledWith(expect.any(Function));
    mocks.filterProps?.onClose();
    expect(viewProps.setShowFilterPanel).toHaveBeenCalledWith(false);
  });

  it('filters the rail by the current viewport, preserves all pins and restores paging on hide', () => {
    const point = (id: string, latitude: number) => ({
      id,
      type: 'event',
      title: id,
      href: '/event/' + id,
      coordinates: { latitude, longitude: 13 },
      timestamp: new Date(),
      reason: 'subscribed',
    });
    const mapItems = [point('north', 53), point('south', 47)];
    const viewProps = props({
      radiusKm: 'all',
      virtualizeTimeline: true,
      civicTimeline: { ...props().civicTimeline, mapItems, items: mapItems },
    });
    const view = render(<ModernTimelineView mapVisible {...(viewProps as any)} />);
    const move = (south: number) =>
      act(() => mocks.mapProps!.onBoundsChange({ west: 11, east: 14, north: south + 2, south }));
    move(52);
    expect(mocks.railProps?.queryContext).toBeUndefined();
    expect(mocks.railProps?.sections[0].items).toEqual([mapItems[0]]);
    expect(mocks.mapProps?.items).toBe(mapItems);
    mocks.reveal.mockClear();
    act(() => mocks.mapProps?.onItemSelect(mapItems[0]));
    expect(mocks.reveal).not.toHaveBeenCalled();
    move(52.5);
    expect(mocks.reveal).toHaveBeenCalledExactlyOnceWith('north', 'instant');
    move(52.2);
    expect(mocks.reveal).toHaveBeenCalledTimes(1);
    move(46);
    expect(mocks.railProps?.sections[0].items).toEqual([mapItems[1]]);
    expect(mocks.railProps?.selectedMapItem).toBeUndefined();
    move(20);
    expect(mocks.railProps?.sections).toEqual([]);
    expect(mocks.mapProps?.items).toBe(mapItems);
    view.rerender(<ModernTimelineView mapVisible={false} {...(viewProps as any)} />);
    expect(mocks.railProps?.queryContext).toBeDefined();
  });

  it('renders lean timeline state without optional panels or links', () => {
    const { container } = render(<ModernTimelineView mapVisible {...(props() as any)} />);
    expect(screen.queryByText('Filters')).toBeNull();
    expect(screen.queryByText('features.timeline.around.noUserLocation')).toBeNull();
    expect(container.querySelector('a')).toBeNull();
    expect(mocks.railProps?.queryContext).toBeUndefined();
  });

  it('passes a selected discovery marker to the paged rail and removes it when filtered out', () => {
    const mappedGroup = { id: 'discover:group', title: 'Local group' };
    const viewProps = props({
      virtualizeTimeline: true,
      radiusKm: 'all',
      civicTimeline: { ...props().civicTimeline, mapItems: [mappedGroup] },
    });
    const view = render(<ModernTimelineView mapVisible {...(viewProps as any)} />);

    expect(mocks.railProps?.selectedMapItem).toBeUndefined();
    act(() => mocks.mapProps?.onItemSelect(mappedGroup));
    expect(mocks.railProps?.selectedMapItem).toBe(mappedGroup);
    expect(viewProps.handleMapItemSelect).toHaveBeenCalledWith(mappedGroup);
    expect(mocks.railProps?.queryContext).toBeDefined();

    view.rerender(
      <ModernTimelineView
        mapVisible
        {...({ ...viewProps, civicTimeline: { ...viewProps.civicTimeline, mapItems: [] } } as any)}
      />
    );
    expect(mocks.railProps?.selectedMapItem).toBeUndefined();
  });

  it.each([
    { radiusKm: 25, topics: [] },
    { radiusKm: 'all', topics: ['climate'] },
  ])('uses the filtered civic sections for $radiusKm and $topics', ({ radiusKm, topics }) => {
    const viewProps = props({
      virtualizeTimeline: true,
      radiusKm,
      filters: { ...props().filters, topics },
    });
    render(<ModernTimelineView {...(viewProps as any)} />);

    expect(mocks.railProps?.queryContext).toBeUndefined();
    expect(mocks.railProps?.sections).toBe(viewProps.civicTimeline.sections);
  });
});

it('keeps the map off until requested and explains missing locations compactly', () => {
  render(<ModernTimelineView {...(props() as any)} />);
  expect(mocks.mapProps).toBeUndefined();
  expect(screen.queryByText('common.workspace.noMappedActivity')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'common.workspace.showMap' }));
  expect(screen.getByText('common.workspace.noMappedActivity')).toBeTruthy();
  expect(mocks.mapProps).toBeUndefined();
});
