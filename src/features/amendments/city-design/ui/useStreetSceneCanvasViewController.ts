import { useCityDesignMeasurements } from './useCityDesignMeasurements';
import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import type {
  CorridorGeometry,
  PathCorridorGeometry,
  CityDesignCostLine,
  CityDesignCameraPose,
  CityDesignComparisonLayer,
  CityDesignInteractionMode,
  CityDesignLocalPoint,
  CityDesignObject,
  CityDesignObjectCategory,
  CityDesignObjectType,
  CityDesignOsmWay,
  CityDesignPropertyValue,
  CityDesignStateV1,
} from '../types';
import {
  mountCityDesignScene,
  type CityDesignSceneController,
  type CityDesignSceneMountOptions,
} from '../logic/cityDesignScene';
import type {
  CityDesignChangeRequest,
  CityDesignChangeRequestColorMode,
} from '../logic/cityDesignChangeRequests';
import type { EditorCollaborator } from '@/features/editor/types';
import type { CityDesignDiscussionLike } from './CityDesignChangeRequestPanel';
import type { CityDesignRemoteCursor } from '../hooks/useCityDesignRemoteCursors';

const EMPTY_CHANGE_REQUESTS: readonly CityDesignChangeRequest[] = [];
export interface CityDesignCameraPoseSource {
  getSnapshot: () => CityDesignCameraPose;
  subscribe: (listener: () => void) => () => void;
}

function createCameraPoseSource(initialPose: CityDesignCameraPose) {
  let pose = initialPose;
  const listeners = new Set<() => void>();
  return {
    getSnapshot: () => pose,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setPose(nextPose: CityDesignCameraPose) {
      pose = nextPose;
      listeners.forEach(listener => listener());
    },
  };
}
const DEFAULT_CITY_DESIGN_CAMERA_POSE: CityDesignCameraPose = {
  position: { x: 0, y: 75, z: 85 },
  target: { x: 0, y: 0, z: 0 },
};

interface StreetSceneCanvasViewProps {
  design: CityDesignStateV1;
  metricLabels?: string[];
  initialLegendOpen?: boolean;
  embeddedPreview?: boolean;
  embeddedWorkspace?: boolean;
  fillContainer?: boolean;
  initialCameraPose?: CityDesignCameraPose;
  isLoadingOsm: boolean;
  placementPreview: CorridorGeometry | PathCorridorGeometry | null;
  placementPreviewType: CityDesignObjectType | null;
  placementStart: CityDesignLocalPoint | null;
  placementMode: 'drag_band' | 'path' | null;
  placementPointCount: number;
  canFinishPathPlacement: boolean;
  selectedObjectId: string | null;
  selectedObject: CityDesignObject | null;
  selectedObjectCostLine: CityDesignCostLine | null;
  selectedObjectFocusRequestKey: number;
  hiddenObjectIds: string[];
  hiddenObjectCategories: CityDesignObjectCategory[];
  selectedOsmWayId: string | null;
  selectedOsmWay: CityDesignOsmWay | null;
  selectedOsmFocusRequestKey: number;
  interactionMode: CityDesignInteractionMode;
  onInteractionModeChange: (mode: CityDesignInteractionMode) => void;
  readOnly: boolean;
  mapContextReadOnly?: boolean;
  changeRequests?: readonly CityDesignChangeRequest[];
  cityDesignDiscussions?: readonly CityDesignDiscussionLike[];
  selectedChangeRequestId?: string | null;
  showChangeRequests?: boolean;
  changeRequestColorMode?: CityDesignChangeRequestColorMode;
  canVoteOnChangeRequests?: boolean;
  canFinalizeChangeRequests?: boolean;
  currentUserId?: string | null;
  currentUserDisplayName?: string | null;
  currentUserAvatarUrl?: string | null;
  collaborators?: readonly EditorCollaborator[];
  remoteCursors?: readonly CityDesignRemoteCursor[];
  onPointerDown: (point: CityDesignLocalPoint) => void;
  onPointerMove: (point: CityDesignLocalPoint) => void;
  onPointerHover?: (point: CityDesignLocalPoint | null, layer: CityDesignComparisonLayer) => void;
  onFinishPlacement: () => void;
  onFinishPathPlacement: () => void;
  onCancelPlacement: () => void;
  onObjectSelect: (objectId: string | null) => void;
  onOsmWaySelect: (osmWayId: string | null) => void;
  onObjectFocus?: (objectId: string) => void;
  onOsmWayFocus?: (osmWayId: string) => void;
  onObjectVisibilityChange: (objectId: string, visible: boolean) => void;
  onOsmWayHide: (osmWayId: string) => void;
  onOsmWayImport?: (osmWayId: string) => void;
  onOsmImportUndo?: (osmWayId: string) => void;
  onObjectRotate: (objectId: string, rotationDeg: number) => void;
  onPropertyChange: (objectId: string, key: string, value: CityDesignPropertyValue) => void;
  onWidthChange: (objectId: string, width: number) => void;
  onLengthChange?: (
    objectId: string,
    length: number,
    sourceGeometry?: CityDesignObject['geometry']
  ) => void;
  onPositionChange?: (objectId: string, position: CityDesignLocalPoint) => void;
  onRotationChange: (objectId: string, rotationDeg: number) => void;
  onUnitCostChange: (objectId: string, unitCostMinor: number | null) => void;
  onDeleteObject: (objectId: string) => void;
  onChangeRequestSelect?: (changeRequestId: string | null) => void;
  onChangeRequestVote?: (
    changeRequestId: string,
    vote: 'accept' | 'reject' | 'abstain'
  ) => void | Promise<void>;
  onChangeRequestFinalize?: (changeRequestId: string) => void | Promise<void>;
  onChangeRequestTitleChange?: (changeRequestId: string, title: string) => void | Promise<void>;
  onChangeRequestCommentSubmit?: (changeRequestId: string, text: string) => void | Promise<void>;
}

