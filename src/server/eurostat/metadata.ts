import { parse } from 'csv-parse/sync';
import { XMLParser } from 'fast-xml-parser';
import {
  MAX_EUROSTAT_DATASET_BYTES,
  type EurostatDatasetDetails,
  type EurostatDimension,
} from '@/features/charts/types';
import { DETAILS_CACHE_MS, EUROSTAT_BASE_URL } from './constants';
import { findEurostatCatalogueEntry } from './catalogue';
import { createStableHash } from './hash';
import { readEurostatCsvResponse } from './response';

interface DetailsCacheEntry {
  expiresAt: number;
  details: EurostatDatasetDetails;
}

const cache = new Map<string, DetailsCacheEntry>();
const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  removeNSPrefix: true,
});

function asArray<T>(value: T | T[] | undefined | null): T[] {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
}

function localizedName(value: unknown, language: string) {
  const names = asArray<any>(value);
  const preferred =
    names.find(name => name?.['@_lang'] === language) ??
    names.find(name => name?.['@_lang'] === 'en') ??
    names[0];
  if (typeof preferred === 'string') return preferred;
  return String(preferred?.['#text'] ?? '').trim() || null;
}

function getCodelists(structure: Record<string, any>, language: string) {
  const codelists = asArray<Record<string, any>>(
    structure?.Structure?.Structures?.Codelists?.Codelist
  );

  return new Map(
    codelists.map(codelist => {
      const values = new Map(
        asArray<Record<string, any>>(codelist.Code).map(code => [
          String(code['@_id']),
          localizedName(code.Name, language),
        ])
      );
      return [
        String(codelist['@_id']),
        {
          label: localizedName(codelist.Name, language),
          values,
        },
      ];
    })
  );
}

function getDimensionDefinitions(structure: Record<string, any>) {
  const dimensionList =
    structure?.Structure?.Structures?.DataStructures?.DataStructure?.DataStructureComponents
      ?.DimensionList;
  const dimensions = [
    ...asArray<Record<string, any>>(dimensionList?.Dimension),
    ...asArray<Record<string, any>>(dimensionList?.TimeDimension),
  ];

  return new Map(
    dimensions.map(dimension => [
      String(dimension['@_id']),
      {
        position: Number(dimension['@_position'] ?? 0),
        codelistId: dimension?.LocalRepresentation?.Enumeration?.Ref?.['@_id'] ?? null,
        codelistVersion: dimension?.LocalRepresentation?.Enumeration?.Ref?.['@_version'] ?? null,
      },
    ])
  );
}

function timeRangeValues(time: Record<string, any>) {
  const parsePeriod = (value: unknown) => {
    const period = String((value as any)?.['#text'] ?? value ?? '');
    const match = period.match(/^((?:18|19|20|21)\d{2})(?:-(\d{2})|-Q([1-4]))?$/);
    if (match) {
      const year = Number(match[1]);
      if (match[2] && (Number(match[2]) < 1 || Number(match[2]) > 12)) return null;
      const frequency = match[3] ? 4 : match[2] ? 12 : 1;
      return { frequency, index: year * frequency + Number(match[3] ?? match[2] ?? 1) - 1 };
    }
    if (/^(?:18|19|20|21)\d{2}-\d{2}-\d{2}$/.test(period) && Number.isFinite(Date.parse(period)))
      return { frequency: 0, index: Date.parse(period) / 86400000 };
    return null;
  };
  const start = parsePeriod(time.StartPeriod);
  const end = parsePeriod(time.EndPeriod);
  if (!start || !end || start.frequency !== end.frequency || end.index < start.index) return [];
  const first =
    start.index + (String(time.StartPeriod?.['@_isInclusive'] ?? 'true') === 'false' ? 1 : 0);
  const last =
    end.index - (String(time.EndPeriod?.['@_isInclusive'] ?? 'true') === 'false' ? 1 : 0);
  return Array.from({ length: Math.max(0, last - first + 1) }, (_, offset) => {
    const index = first + offset;
    if (start.frequency === 0) return new Date(index * 86400000).toISOString().slice(0, 10);
    const year = Math.floor(index / start.frequency);
    if (start.frequency === 1) return String(year);
    return start.frequency === 4
      ? `${year}-Q${(index % 4) + 1}`
      : `${year}-${String((index % 12) + 1).padStart(2, '0')}`;
  });
}

