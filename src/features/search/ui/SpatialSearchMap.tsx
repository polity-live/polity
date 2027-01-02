'use client';

import { type ComponentType, useEffect, useState } from 'react';
import {
  MapBoundsReporter,
  MapFocus,
  MapPointMarker,
} from '@/features/shared/ui/map/MapInteractions';

import {
  MapMarkers,
  useMapIcons,
  type MarkerClusterGroupProps,
} from '@/features/shared/ui/map/MapMarkers';
import { translate as translateText } from '@/features/shared/hooks/use-translation';
import { MapPanelSkeleton } from '@/features/shared/ui/feedback';
import { type SearchBounds, type SearchSpatialItem } from '../logic/searchSpatial';

type ReactLeafletModule = typeof import('react-leaflet');
type LeafletModule = typeof import('leaflet');
type LeafletDivIcon = import('leaflet').DivIcon;

interface SpatialSearchMapProps {
  items: SearchSpatialItem[];
  activeItem: SearchSpatialItem | null;
  activeDocumentId?: string | null;
  center: [number, number];
  onBoundsChange: (bounds: SearchBounds) => void;
  onActiveDocumentChange?: (documentId: string | null) => void;
  onItemSelect: (documentId: string) => void;
}

function SpatialSearchMapMessageView({ message }: { message: string }) {
  return (
    <div className="bg-muted/20 text-muted-foreground flex h-72 items-center justify-center rounded-lg border border-dashed px-4 text-center text-sm lg:h-full lg:min-h-0">
      {message}
    </div>
  );
}

function SpatialSearchMarkers({
  items,
  activeDocumentId,
  reactLeafletModule,
  MarkerClusterGroup,
  leafletModule,
  iconsByType,
  activeIcon,
  onActiveDocumentChange,
  onItemSelect,
}: {
  items: SearchSpatialItem[];
  activeDocumentId?: string | null;
  reactLeafletModule: ReactLeafletModule;
  MarkerClusterGroup: ComponentType<MarkerClusterGroupProps>;
  leafletModule: LeafletModule;
  iconsByType: Map<string, LeafletDivIcon>;
  activeIcon: LeafletDivIcon;
  onActiveDocumentChange?: (documentId: string | null) => void;
  onItemSelect: (documentId: string) => void;
}) {
  return (
    <MapMarkers MarkerClusterGroup={MarkerClusterGroup} leafletModule={leafletModule}>
      {items.map(item => {
        const isActive = item.id === activeDocumentId;
        const markerIcon = isActive ? activeIcon : iconsByType.get(item.type);
        if (!markerIcon) return null;

        return (
          <MapPointMarker
            key={item.id}
            item={item}
            isActive={isActive}
            icon={markerIcon}
            reactLeafletModule={reactLeafletModule}
            leafletModule={leafletModule}
            onActiveChange={onActiveDocumentChange}
            onItemSelect={onItemSelect}
          />
        );
      })}
    </MapMarkers>
  );
}

export function SpatialSearchMap({
  items,
  activeItem,
  activeDocumentId,
  center,
  onBoundsChange,
  onActiveDocumentChange,
  onItemSelect,
}: SpatialSearchMapProps) {
  const [reactLeafletModule, setReactLeafletModule] = useState<ReactLeafletModule | null>(null);
  const [leafletModule, setLeafletModule] = useState<LeafletModule | null>(null);
  const [MarkerClusterGroup, setMarkerClusterGroup] =
    useState<ComponentType<MarkerClusterGroupProps> | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    let isActive = true;

    const loadModules = async () => {
      try {
        const [nextReactLeafletModule, nextLeafletModule, nextMarkerClusterModule] =
          await Promise.all([
            import('react-leaflet'),
            import('leaflet'),
            import('react-leaflet-cluster'),
          ]);

        if (!isActive) return;

        setReactLeafletModule(nextReactLeafletModule);
        setLeafletModule(nextLeafletModule);
        setMarkerClusterGroup(
          () => nextMarkerClusterModule.default as ComponentType<MarkerClusterGroupProps>
        );
      } catch {
        if (isActive) {
          setLoadFailed(true);
        }
      }
    };

    void loadModules();

    return () => {
      isActive = false;
    };
  }, []);

  const { iconsByType, activeIcon } = useMapIcons(items, leafletModule);
  if (loadFailed) {
    return (
      <SpatialSearchMapMessageView
        message={translateText('common.locationPicker.unavailable', 'Map could not be loaded.')}
      />
    );
  }

  if (!reactLeafletModule || !leafletModule || !MarkerClusterGroup || !activeIcon) {
    return (
      <MapPanelSkeleton
        label={translateText('common.locationPicker.loading', 'Loading map...')}
        className="rounded-lg"
        heightClassName="h-72 lg:h-full lg:min-h-0"
      />
    );
  }

  const { MapContainer, TileLayer, useMap, useMapEvents } = reactLeafletModule;

  return (
    <div
      className="bg-background overflow-hidden rounded-lg border shadow-sm lg:h-full lg:min-h-0"
      data-testid="spatial-search-map"
      data-swipe-lock
    >
      <MapContainer
        center={center}
        zoom={items.length === 1 ? 10 : 6}
        className="h-72 w-full lg:h-full lg:min-h-0"
        attributionControl={false}
      >
        <TileLayer
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution="&copy; OpenStreetMap contributors"
        />
        <MapBoundsReporter
          useMap={useMap}
          useMapEvents={useMapEvents}
          onBoundsChange={onBoundsChange}
        />
        <MapFocus active={activeItem} useMap={useMap} />
        <SpatialSearchMarkers
          items={items}
          activeDocumentId={activeDocumentId}
          reactLeafletModule={reactLeafletModule}
          MarkerClusterGroup={MarkerClusterGroup}
          leafletModule={leafletModule}
          iconsByType={iconsByType}
          activeIcon={activeIcon}
          onActiveDocumentChange={onActiveDocumentChange}
          onItemSelect={onItemSelect}
        />
      </MapContainer>
    </div>
  );
}