export function useStreetSceneCanvasViewController({
  design,
  metricLabels,
  initialLegendOpen = false,
  embeddedPreview = false,
  embeddedWorkspace = false,
  fillContainer = false,
  initialCameraPose,
  isLoadingOsm,
  placementPreview,
  placementPreviewType,
  placementStart,
  placementMode,
  placementPointCount,
  canFinishPathPlacement,
  selectedObjectId,
  selectedObject,
  selectedObjectCostLine,
  selectedObjectFocusRequestKey,
  hiddenObjectIds,
  hiddenObjectCategories,
  selectedOsmWayId,
  selectedOsmWay,
  selectedOsmFocusRequestKey,
  interactionMode: editorMode,
  onInteractionModeChange,
  readOnly,
  mapContextReadOnly = readOnly,
  changeRequests = [],
  cityDesignDiscussions = [],
  selectedChangeRequestId = null,
  showChangeRequests = false,
  changeRequestColorMode = 'natural',
  canVoteOnChangeRequests = false,
  canFinalizeChangeRequests = false,
  currentUserId = null,
  currentUserDisplayName = null,
  currentUserAvatarUrl = null,
  collaborators = [],
  remoteCursors = [],
  onPointerDown,
  onPointerMove,
  onPointerHover = () => undefined,
  onFinishPlacement,
  onFinishPathPlacement,
  onCancelPlacement,
  onObjectSelect,
  onOsmWaySelect,
  onObjectFocus,
  onOsmWayFocus,
  onObjectVisibilityChange,
  onOsmWayHide,
  onOsmWayImport = () => undefined,
  onOsmImportUndo = () => undefined,
  onObjectRotate,
  onPropertyChange,
  onWidthChange,
  onLengthChange,
  onPositionChange,
  onRotationChange,
  onUnitCostChange,
  onDeleteObject,
  onChangeRequestSelect,
  onChangeRequestVote,
  onChangeRequestFinalize,
  onChangeRequestTitleChange,
  onChangeRequestCommentSubmit,
}: StreetSceneCanvasViewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sceneControllerRef = useRef<CityDesignSceneController | null>(null);
  const interactionMode =
    editorMode === 'measure' || editorMode === 'multiple-selection' ? 'select' : editorMode;
  const sceneReadOnly = readOnly || interactionMode !== editorMode;
  const measurements = useCityDesignMeasurements({
    design,
    interactionMode: editorMode,
    onInteractionModeChange,
    selectedObjectId,
    selectedOsmWayId,
    onObjectSelect,
    onOsmWaySelect,
    hiddenObjectIds,
    hiddenObjectCategories,
    sceneControllerRef,
  });
  const {
    selectedObjectIds,
    selectedOsmWayIds,
    measurementActive,
    onMeasurementPoint,
    selectObject: sceneSelectObject,
    selectOsm: sceneSelectOsm,
  } = measurements;
  const initialCameraPoseRef = useRef(initialCameraPose ?? DEFAULT_CITY_DESIGN_CAMERA_POSE);
  const cameraPoseRef = useRef<CityDesignCameraPose | null>(initialCameraPoseRef.current);
  const pendingCameraPoseRef = useRef<CityDesignCameraPose | null>(null);
  const cameraPoseFrameRef = useRef<number | null>(null);
  const lastObjectFocusRequestKeyRef = useRef(0);
  const lastOsmFocusRequestKeyRef = useRef(0);
  const latestFocusRequestRef = useRef({
    selectedObjectId,
    selectedObjectFocusRequestKey,
    selectedOsmWayId,
    selectedOsmFocusRequestKey,
  });
  latestFocusRequestRef.current = {
    selectedObjectId,
    selectedObjectFocusRequestKey,
    selectedOsmWayId,
    selectedOsmFocusRequestKey,
  };

  const [loadFailed, setLoadFailed] = useState(false);
  const [cameraPoseSource] = useState(() => createCameraPoseSource(initialCameraPoseRef.current));
  const handleCameraPoseChange = useCallback(
    (pose: CityDesignCameraPose) => {
      cameraPoseRef.current = pose;
      pendingCameraPoseRef.current = pose;
      if (cameraPoseFrameRef.current != null) return;

      cameraPoseFrameRef.current = requestStreetSceneAnimationFrame(() => {
        cameraPoseFrameRef.current = null;
        const nextPose = pendingCameraPoseRef.current;
        pendingCameraPoseRef.current = null;
        cameraPoseSource.setPose(nextPose as CityDesignCameraPose);
      });
    },
    [cameraPoseSource]
  );
  const renderedChangeRequests = showChangeRequests ? changeRequests : EMPTY_CHANGE_REQUESTS;
  const latestSceneOptionsRef = useRef<Omit<CityDesignSceneMountOptions, 'canvas'>>({
    design,
    placementPreview,
    placementPreviewType,
    placementStart,
    selectedObjectId,
    selectedOsmWayId,
    selectedChangeRequestId,
    selectedObjectIds,
    selectedOsmWayIds,
    measurementActive,
    onMeasurementPoint,
    hiddenObjectIds,
    hiddenObjectCategories,
    changeRequests: renderedChangeRequests,
    changeRequestColorMode,
    focusObjectId: null,
    focusOsmWayId: null,
    interactionMode,
    readOnly: sceneReadOnly,
    initialCameraPose: cameraPoseRef.current,
    onPointerDown,
    onPointerMove,
    onPointerHover,
    onObjectSelect: sceneSelectObject,
    onOsmWaySelect: sceneSelectOsm,
    onObjectRotate,
    onCameraPoseChange: handleCameraPoseChange,
  });
  latestSceneOptionsRef.current = {
    design,
    placementPreview,
    placementPreviewType,
    placementStart,
    selectedObjectId,
    selectedOsmWayId,
    selectedChangeRequestId,
    selectedObjectIds,
    selectedOsmWayIds,
    measurementActive,
    onMeasurementPoint,
    hiddenObjectIds,
    hiddenObjectCategories,
    changeRequests: renderedChangeRequests,
    changeRequestColorMode,
    focusObjectId: null,
    focusOsmWayId: null,
    interactionMode,
    readOnly: sceneReadOnly,
    initialCameraPose: cameraPoseRef.current,
    onPointerDown,
    onPointerMove,
    onPointerHover,
    onObjectSelect: sceneSelectObject,
    onOsmWaySelect: sceneSelectOsm,
    onObjectRotate,
    onCameraPoseChange: handleCameraPoseChange,
  };

  useEffect(
    () => () => {
      if (cameraPoseFrameRef.current != null) {
        cancelStreetSceneAnimationFrame(cameraPoseFrameRef.current);
      }
    },
    []
  );

  useEffect(() => {
    if (readOnly || interactionMode !== 'place' || !placementMode) return undefined;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || isEditableKeyboardTarget(event.target)) return;

      if (event.key === 'Escape') {
        event.preventDefault();
        onCancelPlacement();
        return;
      }

      const canFinishPlacement =
        placementMode === 'drag_band' || (placementMode === 'path' && canFinishPathPlacement);
      if (event.key === 'Enter' && canFinishPlacement) {
        event.preventDefault();
        sceneControllerRef.current?.flushPointerMove();
        onFinishPlacement();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [
    canFinishPathPlacement,
    interactionMode,
    onCancelPlacement,
    onFinishPlacement,
    placementMode,
    readOnly,
  ]);

  useEffect(() => {
    if (
      readOnly ||
      embeddedPreview ||
      selectedChangeRequestId ||
      editorMode !== 'select' ||
      !selectedObjectId
    )
      return undefined;

    const handleDelete = (event: KeyboardEvent) => {
      if (
        event.key !== 'Delete' ||
        event.defaultPrevented ||
        event.repeat ||
        event.isComposing ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        isEditableKeyboardTarget(event.target) ||
        isEditableKeyboardTarget(document.activeElement)
      )
        return;
      const target = event.target instanceof HTMLElement ? event.target : document.activeElement;
      if (
        target?.closest(
          '[role="dialog"], [role="alertdialog"], [contenteditable]:not([contenteditable="false"]), [role="combobox"], [role="spinbutton"]'
        )
      )
        return;
      event.preventDefault();
      onDeleteObject(selectedObjectId);
    };

    document.addEventListener('keydown', handleDelete);
    return () => document.removeEventListener('keydown', handleDelete);
  }, [
    embeddedPreview,
    editorMode,
    onDeleteObject,
    readOnly,
    selectedChangeRequestId,
    selectedObjectId,
  ]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    let controller: CityDesignSceneController | null = null;
    let isActive = true;
    const mountedSceneOptions = latestSceneOptionsRef.current;
    const { focusObjectId, focusOsmWayId } = consumeFocusRequests({
      latestFocusRequest: latestFocusRequestRef.current,
      lastObjectFocusRequestKeyRef,
      lastOsmFocusRequestKeyRef,
    });

    mountCityDesignScene({
      canvas,
      ...mountedSceneOptions,
      initialCameraPose: cameraPoseRef.current,
      focusObjectId,
      focusOsmWayId,
    })
      .then(nextController => {
        if (!isActive) {
          nextController.dispose();
          return;
        }
        controller = nextController;
        sceneControllerRef.current = nextController;
        if (latestSceneOptionsRef.current !== mountedSceneOptions) {
          syncSceneController(nextController, latestSceneOptionsRef.current);
        }
      })
      .catch(() => {
        if (isActive) setLoadFailed(true);
      });

    return () => {
      isActive = false;
      sceneControllerRef.current = null;
      controller?.dispose();
    };
  }, []);

  useEffect(() => {
    sceneControllerRef.current?.updateHandlers({
      onPointerDown,
      onPointerMove,
      onPointerHover,
      onObjectSelect: sceneSelectObject,
      onOsmWaySelect: sceneSelectOsm,
      onMeasurementPoint,
      onObjectRotate,
      onCameraPoseChange: latestSceneOptionsRef.current.onCameraPoseChange,
    });
  }, [
    onObjectRotate,
    sceneSelectObject,
    sceneSelectOsm,
    onMeasurementPoint,
    onPointerDown,
    onPointerHover,
    onPointerMove,
  ]);

  useEffect(() => {
    sceneControllerRef.current?.updateDesign({
      design,
      hiddenObjectIds,
      hiddenObjectCategories,
    });
  }, [design, hiddenObjectCategories, hiddenObjectIds]);

  useEffect(() => {
    const controller = sceneControllerRef.current;
    if (!controller) return;

    const { focusObjectId, focusOsmWayId } = consumeFocusRequests({
      latestFocusRequest: latestFocusRequestRef.current,
      lastObjectFocusRequestKeyRef,
      lastOsmFocusRequestKeyRef,
    });
    controller.updateSelection({
      selectedObjectIds,
      selectedOsmWayIds,
      selectedObjectId,
      selectedOsmWayId,
      selectedChangeRequestId,
      focusObjectId,
      focusOsmWayId,
      interactionMode,
      readOnly: sceneReadOnly,
    });
  }, [
    selectedObjectIds,
    selectedOsmWayIds,
    interactionMode,
    sceneReadOnly,
    selectedChangeRequestId,
    selectedObjectFocusRequestKey,
    selectedObjectId,
    selectedOsmFocusRequestKey,
    selectedOsmWayId,
  ]);

  useEffect(() => {
    sceneControllerRef.current?.updatePlacementPreview({
      placementPreview,
      placementPreviewType,
      placementStart,
    });
  }, [placementPreview, placementPreviewType, placementStart]);

  useEffect(() => {
    sceneControllerRef.current?.updateChangeRequests({
      changeRequests: renderedChangeRequests,
      selectedChangeRequestId: latestSceneOptionsRef.current.selectedChangeRequestId,
      changeRequestColorMode,
    });
  }, [changeRequestColorMode, renderedChangeRequests]);

  useEffect(() => {
    sceneControllerRef.current?.updateInteractionMode({
      interactionMode,
      readOnly: sceneReadOnly,
      measurementActive,
    });
  }, [interactionMode, sceneReadOnly, measurementActive]);

  return {
    measurements,
    design,
    metricLabels,
    initialLegendOpen,
    embeddedPreview,
    embeddedWorkspace,
    fillContainer,
    isLoadingOsm,
    placementMode,
    placementPointCount,
    canFinishPathPlacement,
    selectedObject,
    selectedObjectCostLine,
    selectedOsmWay,
    hiddenObjectIds,
    hiddenObjectCategories,
    interactionMode,
    readOnly,
    mapContextReadOnly,
    changeRequests,
    cityDesignDiscussions,
    selectedChangeRequestId,
    showChangeRequests,
    cameraPose: initialCameraPoseRef.current,
    cameraPoseSource,
    canVoteOnChangeRequests,
    canFinalizeChangeRequests,
    currentUserId,
    currentUserDisplayName,
    currentUserAvatarUrl,
    collaborators,
    remoteCursors,
    onFinishPathPlacement: () => {
      sceneControllerRef.current?.flushPointerMove();
      onFinishPathPlacement();
    },
    onCancelPlacement,
    onObjectSelect: sceneSelectObject,
    onOsmWaySelect: sceneSelectOsm,
    onObjectFocus,
    onOsmWayFocus,
    onObjectVisibilityChange,
    onOsmWayHide,
    onOsmWayImport,
    onOsmImportUndo,
    onPropertyChange,
    onWidthChange,
    onLengthChange,
    onPositionChange,
    onRotationChange,
    onUnitCostChange,
    onDeleteObject,
    onChangeRequestSelect,
    onChangeRequestVote,
    onChangeRequestFinalize,
    onChangeRequestTitleChange,
    onChangeRequestCommentSubmit,
    canvasRef,
    loadFailed,
  };
}

