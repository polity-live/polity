import { describe, expect, it } from 'vitest';

import { createCityDesignMapSelectionFromBbox } from '../../logic/cityDesignBbox';
import {
  createCorridorCityDesignObject,
  createPointCityDesignObject,
} from '../../logic/cityDesignPlacement';
import {
  cityDesignReducer,
  createEmptyCityDesignState,
  createInitialCityDesignEditorState,
} from '../cityDesignReducer';

describe('cityDesignReducer A04 priority branches', () => {
  const osmSnapshot = {
    fetchedAt: 123,
    bbox: { south: 52.5, west: 13.3, north: 52.6, east: 13.5 },
    features: [],
  };
  const mapSelection = createCityDesignMapSelectionFromBbox(osmSnapshot.bbox);

  it('adds the OSM snapshot to the current draft and clears the previous OSM selection', () => {
    const initial = createInitialCityDesignEditorState({
      ...createEmptyCityDesignState(),
      mapSelection,
    });
    const placing = cityDesignReducer(initial, { type: 'set_tool', objectType: 'bank' });
    const edited = cityDesignReducer(placing, {
      type: 'scene_pointer_down',
      id: 'new-bench',
      point: { x: 2, z: 3 },
    });
    const addressed = cityDesignReducer(edited, {
      type: 'set_selection_address',
      selectionAddress: { formatted: 'Updated address' },
    });
    const state = {
      ...addressed,
      selectedOsmWayId: 'way-1',
      selectedObjectFocusRequestKey: 4,
      selectedOsmFocusRequestKey: 5,
    };

    const next = cityDesignReducer(state, {
      type: 'set_osm_snapshot',
      mapSelection,
      expectedMapSelection: initial.design.mapSelection,
      osmSnapshot,
    });

    expect(next.design.origin).toEqual({ ...mapSelection.center, label: 'Updated address' });
    expect(next.design.objects).toEqual([
      expect.objectContaining({ id: 'new-bench', type: 'bank' }),
    ]);
    expect(next.design.osmSnapshot).toEqual(osmSnapshot);
    expect(next.selectedOsmWayId).toBeNull();
    expect(next.selectedObjectId).toBe('new-bench');
    expect(next.selectedObjectFocusRequestKey).toBe(4);
    expect(next.selectedOsmFocusRequestKey).toBe(0);
    expect(next.isDirty).toBe(true);
  });

  it('ignores a snapshot from an earlier map selection', () => {
    const initial = createInitialCityDesignEditorState({
      ...createEmptyCityDesignState(),
      mapSelection,
    });
    const moved = cityDesignReducer(initial, {
      type: 'set_map_context',
      mapSelection: createCityDesignMapSelectionFromBbox({ ...osmSnapshot.bbox, west: 13.35 }),
      invalidateOsm: true,
    });

    expect(
      cityDesignReducer(moved, {
        type: 'set_osm_snapshot',
        mapSelection,
        expectedMapSelection: initial.design.mapSelection,
        osmSnapshot,
      })
    ).toBe(moved);
  });

  it('updates corridor width and object unit cost through reducer actions', () => {
    const corridor = createCorridorCityDesignObject({
      id: 'corridor-1',
      type: 'parking_area',
      start: { x: 0, z: 0 },
      end: { x: 10, z: 0 },
      width: 4,
    });
    const point = createPointCityDesignObject({
      id: 'point-1',
      type: 'tree',
      point: { x: 2, z: 3 },
    });
    const initial = createInitialCityDesignEditorState({
      ...createEmptyCityDesignState(),
      objects: [corridor, point],
    });

    const resized = cityDesignReducer(initial, {
      type: 'update_object_width',
      objectId: corridor.id,
      width: 7,
    });
    const repriced = cityDesignReducer(resized, {
      type: 'update_object_unit_cost',
      objectId: point.id,
      unitCostMinor: 275,
    });

    expect(resized.design.objects[0].geometry).toMatchObject({ kind: 'corridor', width: 7 });
    expect(repriced.design.objects[1].cost.customUnitCostMinor).toBe(275);
    expect(repriced.isDirty).toBe(true);
  });

  it('preserves a different selection when deleting an object', () => {
    const selected = createPointCityDesignObject({
      id: 'selected',
      type: 'tree',
      point: { x: 0, z: 0 },
    });
    const deleted = createPointCityDesignObject({
      id: 'deleted',
      type: 'tree',
      point: { x: 1, z: 1 },
    });
    const state = {
      ...createInitialCityDesignEditorState({
        ...createEmptyCityDesignState(),
        objects: [selected, deleted],
      }),
      selectedObjectId: selected.id,
    };

    const next = cityDesignReducer(state, { type: 'delete_object', objectId: deleted.id });

    expect(next.design.objects).toEqual([selected]);
    expect(next.selectedObjectId).toBe(selected.id);
  });
});
