import { CircleHelp } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { OnlineCollaboratorAvatars } from '@/features/editor/ui/OnlineCollaboratorAvatars';
import type { EditorCollaborator, EditorPresencePeer } from '@/features/editor/types';
import { PageSkeleton } from '@/features/shared/ui/feedback';
import { NotFound } from '@/features/shared/ui/ui/not-found';
import { type SelectableEditingMode } from '@/features/shared/ui/status';
import { Popover, PopoverAnchor, PopoverContent } from '@/features/shared/ui/ui/popover';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/features/shared/ui/ui/tabs';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/features/shared/ui/ui/alert-dialog';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import { getCityDesignObjectDefinition } from '../logic/cityDesignObjectRegistry';
import { getCityDesignOsmFeatures } from '../logic/cityDesignOsm';
import type {
  CityDesignChangeRequest,
  CityDesignChangeRequestColorMode,
} from '../logic/cityDesignChangeRequests';
import type {
  CorridorGeometry,
  PathCorridorGeometry,
  CityDesignBoundingBox,
  CityDesignComparisonLayer,
  CityDesignCostLine,
  CityDesignCostSummary,
  CityDesignGeoPoint,
  CityDesignInteractionMode,
  CityDesignLocalPoint,
  CityDesignMapSelection,
  CityDesignSelectionAddress,
  CityDesignObject,
  CityDesignObjectCategory,
  CityDesignObjectType,
  CityDesignOsmLayerVisibility,
  CityDesignOsmWay,
  CityDesignPlacementSettings,
  CityDesignPropertyValue,
  CityDesignStateV1,
} from '../types';
import { StreetAreaPicker } from './StreetAreaPicker';
import { StreetCostSummaryView } from './StreetCostSummaryView';
import { CityDesignTopBarView } from './CityDesignTopBarView';
import { StreetSceneCanvasView } from './StreetSceneCanvasView';
import type { CityDesignDiscussionLike } from './CityDesignChangeRequestPanel';
import type { CityDesignRemoteCursor } from '../hooks/useCityDesignRemoteCursors';

type CityDesignAmendmentSummary =
  | {
      title?: string | null;
      tutorial_run_id?: string | null;
    }
  | null
  | undefined;