function syncSceneController(
  controller: CityDesignSceneController,
  options: Omit<CityDesignSceneMountOptions, 'canvas'>
) {
  controller.updateHandlers({
    onMeasurementPoint: options.onMeasurementPoint,
    onPointerDown: options.onPointerDown,
    onPointerMove: options.onPointerMove,
    onPointerHover: options.onPointerHover,
    onObjectSelect: options.onObjectSelect,
    onOsmWaySelect: options.onOsmWaySelect,
    onObjectRotate: options.onObjectRotate,
    onCameraPoseChange: options.onCameraPoseChange,
  });
  controller.updateDesign({
    design: options.design,
    hiddenObjectIds: options.hiddenObjectIds,
    hiddenObjectCategories: options.hiddenObjectCategories,
  });
  controller.updateSelection({
    selectedObjectIds: options.selectedObjectIds,
    selectedOsmWayIds: options.selectedOsmWayIds,
    selectedObjectId: options.selectedObjectId,
    selectedOsmWayId: options.selectedOsmWayId,
    selectedChangeRequestId: options.selectedChangeRequestId,
    focusObjectId: null,
    focusOsmWayId: null,
    interactionMode: options.interactionMode,
    readOnly: options.readOnly,
  });
  controller.updatePlacementPreview({
    placementPreview: options.placementPreview,
    placementPreviewType: options.placementPreviewType,
    placementStart: options.placementStart,
  });
  controller.updateChangeRequests({
    changeRequests: options.changeRequests,
    selectedChangeRequestId: options.selectedChangeRequestId,
    changeRequestColorMode: options.changeRequestColorMode,
  });
  controller.updateInteractionMode({
    interactionMode: options.interactionMode,
    readOnly: options.readOnly,
    measurementActive: options.measurementActive,
  });
}

