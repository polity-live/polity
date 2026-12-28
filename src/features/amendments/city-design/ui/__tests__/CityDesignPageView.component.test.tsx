/* @vitest-environment jsdom */

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createEmptyCityDesignState } from '../../state/cityDesignReducer';
import { createPointCityDesignObject } from '../../logic/cityDesignPlacement';
import { CityDesignPageView } from '../CityDesignPageView';

vi.mock('@/features/editor/ui/OnlineCollaboratorAvatars', () => ({
  OnlineCollaboratorAvatars: () => null,
}));

vi.mock('@/features/shared/ui/ui/not-found', () => ({
  NotFound: () => <div>Not found</div>,
}));

vi.mock('@/features/shared/ui/ui/alert-dialog', () => {
  const Container = ({ children }: { children?: ReactNode }) => <>{children}</>;
  return {
    AlertDialog: ({
      children,
      onOpenChange,
    }: {
      children?: ReactNode;
      onOpenChange: (open: boolean) => void;
    }) => (
      <div>
        <button type="button" onClick={() => onOpenChange(true)}>
          Signal dialog open
        </button>
        <button type="button" onClick={() => onOpenChange(false)}>
          Signal dialog closed
        </button>
        {children}
      </div>
    ),
    AlertDialogAction: ({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) => (
      <button type="button" {...props}>
        {children}
      </button>
    ),
    AlertDialogCancel: ({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) => (
      <button type="button" {...props}>
        {children}
      </button>
    ),
    AlertDialogContent: Container,
    AlertDialogDescription: Container,
    AlertDialogFooter: Container,
    AlertDialogHeader: Container,
    AlertDialogTitle: Container,
  };
});

vi.mock('../StreetAreaPicker', () => ({
  StreetAreaPicker: ({
    onLoadOsm,
    onOpenChange,
  }: {
    onLoadOsm: () => void;
    onOpenChange?: (open: boolean) => void;
  }) => (
    <>
      <button type="button" onClick={() => onOpenChange?.(false)}>
        Collapse map section
      </button>
      <button type="button" onClick={onLoadOsm}>
        Load OSM from picker
      </button>
    </>
  ),
}));

vi.mock('../StreetCostSummaryView', () => ({
  StreetCostSummaryView: () => <div data-testid="cost-summary" />,
}));

vi.mock('../CityDesignTopBarView', () => ({
  CityDesignTopBarView: ({
    areaPickerContent,
    areaPickerOpen,
    onAreaPickerOpenChange,
    onObjectCategoryDelete,
    workspace,
    collaboration,
    isDirty,
  }: {
    workspace: {
      title: string;
      selectionAddressLabel: string;
      osmWayCount: number;
      help: ReactNode;
    };
    collaboration: {
      onChangeRequestSelect: (id: string | null) => void;
      onChangeRequestColorModeChange: (mode: 'natural') => void;
    };
    isDirty: boolean;
    areaPickerContent: ReactNode;
    areaPickerOpen: boolean;
    onAreaPickerOpenChange: (open: boolean) => void;
    onObjectCategoryDelete: (category: 'greenery') => void;
  }) => (
    <div data-testid="city-design-topbar">
      <span>{areaPickerOpen ? 'area picker open' : 'area picker closed'}</span>
      <button type="button" onClick={() => onAreaPickerOpenChange(true)}>
        Open map dialog
      </button>
      <button type="button" onClick={() => onObjectCategoryDelete('greenery')}>
        Delete greenery
      </button>
      <span>{workspace.title}</span>
      <span>{workspace.selectionAddressLabel}</span>
      <span>{workspace.osmWayCount} existing</span>
      <span data-testid="toolbar-save-state" data-dirty={String(isDirty)} />
      {workspace.help}
      <button type="button" onClick={() => collaboration.onChangeRequestSelect('cr-1')}>
        Select CR
      </button>
      <button type="button" onClick={() => collaboration.onChangeRequestSelect(null)}>
        Clear CR
      </button>
      <button type="button" onClick={() => collaboration.onChangeRequestColorModeChange('natural')}>
        Set natural colors
      </button>
      {areaPickerOpen ? areaPickerContent : null}
    </div>
  ),
}));

vi.mock('../StreetSceneCanvasView', () => ({
  StreetSceneCanvasView: ({
    initialLegendOpen,
    fillContainer,
    onOsmWayImport,
    onOsmImportUndo,
    onChangeRequestTitleChange,
  }: {
    initialLegendOpen: boolean;
    fillContainer: boolean;
    onOsmWayImport: (id: string) => void;
    onOsmImportUndo: (id: string) => void;
    onChangeRequestTitleChange?: (id: string, title: string) => void;
  }) => (
    <div
      data-testid="street-scene-canvas"
      data-initial-legend-open={String(initialLegendOpen)}
      data-fill-container={String(fillContainer)}
      data-can-rename-request={String(Boolean(onChangeRequestTitleChange))}
    >
      <button type="button" onClick={() => onOsmWayImport('osm-1')}>
        Import OSM
      </button>
      <button type="button" onClick={() => onOsmImportUndo('osm-1')}>
        Undo OSM import
      </button>
    </div>
  ),
}));

afterEach(() => {
  cleanup();
});

describe('CityDesignPageView', () => {
  it('only offers to rename a proposal to its author or an amendment editor', () => {
    const props = createPageProps({ streetChangeRequests: [{ id: 'cr-1', user_id: 'author' }] });
    const { rerender } = render(<CityDesignPageView {...props} currentUserId="reader" />);

    fireEvent.click(screen.getByRole('button', { name: 'Select CR' }));
    const canvas = screen.getByTestId('street-scene-canvas');
    expect(canvas.getAttribute('data-can-rename-request')).toBe('false');

    rerender(<CityDesignPageView {...props} currentUserId="author" />);
    expect(canvas.getAttribute('data-can-rename-request')).toBe('true');

    rerender(<CityDesignPageView {...props} currentUserId="editor" canEdit />);
    expect(canvas.getAttribute('data-can-rename-request')).toBe('true');
  });

  it('keeps the area picker dialog open when its map section collapses', () => {
    render(<CityDesignPageView {...createPageProps()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Open map dialog' }));
    fireEvent.click(screen.getByRole('button', { name: 'Collapse map section' }));

    expect(screen.getByText('area picker open')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Collapse map section' })).toBeTruthy();
  });

  it('relies on the shared entity frame without another horizontal workspace inset', () => {
    const { container } = render(<CityDesignPageView {...createPageProps()} />);
    const page = container.firstElementChild;
    const workspace = container.querySelector('[data-slot="city-design-page-content"]');

    expect(page?.className).not.toContain('pt-5');
    expect(page?.getAttribute('data-tutorial-anchor')).toBe('city-design-tree-placement-workspace');
    expect(workspace?.className).toContain('w-full');
    expect(workspace?.className).not.toContain('md:px-8');
  });

  it('hides both action bars for a signed-out read-only viewer', () => {
    render(
      <CityDesignPageView
        {...createPageProps({ showActionBars: false, readOnly: true, currentUserId: undefined })}
      />
    );

    expect(screen.queryByTestId('city-design-topbar')).toBeNull();
    expect(screen.queryByTestId('city-design-secondary-action-bar')).toBeNull();
    expect(screen.getByTestId('street-scene-canvas')).toBeTruthy();
  });

  it('moves workspace metadata into the toolbar and opens the navigation help popover', () => {
    render(<CityDesignPageView {...createPageProps()} />);

    expect(screen.getByText('253 existing')).toBeTruthy();
    expect(screen.queryByText('0 elements')).toBeNull();
    expect(screen.queryByTestId('city-design-secondary-action-bar')).toBeNull();
    expect(screen.getByTestId('street-scene-canvas').getAttribute('data-fill-container')).toBe(
      'true'
    );
    expect(screen.getByText('Alexanderplatz, Berlin')).toBeTruthy();
    expect(screen.getByTestId('street-scene-canvas').getAttribute('data-initial-legend-open')).toBe(
      'false'
    );

    const helpButton = screen.getByRole('button', {
      name: 'Show City Design navigation help',
    });
    expect(helpButton.getAttribute('data-action-id')).toBe(
      'amendments.city-design.open.navigation-help'
    );
    fireEvent.click(helpButton);

    expect(screen.getByText('Navigation help')).toBeTruthy();
    const touchTab = screen.getByRole('tab', { name: 'Touch' });
    const mouseTab = screen.getByRole('tab', { name: 'Mouse' });
    const keyboardTab = screen.getByRole('tab', { name: 'Keyboard' });
    for (const tab of [touchTab, mouseTab, keyboardTab]) {
      expect(tab.getAttribute('data-action-id')).toBe('amendments.city-design.select.help-tab');
    }
    expect(touchTab.getAttribute('data-state')).toBe('active');
    expect(screen.getByText('Select')).toBeTruthy();
    expect(screen.getByText('Place')).toBeTruthy();
    expect(screen.getByText('Camera')).toBeTruthy();
    expect(screen.getByText('Navigation in all modes')).toBeTruthy();
    expect(screen.getByText(/Tap an element/)).toBeTruthy();
    expect(screen.getByText('Pan: Drag with two fingers together.')).toBeTruthy();
    expect(screen.getByText(/Spread two fingers apart/)).toBeTruthy();

    fireEvent.mouseDown(mouseTab, { button: 0, ctrlKey: false });
    fireEvent.click(mouseTab);
    expect(screen.getByText(/Hold the middle mouse button \(scroll wheel\) and drag/)).toBeTruthy();
    expect(screen.getByText(/Hold Space and drag with the left mouse button/)).toBeTruthy();
    expect(screen.getByText(/Scroll the mouse wheel up to zoom in, down to zoom out/)).toBeTruthy();
    expect(screen.getByText(/Hold the right mouse button and drag, or hold Shift/)).toBeTruthy();

    fireEvent.mouseDown(keyboardTab, { button: 0, ctrlKey: false });
    fireEvent.click(keyboardTab);
    expect(screen.getByText('Pan forward / backward: W / S or Up / Down arrow.')).toBeTruthy();
    expect(screen.getByText('Pan left / right: A / D or Left / Right arrow.')).toBeTruthy();
    expect(screen.getByText('Zoom in: + or =. Zoom out: − (minus key).')).toBeTruthy();
    expect(screen.getByText('Rotate left / right: Q / E.')).toBeTruthy();
    expect(screen.getByText(/press Tab or click the map to focus it/i)).toBeTruthy();
  });

  it('forwards the dirty state to the toolbar', () => {
    const { rerender } = render(<CityDesignPageView {...createPageProps()} />);

    expect(screen.getByTestId('toolbar-save-state').getAttribute('data-dirty')).toBe('false');

    rerender(<CityDesignPageView {...createPageProps({ isDirty: true })} />);

    expect(screen.getByTestId('toolbar-save-state').getAttribute('data-dirty')).toBe('true');
  });

  it('closes the area picker dialog when loading OSM from the picker', () => {
    const props = createPageProps();
    render(<CityDesignPageView {...props} />);

    fireEvent.click(screen.getByRole('button', { name: 'Open map dialog' }));
    expect(screen.getByText('area picker open')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Load OSM from picker' }));

    expect(props.onLoadOsm).toHaveBeenCalled();
    expect(screen.getByText('area picker closed')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Load OSM from picker' })).toBeNull();
  });

  it('confirms the number of per-element CRs before deleting a category in suggestion mode', () => {
    const onDeleteObjectCategory = vi.fn();
    const design = {
      ...createEmptyCityDesignState(),
      objects: [
        createPointCityDesignObject({
          id: 'tree-1',
          type: 'tree',
          point: { x: 0, z: 0 },
        }),
        createPointCityDesignObject({
          id: 'bush-1',
          type: 'bush',
          point: { x: 1, z: 1 },
        }),
      ],
    };
    render(
      <CityDesignPageView
        {...createPageProps({ mode: 'suggest_event', design, onDeleteObjectCategory })}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Delete greenery' }));

    expect(onDeleteObjectCategory).not.toHaveBeenCalled();
    expect(screen.getByText(/2 separate change requests/)).toBeTruthy();
    const confirmDelete = screen.getByRole('button', { name: /Create 2 change requests/ });
    expect(confirmDelete.getAttribute('data-action-id')).toBe(
      'amendments.city-design.confirm.category-delete'
    );
    fireEvent.click(confirmDelete);
    expect(onDeleteObjectCategory).toHaveBeenCalledWith('greenery');
  });

  it('renders loading and missing-amendment fallbacks', () => {
    const { rerender, container } = render(
      <CityDesignPageView {...createPageProps({ isLoading: true })} />
    );
    expect(container.querySelector('[data-slot="settings-page-skeleton"]')).toBeTruthy();
    rerender(<CityDesignPageView {...createPageProps({ amendment: null, isLoading: false })} />);
    expect(screen.getByText(/not found/i)).toBeTruthy();
  });

  it('uses the default title and optional callback defaults', () => {
    const pageProps = createPageProps({ amendment: {} });
    delete (pageProps as Partial<typeof pageProps>).onChangeRequestColorModeChange;
    delete (pageProps as Partial<typeof pageProps>).onOsmWayImport;
    delete (pageProps as Partial<typeof pageProps>).onOsmImportUndo;
    render(<CityDesignPageView {...pageProps} />);
    expect(screen.getByText('City Design')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Set natural colors' }));
    fireEvent.click(screen.getByRole('button', { name: 'Import OSM' }));
    fireEvent.click(screen.getByRole('button', { name: 'Undo OSM import' }));
    fireEvent.click(screen.getByRole('button', { name: 'Signal dialog open' }));
    fireEvent.click(screen.getByRole('button', { name: 'Signal dialog closed' }));
    fireEvent.click(screen.getByRole('button', { name: /create 0 change requests/i }));
  });

  it('deletes categories directly in edit mode and selects and clears change requests', () => {
    const onDeleteObjectCategory = vi.fn();
    const onObjectSelect = vi.fn();
    const onOsmWaySelect = vi.fn();
    render(
      <CityDesignPageView
        {...createPageProps({ onDeleteObjectCategory, onObjectSelect, onOsmWaySelect })}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Delete greenery' }));
    expect(onDeleteObjectCategory).toHaveBeenCalledWith('greenery');
    fireEvent.click(screen.getByRole('button', { name: 'Select CR' }));
    expect(onObjectSelect).toHaveBeenCalledWith(null);
    expect(onOsmWaySelect).toHaveBeenCalledWith(null);
    fireEvent.click(screen.getByRole('button', { name: 'Clear CR' }));
  });

  it('dismisses a pending category deletion without confirming it', () => {
    const onDeleteObjectCategory = vi.fn();
    render(
      <CityDesignPageView
        {...createPageProps({ mode: 'suggest_internal', onDeleteObjectCategory })}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Delete greenery' }));
    fireEvent.click(screen.getByRole('button', { name: /cancel/i }));
    expect(onDeleteObjectCategory).not.toHaveBeenCalled();
  });
});

function createPageProps(overrides: Partial<Parameters<typeof CityDesignPageView>[0]> = {}) {
  const design = {
    ...createEmptyCityDesignState(),
    osmSnapshot: {
      fetchedAt: 0,
      bbox: {
        north: 52.53,
        south: 52.51,
        east: 13.42,
        west: 13.39,
      },
      features: Array.from({ length: 253 }, (_, index) => ({
        id: `road-${index}`,
        kind: 'road',
        geometryKind: 'line',
        points: [
          { lat: 52.52, lon: 13.4 },
          { lat: 52.521, lon: 13.401 },
        ],
        source: 'osm',
      })),
    },
  };

  return {
    amendmentId: 'amendment-1',
    amendment: { title: 'Safer street' },
    isLoading: false,
    showActionBars: true,
    readOnly: false,
    canEditMapContext: true,
    mode: 'edit',
    modeDisabledReasons: {},
    canChangeMode: true,
    canVoteOnStreetChangeRequests: false,
    canFinalizeStreetChangeRequests: false,
    currentUserId: 'user-1',
    currentUserDisplayName: 'Ada Lovelace',
    currentUserAvatarUrl: null,
    collaborationDocumentId: 'document-1',
    editorCollaborators: [],
    existingCollaboratorIds: [],
    onlinePeerMap: new Map(),
    activeCursorUserIds: new Set(),
    presenceColorByUserId: new Map(),
    remoteCursors: [],
    streetChangeRequests: [],
    cityDesignDiscussions: [],
    changeRequestColorMode: 'natural',
    design,
    selectedObject: null,
    selectedOsmWay: null,
    selectedObjectCostLine: null,
    selectedObjectId: null,
    selectedObjectFocusRequestKey: 0,
    selectedOsmFocusRequestKey: 0,
    hiddenObjectIds: [],
    hiddenObjectCategories: [],
    selectedTool: 'tree',
    interactionMode: 'select',
    placementSettings: {
      properties: {},
    },
    selectedCenter: { lat: 52.52, lon: 13.4 },
    selectedBbox: design.osmSnapshot.bbox,
    selectedMapSelection: {
      type: 'bbox',
      center: { lat: 52.52, lon: 13.4 },
      widthMeters: 100,
      heightMeters: 100,
      rotationDeg: 0,
    },
    selectionAddressLabel: 'Alexanderplatz, Berlin',
    costSummary: {
      currency: 'EUR',
      totalCostMinor: 0,
      categories: [],
      lines: [],
    },
    isDirty: false,
    placementPreview: null,
    placementPreviewType: null,
    placementStart: null,
    placementMode: null,
    placementPointCount: 0,
    canFinishPathPlacement: false,
    osmLayerVisibility: design.osmLayerVisibility,
    showStreetMarkings: true,
    isLoadingOsm: false,
    osmError: null,
    isSaving: false,
    saveError: null,
    onSelectedMapSelectionChange: vi.fn(),
    onSelectionAddressChange: vi.fn(),
    onLoadOsm: vi.fn(),
    onSave: vi.fn(),
    onModeChange: vi.fn(),
    onChangeRequestVote: vi.fn(),
    onChangeRequestFinalize: vi.fn(),
    onChangeRequestTitleChange: vi.fn(),
    onChangeRequestCommentSubmit: vi.fn(),
    onChangeRequestColorModeChange: vi.fn(),
    onToolChange: vi.fn(),
    onInteractionModeChange: vi.fn(),
    onComparisonModeChange: vi.fn(),
    onScenePointerDown: vi.fn(),
    onScenePointerMove: vi.fn(),
    onScenePointerHover: vi.fn(),
    onFinishPlacement: vi.fn(),
    onFinishPathPlacement: vi.fn(),
    onCancelPlacement: vi.fn(),
    onObjectSelect: vi.fn(),
    onOsmWaySelect: vi.fn(),
    onObjectVisibilityChange: vi.fn(),
    onObjectCategoryVisibilityChange: vi.fn(),
    onOsmWayHide: vi.fn(),
    onOsmLayerVisibilityChange: vi.fn(),
    onShowStreetMarkingsChange: vi.fn(),
    onPlacementPropertyChange: vi.fn(),
    onPlacementWidthChange: vi.fn(),
    onPlacementRotationChange: vi.fn(),
    onPlacementUnitCostChange: vi.fn(),
    onPropertyChange: vi.fn(),
    onWidthChange: vi.fn(),
    onRotationChange: vi.fn(),
    onUnitCostChange: vi.fn(),
    onDeleteObject: vi.fn(),
    onDeleteObjectCategory: vi.fn(),
    ...overrides,
  } as Parameters<typeof CityDesignPageView>[0];
}