interface CityDesignPageViewProps {
  amendmentId: string;
  amendment: CityDesignAmendmentSummary;
  isLoading: boolean;
  showActionBars: boolean;
  readOnly: boolean;
  canEdit?: boolean;
  canEditMapContext: boolean;
  mode: SelectableEditingMode;
  modeDisabledReasons: Partial<Record<SelectableEditingMode, string>>;
  canChangeMode: boolean;
  canVoteOnStreetChangeRequests: boolean;
  canFinalizeStreetChangeRequests?: boolean;
  currentUserId?: string;
  currentUserDisplayName?: string | null;
  currentUserAvatarUrl?: string | null;
  collaborationDocumentId?: string | null;
  editorCollaborators: EditorCollaborator[];
  existingCollaboratorIds: string[];
  onlinePeerMap: Map<string, EditorPresencePeer>;
  activeCursorUserIds: Set<string>;
  presenceColorByUserId: Map<string, string>;
  remoteCursors: readonly CityDesignRemoteCursor[];
  streetChangeRequests: readonly CityDesignChangeRequest[];
  cityDesignDiscussions?: readonly CityDesignDiscussionLike[];
  changeRequestColorMode?: CityDesignChangeRequestColorMode;
  design: CityDesignStateV1;
  selectedObject: CityDesignObject | null;
  selectedOsmWay: CityDesignOsmWay | null;
  selectedObjectCostLine: CityDesignCostLine | null;
  selectedObjectId: string | null;
  selectedObjectFocusRequestKey: number;
  selectedOsmFocusRequestKey: number;
  hiddenObjectIds: string[];
  hiddenObjectCategories: CityDesignObjectCategory[];
  selectedTool: CityDesignObjectType;
  interactionMode: CityDesignInteractionMode;
  placementSettings: CityDesignPlacementSettings;
  selectedCenter: CityDesignGeoPoint;
  selectedBbox: CityDesignBoundingBox;
  selectedMapSelection: CityDesignMapSelection;
  selectionAddress?: CityDesignSelectionAddress;
  selectionAddressLabel: string;
  costSummary: CityDesignCostSummary;
  isDirty: boolean;
  placementPreview: CorridorGeometry | PathCorridorGeometry | null;
  placementPreviewType: CityDesignObjectType | null;
  placementStart: CityDesignLocalPoint | null;
  placementMode: 'drag_band' | 'path' | null;
  placementPointCount: number;
  canFinishPathPlacement: boolean;
  osmLayerVisibility: CityDesignOsmLayerVisibility;
  showStreetMarkings: boolean;
  isLoadingOsm: boolean;
  osmError: string | null;
  isSaving: boolean;
  saveError: string | null;
  onSelectedMapSelectionChange: (selection: CityDesignMapSelection) => void;
  onSelectionAddressChange: (address?: CityDesignSelectionAddress) => void;
  onLoadOsm: () => void;
  onSave: () => void;
  onModeChange: (mode: SelectableEditingMode) => void | Promise<void>;
  onChangeRequestVote: (
    changeRequestId: string,
    vote: 'accept' | 'reject' | 'abstain'
  ) => void | Promise<void>;
  onChangeRequestFinalize?: (changeRequestId: string) => void | Promise<void>;
  onChangeRequestTitleChange?: (changeRequestId: string, title: string) => void | Promise<void>;
  onChangeRequestCommentSubmit?: (changeRequestId: string, text: string) => void | Promise<void>;
  onChangeRequestColorModeChange?: (mode: CityDesignChangeRequestColorMode) => void;
  onToolChange: (
    type: CityDesignObjectType,
    propertyOverrides?: Record<string, CityDesignPropertyValue>,
    widthOverride?: number
  ) => void;
  onInteractionModeChange: (mode: CityDesignInteractionMode) => void;
  onComparisonModeChange: (mode: CityDesignStateV1['comparisonMode']) => void;
  onScenePointerDown: (point: CityDesignLocalPoint) => void;
  onScenePointerMove: (point: CityDesignLocalPoint) => void;
  onScenePointerHover: (
    point: CityDesignLocalPoint | null,
    layer: CityDesignComparisonLayer
  ) => void;
  onFinishPlacement: () => void;
  onFinishPathPlacement: () => void;
  onCancelPlacement: () => void;
  onObjectSelect: (objectId: string | null) => void;
  onOsmWaySelect: (osmWayId: string | null) => void;
  onObjectFocus?: (objectId: string) => void;
  onOsmWayFocus?: (osmWayId: string) => void;
  onObjectVisibilityChange: (objectId: string, visible: boolean) => void;
  onObjectCategoryVisibilityChange: (category: CityDesignObjectCategory, visible: boolean) => void;
  onOsmWayHide: (osmWayId: string) => void;
  onOsmWayImport?: (osmWayId: string) => void;
  onOsmImportUndo?: (osmWayId: string) => void;
  onOsmLayerVisibilityChange: (layer: keyof CityDesignOsmLayerVisibility, visible: boolean) => void;
  onShowStreetMarkingsChange: (visible: boolean) => void;
  onPlacementPropertyChange: (key: string, value: CityDesignPropertyValue) => void;
  onPlacementWidthChange: (width: number) => void;
  onPlacementRotationChange: (rotationDeg: number) => void;
  onPlacementUnitCostChange: (unitCostMinor: number | null) => void;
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
  onDeleteObjectCategory: (category: CityDesignObjectCategory) => void;
}

