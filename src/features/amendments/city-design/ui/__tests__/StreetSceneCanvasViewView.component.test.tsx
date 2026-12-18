/* @vitest-environment jsdom */

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createCorridorCityDesignObject,
  createPointCityDesignObject,
} from '../../logic/cityDesignPlacement';
import { DEFAULT_CITY_DESIGN_OSM_LAYER_VISIBILITY } from '../../logic/cityDesignOsm';
import { createEmptyCityDesignState } from '../../state/cityDesignReducer';
import type { CityDesignStateV1 } from '../../types';
import {
  getBoundedCanvasPopoverPlacement,
  projectLocalPointToCanvasAnchor,
  CityDesignOsmPopover,
  StreetSceneCanvasViewView,
} from '../StreetSceneCanvasViewView';

afterEach(() => {
  cleanup();
});

beforeEach(() => {
  HTMLElement.prototype.scrollIntoView = vi.fn();
});

function renderCanvasView(
  overrides: Partial<Parameters<typeof StreetSceneCanvasViewView>[0]> = {}
) {
  const tree = createPointCityDesignObject({
    id: 'tree-123456',
    type: 'tree',
    point: { x: 0, z: 0 },
  });

  return render(
    <StreetSceneCanvasViewView
      design={createEmptyCityDesignState()}
      isLoadingOsm={false}
      placementMode={null}
      placementPointCount={0}
      canFinishPathPlacement={false}
      selectedObject={tree}
      selectedObjectCostLine={null}
      selectedOsmWay={null}
      interactionMode="place"
      readOnly={false}
      onFinishPathPlacement={vi.fn()}
      onCancelPlacement={vi.fn()}
      onObjectSelect={vi.fn()}
      onOsmWaySelect={vi.fn()}
      onObjectVisibilityChange={vi.fn()}
      onOsmWayHide={vi.fn()}
      onPropertyChange={vi.fn()}
      onWidthChange={vi.fn()}
      onRotationChange={vi.fn()}
      onUnitCostChange={vi.fn()}
      onDeleteObject={vi.fn()}
      canvasRef={{ current: null }}
      loadFailed={false}
      {...overrides}
    />
  );
}

function createTestDesign(overrides: Partial<CityDesignStateV1> = {}): CityDesignStateV1 {
  const baseDesign = createEmptyCityDesignState();
  return {
    ...baseDesign,
    ...overrides,
  };
}

