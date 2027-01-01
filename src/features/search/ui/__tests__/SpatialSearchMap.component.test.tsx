// @vitest-environment jsdom

import type { ReactNode } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { SearchDocument } from '../../types/search-document.types';
import type { SearchSpatialItem } from '../../logic/searchSpatial';
import { SpatialSearchMap } from '../SpatialSearchMap';

const { mockClusterProps, mockDivIcon, mockFlyTo, mockGetZoom, mockStopPropagation } = vi.hoisted(
  () => ({
    mockClusterProps: vi.fn(),
    mockDivIcon: vi.fn((options: unknown) => ({ options })),
    mockFlyTo: vi.fn(),
    mockGetZoom: vi.fn(() => 6),
    mockStopPropagation: vi.fn(),
  })
);

vi.mock('leaflet', () => ({
  DomEvent: {
    stopPropagation: mockStopPropagation,
  },
  default: {
    DomEvent: {
      stopPropagation: mockStopPropagation,
    },
    divIcon: mockDivIcon,
  },
  divIcon: mockDivIcon,
}));

vi.mock('react-leaflet-cluster', () => ({
  default: ({ children, ...props }: { children: ReactNode }) => {
    mockClusterProps(props);
    return <div data-testid="mock-marker-cluster-group">{children}</div>;
  },
}));