export function CityDesignPageView({
  amendmentId,
  amendment,
  isLoading,
  showActionBars,
  readOnly,
  canEdit = false,
  canEditMapContext,
  mode,
  modeDisabledReasons,
  canChangeMode,
  canVoteOnStreetChangeRequests,
  canFinalizeStreetChangeRequests = false,
  currentUserId,
  currentUserDisplayName,
  currentUserAvatarUrl,
  collaborationDocumentId,
  editorCollaborators,
  existingCollaboratorIds,
  onlinePeerMap,
  activeCursorUserIds,
  presenceColorByUserId,
  remoteCursors,
  streetChangeRequests,
  cityDesignDiscussions = [],
  changeRequestColorMode = 'natural',
  design,
  selectedObject,
  selectedOsmWay,
  selectedObjectCostLine,
  selectedObjectId,
  selectedObjectFocusRequestKey,
  selectedOsmFocusRequestKey,
  hiddenObjectIds,
  hiddenObjectCategories,
  selectedTool,
  interactionMode,
  placementSettings,
  selectedCenter,
  selectedBbox,
  selectedMapSelection,
  selectionAddress,
  selectionAddressLabel,
  costSummary,
  isDirty,
  placementPreview,
  placementPreviewType,
  placementStart,
  placementMode,
  placementPointCount,
  canFinishPathPlacement,
  osmLayerVisibility,
  showStreetMarkings,
  isLoadingOsm,
  osmError,
  isSaving,
  saveError,
  onSelectedMapSelectionChange,
  onSelectionAddressChange,
  onLoadOsm,
  onSave,
  onModeChange,
  onChangeRequestVote,
  onChangeRequestFinalize,
  onChangeRequestTitleChange,
  onChangeRequestCommentSubmit,
  onChangeRequestColorModeChange = () => undefined,
  onToolChange,
  onInteractionModeChange,
  onComparisonModeChange,
  onScenePointerDown,
  onScenePointerMove,
  onScenePointerHover,
  onFinishPlacement,
  onFinishPathPlacement,
  onCancelPlacement,
  onObjectSelect,
  onOsmWaySelect,
  onObjectFocus,
  onOsmWayFocus,
  onObjectVisibilityChange,
  onObjectCategoryVisibilityChange,
  onOsmWayHide,
  onOsmWayImport = () => undefined,
  onOsmImportUndo = () => undefined,
  onOsmLayerVisibilityChange,
  onShowStreetMarkingsChange,
  onPropertyChange,
  onWidthChange,
  onLengthChange,
  onPositionChange,
  onRotationChange,
  onUnitCostChange,
  onDeleteObject,
  onDeleteObjectCategory,
}: CityDesignPageViewProps) {
  const { t } = useTranslation();
  const [areaPickerOpen, setAreaPickerOpen] = useState(false);
  const [costSummaryOpen, setCostSummaryOpen] = useState(false);
  const [showChangeRequests, setShowChangeRequests] = useState(true);
  const [selectedChangeRequestId, setSelectedChangeRequestId] = useState<string | null>(null);
  const selectedRequest = streetChangeRequests.find(
    request => request.id === selectedChangeRequestId
  );
  const selectedRequestAuthor =
    selectedRequest?.user_id ?? selectedRequest?.userId ?? selectedRequest?.user?.id;
  const canRenameChangeRequest =
    canEdit || Boolean(currentUserId && selectedRequestAuthor === currentUserId);
  const [pendingCategoryDeletion, setPendingCategoryDeletion] =
    useState<CityDesignObjectCategory | null>(null);
  const osmWayCount = useMemo(
    () => getCityDesignOsmFeatures(design.osmSnapshot).length,
    [design.osmSnapshot]
  );
  const title = amendment?.title ?? t('features.amendments.cityDesign.defaultTitle');
  const pendingCategoryDeletionCount = pendingCategoryDeletion
    ? design.objects.filter(
        object => getCityDesignObjectDefinition(object.type).category === pendingCategoryDeletion
      ).length
    : 0;
  const handleObjectCategoryDelete = useCallback(
    (category: CityDesignObjectCategory) => {
      if (mode === 'suggest_internal' || mode === 'suggest_event') {
        setPendingCategoryDeletion(category);
        return;
      }
      onDeleteObjectCategory(category);
    },
    [mode, onDeleteObjectCategory]
  );
  const confirmObjectCategoryDelete = useCallback(() => {
    if (!pendingCategoryDeletion) return;
    onDeleteObjectCategory(pendingCategoryDeletion);
    setPendingCategoryDeletion(null);
  }, [onDeleteObjectCategory, pendingCategoryDeletion]);
  const selectObject = useCallback(
    (objectId: string | null) => {
      setSelectedChangeRequestId(null);
      onObjectSelect(objectId);
    },
    [onObjectSelect]
  );
  const selectOsmWay = useCallback(
    (osmWayId: string | null) => {
      setSelectedChangeRequestId(null);
      onOsmWaySelect(osmWayId);
    },
    [onOsmWaySelect]
  );
  const selectChangeRequest = useCallback(
    (changeRequestId: string | null) => {
      setSelectedChangeRequestId(changeRequestId);
      if (changeRequestId) {
        setShowChangeRequests(true);
        onObjectSelect(null);
        onOsmWaySelect(null);
      }
    },
    [onObjectSelect, onOsmWaySelect]
  );
  const handleAreaPickerLoadOsm = useCallback(() => {
    setAreaPickerOpen(false);
    onLoadOsm();
  }, [onLoadOsm]);

  const areaPickerContent = useMemo(
    () => (
      <StreetAreaPicker
        center={selectedCenter}
        bbox={selectedBbox}
        mapSelection={selectedMapSelection}
        isLoadingOsm={isLoadingOsm}
        osmError={osmError}
        readOnly={!canEditMapContext}
        selectionAddress={selectionAddress}
        addressLabel={selectionAddressLabel}
        variant="panel"
        tutorialActive={Boolean(amendment?.tutorial_run_id)}
        onMapSelectionChange={onSelectedMapSelectionChange}
        onSelectionAddressChange={onSelectionAddressChange}
        onLoadOsm={handleAreaPickerLoadOsm}
      />
    ),
    [
      amendment?.tutorial_run_id,
      handleAreaPickerLoadOsm,
      isLoadingOsm,
      onSelectedMapSelectionChange,
      onSelectionAddressChange,
      osmError,
      canEditMapContext,
      selectionAddress,
      selectionAddressLabel,
      selectedBbox,
      selectedCenter,
      selectedMapSelection,
    ]
  );
  const costSummaryContent = useMemo(
    () => (
      <StreetCostSummaryView
        summary={costSummary}
        comparisonMode={design.comparisonMode}
        selectedObjectId={selectedObjectId}
        readOnly={readOnly}
        showComparisonControls={false}
        variant="panel"
        onComparisonModeChange={onComparisonModeChange}
        onObjectSelect={selectObject}
        onDeleteObject={onDeleteObject}
        onDeleteObjectCategory={handleObjectCategoryDelete}
      />
    ),
    [
      costSummary,
      design.comparisonMode,
      onComparisonModeChange,
      onDeleteObject,
      handleObjectCategoryDelete,
      readOnly,
      selectObject,
      selectedObjectId,
    ]
  );

  if (isLoading) {
    return <PageSkeleton variant="settings" />;
  }

  if (!amendment) {
    return <NotFound />;
  }

  return (
    <div
      className="flex h-[calc(100dvh-var(--app-shell-mobile-top-offset,0rem)-var(--app-shell-mobile-bottom-offset,0rem))] min-h-0 flex-col overflow-hidden"
      data-city-design
      data-tutorial-anchor="city-design-tree-placement-workspace"
    >
      {showActionBars ? (
        <CityDesignTopBarView
          positionMode="container"
          workspace={{
            title,
            selectionAddressLabel,
            osmWayCount,
            collaborators: (
              <OnlineCollaboratorAvatars
                collaborators={editorCollaborators}
                onlinePeerMap={onlinePeerMap}
                activeCursorUserIds={activeCursorUserIds}
                currentUserId={currentUserId}
                presenceColorByUserId={presenceColorByUserId}
                enabled
              />
            ),
            help: <CityDesignNavigationHelp />,
          }}
          collaboration={{
            amendmentId,
            title,
            currentUserId,
            collaborationDocumentId,
            existingCollaboratorIds,
            changeRequests: streetChangeRequests,
            selectedChangeRequestId,
            showChangeRequests,
            changeRequestColorMode,
            onShowChangeRequestsChange: setShowChangeRequests,
            onChangeRequestColorModeChange,
            onChangeRequestSelect: selectChangeRequest,
          }}
          readOnly={readOnly}
          mapContextReadOnly={!canEditMapContext}
          mode={mode}
          modeDisabledReasons={modeDisabledReasons}
          canChangeMode={canChangeMode}
          isDirty={isDirty}
          isSaving={isSaving}
          saveError={saveError}
          selectedTool={selectedTool}
          selectedToolProperties={placementSettings.properties}
          interactionMode={interactionMode}
          objects={design.objects}
          selectedObjectId={selectedObjectId}
          selectedOsmWay={selectedOsmWay}
          hiddenObjectIds={hiddenObjectIds}
          hiddenObjectCategories={hiddenObjectCategories}
          osmLayerVisibility={osmLayerVisibility}
          showStreetMarkings={showStreetMarkings}
          comparisonMode={design.comparisonMode}
          costSummary={costSummary}
          areaPickerOpen={areaPickerOpen}
          costSummaryOpen={costSummaryOpen}
          isLoadingOsm={isLoadingOsm}
          osmError={osmError}
          areaPickerContent={areaPickerContent}
          costSummaryContent={costSummaryContent}
          onModeChange={onModeChange}
          onSave={onSave}
          onToolChange={onToolChange}
          onInteractionModeChange={onInteractionModeChange}
          onObjectSelect={selectObject}
          onObjectVisibilityChange={onObjectVisibilityChange}
          onObjectCategoryVisibilityChange={onObjectCategoryVisibilityChange}
          onObjectDelete={onDeleteObject}
          onObjectCategoryDelete={handleObjectCategoryDelete}
          onOsmLayerVisibilityChange={onOsmLayerVisibilityChange}
          onShowStreetMarkingsChange={onShowStreetMarkingsChange}
          onComparisonModeChange={onComparisonModeChange}
          onAreaPickerOpenChange={setAreaPickerOpen}
          onCostSummaryOpenChange={setCostSummaryOpen}
          onLoadOsm={onLoadOsm}
          onOsmWayHide={onOsmWayHide}
        />
      ) : null}

      {showActionBars ? (
        <AlertDialog
          open={pendingCategoryDeletion != null}
          onOpenChange={open => {
            if (!open) setPendingCategoryDeletion(null);
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                {t('features.amendments.cityDesign.categoryDelete.title')}
              </AlertDialogTitle>
              <AlertDialogDescription>
                {t('features.amendments.cityDesign.categoryDelete.description', {
                  count: pendingCategoryDeletionCount,
                })}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>
                {t('features.amendments.cityDesign.categoryDelete.cancel')}
              </AlertDialogCancel>
              <AlertDialogAction
                data-action-id="amendments.city-design.confirm.category-delete"
                variant="destructive"
                onClick={confirmObjectCategoryDelete}
              >
                {t('features.amendments.cityDesign.categoryDelete.confirm', {
                  count: pendingCategoryDeletionCount,
                })}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      ) : null}

      <div data-slot="city-design-page-content" className="min-h-0 w-full flex-1">
        <StreetSceneCanvasView
          fillContainer
          design={design}
          initialLegendOpen={false}
          isLoadingOsm={isLoadingOsm}
          placementPreview={placementPreview}
          placementPreviewType={placementPreviewType}
          placementStart={placementStart}
          placementMode={placementMode}
          placementPointCount={placementPointCount}
          canFinishPathPlacement={canFinishPathPlacement}
          selectedObjectId={selectedObjectId}
          selectedObject={selectedObject}
          selectedObjectCostLine={selectedObjectCostLine}
          selectedObjectFocusRequestKey={selectedObjectFocusRequestKey}
          hiddenObjectIds={hiddenObjectIds}
          hiddenObjectCategories={hiddenObjectCategories}
          selectedOsmWayId={selectedOsmWay?.id ?? null}
          selectedOsmWay={selectedOsmWay}
          selectedOsmFocusRequestKey={selectedOsmFocusRequestKey}
          interactionMode={interactionMode}
          onInteractionModeChange={onInteractionModeChange}
          readOnly={readOnly}
          mapContextReadOnly={!canEditMapContext}
          changeRequests={streetChangeRequests}
          cityDesignDiscussions={cityDesignDiscussions}
          selectedChangeRequestId={selectedChangeRequestId}
          showChangeRequests={showChangeRequests}
          changeRequestColorMode={changeRequestColorMode}
          canVoteOnChangeRequests={canVoteOnStreetChangeRequests}
          canFinalizeChangeRequests={canFinalizeStreetChangeRequests}
          currentUserId={currentUserId}
          currentUserDisplayName={currentUserDisplayName}
          currentUserAvatarUrl={currentUserAvatarUrl}
          collaborators={editorCollaborators}
          remoteCursors={remoteCursors}
          onPointerDown={onScenePointerDown}
          onPointerMove={onScenePointerMove}
          onPointerHover={onScenePointerHover}
          onFinishPlacement={onFinishPlacement}
          onFinishPathPlacement={onFinishPathPlacement}
          onCancelPlacement={onCancelPlacement}
          onObjectSelect={selectObject}
          onOsmWaySelect={selectOsmWay}
          onObjectFocus={onObjectFocus}
          onOsmWayFocus={onOsmWayFocus}
          onObjectVisibilityChange={onObjectVisibilityChange}
          onOsmWayHide={onOsmWayHide}
          onOsmWayImport={onOsmWayImport}
          onOsmImportUndo={onOsmImportUndo}
          onObjectRotate={onRotationChange}
          onPropertyChange={onPropertyChange}
          onWidthChange={onWidthChange}
          onLengthChange={onLengthChange}
          onPositionChange={onPositionChange}
          onRotationChange={onRotationChange}
          onUnitCostChange={onUnitCostChange}
          onDeleteObject={onDeleteObject}
          onChangeRequestSelect={selectChangeRequest}
          onChangeRequestVote={onChangeRequestVote}
          onChangeRequestFinalize={onChangeRequestFinalize}
          onChangeRequestTitleChange={
            canRenameChangeRequest ? onChangeRequestTitleChange : undefined
          }
          onChangeRequestCommentSubmit={canEdit ? onChangeRequestCommentSubmit : undefined}
        />
      </div>
    </div>
  );
}

function CityDesignNavigationHelp() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const helpTabs = [
    {
      key: 'touch',
      label: t('features.amendments.cityDesign.help.tabs.touch'),
      sections: [
        {
          key: 'select',
          title: t('features.amendments.cityDesign.help.modes.select'),
          items: [t('features.amendments.cityDesign.help.touch.select')],
        },
        {
          key: 'place',
          title: t('features.amendments.cityDesign.help.modes.place'),
          items: [t('features.amendments.cityDesign.help.touch.place')],
        },
        {
          key: 'camera',
          title: t('features.amendments.cityDesign.help.modes.camera'),
          items: [t('features.amendments.cityDesign.help.touch.camera')],
        },
      ],
      globalItems: [
        t('features.amendments.cityDesign.help.touch.pan'),
        t('features.amendments.cityDesign.help.touch.zoom'),
      ],
    },
    {
      key: 'mouse',
      label: t('features.amendments.cityDesign.help.tabs.mouse'),
      sections: [
        {
          key: 'select',
          title: t('features.amendments.cityDesign.help.modes.select'),
          items: [
            t('features.amendments.cityDesign.help.mouse.select'),
            t('features.amendments.cityDesign.help.mouse.rotate'),
          ],
        },
        {
          key: 'place',
          title: t('features.amendments.cityDesign.help.modes.place'),
          items: [t('features.amendments.cityDesign.help.mouse.place')],
        },
        {
          key: 'camera',
          title: t('features.amendments.cityDesign.help.modes.camera'),
          items: [t('features.amendments.cityDesign.help.mouse.camera')],
        },
      ],
      globalItems: [
        t('features.amendments.cityDesign.help.mouse.pan'),
        t('features.amendments.cityDesign.help.mouse.spacePan'),
        t('features.amendments.cityDesign.help.mouse.zoom'),
        t('features.amendments.cityDesign.help.mouse.turn'),
      ],
    },
    {
      key: 'keyboard',
      label: t('features.amendments.cityDesign.help.tabs.keyboard'),
      sections: [
        {
          key: 'select',
          title: t('features.amendments.cityDesign.help.modes.select'),
          items: [t('features.amendments.cityDesign.help.keyboard.select')],
        },
        {
          key: 'place',
          title: t('features.amendments.cityDesign.help.modes.place'),
          items: [t('features.amendments.cityDesign.help.keyboard.place')],
        },
        {
          key: 'camera',
          title: t('features.amendments.cityDesign.help.modes.camera'),
          items: [t('features.amendments.cityDesign.help.keyboard.camera')],
        },
      ],
      globalItems: [
        t('features.amendments.cityDesign.help.keyboard.panForward'),
        t('features.amendments.cityDesign.help.keyboard.panSideways'),
        t('features.amendments.cityDesign.help.keyboard.zoom'),
        t('features.amendments.cityDesign.help.keyboard.turn'),
        t('features.amendments.cityDesign.help.keyboard.focus'),
      ],
    },
  ];

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <button
          data-action-id="amendments.city-design.open.navigation-help"
          type="button"
          aria-label={t('features.amendments.cityDesign.help.trigger')}
          aria-expanded={open}
          aria-haspopup="dialog"
          className="bg-muted/20 hover:bg-muted/40 text-muted-foreground hover:text-foreground focus-visible:ring-ring flex size-9 shrink-0 items-center justify-center rounded-md border transition-colors focus-visible:ring-2 focus-visible:outline-hidden"
          onClick={() => setOpen(current => !current)}
          onFocus={() => setOpen(true)}
          onMouseEnter={() => setOpen(true)}
        >
          <CircleHelp className="size-4" />
        </button>
      </PopoverAnchor>
      <PopoverContent align="end" className="w-[min(34rem,calc(100vw-2rem))] p-0">
        <div className="space-y-4 p-4 text-sm">
          <div className="space-y-1">
            <h3 className="font-semibold">{t('features.amendments.cityDesign.help.title')}</h3>
            <p className="text-muted-foreground text-xs">
              {t('features.amendments.cityDesign.help.description')}
            </p>
          </div>

          <Tabs defaultValue="touch">
            <TabsList className="w-full">
              {helpTabs.map(tab => (
                <TabsTrigger
                  data-action-id="amendments.city-design.select.help-tab"
                  key={tab.key}
                  value={tab.key}
                  className="flex-1"
                >
                  {tab.label}
                </TabsTrigger>
              ))}
            </TabsList>

            {helpTabs.map(tab => (
              <TabsContent key={tab.key} value={tab.key} className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-3">
                  {tab.sections.map(section => (
                    <section key={section.key} className="space-y-2">
                      <h4 className="text-muted-foreground text-xs font-semibold uppercase">
                        {section.title}
                      </h4>
                      <ul className="space-y-1.5 text-xs leading-relaxed">
                        {section.items.map(item => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    </section>
                  ))}
                </div>

                <section className="bg-muted/20 rounded-md border p-3">
                  <h4 className="text-muted-foreground text-xs font-semibold uppercase">
                    {t('features.amendments.cityDesign.help.global.title')}
                  </h4>
                  <ul className="mt-2 space-y-1.5 text-xs leading-relaxed">
                    {tab.globalItems.map(item => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </section>
              </TabsContent>
            ))}
          </Tabs>
        </div>
      </PopoverContent>
    </Popover>
  );
}