function consumeFocusRequests({
  latestFocusRequest,
  lastObjectFocusRequestKeyRef,
  lastOsmFocusRequestKeyRef,
}: {
  latestFocusRequest: {
    selectedObjectId: string | null;
    selectedObjectFocusRequestKey: number;
    selectedOsmWayId: string | null;
    selectedOsmFocusRequestKey: number;
  };
  lastObjectFocusRequestKeyRef: MutableRefObject<number>;
  lastOsmFocusRequestKeyRef: MutableRefObject<number>;
}) {
  const focusObjectId =
    latestFocusRequest.selectedObjectId &&
    latestFocusRequest.selectedObjectFocusRequestKey !== lastObjectFocusRequestKeyRef.current
      ? latestFocusRequest.selectedObjectId
      : null;
  const focusOsmWayId =
    latestFocusRequest.selectedOsmWayId &&
    latestFocusRequest.selectedOsmFocusRequestKey !== lastOsmFocusRequestKeyRef.current
      ? latestFocusRequest.selectedOsmWayId
      : null;

  if (focusObjectId) {
    lastObjectFocusRequestKeyRef.current = latestFocusRequest.selectedObjectFocusRequestKey;
  }
  if (focusOsmWayId) {
    lastOsmFocusRequestKeyRef.current = latestFocusRequest.selectedOsmFocusRequestKey;
  }

  return { focusObjectId, focusOsmWayId };
}

function requestStreetSceneAnimationFrame(callback: FrameRequestCallback) {
  if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
    return window.requestAnimationFrame(callback);
  }

  return globalThis.setTimeout(
    () => callback(globalThis.performance?.now?.() ?? Date.now()),
    16
  ) as unknown as number;
}

function cancelStreetSceneAnimationFrame(frameId: number) {
  if (typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
    window.cancelAnimationFrame(frameId);
    return;
  }

  globalThis.clearTimeout(frameId);
}

function isEditableKeyboardTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;

  return Boolean(
    target.closest('input, textarea, select, button, [contenteditable="true"], [role="textbox"]')
  );
}

export const streetSceneCanvasControllerInternals = {
  cancelStreetSceneAnimationFrame,
  consumeFocusRequests,
  isEditableKeyboardTarget,
  requestStreetSceneAnimationFrame,
};