export function getEurostatConstraintRegions(constraint: Record<string, any>) {
  return asArray<Record<string, any>>(
    constraint?.Structure?.Structures?.Constraints?.ContentConstraint
  )
    .flatMap(item => asArray<Record<string, any>>(item.CubeRegion))
    .map(region => {
      const values = Object.fromEntries(
        asArray<Record<string, any>>(region.KeyValue).map(key => [
          String(key['@_id'] ?? ''),
          asArray<any>(key.Value).map(value => String(value?.['#text'] ?? value)),
        ])
      );
      for (const time of asArray<Record<string, any>>(region.TimeRange)) {
        values.TIME_PERIOD = [
          ...new Set([...(values.TIME_PERIOD ?? []), ...timeRangeValues(time)]),
        ];
      }
      return { included: String(region['@_include'] ?? 'true') !== 'false', values };
    });
}

function getConstraintDimensions(
  constraint: Record<string, any>,
  definitions: ReturnType<typeof getDimensionDefinitions>,
  codelists: ReturnType<typeof getCodelists>
): EurostatDimension[] {
  const regions = getEurostatConstraintRegions(constraint).filter(item => item.included);
  const byId = new Map<string, Set<string>>();
  for (const region of regions) {
    for (const [id, periods] of Object.entries(region.values)) {
      if (!id) continue;
      const values = byId.get(id) ?? new Set<string>();
      for (const value of periods) values.add(value);
      byId.set(id, values);
    }
  }
  const keyValues = [...byId].map(([id, values]) => ({ '@_id': id, Value: [...values] }));

  return keyValues
    .map((keyValue, index) => {
      const id = keyValue['@_id'];
      const definition = definitions.get(id);
      const codelist = definition?.codelistId ? codelists.get(definition.codelistId) : undefined;
      return {
        id,
        label: codelist?.label ?? id.replaceAll('_', ' '),
        position: definition?.position ?? index + 1,
        codelistId: definition?.codelistId ?? null,
        codelistVersion: definition?.codelistVersion ?? null,
        values: asArray<string | number>(keyValue.Value).map(value => ({
          id: String(value),
          label: codelist?.values.get(String(value)) ?? undefined,
        })),
      };
    })
    .filter(dimension => dimension.id && dimension.values.length > 0)
    .sort((left, right) => left.position - right.position);
}

function buildDataUrl(code: string, filters: Record<string, readonly string[]>) {
  const url = new URL(
    `${EUROSTAT_BASE_URL}/sdmx/3.0/data/dataflow/ESTAT/${encodeURIComponent(code)}/1.0`
  );
  for (const [dimension, values] of Object.entries(filters)) {
    url.searchParams.set(`c[${dimension}]`, values.join(','));
  }
  url.searchParams.set('attributes', 'all');
  url.searchParams.set('measures', 'all');
  return url;
}

async function sampleDataset(code: string, dimensions: readonly EurostatDimension[]) {
  const filters = Object.fromEntries(
    dimensions.map(dimension => [
      dimension.id,
      [
        (
          (dimension.id === 'TIME_PERIOD'
            ? dimension.values.at(-1)
            : dimension.values[0]) as EurostatDimension['values'][number]
        ).id,
      ],
    ])
  );
  const response = await fetch(buildDataUrl(code, filters), {
    headers: {
      Accept: 'application/vnd.sdmx.data+csv;version=2.0.0;labels=id',
    },
  });
  if (!response.ok) {
    return { attributes: [] as string[], sampleRowBytes: 256 };
  }

  const text = await readEurostatCsvResponse(response);
  const records = parse(text, {
    columns: true,
    skip_empty_lines: true,
    to_line: 2,
  }) as Record<string, string>[];
  const row = records[0];
  if (!row) {
    return { attributes: [] as string[], sampleRowBytes: 256 };
  }

  const dimensionIds = new Set(dimensions.map(dimension => dimension.id));
  const ignored = new Set(['STRUCTURE', 'STRUCTURE_ID', 'DATAFLOW', 'LAST UPDATE', 'OBS_VALUE']);
  const attributes = Object.keys(row).filter(key => !dimensionIds.has(key) && !ignored.has(key));
  return {
    attributes,
    sampleRowBytes: Math.max(64, new TextEncoder().encode(JSON.stringify(row)).byteLength),
  };
}

