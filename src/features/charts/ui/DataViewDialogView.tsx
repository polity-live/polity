import { DescriptionEditor } from '@/features/shared/ui/form/DescriptionEditor';
import { RichTextPreview } from '@/features/shared/ui/rich-text/RichTextPreview';
import {
  richTextToPlainText,
  toRichTextValue,
  toZeroRichTextValue,
} from '@/features/shared/logic/richText';
import { DatasetProcessingError } from './DatasetProcessingError';
import { datasetRawDownloadTarget } from '../logic/datasetRawDownload';
import * as React from 'react';
import { DatasetSamplePreview } from './DatasetSamplePreview';
import { DatasetExplorer } from './DatasetExplorer';
import {
  ArrowLeftIcon,
  ChartNoAxesCombinedIcon,
  ChevronDownIcon,
  DatabaseIcon,
  FileSpreadsheetIcon,
  FileUpIcon,
  ExpandIcon,
  InfoIcon,
  RefreshCwIcon,
  Loader2Icon,
  SearchIcon,
  SigmaIcon,
  SlidersHorizontalIcon,
  Table2Icon,
  XIcon,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { translate as translateText } from '@/features/shared/hooks/use-translation';
import { ScrollableDialogContent } from '@/features/shared/ui/dialog';
import { PolityLoadingScreen } from '@/features/shared/ui/feedback/PolityLoadingScreen';
import {
  FormControlLabel,
  InlineCheckbox,
  SelectField,
  TextField,
} from '@/features/shared/ui/form';
import { Button } from '@/features/shared/ui/ui/button';
import { Badge } from '@/features/shared/ui/ui/badge';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/features/shared/ui/ui/collapsible';
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/features/shared/ui/ui/dialog';
import { Input } from '@/features/shared/ui/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/features/shared/ui/ui/popover';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/features/shared/ui/ui/sheet';
import { Tabs, TabsList, TabsTrigger } from '@/features/shared/ui/ui/tabs';
import { cn } from '@/features/shared/utils/utils';
import { FileDropzone, type FileDropzoneRejection } from '@/features/file-upload/ui/FileDropzone';
import type { DataViewBuilderModel } from '../hooks/useDataViewBuilderModel';
import { getDataViewTitle, getValueColumnLayout } from '../logic/dataView';
import {
  MAX_DATASET_SNAPSHOT_BYTES,
  type DataAggregation,
  type DatasetProviderId,
  type DatasetSearchResult,
  type DatasetSearchIntent,
} from '../types';
import { ChartRenderer } from './ChartRenderer';
import { ChartTypeSelector } from './ChartTypeSelector';
import { DataViewAttribution } from './DataViewAttribution';
import { ManualChartTableEditor } from './ManualChartTableEditor';
import { DatasetSearchControls } from './DatasetSearchControls';
import { datasetDescriptionText, interpretDatasetSearch } from '../logic/datasetSearch';
import { Skeleton } from '@/features/shared/ui/ui/skeleton';

interface DataViewDialogViewProps {
  model: DataViewBuilderModel;
}

const PROVIDERS: DatasetProviderId[] = ['EUROSTAT', 'GENESIS_DESTATIS', 'GOVDATA', 'UPLOAD'];
const NO_SERIES = '__none__';

function formatBytes(value?: number | null) {
  if (!value) return null;
  if (value < 1_000_000) return `${Math.ceil(value / 1_000).toLocaleString()} kB`;
  return `${(value / 1_000_000).toLocaleString(undefined, { maximumFractionDigits: 1 })} MB`;
}

function providerLabel(provider: DatasetProviderId) {
  if (provider === 'GENESIS_DESTATIS') return 'GENESIS/Destatis';
  if (provider === 'UPLOAD') return translateText('plateJs.dataView.ownData');
  if (provider === 'GOVDATA') return 'GovData';
  return 'Eurostat';
}

function coverageSummary(result: DatasetSearchResult) {
  const time = result.timeCoverage;
  const timeLabel =
    time?.start && time?.end ? `${time.start}–${time.end}` : time?.start || time?.end || null;
  const spatial = result.spatialCoverage;
  const spatialLabel = Array.isArray(spatial)
    ? spatial.slice(0, 2).join(', ')
    : spatial && typeof spatial === 'object' && 'label' in spatial
      ? String(spatial.label ?? '')
      : null;
  return [timeLabel, spatialLabel].filter(Boolean).join(' · ');
}

function ResultRow({
  result,
  intent,
  selected,
  onSelect,
}: {
  result: DatasetSearchResult;
  intent: DatasetSearchIntent;
  selected: boolean;
  onSelect: () => void;
}) {
  const { t } = useTranslation();
  const snapshotDate = result.snapshotTakenAt ?? result.modified;
  const coverage = coverageSummary(result);

  return (
    <button
      data-action-id="charts.data-view.select-result"
      type="button"
      data-testid="dataset-result"
      aria-pressed={selected}
      className={cn(
        'hover:bg-muted/50 focus-visible:ring-ring w-full border-b px-4 py-3 text-left outline-none last:border-b-0 focus-visible:ring-2',
        selected && 'bg-muted'
      )}
      onClick={onSelect}
    >
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="rounded-sm font-normal">
              {providerLabel(result.provider)}
            </Badge>
            {result.groupId ? (
              <Badge variant="secondary" className="rounded-sm font-normal">
                {t('plateJs.dataView.groupData')}
              </Badge>
            ) : null}
          </div>
          <p className="mt-2 line-clamp-2 text-sm font-medium">
            {datasetDescriptionText(result.title).replaceAll('_', ' ')}
          </p>
          {result.descriptionContent ? (
            <RichTextPreview
              className="text-muted-foreground mt-1 line-clamp-2 text-xs whitespace-pre-line"
              content={result.descriptionContent}
            />
          ) : result.description && result.description !== result.title ? (
            <p className="text-muted-foreground mt-1 line-clamp-2 text-xs whitespace-pre-line">
              {datasetDescriptionText(result.description)}
            </p>
          ) : null}
          <p className="text-muted-foreground mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs">
            {result.publisher ? <span>{result.publisher}</span> : null}
            {result.structureSummary ? <span>{result.structureSummary}</span> : null}
            {result.valueSummary ? <span>{result.valueSummary}</span> : null}
            {coverage && !result.searchMatch ? <span>{coverage}</span> : null}
            {snapshotDate ? (
              <span>
                {t('plateJs.dataView.updated')}: {snapshotDate.slice(0, 10)}
              </span>
            ) : null}
          </p>
          {result.searchMatch && (
            <div className="text-muted-foreground mt-2 space-y-1 text-xs">
              <p>
                {t('plateJs.dataView.searchArea')}:{' '}
                {result.searchMatch.area.label || t('plateJs.dataView.coverageUnknown')}
                {result.searchMatch.area.source === 'text'
                  ? ` · ${t('plateJs.dataView.coverageFromText')}`
                  : ''}
                {result.searchMatch.area.status === 'different'
                  ? ` · ${t('plateJs.dataView.areaDifferent')}`
                  : ''}
              </p>
              <p>
                {t('plateJs.dataView.searchPeriod')}:{' '}
                {result.searchMatch.period.start !== undefined &&
                result.searchMatch.period.end !== undefined
                  ? `${result.searchMatch.period.start}–${result.searchMatch.period.end}`
                  : (result.searchMatch.period.start ??
                    result.searchMatch.period.end ??
                    t('plateJs.dataView.coverageUnknown'))}
                {result.searchMatch.period.source === 'text'
                  ? ` · ${t('plateJs.dataView.coverageFromText')}`
                  : ''}
                {result.searchMatch.period.status === 'different'
                  ? ` · ${t('plateJs.dataView.periodDifferent')}`
                  : ''}
              </p>
              {result.searchMatch.group === 'matching' && (
                <p className="text-foreground">
                  {intent.area ? `${intent.area} · ` : ''}
                  {intent.period
                    ? t('plateJs.dataView.periodIncludes', {
                        period:
                          intent.period.start === intent.period.end
                            ? intent.period.start
                            : `${intent.period.start}–${intent.period.end}`,
                      })
                    : t('plateJs.dataView.matchingSearch')}
                </p>
              )}
              {result.searchMatch.period.status === 'unknown' &&
                result.searchMatch.period.source !== 'unknown' && (
                  <p>{t('plateJs.dataView.periodUnconfirmed')}</p>
                )}
            </div>
          )}
        </div>
        {formatBytes(result.byteSize) ? (
          <span className="text-muted-foreground shrink-0 text-xs">
            {formatBytes(result.byteSize)}
          </span>
        ) : null}
      </div>
    </button>
  );
}

function ProviderFilter({ model }: DataViewDialogViewProps) {
  const { t } = useTranslation();
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          data-action-id="charts.data-view.sources.open"
          type="button"
          variant="outline"
          size="sm"
        >
          <SlidersHorizontalIcon className="size-4" />
          {t('plateJs.dataView.sources')}
          {model.providers.length < PROVIDERS.length ? (
            <Badge variant="secondary" className="rounded-sm px-1.5">
              {model.providers.length}
            </Badge>
          ) : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 p-3">
        <p className="mb-3 text-sm font-medium">{t('plateJs.dataView.searchSources')}</p>
        <div className="grid gap-2.5">
          {PROVIDERS.map(provider => (
            <label key={provider} className="flex items-center gap-2 text-sm">
              <InlineCheckbox
                data-action-id="charts.data-view.sources.toggle-provider"
                id={`data-view-provider-${provider}`}
                checked={model.providers.includes(provider)}
                onCheckedChange={checked =>
                  model.setProviders(current =>
                    checked === true
                      ? current.includes(provider)
                        ? current
                        : [...current, provider]
                      : current.filter(item => item !== provider)
                  )
                }
              />
              <span>{providerLabel(provider)}</span>
            </label>
          ))}
        </div>
        <div className="mt-3 flex gap-2 border-t pt-3">
          <Button
            data-action-id="charts.data-view.sources.select-all"
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => model.setProviders(PROVIDERS)}
          >
            {t('plateJs.dataView.allSources')}
          </Button>
          <Button
            data-action-id="charts.data-view.sources.clear"
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => model.setProviders([])}
          >
            {t('plateJs.dataView.clear')}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function DatasetDetails({ model }: DataViewDialogViewProps) {
  const { t } = useTranslation();
  const result = model.selectedResult;
  if (!result) {
    return (
      <div className="text-muted-foreground flex h-full min-h-64 items-center justify-center px-8 text-center text-sm">
        {t('plateJs.dataView.chooseResult')}
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex-1 space-y-5 overflow-y-auto p-5">
        <Button
          data-action-id="charts.data-view.back-to-results"
          type="button"
          variant="ghost"
          size="sm"
          className="-ml-2 lg:hidden"
          onClick={() => model.setSelectedResult(null)}
        >
          <ArrowLeftIcon className="size-4" />
          {t('plateJs.dataView.backToResults')}
        </Button>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className="rounded-sm">
            {providerLabel(result.provider)}
          </Badge>
          {result.snapshotTakenAt ? (
            <Badge variant="secondary" className="rounded-sm font-normal">
              {t('plateJs.dataView.importedAt', { date: result.snapshotTakenAt.slice(0, 10) })}
            </Badge>
          ) : null}
        </div>
        <div>
          <h3 className="text-base font-semibold">
            {datasetDescriptionText(result.title).replaceAll('_', ' ')}
          </h3>
          {result.publisher ? (
            <p className="text-muted-foreground mt-1 text-sm">{result.publisher}</p>
          ) : null}
        </div>
        {result.descriptionContent ? (
          <RichTextPreview
            className="text-muted-foreground text-sm leading-6 whitespace-pre-line"
            content={result.descriptionContent}
          />
        ) : result.description && result.description !== result.title ? (
          <p className="text-muted-foreground text-sm leading-6 whitespace-pre-line">
            {datasetDescriptionText(result.description)}
          </p>
        ) : null}
        <dl className="grid gap-4 border-y py-4 text-sm sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
          {result.searchMatch && (
            <>
              <div>
                <dt className="text-muted-foreground text-xs">
                  {t('plateJs.dataView.searchArea')}
                </dt>
                <dd className="mt-1">
                  {result.searchMatch.area.label || t('plateJs.dataView.coverageUnknown')}
                </dd>
                {result.searchMatch.area.source === 'text' && (
                  <dd className="text-muted-foreground mt-1 text-xs">
                    {t('plateJs.dataView.coverageFromText')}
                  </dd>
                )}
              </div>
              <div>
                <dt className="text-muted-foreground text-xs">
                  {t('plateJs.dataView.searchPeriod')}
                </dt>
                <dd className="mt-1">
                  {result.searchMatch.period.start !== undefined &&
                  result.searchMatch.period.end !== undefined
                    ? `${result.searchMatch.period.start}–${result.searchMatch.period.end}`
                    : t('plateJs.dataView.coverageUnknown')}
                </dd>
                {result.searchMatch.period.source === 'text' && (
                  <dd className="text-muted-foreground mt-1 text-xs">
                    {t('plateJs.dataView.coverageFromText')}
                  </dd>
                )}
              </div>
            </>
          )}
          {result.structureSummary ? (
            <div>
              <dt className="text-muted-foreground text-xs">{t('plateJs.dataView.structure')}</dt>
              <dd className="mt-1">{result.structureSummary}</dd>
            </div>
          ) : null}
          {result.valueSummary ? (
            <div>
              <dt className="text-muted-foreground text-xs">{t('plateJs.dataView.size')}</dt>
              <dd className="mt-1">{result.valueSummary}</dd>
            </div>
          ) : null}
          {result.license ? (
            <div>
              <dt className="text-muted-foreground text-xs">{t('plateJs.dataView.license')}</dt>
              <dd className="mt-1">{result.license}</dd>
            </div>
          ) : null}
          {result.modified ? (
            <div>
              <dt className="text-muted-foreground text-xs">{t('plateJs.dataView.updated')}</dt>
              <dd className="mt-1">{result.modified.slice(0, 10)}</dd>
            </div>
          ) : null}
        </dl>
        <DatasetSamplePreview
          preview={model.dataPreview}
          loading={model.dataPreviewLoading}
          error={model.dataPreviewError}
          downloadTarget={
            model.sampleDownloadAvailable
              ? datasetRawDownloadTarget(
                  model.selectedResult,
                  model.explorerRequest,
                  model.downloadLanguage
                )
              : undefined
          }
          downloadAccessToken={model.downloadAccessToken}
          sourceUrl={model.selectedResult?.sourceUrl}
          onRetry={model.retryDataPreview}
        />
      </div>
      <div className="border-t p-4">
        <Button
          data-action-id="charts.data-view.use-dataset"
          type="button"
          className="w-full"
          disabled={model.preparing || (result.byteSize ?? 0) > 50 * 1024 * 1024}
          onClick={model.openDatasetExplorer}
        >
          {t('plateJs.dataView.useDataset')}
        </Button>
        {(result.byteSize ?? 0) > 50 * 1024 * 1024 ? (
          model.dataPreviewError ? (
            <p className="text-destructive mt-2 text-xs">{t('plateJs.dataView.tooLarge')}</p>
          ) : (
            <DatasetProcessingError
              className="mt-3"
              message={t('plateJs.dataView.tooLarge')}
              target={datasetRawDownloadTarget(
                result,
                model.explorerRequest,
                model.downloadLanguage
              )}
              accessToken={model.downloadAccessToken}
              sourceUrl={result.sourceUrl}
            />
          )
        ) : null}
        {!result.snapshotId && ['EUROSTAT', 'GENESIS_DESTATIS'].includes(result.provider) && (
          <Button
            type="button"
            variant="ghost"
            className="mt-2 w-full"
            onClick={() => void model.useSelectedDataset(true)}
          >
            {t('plateJs.dataView.restrictImport')}
          </Button>
        )}
      </div>
    </div>
  );
}

function ImportPreparation({ model }: DataViewDialogViewProps) {
  const { t } = useTranslation();
  const prepared = model.preparation;
  if (!prepared) return null;
  const geo = prepared.dimensions.find(item => item.id === prepared.geoDimension);
  const invalidPeriod =
    model.importFilters.period &&
    (model.importFilters.period.start > model.importFilters.period.end ||
      model.importFilters.period.start < 1800 ||
      model.importFilters.period.end > 2199);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex-1 space-y-5 overflow-y-auto p-5">
        <h3 className="text-base font-semibold">{prepared.title}</h3>
        <p className="text-muted-foreground text-sm">{t('plateJs.dataView.prepareHint')}</p>
        <p className="text-muted-foreground text-sm">
          {prepared.estimatedBytes === null
            ? t('plateJs.dataView.sizeUnknown')
            : t('plateJs.dataView.estimatedSize', {
                size: formatBytes(prepared.estimatedBytes) ?? '0 MB',
              })}
        </p>
        {!prepared.importAllowed && !model.error && (
          <DatasetProcessingError
            message={t('plateJs.dataView.tooLarge')}
            target={datasetRawDownloadTarget(model.selectedResult, null, model.downloadLanguage)}
            accessToken={model.downloadAccessToken}
            sourceUrl={model.selectedResult?.sourceUrl}
          />
        )}
        <SelectField
          label={t('plateJs.dataView.prepareTitle')}
          value={model.restrictImport ? 'scope' : 'full'}
          onValueChange={value => model.setRestrictImport(value === 'scope')}
          options={[
            { value: 'scope', label: t('plateJs.dataView.restrictImport') },
            ...(prepared.importAllowed
              ? [{ value: 'full', label: t('plateJs.dataView.fullImport') }]
              : []),
          ]}
        />
        {model.restrictImport && (
          <div className="grid gap-4 sm:grid-cols-2">
            {geo && (
              <div className="sm:col-span-2">
                <label htmlFor="import-area" className="text-sm font-medium">
                  {t('plateJs.dataView.searchArea')}
                </label>
                <Input
                  id="import-area"
                  list="import-area-options"
                  value={model.importFilters.area ?? ''}
                  placeholder={t('plateJs.dataView.allValues')}
                  onChange={event => {
                    const value = event.target.value;
                    model.setImportFilters(current => ({
                      ...current,
                      area: value || null,
                    }));
                  }}
                />
                <datalist id="import-area-options">
                  {geo.values.map(value => (
                    <option key={value.id} value={value.label || value.id}>
                      {value.id}
                    </option>
                  ))}
                </datalist>
              </div>
            )}
            {prepared.timeDimension && (
              <>
                <div>
                  <label htmlFor="import-start" className="text-sm font-medium">
                    {t('plateJs.dataView.periodStart')}
                  </label>
                  <Input
                    id="import-start"
                    type="number"
                    min={1800}
                    max={2199}
                    placeholder={t('plateJs.dataView.allValues')}
                    value={model.importFilters.period?.start ?? ''}
                    onChange={event => {
                      const value = event.target.value;
                      model.setImportFilters(current => ({
                        ...current,
                        period: value
                          ? {
                              start: Number(value),
                              end: current.period?.end ?? Number(value),
                            }
                          : null,
                      }));
                    }}
                  />
                </div>
                <div>
                  <label htmlFor="import-end" className="text-sm font-medium">
                    {t('plateJs.dataView.periodEnd')}
                  </label>
                  <Input
                    id="import-end"
                    type="number"
                    min={1800}
                    max={2199}
                    placeholder={t('plateJs.dataView.allValues')}
                    value={model.importFilters.period?.end ?? ''}
                    onChange={event => {
                      const value = event.target.value;
                      model.setImportFilters(current => ({
                        ...current,
                        period: value
                          ? {
                              start: current.period?.start ?? Number(value),
                              end: Number(value),
                            }
                          : null,
                      }));
                    }}
                  />
                </div>
              </>
            )}
            {prepared.dimensions
              .filter(
                item =>
                  ![prepared.geoDimension, prepared.timeDimension].includes(item.id) &&
                  item.values.length > 1
              )
              .map(dimension => (
                <SelectField
                  key={dimension.id}
                  label={dimension.label}
                  value={model.importFilters.dimensions?.[dimension.id] ?? '__all__'}
                  onValueChange={value =>
                    model.setImportFilters(current => {
                      const dimensions =
                        value === '__all__'
                          ? Object.fromEntries(
                              Object.entries(current.dimensions ?? {}).filter(
                                ([id]) => id !== dimension.id
                              )
                            )
                          : { ...current.dimensions, [dimension.id]: value };
                      return { ...current, dimensions };
                    })
                  }
                  options={[
                    { value: '__all__', label: t('plateJs.dataView.allValues') },
                    ...dimension.values.map(value => ({
                      value: value.id,
                      label: value.label || value.id,
                    })),
                  ]}
                />
              ))}
          </div>
        )}
      </div>
      <div className="flex justify-between gap-3 border-t p-4">
        <Button type="button" variant="outline" onClick={model.cancelPreparation}>
          {t('plateJs.dataView.backToResults')}
        </Button>
        <Button
          type="button"
          disabled={Boolean(invalidPeriod)}
          onClick={() => void model.useSelectedDataset()}
        >
          {t('plateJs.dataView.importSelection')}
        </Button>
      </div>
    </div>
  );
}

function Finder({ model }: DataViewDialogViewProps) {
  const { t } = useTranslation();
  const intent = model.searchIntent ?? interpretDatasetSearch(model.searchQuery);
  const matching = model.searchResults.filter(result => result.searchMatch?.group !== 'other');
  const other = model.searchResults.filter(result => result.searchMatch?.group === 'other');
  const [otherOpen, setOtherOpen] = React.useState<boolean | null>(null);
  React.useEffect(
    () => setOtherOpen(null),
    [model.searchQuery, model.searchFilters, model.searchResults]
  );
  const renderRow = (result: DatasetSearchResult) => (
    <ResultRow
      key={result.id}
      result={result}
      intent={intent}
      selected={model.selectedResult?.id === result.id}
      onSelect={() => model.setSelectedResult(result)}
    />
  );
  const suggestions = [
    t('plateJs.dataView.suggestion.gdp'),
    t('plateJs.dataView.suggestion.population'),
    t('plateJs.dataView.suggestion.unemployment'),
    t('plateJs.dataView.suggestion.inflation'),
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="border-b px-5 py-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative min-w-0 flex-1">
            <SearchIcon className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
            <Input
              autoFocus
              aria-label={t('plateJs.dataView.searchLabel')}
              className="h-11 pl-10"
              value={model.searchQuery}
              placeholder={t('plateJs.dataView.searchPlaceholder')}
              onChange={event => {
                model.setSearchQuery(event.target.value);
                model.setSelectedResult(null);
              }}
            />
            {model.searching ? (
              <Loader2Icon
                className="text-muted-foreground absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
            ) : null}
          </div>
          <div className="flex shrink-0 gap-2">
            <ProviderFilter model={model} />
          </div>
        </div>
        <DatasetSearchControls intent={intent} setFilters={model.setSearchFilters} />
        {model.searchQuery.trim().length < 2 ? (
          <div className="mt-3 flex flex-wrap gap-2">
            {suggestions.map(suggestion => (
              <Button
                data-action-id="charts.data-view.search.use-suggestion"
                key={suggestion}
                type="button"
                variant="outline"
                size="sm"
                onClick={() => model.setSearchQuery(suggestion)}
              >
                {suggestion}
              </Button>
            ))}
          </div>
        ) : null}
        {model.providerErrors.length > 0 ? (
          <div
            className="text-muted-foreground mt-3 flex flex-wrap items-center gap-2 text-xs"
            role="status"
          >
            {[true, false].map(incomplete => {
              const errors = model.providerErrors.filter(
                error => (error.code === 'incomplete_metadata') === incomplete
              );
              return errors.length ? (
                <span key={String(incomplete)}>
                  {t(
                    incomplete
                      ? 'plateJs.dataView.coverageIncomplete'
                      : 'plateJs.dataView.partialResults',
                    {
                      sources: [
                        ...new Set(errors.map(error => providerLabel(error.provider))),
                      ].join(', '),
                    }
                  )}
                </span>
              ) : null;
            })}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={model.retrySearch}
              data-action-id="charts.data-view.search.retry"
            >
              {t('plateJs.dataView.retrySearch')}
            </Button>
          </div>
        ) : null}
      </div>

      <div className="grid min-h-0 flex-1 lg:grid-cols-[minmax(0,1fr)_minmax(320px,0.7fr)]">
        <div
          className={cn(
            'min-h-0 overflow-y-auto border-b lg:block lg:border-r lg:border-b-0',
            model.selectedResult ? 'hidden' : 'block'
          )}
        >
          {model.providers.length === 0 ? (
            <p className="text-muted-foreground p-8 text-center text-sm" role="status">
              {t('plateJs.dataView.chooseSearchSource')}
            </p>
          ) : model.searching ? (
            <div className="space-y-4 p-5" role="status" aria-live="polite" aria-busy="true">
              <p className="text-muted-foreground text-sm">
                {t('plateJs.dataView.searchingDatasets')}
              </p>
              <div aria-hidden="true" className="space-y-6">
                {Array.from({ length: 4 }, (_, index) => (
                  <div key={index} className="space-y-2">
                    <Skeleton className="h-5 w-3/4 motion-reduce:animate-none" />
                    <Skeleton className="h-4 w-full motion-reduce:animate-none" />
                    <Skeleton className="h-3 w-1/2 motion-reduce:animate-none" />
                  </div>
                ))}
              </div>
            </div>
          ) : model.searchResults.length > 0 ? (
            <div>
              <span className="sr-only" role="status">
                {t('plateJs.dataView.matchingDatasets', { count: matching.length })}.{' '}
                {t('plateJs.dataView.otherDatasets', { count: other.length })}
              </span>
              {matching.length > 0 && (
                <>
                  <h3 className="border-b px-4 py-3 text-sm font-semibold">
                    {t('plateJs.dataView.matchingDatasets', { count: matching.length })}
                  </h3>
                  {matching.map(renderRow)}
                </>
              )}
              {other.length > 0 && (
                <Collapsible open={otherOpen ?? matching.length === 0} onOpenChange={setOtherOpen}>
                  {matching.length === 0 && (
                    <p className="text-muted-foreground px-4 py-3 text-sm" role="status">
                      {t('plateJs.dataView.noConfirmedMatches')}
                    </p>
                  )}
                  <CollapsibleTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      className="w-full justify-between rounded-none border-b px-4"
                      data-action-id="charts.data-view.search.toggle-other"
                    >
                      {t('plateJs.dataView.otherDatasets', { count: other.length })}
                      <ChevronDownIcon className="size-4" />
                    </Button>
                  </CollapsibleTrigger>
                  <CollapsibleContent>{other.map(renderRow)}</CollapsibleContent>
                </Collapsible>
              )}
            </div>
          ) : intent.topic.length >= 2 ? (
            <div className="text-muted-foreground flex min-h-64 flex-col items-center justify-center gap-4 px-8 text-center text-sm">
              <span role="status">{t('plateJs.dataView.noResults')}</span>
              <div className="flex flex-wrap justify-center gap-2">
                {intent.period && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-action-id="charts.data-view.search.relax-period"
                    onClick={() =>
                      model.setSearchFilters(current => ({ ...current, period: null }))
                    }
                  >
                    {t('plateJs.dataView.removeSearchPeriod')}
                  </Button>
                )}
                {intent.area && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-action-id="charts.data-view.search.relax-area"
                    onClick={() => model.setSearchFilters(current => ({ ...current, area: null }))}
                  >
                    {t('plateJs.dataView.removeSearchArea')}
                  </Button>
                )}
                {model.providers.length < PROVIDERS.length && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-action-id="charts.data-view.search.expand-sources"
                    onClick={() => model.setProviders(PROVIDERS)}
                  >
                    {t('plateJs.dataView.allSources')}
                  </Button>
                )}
                {model.error && (
                  <Button type="button" variant="outline" size="sm" onClick={model.retrySearch}>
                    {t('plateJs.dataView.retrySearch')}
                  </Button>
                )}
              </div>
              {model.canUploadDatasets ? (
                <Button
                  data-action-id="charts.data-view.upload.open.no-results"
                  type="button"
                  variant="outline"
                  onClick={() => model.setUploadOpen(true)}
                >
                  <FileUpIcon className="size-4" />
                  {t('plateJs.dataView.addDataset')}
                </Button>
              ) : null}
            </div>
          ) : (
            <div className="text-muted-foreground flex min-h-64 flex-col items-center justify-center gap-4 px-8 text-center text-sm">
              <DatabaseIcon className="size-8 opacity-50" />
              <span>
                {t(
                  model.searchQuery.trim().length >= 2
                    ? 'plateJs.dataView.addSearchTopic'
                    : 'plateJs.dataView.searchHint'
                )}
              </span>
              {model.canUploadDatasets ? (
                <div className="flex flex-col items-center gap-2">
                  <span>{t('plateJs.dataView.or')}</span>
                  <Button
                    data-action-id="charts.data-view.upload.open.empty"
                    type="button"
                    variant="outline"
                    onClick={() => model.setUploadOpen(true)}
                  >
                    <FileUpIcon className="size-4" />
                    {t('plateJs.dataView.addDataset')}
                  </Button>
                </div>
              ) : null}
            </div>
          )}
        </div>
        <div
          className={cn(
            'min-h-0 overflow-hidden bg-[color-mix(in_oklab,var(--muted)_28%,transparent)] lg:block',
            model.selectedResult ? 'block' : 'hidden'
          )}
        >
          <DatasetDetails model={model} />
        </div>
      </div>
    </div>
  );
}

