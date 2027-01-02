import type { MapBounds } from '@/features/shared/logic/mapBounds';
import { MapBoundsReporter, MapPointMarker } from '@/features/shared/ui/map/MapInteractions';
import { MapMarkers, type MarkerClusterGroupProps } from '@/features/shared/ui/map/MapMarkers';
import type { CivicTimelineItem } from '../logic/civicTimeline';
import { CivicTimelineActiveMarkerContainer } from './CivicTimelineActiveMarkerContainer';

type ReactLeafletModule = typeof import('react-leaflet');

interface CivicTimelineMapViewProps {
  leafletModule?: typeof import('leaflet');
  MarkerClusterGroup?: React.ComponentType<MarkerClusterGroupProps>;
  items: CivicTimelineItem[];
  activeItemId?: string | null;
  activeItem: CivicTimelineItem | null;
  onActiveItemChange?: (itemId: string | null) => void;
  onBoundsChange?: (bounds: MapBounds) => void;
  onItemSelect?: (item: CivicTimelineItem) => void;
  reactLeafletModule: ReactLeafletModule;
  iconsByType: Map<string, import('leaflet').DivIcon>;
  activeIcon: import('leaflet').DivIcon;
  center: [number, number];
  zoom: number;
}

export function CivicTimelineMapView({
  items,
  activeItemId,
  activeItem,
  onActiveItemChange,
  onItemSelect,
  onBoundsChange,
  reactLeafletModule,
  leafletModule,
  MarkerClusterGroup,
  iconsByType,
  activeIcon,
  center,
  zoom,
}: CivicTimelineMapViewProps) {
  const { MapContainer, TileLayer, useMap } = reactLeafletModule;

  return (
    <div
      className="bg-background overflow-hidden rounded-lg border shadow-sm"
      data-testid="civic-timeline-map"
    >
      <MapContainer center={center} zoom={zoom} className="h-72 w-full lg:h-[calc(100dvh-12rem)]">
        <TileLayer
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution={
            '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          }
        />
        {onBoundsChange && (
          <MapBoundsReporter
            useMap={useMap}
            useMapEvents={reactLeafletModule.useMapEvents}
            onBoundsChange={onBoundsChange}
          />
        )}
        <CivicTimelineActiveMarkerContainer active={activeItem} useMap={useMap} />
        <MapMarkers leafletModule={leafletModule} MarkerClusterGroup={MarkerClusterGroup}>
          {items.map(item => {
            if (!item.coordinates) return null;

            const isActive = item.id === activeItemId;
            const markerIcon = isActive ? activeIcon : iconsByType.get(item.type);
            if (!markerIcon) return null;

            return (
              <MapPointMarker
                key={item.id}
                item={{ ...item, coordinates: item.coordinates }}
                isActive={isActive}
                icon={markerIcon}
                leafletModule={leafletModule}
                reactLeafletModule={reactLeafletModule}
                onActiveChange={onActiveItemChange}
                onItemSelect={() => onItemSelect?.(item)}
              />
            );
          })}
        </MapMarkers>
      </MapContainer>
    </div>
  );
}