export function estimateEurostatDatasetBytes(valueCount: number, sampleRowBytes: number) {
  return Math.ceil(valueCount * (sampleRowBytes + 128) * 1.2);
}

export async function getEurostatDatasetMetadata(
  code: string,
  language = 'en',
  signal?: AbortSignal,
  entry?: import('@/features/charts/types').EurostatCatalogueEntry
) {
  const normalizedCode = code.trim().toUpperCase();
  const catalogueEntry =
    entry ?? (await findEurostatCatalogueEntry(normalizedCode, language, signal));
  const [structureResponse, constraintResponse] = await Promise.all([
    fetch(
      `${EUROSTAT_BASE_URL}/sdmx/2.1/dataflow/ESTAT/${encodeURIComponent(normalizedCode)}/latest?references=descendants&detail=referencepartial`,
      { signal }
    ),
    fetch(
      `${EUROSTAT_BASE_URL}/sdmx/2.1/contentconstraint/ESTAT/${encodeURIComponent(normalizedCode)}/latest`,
      { signal }
    ),
  ]);
  if (!structureResponse.ok || !constraintResponse.ok) {
    throw new Error(`Eurostat metadata for ${normalizedCode} is unavailable`);
  }

  const [structure, constraint] = await Promise.all([
    structureResponse.text().then(text => parser.parse(text)),
    constraintResponse.text().then(text => parser.parse(text)),
  ]);
  const dimensions = getConstraintDimensions(
    constraint,
    getDimensionDefinitions(structure),
    getCodelists(structure, language)
  );
  const sample = { attributes: [] as string[], sampleRowBytes: 256 };
  const estimatedBytes = estimateEurostatDatasetBytes(
    catalogueEntry.valueCount,
    sample.sampleRowBytes
  );
  const snapshotKey = createStableHash({
    code: normalizedCode,
    lastUpdate: catalogueEntry.lastUpdate,
    structureLastChange: catalogueEntry.structureLastChange,
  });

  const details: EurostatDatasetDetails = {
    ...catalogueEntry,
    code: normalizedCode,
    language,
    snapshotKey,
    dimensions,
    attributes: sample.attributes,
    sampleRowBytes: sample.sampleRowBytes,
    estimatedBytes,
    importAllowed: estimatedBytes < MAX_EUROSTAT_DATASET_BYTES,
    coverageRegions: getEurostatConstraintRegions(constraint),
  };
  return details;
}

/** Legacy importer keeps its sampling interface; shared dataset search uses metadata only. */
export async function getEurostatDatasetDetails(code: string, language = 'en') {
  const cacheKey = `${code.trim().toUpperCase()}:${language}`;
  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.details;
  const details = await getEurostatDatasetMetadata(code, language);
  const sample = await sampleDataset(details.code, details.dimensions);
  details.attributes = sample.attributes;
  details.sampleRowBytes = sample.sampleRowBytes;
  details.estimatedBytes = estimateEurostatDatasetBytes(details.valueCount, sample.sampleRowBytes);
  details.importAllowed = details.estimatedBytes < MAX_EUROSTAT_DATASET_BYTES;
  cache.set(cacheKey, { details, expiresAt: Date.now() + DETAILS_CACHE_MS });
  return details;
}

export function createEurostatDataUrl(code: string, filters: Record<string, readonly string[]>) {
  return buildDataUrl(code, filters);
}
