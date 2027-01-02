'use client';

import { useMapIcons, type MarkerClusterGroupProps } from '@/features/shared/ui/map/MapMarkers';
export { getMarkerColor } from '@/features/shared/ui/map/MapMarkers';
import type { MapBounds } from '@/features/shared/logic/mapBounds';
import { useEffect, useState } from 'react';
import type { CivicTimelineItem } from '../logic/civicTimeline';
import { translate as translateText } from '@/features/shared/hooks/use-translation';
import { MapPanelSkeleton } from '@/features/shared/ui/feedback';
import { CivicTimelineMapView } from './CivicTimelineMapView';

type ReactLeafletModule = typeof import('react-leaflet');
type LeafletModule = typeof import('leaflet');

interface CivicTimelineMapProps {
  items: CivicTimelineItem[];
  activeItemId?: string | null;
  onActiveItemChange?: (itemId: string | null) => void;
  focusedItemId?: string | null;
  onBoundsChange?: (bounds: MapBounds) => void;
  onItemSelect?: (item: CivicTimelineItem) => void;
  loadModules?: CivicTimelineMapModuleLoader;
}

export type CivicTimelineMapModuleLoader = () => Promise<{
  reactLeafletModule: ReactLeafletModule;
  leafletModule: LeafletModule;
  MarkerClusterGroup?: React.ComponentType<MarkerClusterGroupProps>;
}>;

export async function loadCivicTimelineMapModules() {
  const [reactLeafletModule, leafletModule, cluster] = await Promise.all([
    import('react-leaflet'),
    import('leaflet'),
    import('react-leaflet-cluster'),
  ]);
  return {
    reactLeafletModule,
    leafletModule,
    MarkerClusterGroup: cluster.default as React.ComponentType<MarkerClusterGroupProps>,
  };
}

export function averageCenter(items: CivicTimelineItem[]): [number, number] {
  const mapItems = items.filter(
    (
      item
    ): item is CivicTimelineItem & { coordinates: NonNullable<CivicTimelineItem['coordinates']> } =>
      Boolean(item.coordinates)
  );
  if (mapItems.length === 0) {
    return [51.1657, 10.4515];
  }

  const totals = mapItems.reduce(
    (sum, item) => {
      const coordinates = item.coordinates;
      return {
        latitude: sum.latitude + coordinates.latitude,
        longitude: sum.longitude + coordinates.longitude,
      };
    },
    { latitude: 0, longitude: 0 }
  );

  return [totals.latitude / mapItems.length, totals.longitude / mapItems.length];
}

function CivicTimelineMapMessageView({ message }: { message: string }) {
  return (
    <div className="bg-muted/20 text-muted-foreground flex h-72 items-center justify-center rounded-lg border border-dashed px-4 text-center text-sm lg:h-[calc(100dvh-12rem)]">
      {message}
    </div>
  );
}

export function CivicTimelineMap({
  items,
  activeItemId,
  focusedItemId = activeItemId,
  onBoundsChange,
  onActiveItemChange,
  onItemSelect,
  loadModules = loadCivicTimelineMapModules,
}: CivicTimelineMapProps) {
  const [modules, setModules] = useState<Awaited<ReturnType<CivicTimelineMapModuleLoader>> | null>(
    null
  );
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    let isActive = true;

    const performModuleLoad = async () => {
      try {
        const loaded = await loadModules();
        if (isActive) setModules(loaded);
      } catch {
        if (isActive) {
          setLoadFailed(true);
        }
      }
    };

    void performModuleLoad();

    return () => {
      isActive = false;
    };
  }, [loadModules]);

  const { iconsByType, activeIcon } = useMapIcons(items, modules?.leafletModule);
  if (items.length === 0) {
    return (
      <CivicTimelineMapMessageView
        message={translateText('generated.inline.1165_no_mapped_activity_yet_caf1290e')}
      />
    );
  }

  if (loadFailed) {
    return (
      <CivicTimelineMapMessageView
        message={translateText('common.locationPicker.unavailable', 'Map could not be loaded.')}
      />
    );
  }

  if (!modules) {
    return (
      <MapPanelSkeleton
        label={translateText('common.locationPicker.loading', 'Loading map...')}
        className="rounded-lg"
        heightClassName="h-72 lg:h-[calc(100dvh-12rem)]"
      />
    );
  }

  const activeItem = items.find(item => item.id === focusedItemId) ?? null;

  return (
    <CivicTimelineMapView
      leafletModule={modules.leafletModule}
      MarkerClusterGroup={modules.MarkerClusterGroup}
      activeIcon={activeIcon as import('leaflet').DivIcon}
      activeItem={activeItem}
      activeItemId={activeItemId}
      center={averageCenter(items)}
      iconsByType={iconsByType}
      items={items}
      onActiveItemChange={onActiveItemChange}
      onItemSelect={onItemSelect}
      onBoundsChange={onBoundsChange}
      reactLeafletModule={modules.reactLeafletModule}
      zoom={items.length === 1 ? 10 : 6}
    />
  );
}
