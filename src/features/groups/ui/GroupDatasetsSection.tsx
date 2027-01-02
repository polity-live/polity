import * as React from 'react';
import { ArchiveIcon, Loader2Icon, UploadIcon } from 'lucide-react';
import { archiveDataset, searchDatasets, uploadDataset } from '@/features/charts/api/datasetClient';
import {
  MAX_DATASET_SNAPSHOT_BYTES,
  type DatasetProviderId,
  type DatasetSearchResult,
} from '@/features/charts/types';
import { translate as translateText } from '@/features/shared/hooks/use-translation';
import { localizeAppError, parseAppError } from '@/features/shared/errors/app-error';
import { FileUploadTrigger, TextField } from '@/features/shared/ui/form';
import { ConfirmDialog } from '@/features/shared/ui/dialog';
import { InlineNotice } from '@/features/shared/ui/feedback';
import { StateBadge, TokenBadge } from '@/features/shared/ui/status/StatusBadges';
import { Button } from '@/features/shared/ui/ui/button';
import { toast } from '@/features/shared/ui/ui/sonner';
import { useAuth } from '@/providers/auth-provider';

const DATASET_PROVIDERS: DatasetProviderId[] = [
  'EUROSTAT',
  'GENESIS_DESTATIS',
  'GOVDATA',
  'UPLOAD',
];

function providerLabel(provider: DatasetProviderId) {
  if (provider === 'EUROSTAT') return 'Eurostat';
  if (provider === 'GENESIS_DESTATIS') return 'Genesis/Destatis';
  if (provider === 'GOVDATA') return 'GovData';
  return translateText('features.groups.datasets.uploadProvider', 'Upload');
}

function formatBytes(value?: number | null) {
  if (!value) return null;
  if (value < 1_000_000) return `${Math.ceil(value / 1_000).toLocaleString()} kB`;
  return `${(value / 1_000_000).toFixed(1)} MB`;
}

export const groupDatasetsSectionInternals = { providerLabel, formatBytes };

