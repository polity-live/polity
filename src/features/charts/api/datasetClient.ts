import type {
  DataViewProjection,
  DataViewProjectionRequest,
  DatasetProviderId,
  DatasetProviderSearchResponse,
  DatasetSearchResult,
  DatasetSnapshotImportResult,
  DatasetSearchFilters,
  DatasetImportFilters,
  DatasetPreparation,
  DatasetPreviewRequest,
  DatasetPreview,
} from '../types';
import { toAppError } from '@/features/shared/errors/app-error';
import type { DatasetRawDownloadRequest, DatasetRawDownloadPreparation } from '../types';

export async function prepareDatasetRawDownload(
  request: DatasetRawDownloadRequest,
  accessToken?: string | null,
  signal?: AbortSignal
) {
  // Whitelist identity fields even when a caller passes a preview object containing filters.
  const { provider, providerDatasetId, providerResourceId, datasetId, snapshotId, language } =
    request;
  return readJson<DatasetRawDownloadPreparation>(
    await fetch('/api/datasets/raw-download', {
      method: 'POST',
      headers: authHeaders(accessToken),
      signal,
      body: JSON.stringify({
        provider,
        providerDatasetId,
        providerResourceId,
        datasetId,
        snapshotId,
        language,
      }),
    })
  );
}

async function readJson<T>(response: Response): Promise<T> {
  const body = (await response.json()) as T & { error?: unknown };
  if (!response.ok) {
    throw toAppError(body, 'dataset_operation_failed');
  }
  return body;
}

function authHeaders(accessToken?: string | null) {
  const headers = new Headers({ 'Content-Type': 'application/json' });
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
  return headers;
}

export async function searchDatasets({
  query,
  providers,
  groupId,
  language,
  accessToken,
  includeExternal,
  filters,
  signal,
}: {
  query: string;
  providers: readonly DatasetProviderId[];
  groupId?: string | null;
  language?: string;
  accessToken?: string | null;
  includeExternal?: boolean;
  filters?: DatasetSearchFilters;
  signal?: AbortSignal;
}) {
  const params = new URLSearchParams({ q: query });
  if (providers.length > 0) params.set('providers', providers.join(','));
  if (groupId) params.set('groupId', groupId);
  if (language) params.set('lang', language);
  if (includeExternal) params.set('includeExternal', 'true');
  if (filters) params.set('filters', JSON.stringify(filters));

  const headers = new Headers();
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
  return readJson<DatasetSearchResult[]>(
    await fetch(`/api/datasets/search?${params.toString()}`, {
      headers,
      ...(signal ? { signal } : {}),
    })
  );
}

export async function searchDatasetCatalog({
  query,
  providers,
  groupId,
  language,
  accessToken,
  filters,
  signal,
}: {
  query: string;
  providers: readonly DatasetProviderId[];
  groupId?: string | null;
  language?: string;
  accessToken?: string | null;
  filters?: DatasetSearchFilters;
  signal?: AbortSignal;
}) {
  const params = new URLSearchParams({ q: query, withStatus: 'true' });
  if (providers.length > 0) params.set('providers', providers.join(','));
  if (groupId) params.set('groupId', groupId);
  if (language) params.set('lang', language);
  if (groupId) params.set('includeExternal', 'true');
  if (filters) params.set('filters', JSON.stringify(filters));
  const headers = new Headers();
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
  return readJson<DatasetProviderSearchResponse>(
    await fetch(`/api/datasets/search?${params.toString()}`, {
      headers,
      ...(signal ? { signal } : {}),
    })
  );
}

export async function createProviderSnapshot(
  request:
    | {
        provider: 'EUROSTAT';
        code: string;
        language: 'en' | 'de' | 'fr';
        filters?: DatasetImportFilters;
      }
    | { provider: 'GOVDATA'; packageId: string; resourceId: string }
    | {
        provider: 'GENESIS_DESTATIS';
        code: string;
        language: 'en' | 'de';
        filters?: DatasetImportFilters;
      },
  accessToken?: string | null,
  signal?: AbortSignal
) {
  return readJson<DatasetSnapshotImportResult>(
    await fetch('/api/datasets/snapshots', {
      method: 'POST',
      headers: authHeaders(accessToken),
      body: JSON.stringify(request),
      signal,
    })
  );
}

export async function prepareProviderDataset(
  request: {
    provider: 'EUROSTAT' | 'GENESIS_DESTATIS';
    code: string;
    language: string;
    filters?: DatasetImportFilters;
  },
  accessToken?: string | null,
  signal?: AbortSignal
) {
  return readJson<DatasetPreparation>(
    await fetch('/api/datasets/prepare', {
      method: 'POST',
      headers: authHeaders(accessToken),
      body: JSON.stringify(request),
      signal,
    })
  );
}

export async function createDataViewProjection(
  request: DataViewProjectionRequest,
  accessToken?: string | null,
  signal?: AbortSignal
) {
  const { snapshotId, ...body } = request;
  return readJson<DataViewProjection>(
    await fetch(`/api/datasets/${encodeURIComponent(snapshotId)}/projection`, {
      method: 'POST',
      headers: authHeaders(accessToken),
      body: JSON.stringify(body),
      signal,
    })
  );
}

export async function loadDatasetColumnValues(
  snapshotId: string,
  column: string,
  query = '',
  accessToken?: string | null
) {
  const params = new URLSearchParams({ column, q: query, limit: '50' });
  const headers = new Headers();
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
  return readJson<string[]>(
    await fetch(`/api/datasets/${encodeURIComponent(snapshotId)}/values?${params}`, { headers })
  );
}

export async function loadDatasetDetails(
  datasetId: string,
  accessToken?: string | null,
  snapshotId?: string | null,
  signal?: AbortSignal
) {
  const headers = new Headers();
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
  return readJson<DatasetSearchResult & { snapshots: unknown[] }>(
    await fetch(
      `/api/datasets/${encodeURIComponent(datasetId)}/details${snapshotId ? `?snapshotId=${encodeURIComponent(snapshotId)}` : ''}`,
      { headers, signal }
    )
  );
}

export async function loadDatasetPreview(
  request: DatasetPreviewRequest,
  accessToken?: string | null,
  signal?: AbortSignal
) {
  return readJson<DatasetPreview>(
    await fetch('/api/datasets/preview', {
      method: 'POST',
      headers: authHeaders(accessToken),
      body: JSON.stringify(request),
      signal,
    })
  );
}

export async function uploadDataset(
  request: {
    file: File;
    groupId: string;
    title?: string;
    description?: string;
    descriptionContent?: string;
  },
  accessToken?: string | null
) {
  const formData = new FormData();
  formData.set('file', request.file);
  formData.set('groupId', request.groupId);
  if (request.title) formData.set('title', request.title);
  if (request.description) formData.set('description', request.description);
  if (request.descriptionContent) formData.set('descriptionContent', request.descriptionContent);

  const headers = new Headers();
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
  return readJson<DatasetSnapshotImportResult>(
    await fetch('/api/datasets/upload', {
      method: 'POST',
      headers,
      body: formData,
    })
  );
}

export async function archiveDataset(datasetId: string, accessToken?: string | null) {
  return readJson<{ ok: true }>(
    await fetch('/api/datasets/archive', {
      method: 'POST',
      headers: authHeaders(accessToken),
      body: JSON.stringify({ datasetId }),
    })
  );
}