function DataSentence({ model }: DataViewDialogViewProps) {
  const { t } = useTranslation();
  const selectedValueColumnCount =
    model.query.valueColumns?.length ?? (model.query.measureColumn ? 1 : 0);
  const usesValueColumns = model.view === 'chart' && model.numericProfiles.length > 1;
  const updateTitle = (measure?: string | null, dimension?: string | null) => {
    const measureLabel = model.columnProfiles.find(profile => profile.name === measure)?.label;
    const dimensionLabel = model.columnProfiles.find(profile => profile.name === dimension)?.label;
    const selectedResult = model.selectedResult;
    if (!selectedResult) return;
    model.setPresentation(current => ({
      ...current,
      title: getDataViewTitle({
        datasetTitle: selectedResult.title,
        measureLabel,
        dimensionLabel,
        view: model.view,
      }),
    }));
  };

  return (
    <div className="bg-muted/35 flex flex-wrap items-end gap-2 border px-3 py-3">
      <span className="self-center text-sm">{t('plateJs.dataView.show')}</span>
      {usesValueColumns ? (
        <Badge variant="secondary" className="mb-0.5 rounded-sm px-2 py-1.5 font-normal">
          {t('plateJs.dataView.multipleMeasures', {
            count: selectedValueColumnCount,
          })}
        </Badge>
      ) : model.view !== 'table' ? (
        <SelectField
          label={t('plateJs.dataView.measure')}
          value={model.query.measureColumn ?? undefined}
          onValueChange={value => {
            model.setQuery(current => ({ ...current, measureColumn: value }));
            updateTitle(value, model.query.dimensionColumn);
          }}
          options={model.numericProfiles.map(profile => ({
            value: profile.name,
            label: profile.label,
          }))}
        />
      ) : null}
      {model.view === 'chart' && model.query.layout !== 'wide' ? (
        <>
          <span className="self-center text-sm">{t('plateJs.dataView.by')}</span>
          <SelectField
            label={t('plateJs.dataView.dimension')}
            value={model.query.dimensionColumn ?? undefined}
            onValueChange={value => {
              model.setQuery(current => ({ ...current, dimensionColumn: value }));
              updateTitle(model.query.measureColumn, value);
              const profile = model.columnProfiles.find(item => item.name === value);
              if (profile?.type === 'date') model.setChartType('line');
            }}
            options={model.dimensionProfiles.map(profile => ({
              value: profile.name,
              label: profile.label,
            }))}
          />
        </>
      ) : null}
      <FilterPopover model={model} />
    </div>
  );
}