export function GroupDatasetsSection({
  groupId,
  canManageDatasets,
}: {
  groupId: string;
  canManageDatasets: boolean;
}) {
  const { session } = useAuth();
  const [query, setQuery] = React.useState('');
  const [datasets, setDatasets] = React.useState<DatasetSearchResult[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [uploading, setUploading] = React.useState(false);
  const [uploadError, setUploadError] = React.useState<string | null>(null);
  const [archiveTarget, setArchiveTarget] = React.useState<DatasetSearchResult | null>(null);
  const [archiving, setArchiving] = React.useState(false);
  const [refreshVersion, setRefreshVersion] = React.useState(0);
  const searchRef = React.useRef<HTMLInputElement>(null);
  const archiveTriggerRef = React.useRef<HTMLButtonElement | null>(null);
  const archiveLabel = translateText('features.groups.datasets.archive', 'Archive dataset');

  React.useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const timeout = window.setTimeout(async () => {
      setLoading(true);
      try {
        const results = await searchDatasets({
          query,
          providers: DATASET_PROVIDERS,
          groupId,
          accessToken: session?.access_token,
          signal,
        });
        if (!signal.aborted) setDatasets(results);
      } catch (error) {
        if (signal.aborted) return;
        toast.error(
          error instanceof Error
            ? error.message
            : translateText('features.groups.datasets.loadFailed', 'Datasets could not be loaded')
        );
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }, 250);
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [groupId, query, refreshVersion, session?.access_token]);

  const handleUpload = async (files: FileList) => {
    const file = files[0];
    if (!file) return;
    if (file.size > MAX_DATASET_SNAPSHOT_BYTES) {
      setUploadError(
        translateText(
          'features.groups.datasets.tooLarge',
          'Dataset snapshots are limited to 50 MiB'
        )
      );
      return;
    }

    setUploadError(null);
    setUploading(true);
    try {
      await uploadDataset(
        {
          file,
          groupId,
          title: file.name,
        },
        session?.access_token
      );
      toast.success(translateText('features.groups.datasets.uploaded', 'Dataset uploaded'));
      setRefreshVersion(version => version + 1);
    } catch (error) {
      const appError = parseAppError(error);
      setUploadError(
        appError
          ? localizeAppError(appError)
          : translateText('features.groups.datasets.uploadFailed', 'Dataset upload failed')
      );
    } finally {
      setUploading(false);
    }
  };

  const handleArchive = async () => {
    if (!archiveTarget || archiving) return;
    setArchiving(true);
    try {
      await archiveDataset(archiveTarget.id, session?.access_token);
      archiveTriggerRef.current = null;
      setDatasets(current => current.filter(dataset => dataset.id !== archiveTarget.id));
      setRefreshVersion(version => version + 1);
      toast.success(translateText('features.groups.datasets.archived', 'Dataset archived'));
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : translateText('features.groups.datasets.archiveFailed', 'Dataset could not be archived')
      );
    } finally {
      setArchiving(false);
      setArchiveTarget(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <TextField
          ref={searchRef}
          id={`group-datasets-search-${groupId}`}
          label={translateText('features.groups.datasets.search', 'Search datasets')}
          value={query}
          onValueChange={setQuery}
          placeholder={translateText(
            'features.groups.datasets.searchPlaceholder',
            'Search title, provider, topic'
          )}
          fieldClassName="min-w-0 flex-[1_1_16rem] sm:max-w-lg"
        />
        {canManageDatasets ? (
          <FileUploadTrigger
            data-action-id="groups.datasets.upload.file"
            inputProps={{
              accept: '.csv,.tsv,text/csv,text/tab-separated-values,text/plain',
            }}
            onFilesSelected={files => void handleUpload(files)}
            disabled={uploading}
          >
            {uploading ? (
              <Loader2Icon className="size-4 animate-spin" />
            ) : (
              <UploadIcon className="size-4" />
            )}
            {translateText('features.groups.datasets.upload', 'Upload CSV/TSV')}
          </FileUploadTrigger>
        ) : null}
      </div>

      {uploadError ? (
        <div role="alert">
          <InlineNotice variant="destructive">{uploadError}</InlineNotice>
        </div>
      ) : null}

      <div className="divide-y rounded-[var(--ui-field-radius)] border border-[var(--ui-hairline)]">
        {loading && datasets.length === 0 ? (
          <div className="text-muted-foreground flex min-h-20 items-center justify-center text-sm">
            <Loader2Icon className="mr-2 size-4 animate-spin" />
            {translateText('features.groups.datasets.loading', 'Loading datasets')}
          </div>
        ) : null}
        {!loading && datasets.length === 0 ? (
          <div className="text-muted-foreground flex min-h-20 items-center justify-center px-4 text-center text-sm">
            {translateText('features.groups.datasets.empty', 'No datasets found')}
          </div>
        ) : null}
        {datasets.map(dataset => (
          <div key={dataset.id} className="flex flex-wrap items-start justify-between gap-4 p-4">
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <TokenBadge>{providerLabel(dataset.provider)}</TokenBadge>
                {dataset.snapshotTakenAt ? (
                  <StateBadge status="ready" tone="success">
                    {dataset.snapshotTakenAt.slice(0, 10)}
                  </StateBadge>
                ) : null}
                {formatBytes(dataset.byteSize) ? (
                  <StateBadge status="active" tone="neutral">
                    {formatBytes(dataset.byteSize)}
                  </StateBadge>
                ) : null}
              </div>
              <div>
                <p className="font-medium">{dataset.title}</p>
                {dataset.description ? (
                  <p className="text-muted-foreground line-clamp-2 text-sm">
                    {dataset.description}
                  </p>
                ) : null}
              </div>
              <p className="text-muted-foreground text-xs">
                {[dataset.publisher, dataset.structureSummary, dataset.valueSummary]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>
            {canManageDatasets ? (
              <Button
                data-action-id="groups.datasets.archive.dataset"
                type="button"
                variant="ghost"
                size="icon"
                aria-label={archiveLabel}
                aria-haspopup="dialog"
                title={archiveLabel}
                onClick={event => {
                  archiveTriggerRef.current = event.currentTarget;
                  setArchiveTarget(dataset);
                }}
              >
                <ArchiveIcon className="size-4" aria-hidden="true" />
              </Button>
            ) : null}
          </div>
        ))}
      </div>
      <ConfirmDialog
        open={archiveTarget !== null}
        onOpenChange={open => {
          if (!open && !archiving) setArchiveTarget(null);
        }}
        onCloseAutoFocus={event => {
          event.preventDefault();
          (archiveTriggerRef.current?.isConnected
            ? archiveTriggerRef.current
            : searchRef.current
          )?.focus();
        }}
        title={translateText('features.groups.datasets.archiveTitle', 'Archive dataset?')}
        description={translateText(
          'features.groups.datasets.archiveDescription',
          { title: archiveTarget?.title ?? '' },
          '“{{title}}” will be removed from active dataset searches.'
        )}
        cancelLabel={translateText('common.actions.cancel', 'Cancel')}
        confirmLabel={
          archiving
            ? translateText('features.groups.datasets.archiving', 'Archiving dataset…')
            : archiveLabel
        }
        onConfirm={() => void handleArchive()}
        closeOnConfirm={false}
        disabled={archiving}
      />
    </div>
  );
}