vi.mock('react-leaflet', () => ({
  MapContainer: ({ children }: { children: ReactNode }) => (
    <div data-testid="mock-map-container">{children}</div>
  ),
  Marker: ({
    children,
    eventHandlers,
    ref,
    title,
  }: {
    children?: ReactNode;
    ref?: (marker: { options: { title?: string }; getElement: () => HTMLElement } | null) => void;
    title?: string;
    eventHandlers?: {
      click?: (event: { originalEvent: Event }) => void;
      keydown?: (event: { originalEvent: KeyboardEvent }) => void;
      mouseover?: () => void;
    };
  }) => (
    <button
      type="button"
      data-testid="mock-spatial-marker"
      aria-label={title}
      ref={element => ref?.(element && { options: {}, getElement: () => element })}
      onClick={() => eventHandlers?.click?.({ originalEvent: new Event('click') })}
      onKeyDown={event => eventHandlers?.keydown?.({ originalEvent: event.nativeEvent })}
      onMouseEnter={() => eventHandlers?.mouseover?.()}
    >
      {children}
    </button>
  ),
  TileLayer: () => <div data-testid="mock-tile-layer" />,
  Tooltip: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  useMap: () => ({
    flyTo: mockFlyTo,
    getBounds: () => ({
      getEast: () => 15.5,
      getNorth: () => 55.2,
      getSouth: () => 47.2,
      getWest: () => 5.5,
    }),
    getZoom: mockGetZoom,
  }),
  useMapEvents: () => null,
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function createSpatialItem(overrides?: Partial<SearchSpatialItem>): SearchSpatialItem {
  const id = overrides?.id ?? 'event:event-1';

  return {
    id,
    document: { id, title: overrides?.title ?? 'Town hall' } as SearchDocument,
    type: overrides?.type ?? 'event',
    title: overrides?.title ?? 'Town hall',
    locationLabel: overrides?.locationLabel ?? 'Berlin',
    locationSource: overrides?.locationSource ?? 'event',
    coordinates: overrides?.coordinates ?? {
      latitude: 52.52,
      longitude: 13.405,
    },
  };
}

describe('SpatialSearchMap', () => {
  it('renders a map skeleton while map modules load', () => {
    render(
      <SpatialSearchMap
        items={[createSpatialItem()]}
        activeItem={null}
        center={[51.1657, 10.4515]}
        onBoundsChange={vi.fn()}
        onItemSelect={vi.fn()}
      />
    );

    expect(document.querySelector('[data-slot="map-panel-skeleton"]')).toBeTruthy();
    expect(screen.queryByText('generated.inline.1166_map_is_loading_5299ec7c')).toBeNull();
  });

  it('renders search markers through MarkerClusterGroup and forwards marker clicks', async () => {
    const onItemSelect = vi.fn();
    const onActiveDocumentChange = vi.fn();

    render(
      <SpatialSearchMap
        items={[createSpatialItem()]}
        activeItem={null}
        center={[51.1657, 10.4515]}
        onBoundsChange={vi.fn()}
        onActiveDocumentChange={onActiveDocumentChange}
        onItemSelect={onItemSelect}
      />
    );

    await screen.findByTestId('mock-marker-cluster-group');

    const clusterProps = mockClusterProps.mock.calls.at(-1)?.[0];
    expect(clusterProps).toMatchObject({
      chunkedLoading: true,
      maxClusterRadius: 44,
      showCoverageOnHover: false,
      spiderfyDistanceMultiplier: 1.15,
      spiderfyOnEveryZoom: false,
      spiderfyOnMaxZoom: true,
      zoomToBoundsOnClick: true,
    });

    const clusterIcon = clusterProps.iconCreateFunction({ getChildCount: () => 12 });
    expect(clusterIcon.options.html.querySelector('[aria-hidden="true"]').textContent).toBe('12');
    expect(clusterIcon.options.html.querySelector('.sr-only').textContent).toBe(
      'Show 12 results on the map'
    );

    const map = document.createElement('div');
    map.className = 'leaflet-container';
    const focusMap = vi.spyOn(map, 'focus');
    map.append(clusterIcon.options.html);
    const layer = { getElement: () => clusterIcon.options.html, fire: vi.fn() };
    const repeat = new KeyboardEvent('keydown', { key: ' ', repeat: true, cancelable: true });
    clusterProps.eventHandlers.clusterkeydown({ layer, originalEvent: repeat });
    clusterProps.eventHandlers.clusterkeydown({
      layer,
      originalEvent: new KeyboardEvent('keydown', { key: 'ArrowDown' }),
    });
    expect(repeat.defaultPrevented).toBe(true);
    expect(layer.fire).not.toHaveBeenCalled();

    const space = new KeyboardEvent('keydown', { key: ' ', cancelable: true });
    clusterProps.eventHandlers.clusterkeydown({ layer, originalEvent: space });
    expect(space.defaultPrevented).toBe(true);
    expect(layer.fire).toHaveBeenCalledOnce();
    expect(layer.fire).toHaveBeenCalledWith('click', { originalEvent: space }, true);
    expect(focusMap).toHaveBeenCalledWith({ preventScroll: true });

    const marker = screen.getByTestId('mock-spatial-marker');
    expect(marker.getAttribute('title')).toBe('Town hall');
    fireEvent.mouseEnter(marker);
    fireEvent.keyDown(marker, { key: 'ArrowDown' });
    fireEvent.keyDown(marker, { key: 'Enter', repeat: true });
    expect(onActiveDocumentChange).not.toHaveBeenCalled();
    expect(onItemSelect).not.toHaveBeenCalled();

    fireEvent.click(marker);
    fireEvent.keyDown(marker, { key: 'Enter' });
    expect(fireEvent.keyDown(marker, { key: ' ' })).toBe(false);

    expect(mockStopPropagation).toHaveBeenCalled();
    expect(onActiveDocumentChange).toHaveBeenCalledWith('event:event-1');
    expect(onItemSelect).toHaveBeenCalledWith('event:event-1');
    expect(onItemSelect).toHaveBeenCalledTimes(3);
  });

  it('centers the map when a list selection activates an item', async () => {
    const activeItem = createSpatialItem();

    render(
      <SpatialSearchMap
        items={[activeItem]}
        activeItem={activeItem}
        activeDocumentId={activeItem.id}
        center={[51.1657, 10.4515]}
        onBoundsChange={vi.fn()}
        onItemSelect={vi.fn()}
      />
    );

    await waitFor(() =>
      expect(mockFlyTo).toHaveBeenCalledWith([52.52, 13.405], 9, {
        animate: true,
        duration: 0.35,
      })
    );
  });
});
