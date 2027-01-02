import { type ComponentType, type ReactNode, useMemo } from 'react';
import type { Marker as LeafletMarker } from 'leaflet';
import { featureThemeMarkup, featureThemeValue } from '@/features/shared/theme';
import { translate as translateText } from '@/features/shared/hooks/use-translation';
type LeafletModule = typeof import('leaflet');
type LeafletDivIcon = import('leaflet').DivIcon;

interface ClusterKeyboardEvent {
  originalEvent: KeyboardEvent;
  layer: LeafletMarker;
}

export interface MarkerClusterGroupProps {
  children: ReactNode;
  chunkedLoading?: boolean;
  eventHandlers?: { clusterkeydown: (event: ClusterKeyboardEvent) => void };
  iconCreateFunction?: (cluster: { getChildCount: () => number }) => LeafletDivIcon;
  maxClusterRadius?: number;
  showCoverageOnHover?: boolean;
  spiderfyDistanceMultiplier?: number;
  spiderfyOnEveryZoom?: boolean;
  spiderfyOnMaxZoom?: boolean;
  spiderLegPolylineOptions?: {
    color: string;
    opacity: number;
    weight: number;
  };
  zoomToBoundsOnClick?: boolean;
}

export function getMarkerColor(type: string) {
  switch (type) {
    case 'vote':
    case 'election':
      return featureThemeValue('chartChartRendererDangerColor');
    case 'event':
    case 'agenda_item':
      return featureThemeValue('networkNetworkEdgeHelpersWarningColor');
    case 'amendment':
    case 'workflow':
    case 'todo':
      return featureThemeValue('chartChartRendererAccentColor');
    case 'group':
      return featureThemeValue('networkNetworkVisualHelpersSuccessColorAlpha');
    case 'statement':
    case 'blog':
    case 'user':
      return featureThemeValue('chartChartRendererInfoColor');
    default:
      return featureThemeValue('networkAmendmentPathVisualizationNeutralColorBeta');
  }
}

function clusterCountLabel(count: number) {
  return count > 99 ? '99+' : String(count);
}

function createClusterIcon(leafletModule: LeafletModule, cluster: { getChildCount: () => number }) {
  const count = cluster.getChildCount();
  const size = count > 99 ? 44 : count > 9 ? 40 : 34;
  const content = document.createElement('span');
  const badge = document.createElement('span');
  badge.setAttribute('aria-hidden', 'true');
  badge.className = 'polity-map-count';
  badge.textContent = clusterCountLabel(count);
  const label = document.createElement('span');
  label.className = 'sr-only';
  label.textContent = translateText('features.search.showMapCluster', { count });
  content.append(badge, label);

  return leafletModule.divIcon({
    className: 'polity-map-cluster',
    html: content,
    iconAnchor: [size / 2, size / 2],
    iconSize: [size, size],
  });
}

const clusterEventHandlers = {
  clusterkeydown: ({ originalEvent, layer }: ClusterKeyboardEvent) => {
    if (originalEvent.key !== ' ') return;
    originalEvent.preventDefault();
    if (originalEvent.repeat) return;

    const map = layer.getElement()?.closest<HTMLElement>('.leaflet-container');
    layer.fire('click', { originalEvent }, true);
    map?.focus({ preventScroll: true });
  },
};

export function MapMarkers({
  children,
  MarkerClusterGroup,
  leafletModule,
}: {
  children: ReactNode;
  MarkerClusterGroup?: ComponentType<MarkerClusterGroupProps>;
  leafletModule?: LeafletModule;
}) {
  const iconCreateFunction = useMemo(
    () =>
      leafletModule
        ? (cluster: { getChildCount: () => number }) => createClusterIcon(leafletModule, cluster)
        : undefined,
    [leafletModule]
  );
  const spiderLegPolylineOptions = useMemo(
    () => ({
      color: featureThemeValue('networkAmendmentPathVisualizationNeutralColorBeta'),
      opacity: 0.55,
      weight: 1,
    }),
    []
  );

  if (!MarkerClusterGroup || !leafletModule) return <>{children}</>;
  return (
    <MarkerClusterGroup
      chunkedLoading
      eventHandlers={clusterEventHandlers}
      iconCreateFunction={iconCreateFunction}
      maxClusterRadius={44}
      showCoverageOnHover={false}
      spiderfyDistanceMultiplier={1.15}
      spiderfyOnEveryZoom={false}
      spiderfyOnMaxZoom
      spiderLegPolylineOptions={spiderLegPolylineOptions}
      zoomToBoundsOnClick
    >
      {children}
    </MarkerClusterGroup>
  );
}
export function useMapIcons(
  items: readonly { type: string }[],
  leafletModule?: LeafletModule | null
) {
  const iconsByType = useMemo(() => {
    if (!leafletModule) return new Map<string, import('leaflet').DivIcon>();

    const icons = new Map<string, import('leaflet').DivIcon>();
    for (const item of items) {
      if (icons.has(item.type)) continue;
      const color = getMarkerColor(item.type);
      icons.set(
        item.type,
        leafletModule.divIcon({
          className: '',
          html: `<span style="display:block;width:18px;height:18px;border-radius:9999px;background:${color};border:2px solid white;box-shadow:0 1px 6px rgba(15,23,42,.35);"></span>`,
          iconAnchor: [9, 9],
          iconSize: [18, 18],
        })
      );
    }
    return icons;
  }, [items, leafletModule]);

  const activeIcon = useMemo(() => {
    if (!leafletModule) return null;

    return leafletModule.divIcon({
      className: '',
      html: featureThemeMarkup('timelineCivicTimelineMapMapMarkerMarkup'),
      iconAnchor: [12, 12],
      iconSize: [24, 24],
    });
  }, [leafletModule]);

  return { iconsByType, activeIcon };
}
