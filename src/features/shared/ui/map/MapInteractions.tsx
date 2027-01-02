'use client';
import type { LeafletEventHandlerFnMap, Marker as LeafletMarker } from 'leaflet';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { MapBounds } from '@/features/shared/logic/mapBounds';

type ReactLeafletModule = typeof import('react-leaflet');
interface Coordinates {
  latitude: number;
  longitude: number;
}

function toMapBounds(bounds: {
  getNorth: () => number;
  getSouth: () => number;
  getEast: () => number;
  getWest: () => number;
}): MapBounds {
  return {
    north: bounds.getNorth(),
    south: bounds.getSouth(),
    east: bounds.getEast(),
    west: bounds.getWest(),
  };
}

export function MapBoundsReporter({
  useMap,
  useMapEvents,
  onBoundsChange,
}: {
  useMap: ReactLeafletModule['useMap'];
  useMapEvents: ReactLeafletModule['useMapEvents'];
  onBoundsChange: (bounds: MapBounds) => void;
}) {
  const map = useMap();
  const timerRef = useRef<number | null>(null);

  const reportBounds = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }

    timerRef.current = window.setTimeout(() => {
      onBoundsChange(toMapBounds(map.getBounds()));
    }, 180);
  }, [map, onBoundsChange]);

  useEffect(() => {
    reportBounds();

    return () => {
      window.clearTimeout(timerRef.current as number);
    };
  }, [reportBounds]);

  useMapEvents({
    moveend: reportBounds,
    zoomend: reportBounds,
    resize: reportBounds,
  });

  return null;
}

export function MapFocus({
  active,
  useMap,
}: {
  active?: { coordinates?: Coordinates | null } | null;
  useMap: ReactLeafletModule['useMap'];
}) {
  const map = useMap();
  const latitude = active?.coordinates?.latitude;
  const longitude = active?.coordinates?.longitude;

  useEffect(() => {
    if (latitude === undefined || longitude === undefined) return;

    map.flyTo([latitude, longitude], Math.max(map.getZoom(), 9), {
      animate: true,
      duration: 0.35,
    });
  }, [latitude, longitude, map]);

  return null;
}

export function MapPointMarker({
  item,
  isActive,
  icon,
  reactLeafletModule,
  leafletModule,
  onActiveChange,
  onItemSelect,
}: {
  item: { id: string; title: string; locationLabel?: string | null; coordinates: Coordinates };
  isActive: boolean;
  icon: import('leaflet').DivIcon;
  reactLeafletModule: ReactLeafletModule;
  leafletModule?: typeof import('leaflet');
  onActiveChange?: (id: string | null) => void;
  onItemSelect: (id: string) => void;
}) {
  const { Marker, Tooltip } = reactLeafletModule;
  const { id, title, locationLabel } = item;
  const { latitude, longitude } = item.coordinates;
  // MarkerCluster removes and re-adds a marker when React Leaflet reports a new position.
  const position = useMemo<[number, number]>(() => [latitude, longitude], [latitude, longitude]);
  const updateTitle = useCallback(
    (marker: LeafletMarker | null) => {
      if (!marker) return;
      marker.options.title = title;
      marker.getElement()?.setAttribute('title', title);
    },
    [title]
  );
  // Hover must not pan the map. A move would fold a spiderfied cluster before selection.
  const eventHandlers = useMemo<LeafletEventHandlerFnMap>(() => {
    const selectMarker = (originalEvent?: Event) => {
      if (originalEvent) leafletModule?.DomEvent?.stopPropagation(originalEvent);
      onActiveChange?.(id);
      onItemSelect(id);
    };

    return {
      click: event => selectMarker(event?.originalEvent),
      keydown: ({ originalEvent }) => {
        if (originalEvent.key !== 'Enter' && originalEvent.key !== ' ') return;
        originalEvent.preventDefault();
        if (!originalEvent.repeat) selectMarker(originalEvent);
      },
    };
  }, [id, leafletModule, onActiveChange, onItemSelect]);

  return (
    <Marker
      position={position}
      icon={icon}
      title={title}
      ref={updateTitle}
      bubblingMouseEvents={false}
      eventHandlers={eventHandlers}
    >
      <Tooltip permanent={isActive} direction="top" offset={[0, -12]} opacity={1}>
        <div className="max-w-48">
          <div className="text-xs font-semibold">{title}</div>
          {locationLabel ? (
            <div className="text-muted-foreground text-[11px]">{locationLabel}</div>
          ) : null}
        </div>
      </Tooltip>
    </Marker>
  );
}
