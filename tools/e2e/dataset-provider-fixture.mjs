const govData = {
  id: 'polity-e2e-transit-counts',
  name: 'polity-e2e-transit-counts',
  title: 'Polity Transit Counts',
  organization: { title: 'Transit Authority' },
  resources: [
    {
      id: 'polity-e2e-transit-csv',
      name: 'Station counts',
      format: 'CSV',
      url: 'https://opendata.example/polity-e2e-transit-counts.csv',
    },
  ],
};

const eurostatBase = 'https://ec.europa.eu/eurostat/api/dissemination';
const eurostatCode = 'POLITY_E2E_RIDERS';
const catalogueEntry = `Polity Rail Riders\t${eurostatCode}\tdataset\t2025-01-01\t2025-01-01\t2023\t2024\t4`;
const structure =
  '<Structure><Structures><Codelists><Codelist id="CL_GEO"><Name>Country</Name>' +
  '<Code id="DE"><Name>Germany</Name></Code><Code id="FR"><Name>France</Name></Code>' +
  '</Codelist></Codelists><DataStructures><DataStructure><DataStructureComponents><DimensionList>' +
  '<Dimension id="geo" position="1"><LocalRepresentation><Enumeration><Ref id="CL_GEO"/>' +
  '</Enumeration></LocalRepresentation></Dimension><TimeDimension id="TIME_PERIOD" position="2"/>' +
  '</DimensionList></DataStructureComponents></DataStructure></DataStructures></Structures></Structure>';
const constraints =
  '<Structure><Structures><Constraints><ContentConstraint><CubeRegion>' +
  '<KeyValue id="geo"><Value>DE</Value><Value>FR</Value></KeyValue>' +
  '<KeyValue id="TIME_PERIOD"><Value>2023</Value><Value>2024</Value></KeyValue>' +
  '</CubeRegion></ContentConstraint></Constraints></Structures></Structure>';
const railRows = [
  ['DE', '2023', 182],
  ['DE', '2024', 193],
  ['FR', '2023', 241],
  ['FR', '2024', 267],
];

const fetchUpstream = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  const target = url.origin + url.pathname;
  if (
    target === 'https://www.govdata.de/ckan/api/3/action/package_search' &&
    /\btransit\b/i.test(url.searchParams.get('q') ?? '')
  ) {
    return Response.json({ success: true, result: { results: [govData] } });
  }
  if (
    target === 'https://www.govdata.de/ckan/api/3/action/package_show' &&
    url.searchParams.get('id') === govData.id
  ) {
    return Response.json({ success: true, result: govData });
  }
  if (target === govData.resources[0].url) {
    return new Response('Station,Boardings\nNorth,54\nSouth,36\n', {
      headers: { 'content-type': 'text/csv; charset=utf-8' },
    });
  }
  if (target === eurostatBase + '/catalogue/toc/txt') {
    const catalogue = await fetchUpstream(input, init);
    if (!catalogue.ok) return catalogue;
    return new Response(`${(await catalogue.text()).trimEnd()}\n${catalogueEntry}`, {
      headers: { 'content-type': 'text/tab-separated-values' },
    });
  }
  if (target === eurostatBase + '/sdmx/2.1/dataflow/ESTAT/' + eurostatCode + '/latest')
    return new Response(structure);
  if (target === eurostatBase + '/sdmx/2.1/contentconstraint/ESTAT/' + eurostatCode + '/latest')
    return new Response(constraints);
  if (target === eurostatBase + '/sdmx/3.0/data/dataflow/ESTAT/' + eurostatCode + '/1.0') {
    const geographies = url.searchParams.get('c[geo]')?.split(',') ?? ['DE', 'FR'];
    const years = url.searchParams.get('c[TIME_PERIOD]')?.split(',') ?? ['2023', '2024'];
    const rows = railRows.filter(
      ([area, year]) => geographies.includes(area) && years.includes(year)
    );
    return new Response('geo,TIME_PERIOD,OBS_VALUE\n' + rows.map(row => row.join(',')).join('\n'), {
      headers: { 'content-type': 'text/csv; charset=utf-8' },
    });
  }
  return fetchUpstream(input, init);
};