function FilterPopover({ model }: DataViewDialogViewProps) {
  const { t } = useTranslation();
  return (
    <Popover onOpenChange={opened => opened && void model.loadFilterValues()}>
      <PopoverTrigger asChild>
        <Button
          data-action-id="charts.data-view.filters.open"
          type="button"
          variant="outline"
          className="self-end"
        >
          <SlidersHorizontalIcon className="size-4" />
          {t('plateJs.dataView.filters')}
          {model.activeFilterCount > 0 ? (
            <Badge variant="secondary" className="rounded-sm px-1.5">
              {model.activeFilterCount}
            </Badge>
          ) : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="max-h-[60vh] w-[min(420px,calc(100vw-2rem))] overflow-y-auto p-4"
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium">{t('plateJs.dataView.filters')}</p>
            <p className="text-muted-foreground mt-1 text-xs">
              {t('plateJs.dataView.filtersHint')}
            </p>
          </div>
          {model.filterValuesLoading ? <Loader2Icon className="size-4 animate-spin" /> : null}
        </div>
        <div className="grid gap-3">
          {model.query.timeRange && (
            <div className="rounded border p-2 text-xs">
              <span>
                {t('plateJs.dataView.searchPeriod')}: {model.query.timeRange.startYear}–
                {model.query.timeRange.endYear}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={t('plateJs.dataView.removeSearchPeriod')}
                onClick={() => model.setQuery(current => ({ ...current, timeRange: null }))}
              >
                <XIcon className="size-3" />
              </Button>
            </div>
          )}
          {model.filterableProfiles.map(profile => (
            <div key={profile.name}>
              <label htmlFor={`filter-${profile.name}`} className="text-xs font-medium">
                {profile.label}
              </label>
              <Input
                id={`filter-${profile.name}`}
                className="mt-1"
                list={`filter-options-${profile.name}`}
                value={model.query.filters[profile.name] ?? ''}
                placeholder={t('plateJs.dataView.allValues')}
                onChange={event => {
                  const value = event.target.value;
                  model.setQuery(current => ({
                    ...current,
                    ...(profile.role === 'time' ? { timeRange: null } : {}),
                    filters: { ...current.filters, [profile.name]: value },
                    rowConditions: current.rowConditions?.filter(
                      condition => condition.column !== profile.name
                    ),
                  }));
                }}
              />
              <datalist id={`filter-options-${profile.name}`}>
                {(model.filterValues[profile.name] ?? []).map(value => (
                  <option key={value} value={value} />
                ))}
              </datalist>
            </div>
          ))}
        </div>
        {model.activeFilterCount > 0 ? (
          <Button
            data-action-id="charts.data-view.filters.clear"
            type="button"
            variant="ghost"
            size="sm"
            className="mt-4"
            onClick={() =>
              model.setQuery(current => ({
                ...current,
                filters: {},
                rowConditions: [],
                timeRange: null,
              }))
            }
          >
            {t('plateJs.dataView.clearFilters')}
          </Button>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

function AggregationSelect({
  model,
  'data-action-id': actionId,
}: DataViewDialogViewProps & { 'data-action-id': string }) {
  const { t } = useTranslation();
  const aggregations: DataAggregation[] = ['none', 'sum', 'mean', 'median', 'min', 'max', 'count'];
  return (
    <SelectField
      data-action-id={actionId}
      label={t('plateJs.dataView.aggregation')}
      value={model.query.aggregation}
      onValueChange={value =>
        model.setQuery(current => ({ ...current, aggregation: value as DataAggregation }))
      }
      options={aggregations.map(aggregation => ({
        value: aggregation,
        label: t(`plateJs.dataView.aggregationValues.${aggregation}`),
      }))}
    />
  );
}

function ChartOptions({ model }: DataViewDialogViewProps) {
  const { t } = useTranslation();
  const availableValueColumns = model.numericProfiles.map(profile => profile.name);
  const configuredValueColumns = (model.query.valueColumns ?? []).filter(column =>
    availableValueColumns.includes(column)
  );
  const selectedValueColumns = new Set(
    configuredValueColumns.length > 0
      ? configuredValueColumns
      : model.query.measureColumn && availableValueColumns.includes(model.query.measureColumn)
        ? [model.query.measureColumn]
        : availableValueColumns.slice(0, 1)
  );
  const usesValueColumns = model.numericProfiles.length > 1;
  const hasMultipleValues = usesValueColumns && selectedValueColumns.size > 1;
  const seriesOptions = [
    { value: NO_SERIES, label: t('plateJs.dataView.noSeries') },
    ...model.dimensionProfiles
      .filter(profile => profile.name !== model.query.dimensionColumn)
      .map(profile => ({ value: profile.name, label: profile.label })),
  ];

  const setValueColumnVisibility = (column: string, visible: boolean) => {
    const nextSelected = new Set(selectedValueColumns);
    if (visible) nextSelected.add(column);
    else nextSelected.delete(column);
    if (nextSelected.size === 0) return;

    const valueColumns = availableValueColumns.filter(available => nextSelected.has(available));
    const layout = getValueColumnLayout(model.numericProfiles, valueColumns);
    model.setQuery(current => ({
      ...current,
      layout,
      valueColumns,
      measureColumn: valueColumns[0],
      seriesColumn: null,
    }));
    if (valueColumns.length > 1 && model.chartType === 'pie') model.setChartType('bar');
  };

  return (
    <div className="grid gap-4">
      {usesValueColumns ? (
        <div>
          <div className="mb-2 flex items-center justify-between gap-3">
            <p className="text-sm font-medium">{t('plateJs.dataView.valueColumns')}</p>
            <Button
              data-action-id="charts.data-view.chart.reset-values"
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                const layout = getValueColumnLayout(model.numericProfiles, availableValueColumns);
                model.setQuery(current => ({
                  ...current,
                  layout,
                  valueColumns: availableValueColumns,
                  measureColumn: availableValueColumns[0],
                  seriesColumn: null,
                }));
                if (availableValueColumns.length > 1 && model.chartType === 'pie') {
                  model.setChartType('bar');
                }
              }}
            >
              {t('plateJs.dataView.reset')}
            </Button>
          </div>
          <div className="grid max-h-44 gap-2 overflow-y-auto border p-3">
            {model.numericProfiles.map((profile, index) => {
              const checkboxId = `data-view-value-column-${index}`;
              const isOnlySelected =
                selectedValueColumns.size === 1 && selectedValueColumns.has(profile.name);
              return (
                <div key={profile.name} className="flex items-center gap-2 text-sm">
                  <InlineCheckbox
                    data-action-id="charts.data-view.chart.toggle-value"
                    id={checkboxId}
                    checked={selectedValueColumns.has(profile.name)}
                    disabled={isOnlySelected}
                    onCheckedChange={checked =>
                      setValueColumnVisibility(profile.name, checked === true)
                    }
                  />
                  <FormControlLabel htmlFor={checkboxId} className="min-w-0 flex-1 truncate">
                    {profile.label}
                  </FormControlLabel>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
      <AggregationSelect data-action-id="charts.data-view.chart.aggregation" model={model} />
      {model.query.layout === 'long' ? (
        <SelectField
          label={t('plateJs.dataView.series')}
          value={model.query.seriesColumn || NO_SERIES}
          onValueChange={value =>
            model.setQuery(current => ({
              ...current,
              seriesColumn: value === NO_SERIES ? null : value,
            }))
          }
          options={seriesOptions}
        />
      ) : null}
      <ChartTypeSelector
        value={model.chartType}
        onValueChange={model.setChartType}
        pieDisabled={hasMultipleValues}
      />
    </div>
  );
}

function TableOptions({ model }: DataViewDialogViewProps) {
  const { t } = useTranslation();
  const defaultColumns = React.useMemo(
    () => model.columnProfiles.slice(0, 6).map(profile => profile.name),
    [model.columnProfiles]
  );
  const selected = new Set(model.query.columns ?? defaultColumns);

  const setColumnVisibility = (column: string, visible: boolean) => {
    model.setQuery(current => {
      const nextSelected = new Set(current.columns ?? defaultColumns);
      if (visible) nextSelected.add(column);
      else nextSelected.delete(column);

      if (nextSelected.size === 0) return current;
      const columns = model.columnProfiles
        .map(profile => profile.name)
        .filter(profileColumn => nextSelected.has(profileColumn));
      return {
        ...current,
        columns,
        sort: current.sort && !nextSelected.has(current.sort.column) ? null : current.sort,
      };
    });
  };

  return (
    <div className="space-y-4">
      <div>
        <div className="mb-2 flex items-center justify-between gap-3">
          <p className="text-sm font-medium">{t('plateJs.dataView.visibleColumns')}</p>
          <Button
            data-action-id="charts.data-view.table.reset-columns"
            type="button"
            variant="ghost"
            size="sm"
            onClick={() =>
              model.setQuery(current => ({
                ...current,
                columns: defaultColumns,
              }))
            }
          >
            {t('plateJs.dataView.reset')}
          </Button>
        </div>
        <div className="grid max-h-44 gap-2 overflow-y-auto border p-3">
          {model.columnProfiles.map((profile, index) => {
            const checkboxId = `data-view-column-${index}`;
            const isOnlyVisibleColumn = selected.size === 1 && selected.has(profile.name);
            return (
              <div key={profile.name} className="flex items-center gap-2 text-sm">
                <InlineCheckbox
                  data-action-id="charts.data-view.table.toggle-column"
                  id={checkboxId}
                  checked={selected.has(profile.name)}
                  disabled={isOnlyVisibleColumn}
                  onCheckedChange={checked => setColumnVisibility(profile.name, checked === true)}
                />
                <FormControlLabel htmlFor={checkboxId} className="min-w-0 flex-1 truncate">
                  {profile.label}
                </FormControlLabel>
              </div>
            );
          })}
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
        <SelectField
          label={t('plateJs.dataView.rows')}
          value={String(model.query.limit ?? 10)}
          onValueChange={value =>
            model.setQuery(current => ({ ...current, limit: Number(value) as 5 | 10 | 25 | 50 }))
          }
          options={[5, 10, 25, 50].map(value => ({ value: String(value), label: String(value) }))}
        />
        <SelectField
          label={t('plateJs.dataView.sortBy')}
          value={model.query.sort?.column ?? NO_SERIES}
          onValueChange={value =>
            model.setQuery(current => ({
              ...current,
              sort: value === NO_SERIES ? null : { column: value, direction: 'asc' },
            }))
          }
          options={[
            { value: NO_SERIES, label: t('plateJs.dataView.noSorting') },
            ...model.columnProfiles.map(profile => ({ value: profile.name, label: profile.label })),
          ]}
        />
      </div>
      {model.query.sort ? (
        <Tabs
          value={model.query.sort.direction}
          onValueChange={direction =>
            model.setQuery(current => ({
              ...current,
              sort: current.sort
                ? { ...current.sort, direction: direction as 'asc' | 'desc' }
                : null,
            }))
          }
        >
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger data-action-id="charts.data-view.table.sort.ascending" value="asc">
              {t('plateJs.dataView.ascending')}
            </TabsTrigger>
            <TabsTrigger data-action-id="charts.data-view.table.sort.descending" value="desc">
              {t('plateJs.dataView.descending')}
            </TabsTrigger>
          </TabsList>
        </Tabs>
      ) : null}
    </div>
  );
}

function AdvancedOptions({ model }: DataViewDialogViewProps) {
  const { t } = useTranslation();
  return (
    <Collapsible>
      <CollapsibleTrigger asChild>
        <Button
          data-action-id="charts.data-view.options.toggle"
          type="button"
          variant="ghost"
          className="w-full justify-between px-0"
        >
          {t('plateJs.dataView.moreOptions')}
          <ChevronDownIcon className="size-4" />
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-4 pt-3">
        {model.view === 'chart' && model.query.layout === 'wide' ? (
          <div className="border-b pb-4">
            <SelectField
              label={t('plateJs.dataView.rowLabel')}
              value={model.query.dimensionColumn ?? undefined}
              onValueChange={value =>
                model.setQuery(current => ({ ...current, dimensionColumn: value }))
              }
              options={model.dimensionProfiles.map(profile => ({
                value: profile.name,
                label: profile.label,
              }))}
            />
          </div>
        ) : null}
        <TextField
          id="data-view-title"
          label={t('plateJs.dataView.title')}
          value={model.presentation.title ?? ''}
          onValueChange={value => model.setPresentation(current => ({ ...current, title: value }))}
        />
        <DescriptionEditor
          id="data-view-description"
          label={t('plateJs.dataView.description')}
          value={model.presentation.descriptionContent ?? model.presentation.description}
          maxLength={10_000}
          onChange={value =>
            model.setPresentation(current => ({
              ...current,
              description: richTextToPlainText(value),
              descriptionContent: value ? toZeroRichTextValue(toRichTextValue(value)) : undefined,
            }))
          }
        />
        {model.view === 'chart' && model.chartType !== 'pie' ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            <TextField
              id="data-view-x-label"
              label={t('plateJs.dataView.xAxis')}
              value={model.presentation.xAxisLabel ?? ''}
              onValueChange={value =>
                model.setPresentation(current => ({ ...current, xAxisLabel: value }))
              }
            />
            <TextField
              id="data-view-y-label"
              label={t('plateJs.dataView.yAxis')}
              value={model.presentation.yAxisLabel ?? ''}
              onValueChange={value =>
                model.setPresentation(current => ({ ...current, yAxisLabel: value }))
              }
            />
          </div>
        ) : null}
        {model.view === 'chart' ? (
          <div className="grid gap-2">
            <label className="flex items-center gap-2 text-sm">
              <InlineCheckbox
                data-action-id="charts.data-view.chart.toggle-legend"
                id="data-view-legend"
                checked={model.presentation.showLegend !== false}
                onCheckedChange={checked =>
                  model.setPresentation(current => ({ ...current, showLegend: checked === true }))
                }
              />
              <FormControlLabel htmlFor="data-view-legend">
                {t('plateJs.chart.legend')}
              </FormControlLabel>
            </label>
            {model.chartType !== 'pie' ? (
              <label className="flex items-center gap-2 text-sm">
                <InlineCheckbox
                  data-action-id="charts.data-view.chart.toggle-grid"
                  id="data-view-grid"
                  checked={model.presentation.showGrid !== false}
                  onCheckedChange={checked =>
                    model.setPresentation(current => ({ ...current, showGrid: checked === true }))
                  }
                />
                <FormControlLabel htmlFor="data-view-grid">
                  {t('plateJs.chart.grid')}
                </FormControlLabel>
              </label>
            ) : null}
          </div>
        ) : null}
      </CollapsibleContent>
    </Collapsible>
  );
}

function ProjectionPreview({ model }: DataViewDialogViewProps) {
  const { t } = useTranslation();
  const projection = model.projection;
  if (model.projectionLoading) {
    return (
      <div className="flex min-h-80 items-center justify-center">
        <PolityLoadingScreen label={t('plateJs.dataView.updatingPreview')} />
      </div>
    );
  }
  if (model.projectionError) {
    return (
      <DatasetProcessingError
        className="min-h-80 p-5"
        message={model.projectionError}
        target={
          model.projectionDownloadAvailable
            ? datasetRawDownloadTarget(
                model.selectedResult,
                model.explorerRequest,
                model.downloadLanguage
              )
            : undefined
        }
        accessToken={model.downloadAccessToken}
        sourceUrl={model.selectedResult?.sourceUrl}
      />
    );
  }
  if (!projection) {
    return (
      <div className="text-muted-foreground flex min-h-80 items-center justify-center px-8 text-center text-sm">
        {model.needsMeasure
          ? t('plateJs.dataView.chooseMeasureRequired')
          : t('plateJs.dataView.previewHint')}
      </div>
    );
  }
  const attribution =
    model.snapshot && model.selectedResult ? (
      <DataViewAttribution
        className="mt-3"
        source={{
          provider: model.snapshot.provider,
          publisher: model.selectedResult.publisher,
          sourceUrl: model.selectedResult.sourceUrl,
          snapshotTakenAt: model.snapshot.snapshotTakenAt,
          sourceUpdatedAt:
            typeof model.snapshot.provenance?.sourceUpdatedAt === 'string'
              ? model.snapshot.provenance.sourceUpdatedAt
              : null,
          dataPeriod: model.query.timeRange
            ? {
                start:
                  model.query.timeRange.startYear === 1800
                    ? '…'
                    : String(model.query.timeRange.startYear),
                end:
                  model.query.timeRange.endYear === 2199
                    ? '…'
                    : String(model.query.timeRange.endYear),
              }
            : model.selectedResult.timeCoverage,
        }}
      />
    ) : null;
  if (projection.view === 'chart') {
    return (
      <div>
        <ChartRenderer
          chartType={model.chartType}
          points={projection.points}
          presentation={model.presentation}
          className="min-h-80"
        />
        {model.query.aggregation !== 'none' && (
          <p className="text-muted-foreground mt-2 text-xs">
            {t('plateJs.dataView.aggregation')}:{' '}
            {t(`plateJs.dataView.aggregationValues.${model.query.aggregation}`)}
          </p>
        )}
        {attribution}
      </div>
    );
  }
  if (projection.view === 'stat') {
    return (
      <div>
        <div className="flex min-h-80 items-center justify-center p-6">
          <div className="w-full max-w-md border-y py-8 text-center">
            <p className="text-muted-foreground text-sm">
              {model.presentation.title || projection.label}
            </p>
            <p className="mt-3 text-4xl font-semibold tabular-nums">
              {projection.value.toLocaleString(undefined, { maximumFractionDigits: 2 })}
            </p>
            <p className="text-muted-foreground mt-2 text-xs">
              {t(`plateJs.dataView.aggregationValues.${projection.aggregation}`)} ·{' '}
              {t('plateJs.dataView.rowsMatched', { count: projection.rowCount })}
            </p>
          </div>
        </div>
        {attribution}
      </div>
    );
  }
  return (
    <div className="overflow-x-auto">
      {model.presentation.title ? (
        <div className="mb-4">
          <p className="text-sm font-semibold">{model.presentation.title}</p>
          <RichTextPreview
            className="text-muted-foreground mt-1 text-xs"
            content={model.presentation.descriptionContent ?? model.presentation.description}
          />
        </div>
      ) : null}
      <table
        className="w-full border-collapse text-left text-sm"
        aria-label={t('plateJs.dataView.preview')}
      >
        <thead>
          <tr className="border-b">
            {projection.columns.map(column => (
              <th key={column} className="bg-muted/40 px-3 py-2 font-medium">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {projection.rows.map((row, index) => (
            <tr key={index} className="border-b last:border-b-0">
              {projection.columns.map(column => (
                <td key={column} className="px-3 py-2 align-top">
                  {row[column]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-muted-foreground mt-3 text-xs">
        {t('plateJs.dataView.rowsMatched', { count: projection.rowCount })}
      </p>
      {attribution}
    </div>
  );
}

function Builder({ model }: DataViewDialogViewProps) {
  const { t } = useTranslation();
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="grid min-h-full lg:grid-cols-[minmax(300px,0.68fr)_minmax(0,1.32fr)]">
          <div className="space-y-5 border-b p-5 lg:border-r lg:border-b-0">
            {(model.measureOptions?.length ?? 0) > 1 && (
              <div className="border-b pb-3">
                <SelectField
                  label={t('plateJs.dataView.measureAndUnit')}
                  placeholder={t('plateJs.dataView.chooseMeasureRequired')}
                  value={model.selectedMeasure?.id ?? ''}
                  onValueChange={model.chooseMeasure}
                  options={model.measureOptions.map(option => ({
                    value: option.id,
                    label: `${option.label} · ${option.unit}`,
                  }))}
                />
              </div>
            )}
            {model.requiredSelections?.filter(
              dimension =>
                !model.measureOptions?.length ||
                !['value_variable_code', 'value_unit'].includes(dimension.id)
            ).length > 0 && (
              <div className="space-y-3 border-b pb-3">
                <p role="status" className="text-sm">
                  {t('plateJs.dataView.requiredDimensions')}
                </p>
                <div className="grid gap-3 sm:grid-cols-3">
                  {model.requiredSelections
                    .filter(
                      dimension =>
                        !model.measureOptions?.length ||
                        !['value_variable_code', 'value_unit'].includes(dimension.id)
                    )
                    .map(dimension => (
                      <SelectField
                        key={dimension.id}
                        label={dimension.label}
                        placeholder={t('plateJs.dataView.chooseDimension')}
                        value={model.query.filters[dimension.id] || undefined}
                        onValueChange={value =>
                          model.setQuery(current => ({
                            ...current,
                            filters: { ...current.filters, [dimension.id]: value },
                          }))
                        }
                        options={dimension.values.map(value => ({
                          value: value.id,
                          label: value.label || value.id,
                        }))}
                      />
                    ))}
                </div>
              </div>
            )}

            <Tabs
              value={model.view}
              onValueChange={value => model.setView(value as 'chart' | 'table' | 'stat')}
            >
              <TabsList className="grid w-full grid-cols-3">
                <TabsTrigger
                  data-action-id="charts.data-view.view.chart"
                  value="chart"
                  onClick={() => model.setView('chart')}
                >
                  <ChartNoAxesCombinedIcon className="size-4" />
                  {t('plateJs.dataView.chart')}
                </TabsTrigger>
                <TabsTrigger
                  data-action-id="charts.data-view.view.table"
                  value="table"
                  onClick={() => model.setView('table')}
                >
                  <Table2Icon className="size-4" />
                  {t('plateJs.dataView.table')}
                </TabsTrigger>
                <TabsTrigger
                  data-action-id="charts.data-view.view.stat"
                  value="stat"
                  onClick={() => model.setView('stat')}
                >
                  <SigmaIcon className="size-4" />
                  {t('plateJs.dataView.stat')}
                </TabsTrigger>
              </TabsList>
            </Tabs>
            <DataSentence model={model} />
            {model.view === 'chart' ? <ChartOptions model={model} /> : null}
            {model.view === 'table' ? <TableOptions model={model} /> : null}
            {model.view === 'stat' ? (
              <AggregationSelect data-action-id="charts.data-view.stat.aggregation" model={model} />
            ) : null}
            <AdvancedOptions model={model} />
          </div>
          <div className="min-w-0 p-5 lg:p-6">
            <div className="mb-3 flex items-center justify-between gap-3">
              <p className="text-sm font-medium">{t('plateJs.dataView.preview')}</p>
              {model.projection ? (
                <Badge variant="secondary" className="rounded-sm font-normal">
                  {t('plateJs.dataView.livePreview')}
                </Badge>
              ) : null}
            </div>
            <ProjectionPreview model={model} />
            <DatasetSamplePreview
              preview={model.dataPreview}
              loading={model.dataPreviewLoading}
              error={model.dataPreviewError}
              downloadTarget={
                model.sampleDownloadAvailable
                  ? datasetRawDownloadTarget(
                      model.selectedResult,
                      model.explorerRequest,
                      model.downloadLanguage
                    )
                  : undefined
              }
              downloadAccessToken={model.downloadAccessToken}
              sourceUrl={model.selectedResult?.sourceUrl}
              onRetry={model.retryDataPreview}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function UploadSheet({ model }: DataViewDialogViewProps) {
  const { t } = useTranslation();
  const recoverableFile = model.rejectedUploadFile ?? model.uploadFile;
  const handleRejectedFiles = (rejections: FileDropzoneRejection[]) => {
    const code = rejections[0]?.code;
    const message =
      code === 'file-size'
        ? t('plateJs.dataView.fileTooLarge')
        : code === 'too-many-files'
          ? t('plateJs.dataView.tooManyFiles')
          : t('plateJs.dataView.invalidFileType');
    if (model.rejectUploadFile) model.rejectUploadFile(rejections[0]?.file ?? null, message);
    else model.setUploadError(message);
  };

  return (
    <Sheet open={model.uploadOpen} onOpenChange={model.setUploadOpen}>
      <SheetContent
        className="flex w-full flex-col sm:max-w-xl"
        onEscapeKeyDown={event => event.preventDefault()}
        onPointerDownOutside={event => event.preventDefault()}
        onInteractOutside={event => event.preventDefault()}
      >
        <SheetHeader>
          <SheetTitle>{t('plateJs.dataView.addOwnData')}</SheetTitle>
          <SheetDescription>
            {model.selectedUploadGroupName
              ? t('plateJs.dataView.uploadForGroup', { group: model.selectedUploadGroupName })
              : t('plateJs.dataView.selectUploadGroupDescription')}
          </SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto py-5">
          <Tabs
            value={model.uploadMode}
            onValueChange={value => model.setUploadMode(value as 'file' | 'manual')}
          >
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger
                data-action-id="charts.data-view.upload.mode.file"
                value="file"
                disabled={model.uploading}
                onClick={() => model.setUploadMode('file')}
              >
                <FileSpreadsheetIcon className="size-4" />
                {t('plateJs.dataView.uploadFile')}
              </TabsTrigger>
              <TabsTrigger
                data-action-id="charts.data-view.upload.mode.manual"
                value="manual"
                disabled={model.uploading}
                onClick={() => model.setUploadMode('manual')}
              >
                <DatabaseIcon className="size-4" />
                {t('plateJs.dataView.enterData')}
              </TabsTrigger>
            </TabsList>
          </Tabs>
          <SelectField
            label={t('plateJs.dataView.uploadGroup')}
            placeholder={t('plateJs.dataView.selectUploadGroup')}
            value={model.uploadGroupId || undefined}
            onValueChange={model.setUploadGroupId}
            options={model.uploadGroups.map(group => ({ value: group.id, label: group.name }))}
            required
            disabled={
              model.uploading || model.uploadGroupsLoading || model.uploadGroups.length === 0
            }
          />
          {!model.uploadGroupsLoading && model.uploadGroups.length === 0 ? (
            <p className="border-border bg-muted/30 text-muted-foreground border px-3 py-2 text-sm">
              {t('plateJs.dataView.noUploadGroups')}
            </p>
          ) : null}
          <TextField
            id="data-upload-title"
            label={t('plateJs.dataView.datasetTitle')}
            value={model.uploadTitle}
            onValueChange={model.setUploadTitle}
            required={model.uploadMode === 'manual'}
            disabled={model.uploading}
          />
          <DescriptionEditor
            id="data-upload-description"
            label={t('plateJs.dataView.datasetDescription')}
            value={model.uploadDescription}
            onChange={model.setUploadDescription}
            disabled={model.uploading}
          />
          {model.uploadMode === 'file' ? (
            <div className="space-y-3">
              <FileDropzone
                accept=".csv,.tsv,text/csv,text/tab-separated-values,application/csv,application/vnd.ms-excel"
                maxFiles={1}
                maxSize={MAX_DATASET_SNAPSHOT_BYTES}
                disabled={model.uploading}
                busy={model.uploading}
                idleLabel={t('plateJs.dataView.dropFile')}
                activeLabel={t('plateJs.dataView.dropFileHere')}
                browseLabel={
                  model.uploadFile
                    ? t('plateJs.dataView.replaceFile')
                    : t('plateJs.dataView.chooseFile')
                }
                busyLabel={t('plateJs.dataView.uploading')}
                hint={t('plateJs.dataView.fileLimit')}
                testId="dataset-upload-dropzone"
                inputProps={{ 'aria-label': t('plateJs.dataView.chooseFile') }}
                onFilesSelected={files => model.setUploadFile(files[0] ?? null)}
                onFilesRejected={handleRejectedFiles}
              />
              {model.uploadFile ? (
                <div
                  className="flex items-center gap-3 border px-3 py-2"
                  data-testid="dataset-upload-file"
                >
                  <FileSpreadsheetIcon className="text-muted-foreground size-5 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{model.uploadFile.name}</p>
                    <p className="text-muted-foreground text-xs">
                      {formatBytes(model.uploadFile.size)}
                    </p>
                  </div>
                  <Button
                    data-action-id="charts.data-view.upload.remove-file"
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-8 shrink-0"
                    disabled={model.uploading}
                    title={t('plateJs.dataView.removeFile')}
                    onClick={() => model.setUploadFile(null)}
                  >
                    <XIcon className="size-4" />
                    <span className="sr-only">{t('plateJs.dataView.removeFile')}</span>
                  </Button>
                </div>
              ) : null}
            </div>
          ) : (
            <ManualChartTableEditor
              table={model.manualTable}
              onChange={model.setManualTable}
              readOnly={model.uploading}
            />
          )}
          {model.uploadError ? (
            <DatasetProcessingError
              className="border-destructive/30 bg-destructive/5 border px-3 py-2"
              message={model.uploadError}
              target={
                model.uploadDownloadAvailable && recoverableFile
                  ? { file: recoverableFile }
                  : undefined
              }
            />
          ) : null}
        </div>
        <SheetFooter>
          <Button
            data-action-id="charts.data-view.upload.cancel"
            type="button"
            variant="outline"
            disabled={model.uploading}
            onClick={() => model.setUploadOpen(false)}
          >
            {t('plateJs.dataView.cancel')}
          </Button>
          <Button
            data-action-id="charts.data-view.upload.submit"
            type="button"
            disabled={
              model.uploading ||
              model.uploadGroupsLoading ||
              model.uploadGroups.length === 0 ||
              (model.uploadMode === 'file' && !model.uploadFile)
            }
            onClick={() => void model.submitUpload()}
          >
            {model.uploading ? <Loader2Icon className="size-4 animate-spin" /> : null}
            {t('plateJs.dataView.useOwnData')}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

function CompactBuilderHeader({ model }: DataViewDialogViewProps) {
  const { t } = useTranslation();
  const restricted = Boolean(
    model.snapshot?.provenance?.importScope &&
    Object.keys(model.snapshot.provenance.importScope as object).length
  );
  const measure = model.selectedMeasure
    ? `${model.selectedMeasure.label} · ${model.selectedMeasure.unit}`
    : '';
  const provider = model.snapshot ? providerLabel(model.snapshot.provider) : '';
  const imported = model.snapshot?.snapshotTakenAt
    ? t('plateJs.dataView.importedAt', { date: model.snapshot.snapshotTakenAt.slice(0, 10) })
    : '';
  return (
    <DialogHeader
      separator
      className="shrink-0 gap-1 px-4 py-2 pr-12 text-left"
      data-testid="compact-data-header"
    >
      <div
        className="flex h-8 min-w-0 items-center gap-2"
        data-testid="compact-data-header-primary"
      >
        <DialogTitle className="shrink-0 text-base">
          {t(model.editingElement ? 'plateJs.dataView.editTitle' : 'plateJs.dataView.insertTitle')}
        </DialogTitle>
        <span className="min-w-0 flex-1 truncate text-sm" title={measure}>
          {measure}
        </span>
        {restricted && (
          <Badge className="shrink-0 px-1.5 text-[10px]">
            <span className="hidden sm:inline">{t('plateJs.dataView.scopedSnapshot')}</span>
            <span className="sm:hidden" aria-label={t('plateJs.dataView.scopedSnapshot')}>
              !
            </span>
          </Badge>
        )}
        <Button
          data-action-id="charts.data-view.change-dataset"
          variant="outline"
          size="sm"
          className="h-7 shrink-0 px-2"
          aria-label={t('plateJs.dataView.changeDataset')}
          onClick={model.changeDataset}
        >
          <RefreshCwIcon className="size-3.5" />
          <span className="hidden md:inline">{t('plateJs.dataView.changeDataset')}</span>
        </Button>
        <Button
          data-action-id="charts.data-view.explore-dataset"
          variant="outline"
          size="sm"
          className="h-7 shrink-0 px-2"
          aria-label={t('plateJs.dataView.explorerOpen')}
          onClick={model.openDatasetExplorer}
        >
          <ExpandIcon className="size-3.5" />
          <span className="hidden md:inline">{t('plateJs.dataView.explorerOpen')}</span>
        </Button>
      </div>
      <div
        className="text-muted-foreground flex h-6 min-w-0 items-center gap-2 text-xs"
        data-testid="compact-data-header-secondary"
      >
        <span className="min-w-0 flex-1 truncate" title={model.selectedResult?.title}>
          {model.selectedResult?.title}
        </span>
        <span className="max-w-[45%] shrink-0 truncate">
          {provider}
          {imported ? ` · ${imported}` : ''}
        </span>
        <Popover>
          <PopoverTrigger data-action-scope="presentation" asChild>
            <Button
              data-action-id="charts.data-view.dataset-info"
              variant="ghost"
              size="icon"
              className="size-6 shrink-0"
              aria-label={t('plateJs.dataView.datasetInformation')}
            >
              <InfoIcon className="size-3.5" />
            </Button>
          </PopoverTrigger>
          <PopoverContent
            align="end"
            className="max-h-[min(70dvh,var(--radix-popover-content-available-height))] w-[min(360px,calc(100vw-2rem))] space-y-2 overflow-auto text-sm"
          >
            <p className="font-medium">{model.selectedResult?.title}</p>
            {measure && <p>{measure}</p>}
            <p>{provider}</p>
            <p>{imported}</p>
            {restricted && <p>{t('plateJs.dataView.scopedSnapshotExplanation')}</p>}
            <p className="text-muted-foreground">{t('plateJs.dataView.buildDescription')}</p>
          </PopoverContent>
        </Popover>
      </div>
      <DialogDescription className="sr-only">
        {t('plateJs.dataView.buildDescription')}
      </DialogDescription>
    </DialogHeader>
  );
}

export function DataViewDialogView({ model }: DataViewDialogViewProps) {
  const { t } = useTranslation();
  const insertLabel = model.editingElement
    ? t('plateJs.dataView.update')
    : model.view === 'table'
      ? t('plateJs.dataView.insertTable')
      : model.view === 'stat'
        ? t('plateJs.dataView.insertStat')
        : t('plateJs.dataView.insertChart');

  return (
    <Dialog open={model.open} onOpenChange={model.setOpen}>
      <ScrollableDialogContent
        presentation="fullscreen"
        className={cn(
          'bg-background flex h-dvh !max-h-none w-screen max-w-none flex-col overflow-hidden rounded-none p-0',
          (model.stage === 'build' || model.datasetExplorerOpen) && 'gap-0',
          model.datasetExplorerOpen
            ? 'sm:h-dvh sm:w-screen sm:max-w-none sm:rounded-none'
            : 'sm:h-[min(820px,calc(100dvh-3rem))] sm:w-[min(1200px,calc(100vw-3rem))] sm:max-w-none sm:rounded-md'
        )}
        onEscapeKeyDown={event => event.preventDefault()}
        onPointerDownOutside={event => event.preventDefault()}
        onInteractOutside={event => event.preventDefault()}
      >
        {model.stage === 'build' && !model.datasetExplorerOpen ? (
          <CompactBuilderHeader model={model} />
        ) : (
          <DialogHeader
            separator
            className={model.datasetExplorerOpen ? 'px-4 py-2 pr-12' : 'px-5 py-4 pr-12'}
          >
            <DialogTitle>
              {model.datasetExplorerOpen
                ? t('plateJs.dataView.explorerTitle')
                : model.editingElement
                  ? t('plateJs.dataView.editTitle')
                  : t('plateJs.dataView.insertTitle')}
            </DialogTitle>
            <DialogDescription className={model.datasetExplorerOpen ? 'sr-only' : undefined}>
              {model.datasetExplorerOpen
                ? t('plateJs.dataView.explorerDescription')
                : model.stage === 'find'
                  ? t('plateJs.dataView.findDescription')
                  : t('plateJs.dataView.buildDescription')}
            </DialogDescription>
          </DialogHeader>
        )}

        {model.datasetExplorerOpen && model.explorerRequest ? (
          <DatasetExplorer
            request={model.explorerRequest}
            title={model.selectedResult?.title ?? ''}
            sourceUrl={model.selectedResult?.sourceUrl}
            initialColumns={model.explorerColumns}
            onBack={model.closeDatasetExplorer}
            onApply={selection => void model.applyDatasetExplorer(selection)}
          />
        ) : model.preparing ? (
          <div className="flex min-h-0 flex-1 items-center justify-center overflow-y-auto">
            <PolityLoadingScreen label={t('plateJs.dataView.loading')} />
          </div>
        ) : model.stage === 'prepare' ? (
          <ImportPreparation model={model} />
        ) : model.stage === 'find' ? (
          <Finder model={model} />
        ) : (
          <Builder model={model} />
        )}

        {model.error ? (
          <DatasetProcessingError
            className="border-destructive/30 bg-destructive/5 mx-5 mb-3 border px-3 py-2"
            message={model.error}
            target={
              model.errorDownloadAvailable
                ? datasetRawDownloadTarget(
                    model.selectedResult,
                    model.explorerRequest,
                    model.downloadLanguage
                  )
                : undefined
            }
            accessToken={model.downloadAccessToken}
            sourceUrl={model.selectedResult?.sourceUrl}
          />
        ) : null}

        {model.stage === 'build' && !model.datasetExplorerOpen ? (
          <DialogFooter separator surface="background" className="px-5 py-3">
            <Button
              data-action-id="charts.data-view.save"
              type="button"
              disabled={!model.canInsert}
              onClick={model.save}
            >
              {model.projectionLoading ? <Loader2Icon className="size-4 animate-spin" /> : null}
              {insertLabel}
            </Button>
          </DialogFooter>
        ) : null}
        <UploadSheet model={model} />
      </ScrollableDialogContent>
    </Dialog>
  );
}
