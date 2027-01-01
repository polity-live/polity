// Loaded only by the local E2E server. The app still handles search, parsing and storage.
const upstreamFetch = globalThis.fetch;
const govDataId = 'polity-e2e-cycle-counts';
const govDataCsvUrl = 'https://datasets.polity.test/cycle-counts.csv';
const govDataPackage = {
  id: govDataId,
  name: govDataId,
  title: 'E2E cycle counts',
  notes: 'Daily counts from a synthetic cycle counter.',
  resources: [{ id: 'counts-csv', name: 'Daily counts', format: 'CSV', url: govDataCsvUrl }],
};
const govDataCsv = ['Year,Count', ...Array.from({ length: 5_001 }, (_, i) => `2024,${i + 1}`)].join(
  '\n'
);

const eurostatCode = 'POLITY_E2E_POPULATION';
const eurostatBase = 'https://ec.europa.eu/eurostat/api/dissemination';
const eurostatTitle = 'E2E population by area';
const eurostatCatalogue = [
  'title\tcode\ttype\tlast update of data\tlast table structure change\tdata start\tdata end\tvalues',
  `${eurostatTitle}\t${eurostatCode}\tdataset\t2026-01-01\t2026-01-01\t2023\t2024\t4`,
].join('\n');
const eurostatStructure = `<Structure><Structures>
  <Codelists>
    <Codelist id="CL_GEO"><Name xml:lang="en">Geography</Name>
      <Code id="DE_TOT"><Name xml:lang="en">Germany total</Name></Code>
      <Code id="DE"><Name xml:lang="en">Germany</Name></Code>
    </Codelist>
  </Codelists>
  <DataStructures><DataStructure><DataStructureComponents><DimensionList>
    <Dimension id="geo" position="1"><LocalRepresentation><Enumeration>
      <Ref id="CL_GEO" />
    </Enumeration></LocalRepresentation></Dimension>
    <TimeDimension id="TIME_PERIOD" position="2" />
  </DimensionList></DataStructureComponents></DataStructure></DataStructures>
</Structures></Structure>`;
const eurostatConstraint = `<Structure><Structures><Constraints><ContentConstraint><CubeRegion>
  <KeyValue id="geo"><Value>DE_TOT</Value><Value>DE</Value></KeyValue>
  <KeyValue id="TIME_PERIOD"><Value>2023</Value><Value>2024</Value></KeyValue>
</CubeRegion></ContentConstraint></Constraints></Structures></Structure>`;
const eurostatObservations = [
  ['DE_TOT', '2023', '5000'],
  ['DE_TOT', '2024', '5500'],
  ['DE', '2023', '1200'],
  ['DE', '2024', '1350'],
];

function respond(text, contentType) {
  return new Response(text, { headers: { 'content-type': contentType } });
}

function eurostatResponse(path, searchParams) {
  if (path === '/catalogue/toc/txt') return respond(eurostatCatalogue, 'text/tab-separated-values');
  if (path === `/sdmx/2.1/contentconstraint/ESTAT/${eurostatCode}/latest`)
    return respond(eurostatConstraint, 'application/xml');
  if (path === `/sdmx/2.1/dataflow/ESTAT/${eurostatCode}/latest`) {
    if (
      searchParams.get('references') !== 'descendants' ||
      searchParams.get('detail') !== 'referencepartial'
    ) {
      return new Response('Requested structure exceeds the test provider budget', { status: 413 });
    }
    return respond(eurostatStructure, 'application/xml');
  }
  if (path !== `/sdmx/3.0/data/dataflow/ESTAT/${eurostatCode}/1.0`) return;
  const areas = searchParams.get('c[geo]')?.split(',');
  const years = searchParams.get('c[TIME_PERIOD]')?.split(',');
  const records = eurostatObservations
    .filter(([area, year]) => (!areas || areas.includes(area)) && (!years || years.includes(year)))
    .map(row => row.join(','));
  return respond(['geo,TIME_PERIOD,OBS_VALUE', ...records].join('\n'), 'text/csv');
}

globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.href === govDataCsvUrl) return respond(govDataCsv, 'text/csv; charset=utf-8');
  if (url.origin === 'https://www.govdata.de') {
    const query = url.searchParams.get('q')?.replace(/[+"]/g, '').toLowerCase();
    if (
      url.pathname === '/ckan/api/3/action/package_search' &&
      query === govDataPackage.title.toLowerCase()
    ) {
      return Response.json({ success: true, result: { results: [govDataPackage] } });
    }
    if (
      url.pathname === '/ckan/api/3/action/package_show' &&
      url.searchParams.get('id') === govDataId
    ) {
      return Response.json({ success: true, result: govDataPackage });
    }
  }
  const fullPath = url.origin + url.pathname;
  if (fullPath.startsWith(`${eurostatBase}/`)) {
    const response = eurostatResponse(fullPath.slice(eurostatBase.length), url.searchParams);
    if (response) return response;
  }
  return upstreamFetch(input, init);
};