describe('StreetSceneCanvasViewView', () => {
  it('fills the supplied container without imposing a fixed canvas height', () => {
    const { container } = renderCanvasView({ fillContainer: true });
    expect(container.querySelector('canvas')?.classList.contains('h-full')).toBe(true);
    expect(container.querySelector('canvas')?.classList.contains('min-h-0')).toBe(true);
    const workspace = container.querySelector('[data-tutorial-anchor="city-design-map-canvas"]');
    expect(workspace?.classList.contains('h-full')).toBe(true);
    expect(workspace?.classList.contains('min-h-0')).toBe(true);
  });
  it('focuses the selected design object explicitly in the read-only inspector', async () => {
    const onObjectFocus = vi.fn();
    renderCanvasView({ onObjectFocus, readOnly: true });
    const focus = screen.getByRole('button', { name: 'Focus' });
    expect((focus as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(focus);
    expect(onObjectFocus).toHaveBeenCalledExactlyOnceWith('tree-123456');
    focus.focus();
    expect(document.activeElement).toBe(focus);
    await userEvent.keyboard('{Enter}');
    expect(onObjectFocus).toHaveBeenCalledTimes(2);
  });

  it('focuses the selected OSM feature explicitly in the read-only inspector', async () => {
    const onOsmWayFocus = vi.fn();
    renderCanvasView({
      selectedObject: null,
      selectedOsmWay: {
        id: 'focus-osm',
        kind: 'tree',
        geometryKind: 'point',
        point: { lat: 52.52, lon: 13.405 },
        tags: {},
      },
      onOsmWayFocus,
      readOnly: true,
    });
    const focus = screen.getByRole('button', { name: 'Focus' });
    expect((focus as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(focus);
    expect(onOsmWayFocus).toHaveBeenCalledExactlyOnceWith('focus-osm');
    focus.focus();
    expect(document.activeElement).toBe(focus);
    await userEvent.keyboard('{Enter}');
    expect(onOsmWayFocus).toHaveBeenCalledTimes(2);
  });

  it('tracks remote cursor overlays through the camera source without replacing the inspector', () => {
    let pose = { position: { x: 0, y: 75, z: 85 }, target: { x: 0, y: 0, z: 0 } };
    const listeners = new Set<() => void>();
    const source = {
      getSnapshot: () => pose,
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
    };
    const view = renderCanvasView({
      cameraPoseSource: source,
      remoteCursors: [
        {
          userId: 'peer',
          name: 'Peer',
          color: '#ff0000',
          layer: 'design',
          position: { x: 0, z: 0 },
        },
      ],
    });
    const cursor = screen.getByTestId('city-design-remote-cursor-peer');
    const initialLeft = cursor.style.left;
    const input = screen.getByRole('textbox', { name: 'Rotation' });
    input.focus();
    act(() => {
      pose = { position: { x: 20, y: 75, z: 85 }, target: { x: 20, y: 0, z: 0 } };
      listeners.forEach(listener => listener());
    });
    expect(cursor.style.left).not.toBe(initialLeft);
    expect(screen.getByRole('textbox', { name: 'Rotation' })).toBe(input);
    expect(document.activeElement).toBe(input);
    view.unmount();
    expect(listeners.size).toBe(0);
  });

  it('shows semantic OSM mapping and imports an exact feature as a planned change', () => {
    const onImportOsmWay = vi.fn();
    const onClose = vi.fn();
    const onHideOsmWay = vi.fn();
    render(
      <CityDesignOsmPopover
        osmWay={{
          id: 'charger-1',
          kind: 'utility',
          geometryKind: 'point',
          point: { lat: 52.52, lon: 13.405 },
          tags: { amenity: 'charging_station' },
          subkind: 'charging_station',
          mappedObjectType: 'charging_station',
          mappedProperties: { capacity: 2 },
          mappingConfidence: 'exact',
          renderProfile: 'utility',
          source: 'osm',
        }}
        readOnly={false}
        hideReadOnly={false}
        onClose={onClose}
        onHideOsmWay={onHideOsmWay}
        onImportOsmWay={onImportOsmWay}
      />
    );

    expect(screen.getByText('Charging station · Exact mapping')).not.toBeNull();
    fireEvent.click(
      document.querySelector<HTMLElement>(
        '[data-action-id="amendments.city-osm-popover.import.as-planned"]'
      ) as HTMLElement
    );
    fireEvent.click(
      document.querySelector<HTMLElement>(
        '[data-action-id="amendments.city-osm-popover.remove.from-map"]'
      ) as HTMLElement
    );
    fireEvent.click(
      document.querySelector<HTMLElement>(
        '[data-action-id="amendments.city-osm-popover.close.details"]'
      ) as HTMLElement
    );
    expect(onImportOsmWay).toHaveBeenCalledWith('charger-1');
    expect(onHideOsmWay).toHaveBeenCalledWith('charger-1');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('does not show the OSM loading bar by default', () => {
    renderCanvasView({ selectedObject: null });

    expect(screen.queryByRole('progressbar', { name: 'Loading OSM data' })).toBeNull();
  });

  it('shows an optimistic loading bar while OSM data is loading', () => {
    renderCanvasView({ isLoadingOsm: true, selectedObject: null });

    const progressbar = screen.getByRole('progressbar', { name: 'Loading OSM data' });
    expect(progressbar.getAttribute('data-motion-style')).toBe('optimistic');
    const overlay = progressbar.closest('[data-slot="osm-loading-overlay"]');
    expect(overlay?.className).toContain('top-1/2');
    expect(overlay?.className).toContain('left-1/2');
    expect(overlay?.className).toContain('-translate-x-1/2');
    expect(overlay?.className).toContain('-translate-y-1/2');
  });

  it('renders a taller scroll-friendly canvas', () => {
    const { container } = renderCanvasView({ selectedObject: null });

    expect(container.querySelector('canvas')?.className).toContain('h-[42rem]');
    expect(
      container.querySelector('[data-tutorial-anchor="city-design-map-canvas"]')
    ).not.toBeNull();
  });

  it('renders non-interactive remote cursors with their presence identity', () => {
    renderCanvasView({
      selectedObject: null,
      remoteCursors: [
        {
          userId: 'user-remote',
          name: 'Grace Hopper',
          color: '#2563eb',
          position: { x: 0, z: 0 },
          layer: 'design',
        },
      ],
    });

    const cursor = screen.getByTestId('city-design-remote-cursor-user-remote');
    expect(cursor.textContent).toContain('Grace Hopper');
    expect(cursor.getAttribute('style')).toContain('color: rgb(37, 99, 235)');
    expect(cursor.parentElement?.className).toContain('pointer-events-none');
  });

  it('shows a delete action for a selected placed object', () => {
    const onDeleteObject = vi.fn();
    renderCanvasView({ onDeleteObject });

    fireEvent.click(screen.getByRole('button', { name: /remove/i }));

    expect(onDeleteObject).toHaveBeenCalledWith('tree-123456');
  });

  it('dispatches selected-object popover actions through stable intents', () => {
    const sidewalk = createCorridorCityDesignObject({
      id: 'sidewalk-1',
      type: 'sidewalk',
      start: { x: 0, z: 0 },
      end: { x: 12, z: 0 },
      width: 2.4,
      overrides: {
        properties: {
          accessibility: true,
          deckElevationMeters: 0,
          layerIndex: 0,
          pathType: 'sidewalk',
          structureKind: 'surface',
          surface: 'paving_stones',
        },
      },
    });
    const selectedObject = {
      ...sidewalk,
      cost: { ...sidewalk.cost, customUnitCostMinor: 12_345 },
      provenance: {
        source: 'osm' as const,
        featureId: 'osm-sidewalk-1',
        confidence: 'exact' as const,
      },
    };
    const onObjectSelect = vi.fn();
    const onPropertyChange = vi.fn();
    const onUnitCostChange = vi.fn();
    const onOsmImportUndo = vi.fn();
    const onObjectVisibilityChange = vi.fn();
    const onDeleteObject = vi.fn();
    renderCanvasView({
      selectedObject,
      onObjectSelect,
      onPropertyChange,
      onUnitCostChange,
      onOsmImportUndo,
      onObjectVisibilityChange,
      onDeleteObject,
    });

    const checkbox = document.querySelector<HTMLInputElement>(
      '[data-action-id="amendments.city-object-popover.toggle.object-property"]'
    );
    expect(checkbox).toBeTruthy();
    fireEvent.click(checkbox as HTMLInputElement);
    fireEvent.click(
      document.querySelector<HTMLElement>(
        '[data-action-id="amendments.city-object-popover.reset.unit-cost"]'
      ) as HTMLElement
    );
    fireEvent.click(
      document.querySelector<HTMLElement>(
        '[data-action-id="amendments.city-object-popover.undo.osm-import"]'
      ) as HTMLElement
    );
    fireEvent.click(
      document.querySelector<HTMLElement>(
        '[data-action-id="amendments.city-object-popover.toggle.visibility"]'
      ) as HTMLElement
    );
    fireEvent.click(
      document.querySelector<HTMLElement>(
        '[data-action-id="amendments.city-object-popover.delete.object"]'
      ) as HTMLElement
    );
    fireEvent.click(
      document.querySelector<HTMLElement>(
        '[data-action-id="amendments.city-inspector.close.window"]'
      ) as HTMLElement
    );

    expect(onPropertyChange).toHaveBeenCalledWith('sidewalk-1', 'accessibility', false);
    expect(onUnitCostChange).toHaveBeenCalledWith('sidewalk-1', null);
    expect(onOsmImportUndo).toHaveBeenCalledWith('osm-sidewalk-1');
    expect(onObjectVisibilityChange).toHaveBeenCalledWith('sidewalk-1', false);
    expect(onDeleteObject).toHaveBeenCalledWith('sidewalk-1');
    expect(onObjectSelect).toHaveBeenCalledWith(null);
  });

  it('dispatches selected-object property choices through stable popover actions', async () => {
    const building = createCorridorCityDesignObject({
      id: 'building-popover-1',
      type: 'building',
      start: { x: 0, z: 0 },
      end: { x: 8, z: 0 },
      width: 8,
    });
    const onPropertyChange = vi.fn();
    renderCanvasView({ selectedObject: building, onPropertyChange });

    const trigger = document.querySelector<HTMLElement>(
      '[data-action-id="amendments.city-object-popover.select.object-property"]'
    );
    expect(trigger).toBeTruthy();
    fireEvent.keyDown(trigger as HTMLElement, { key: 'Enter' });
    const option = await screen.findByRole('option', { name: 'Brick' });
    expect(option.getAttribute('data-action-id')).toBe(
      'amendments.city-object-popover.select.object-property-option'
    );
    fireEvent.click(option);

    expect(onPropertyChange).toHaveBeenCalled();
  });

  it('shows path placement controls while drawing curves', () => {
    const onFinishPathPlacement = vi.fn();
    const onCancelPlacement = vi.fn();
    renderCanvasView({
      selectedObject: null,
      placementMode: 'path',
      placementPointCount: 2,
      canFinishPathPlacement: true,
      onFinishPathPlacement,
      onCancelPlacement,
    });

    fireEvent.click(screen.getByRole('button', { name: /done/i }));
    fireEvent.click(screen.getByRole('button', { name: /cancel/i }));

    expect(
      document.querySelector('[data-action-id="amendments.city-canvas.finish.path-placement"]')
    ).toBeTruthy();
    expect(
      document.querySelector('[data-action-id="amendments.city-canvas.cancel.path-placement"]')
    ).toBeTruthy();

    expect(onFinishPathPlacement).toHaveBeenCalled();
    expect(onCancelPlacement).toHaveBeenCalled();
  });

  it('renders an accordion legend with placement presets', () => {
    const { container } = renderCanvasView({ selectedObject: null });
    const legendButton = screen.getByRole('button', { name: /legend/i });
    expect(legendButton.getAttribute('data-action-id')).toBe(
      'amendments.city-canvas.toggle.legend'
    );
    const legendRoot = legendButton.parentElement;

    expect(legendButton).not.toBeNull();
    expect(legendRoot?.parentElement?.className).toContain('inset-x-6');
    expect(legendRoot?.parentElement?.className).toContain('bottom-6');
    expect(legendRoot?.lastElementChild).toBe(legendButton);
    expect(screen.queryByText('Placement options')).toBeNull();

    fireEvent.click(legendButton);

    expect(screen.queryByText('Placement options')).not.toBeNull();
    expect(screen.queryAllByText('Office building')).toHaveLength(1);
    expect(screen.queryAllByText('Residential building')).toHaveLength(1);
    expect(screen.queryAllByText('Conifer tree')).toHaveLength(1);
    expect(screen.queryAllByText('Fruit tree')).toHaveLength(1);
    expect(screen.queryAllByText('Primary street')).toHaveLength(1);
    expect(screen.queryAllByText('Residential street')).toHaveLength(1);
    expect(screen.queryAllByTestId('city-design-legend-preview-building').length).toBeGreaterThan(
      1
    );
    expect(screen.queryAllByTestId('city-design-legend-preview-tree').length).toBeGreaterThan(1);
    expect(screen.queryAllByTestId('city-design-legend-preview-street').length).toBeGreaterThan(1);
    expect(screen.queryAllByTestId('city-design-legend-preview-car_lane').length).toBeGreaterThan(
      1
    );
    expect(
      container.querySelector('[data-legend-entry-id="planned-preset:building-office"]')
    ).not.toBeNull();
  });

  it('renders visible existing OSM feature layers in the legend', () => {
    const { container } = renderCanvasView({
      design: createTestDesign({
        osmSnapshot: {
          fetchedAt: 1,
          bbox: { south: 52.51, west: 13.4, north: 52.52, east: 13.41 },
          features: [
            {
              id: 'road-1',
              kind: 'road',
              geometryKind: 'line',
              points: [
                { lat: 52.51, lon: 13.4 },
                { lat: 52.52, lon: 13.41 },
              ],
            },
          ],
        },
      }),
      selectedObject: null,
    });

    fireEvent.click(screen.getByRole('button', { name: /legend/i }));

    expect(screen.queryByText('Existing')).not.toBeNull();
    expect(container.querySelector('[data-legend-entry-id="existing:road"]')).not.toBeNull();
  });

  it('keeps existing OSM filtering while placement presets remain visible', () => {
    renderCanvasView({
      design: createTestDesign({
        hiddenOsmFeatureIds: ['water-hidden'],
        osmLayerVisibility: {
          ...DEFAULT_CITY_DESIGN_OSM_LAYER_VISIBILITY,
          building: false,
          road: false,
        },
        osmSnapshot: {
          fetchedAt: 1,
          bbox: { south: 52.51, west: 13.4, north: 52.52, east: 13.41 },
          features: [
            {
              id: 'road-1',
              kind: 'road',
              geometryKind: 'line',
              points: [
                { lat: 52.51, lon: 13.4 },
                { lat: 52.52, lon: 13.41 },
              ],
            },
            {
              id: 'road-2',
              kind: 'road',
              geometryKind: 'line',
              points: [
                { lat: 52.511, lon: 13.4 },
                { lat: 52.521, lon: 13.41 },
              ],
            },
            {
              id: 'building-hidden-by-layer',
              kind: 'building',
              geometryKind: 'polygon',
              points: [
                { lat: 52.51, lon: 13.4 },
                { lat: 52.51, lon: 13.401 },
                { lat: 52.511, lon: 13.401 },
                { lat: 52.51, lon: 13.4 },
              ],
            },
            {
              id: 'water-hidden',
              kind: 'water',
              geometryKind: 'polygon',
              points: [
                { lat: 52.512, lon: 13.4 },
                { lat: 52.512, lon: 13.401 },
                { lat: 52.513, lon: 13.401 },
                { lat: 52.512, lon: 13.4 },
              ],
            },
          ],
        },
      }),
      selectedObject: null,
    });

    fireEvent.click(screen.getByRole('button', { name: /legend/i }));

    expect(screen.queryByText('Existing')).toBeNull();
    expect(screen.queryByText('Placement options')).not.toBeNull();
    expect(screen.queryByText('Office building')).not.toBeNull();
  });

  it('toggles legend entries through the accordion button', () => {
    renderCanvasView({ selectedObject: null });

    expect(screen.queryByText('Office building')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /legend/i }));

    expect(screen.queryByText('Office building')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /legend/i }));

    expect(screen.queryByText('Office building')).toBeNull();
  });

  it('renders selectable spatial change request overlays', () => {
    const onChangeRequestSelect = vi.fn();
    const tree = createPointCityDesignObject({
      id: 'tree-cr',
      type: 'tree',
      point: { x: 0, z: 0 },
    });

    renderCanvasView({
      design: createTestDesign({ objects: [tree] }),
      selectedObject: null,
      showChangeRequests: true,
      changeRequests: [
        {
          id: 'cr-add-tree',
          source_type: 'city_design_object',
          source_id: 'tree-cr',
          title: 'Add canopy tree',
          change_type: 'add',
        },
      ],
      onChangeRequestSelect,
    });

    const marker = screen.getByTestId('city-design-cr-marker-cr-add-tree');
    expect(marker.getAttribute('data-action-id')).toBe(
      'amendments.city-canvas.select.change-request-marker'
    );
    expect(marker.getAttribute('data-change-request-tone')).toBe('add');
    expect(marker.textContent).toContain('Add canopy tree');
    expect(marker.textContent).toContain('CR-');

    fireEvent.click(marker);

    expect(onChangeRequestSelect).toHaveBeenCalledWith('cr-add-tree');
  });

  it('places change request popovers inward near canvas edges', () => {
    expect(getBoundedCanvasPopoverPlacement({ leftPercent: 2, topPercent: 50 })).toMatchObject({
      leftPercent: 4,
      topPercent: 50,
      transform: 'translate(0, -50%)',
    });
    expect(getBoundedCanvasPopoverPlacement({ leftPercent: 98, topPercent: 90 })).toMatchObject({
      leftPercent: 96,
      topPercent: 90,
      transform: 'translate(-100%, -100%)',
    });
  });

  it('projects canvas anchors from the current scene camera pose', () => {
    const canvasSize = { width: 1000, height: 500 };
    const defaultPose = {
      position: { x: 0, y: 75, z: 85 },
      target: { x: 0, y: 0, z: 0 },
    };
    const pannedPose = {
      position: { x: 20, y: 75, z: 85 },
      target: { x: 20, y: 0, z: 0 },
    };

    const centeredAnchor = projectLocalPointToCanvasAnchor({ x: 0, z: 0 }, defaultPose, canvasSize);
    const pannedAnchor = projectLocalPointToCanvasAnchor({ x: 0, z: 0 }, pannedPose, canvasSize);

    expect(centeredAnchor?.leftPercent).toBeCloseTo(50, 1);
    expect(centeredAnchor?.topPercent).toBeCloseTo(50, 1);
    expect(pannedAnchor?.leftPercent).toBeLessThan(50);
  });
});
