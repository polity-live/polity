/* @vitest-environment jsdom */

import { cleanup, fireEvent, render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';

import type { DataViewDialogModel } from '../../hooks/useDataViewDialogModel';
import { DataViewDialogView } from '../DataViewDialogView';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock('@/features/shared/hooks/use-translation', () => ({
  translate: (key: string) => key,
}));

vi.mock('@/features/shared/ui/form/DescriptionEditor', () => ({
  DescriptionEditor: ({
    id,
    label,
    onChange,
  }: {
    id: string;
    label: string;
    onChange: (value: string) => void;
  }) => (
    <input
      id={id}
      aria-label={label}
      onChange={event => {
        onChange(JSON.stringify([{ type: 'p', children: [{ text: event.currentTarget.value }] }]));
      }}
    />
  ),
}));

vi.mock('@/features/shared/ui/dialog', () => ({
  ScrollableDialogContent: ({
    children,
    onEscapeKeyDown,
    onInteractOutside,
    onPointerDownOutside,
  }: {
    children: ReactNode;
    onEscapeKeyDown?: (event: { preventDefault: () => void }) => void;
    onInteractOutside?: (event: { preventDefault: () => void }) => void;
    onPointerDownOutside?: (event: { preventDefault: () => void }) => void;
  }) => (
    <div>
      {children}
      <button
        data-testid="dialog-escape"
        onClick={() => onEscapeKeyDown?.({ preventDefault: vi.fn() })}
      />
      <button
        data-testid="dialog-pointer-outside"
        onClick={() => onPointerDownOutside?.({ preventDefault: vi.fn() })}
      />
      <button
        data-testid="dialog-interact-outside"
        onClick={() => onInteractOutside?.({ preventDefault: vi.fn() })}
      />
    </div>
  ),
}));

vi.mock('@/features/shared/ui/form', () => ({
  FormControlLabel: ({ children, htmlFor }: { children: ReactNode; htmlFor?: string }) => (
    <label htmlFor={htmlFor}>{children}</label>
  ),
  InlineCheckbox: ({
    checked,
    disabled,
    onCheckedChange,
    ...props
  }: {
    checked?: boolean;
    disabled?: boolean;
    id?: string;
    onCheckedChange: (checked: boolean) => void;
    'data-action-id'?: string;
  }) => (
    <input
      type="checkbox"
      checked={checked}
      aria-disabled={disabled}
      onChange={event => onCheckedChange(event.target.checked)}
      {...props}
    />
  ),
  SelectField: ({
    label,
    onValueChange,
    options,
    value,
    ...props
  }: {
    label?: ReactNode;
    onValueChange: (value: string) => void;
    options: { label: ReactNode; value: string }[];
    value?: string;
    'data-action-id'?: string;
  }) => (
    <select
      aria-label={typeof label === 'string' ? label : undefined}
      value={value}
      onChange={event => onValueChange(event.target.value)}
      {...props}
    >
      {options.map(option => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  ),
  TextField: ({
    id,
    label,
    onValueChange,
    value,
  }: {
    id: string;
    label: ReactNode;
    onValueChange?: (value: string) => void;
    value: string;
  }) => (
    <label htmlFor={id}>
      {label}
      <input id={id} value={value} onChange={event => onValueChange?.(event.target.value)} />
    </label>
  ),
}));

vi.mock('@/features/shared/ui/ui/dialog', () => ({
  Dialog: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DialogDescription: ({ children }: { children: ReactNode }) => <p>{children}</p>,
  DialogFooter: ({ children }: { children: ReactNode }) => <footer>{children}</footer>,
  DialogHeader: ({ children }: { children: ReactNode }) => <header>{children}</header>,
  DialogTitle: ({ children }: { children: ReactNode }) => <h2>{children}</h2>,
}));

vi.mock('@/features/shared/ui/ui/popover', () => ({
  Popover: ({
    children,
    onOpenChange,
  }: {
    children: ReactNode;
    onOpenChange?: (open: boolean) => void;
  }) => (
    <div>
      {children}
      <button data-testid="open-popover" type="button" onClick={() => onOpenChange?.(true)} />
    </div>
  ),
  PopoverContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  PopoverTrigger: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

vi.mock('@/features/shared/ui/ui/collapsible', () => ({
  Collapsible: ({
    children,
    onOpenChange,
  }: {
    children: ReactNode;
    onOpenChange?: (open: boolean) => void;
  }) => (
    <div>
      {children}
      <button data-testid="expand-other" onClick={() => onOpenChange?.(true)} />
    </div>
  ),
  CollapsibleContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  CollapsibleTrigger: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

vi.mock('@/features/shared/ui/ui/sheet', () => ({
  Sheet: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  SheetContent: ({
    children,
    onEscapeKeyDown,
    onInteractOutside,
    onPointerDownOutside,
  }: {
    children: ReactNode;
    onEscapeKeyDown?: (event: { preventDefault: () => void }) => void;
    onInteractOutside?: (event: { preventDefault: () => void }) => void;
    onPointerDownOutside?: (event: { preventDefault: () => void }) => void;
  }) => (
    <div>
      {children}
      <button
        data-testid="sheet-escape"
        onClick={() => onEscapeKeyDown?.({ preventDefault: vi.fn() })}
      />
      <button
        data-testid="sheet-pointer-outside"
        onClick={() => onPointerDownOutside?.({ preventDefault: vi.fn() })}
      />
      <button
        data-testid="sheet-interact-outside"
        onClick={() => onInteractOutside?.({ preventDefault: vi.fn() })}
      />
    </div>
  ),
  SheetDescription: ({ children }: { children: ReactNode }) => <p>{children}</p>,
  SheetFooter: ({ children }: { children: ReactNode }) => <footer>{children}</footer>,
  SheetHeader: ({ children }: { children: ReactNode }) => <header>{children}</header>,
  SheetTitle: ({ children }: { children: ReactNode }) => <h2>{children}</h2>,
}));

vi.mock('@/features/shared/ui/ui/tabs', async () => {
  const { createContext, useContext } = await import('react');
  const TabsContext = createContext<(value: string) => void>(() => undefined);
  return {
    Tabs: ({
      children,
      onValueChange,
    }: {
      children: ReactNode;
      onValueChange: (value: string) => void;
    }) => <TabsContext.Provider value={onValueChange}>{children}</TabsContext.Provider>,
    TabsList: ({ children }: { children: ReactNode }) => <div>{children}</div>,
    TabsTrigger: ({
      children,
      onClick,
      value,
      ...props
    }: {
      children: ReactNode;
      disabled?: boolean;
      onClick?: () => void;
      value: string;
      'data-action-id'?: string;
    }) => {
      const onValueChange = useContext(TabsContext);
      return (
        <button
          type="button"
          role="tab"
          onClick={() => {
            onClick?.();
            onValueChange(value);
          }}
          {...props}
        >
          {children}
        </button>
      );
    },
  };
});

it('displays the dataset title once per panel and keeps distinct descriptions', () => {
  const dataset = {
    id: 'eurostat:demo_pjan',
    provider: 'EUROSTAT',
    title: 'Population on 1 January',
    description: 'Population on 1 January',
  };
  const finder = model({ searchResults: [dataset], selectedResult: dataset });
  const view = render(<DataViewDialogView model={finder} />);
  expect(view.getAllByText(dataset.title, { exact: true })).toHaveLength(2);

  const described = { ...dataset, description: 'Population estimates by age and sex.' };
  view.rerender(
    <DataViewDialogView model={model({ searchResults: [described], selectedResult: described })} />
  );
  expect(view.getAllByText(described.description, { exact: true })).toHaveLength(2);
});

it('activates search recovery and time-range removal from focused native buttons', async () => {
  const user = userEvent.setup();
  const finder = model({
    searchQuery: 'population 2025 Germany',
    searchResults: [],
    selectedResult: null,
    providers: ['EUROSTAT'],
    error: 'unauthorized',
    providerErrors: [{ provider: 'GOVDATA', message: 'offline' }],
  });
  const view = render(<DataViewDialogView model={finder} />);
  const activate = async (button: HTMLElement) => {
    button.focus();
    expect(document.activeElement).toBe(button);
    await user.keyboard('{Enter}');
  };
  for (const id of [
    'charts.data-view.search.retry',
    'charts.data-view.search.relax-period',
    'charts.data-view.search.relax-area',
    'charts.data-view.search.expand-sources',
  ]) {
    await activate(view.container.querySelector(`[data-action-id="${id}"]`)!);
  }
  await activate(view.getAllByRole('button', { name: 'plateJs.dataView.retrySearch' }).at(-1)!);
  expect(finder.retrySearch).toHaveBeenCalledTimes(2);
  expect(finder.setProviders).toHaveBeenCalledWith([
    'EUROSTAT',
    'GENESIS_DESTATIS',
    'GOVDATA',
    'UPLOAD',
  ]);
  const updates = vi
    .mocked(finder.setSearchFilters)
    .mock.calls.map(([update]: any[]) =>
      update({ area: 'Germany', period: { start: 2025, end: 2025 } })
    );
  expect(updates).toContainEqual({ area: 'Germany', period: null });
  expect(updates).toContainEqual({ area: null, period: { start: 2025, end: 2025 } });
  const builder = model({
    stage: 'build',
    query: { ...model().query, timeRange: { startYear: 2024, endYear: 2025 } },
  });
  view.rerender(<DataViewDialogView model={builder} />);
  await activate(view.getByRole('button', { name: 'plateJs.dataView.removeSearchPeriod' }));
  expect(builder.setQuery.mock.calls[0][0](builder.query).timeRange).toBeNull();
});

it('cancels import preparation by keyboard and renders import busy, invalid, error and unauthorized states', async () => {
  const user = userEvent.setup();
  const base = {
    stage: 'prepare',
    preparation: { title: 'Population', dimensions: [], estimatedBytes: 100, importAllowed: true },
    importFilters: {},
    restrictImport: false,
    cancelPreparation: vi.fn(),
  };
  const prepared = model(base);
  const view = render(<DataViewDialogView model={prepared} />);
  const back = view.getByRole('button', { name: 'plateJs.dataView.backToResults' });
  back.focus();
  expect(document.activeElement).toBe(back);
  await user.keyboard('{Enter}');
  expect(prepared.cancelPreparation).toHaveBeenCalledOnce();
  const confirm = view.getByRole('button', { name: 'plateJs.dataView.importSelection' });
  confirm.focus();
  await user.keyboard('{Enter}');
  expect(prepared.useSelectedDataset).toHaveBeenCalledOnce();
  for (const error of ['Dataset failed', 'unauthorized']) {
    view.rerender(<DataViewDialogView model={model({ ...base, error })} />);
    expect(view.getByText(error)).toBeTruthy();
    expect(
      (view.getByRole('button', { name: 'plateJs.dataView.importSelection' }) as HTMLButtonElement)
        .disabled
    ).toBe(false);
  }
  view.rerender(
    <DataViewDialogView
      model={model({ ...base, importFilters: { period: { start: 2026, end: 2025 } } })}
    />
  );
  expect(
    (view.getByRole('button', { name: 'plateJs.dataView.importSelection' }) as HTMLButtonElement)
      .disabled
  ).toBe(true);
  view.rerender(<DataViewDialogView model={model({ ...base, preparing: true })} />);
  expect(view.getByRole('status').getAttribute('aria-busy')).toBe('true');
});
it('edits scoped area, year boundaries and classifying selectors without discarding other filters', () => {
  let filters: Record<string, any> = {};
  let deferUpdate = false;
  let deferred: ((current: Record<string, any>) => Record<string, any>) | undefined;
  const setImportFilters = vi.fn(update => {
    if (deferUpdate) deferred = update;
    else filters = update(filters);
  });
  const setRestrictImport = vi.fn();
  const preparation = {
    title: 'Population',
    dimensions: [
      { id: 'geo', label: 'Country', values: [{ id: 'DE', label: 'Germany' }, { id: 'FR' }] },
      { id: 'time', label: 'Time', values: [{ id: '2025' }] },
      { id: 'unit', label: 'Unit', values: [{ id: 'NR', label: 'Number' }, { id: 'PC' }] },
      { id: 'single', label: 'Only', values: [{ id: 'ONE' }] },
    ],
    geoDimension: 'geo',
    timeDimension: 'time',
    estimatedBytes: null,
    importAllowed: true,
  };
  const view = render(
    <DataViewDialogView
      model={model({
        stage: 'prepare',
        preparation,
        restrictImport: true,
        importFilters: filters,
        setImportFilters,
        setRestrictImport,
      })}
    />
  );
  const input = (id: string, value: string) => {
    deferUpdate = true;
    fireEvent.change(view.container.querySelector(`#${id}`)!, { target: { value } });
    // React may restore a controlled input before evaluating its queued updater.
    expect(deferred).toBeTypeOf('function');
    filters = deferred?.(filters) ?? filters;
    deferred = undefined;
    deferUpdate = false;
    view.rerender(
      <DataViewDialogView
        model={model({
          stage: 'prepare',
          preparation,
          restrictImport: true,
          importFilters: filters,
          setImportFilters,
          setRestrictImport,
        })}
      />
    );
  };
  input('import-area', 'Germany');
  expect(filters.area).toBe('Germany');
  input('import-area', '');
  expect(filters.area).toBeNull();
  input('import-start', '2024');
  expect(filters.period).toEqual({ start: 2024, end: 2024 });
  input('import-end', '2025');
  expect(filters.period).toEqual({ start: 2024, end: 2025 });
  input('import-start', '2023');
  expect(filters.period).toEqual({ start: 2023, end: 2025 });
  input('import-end', '');
  expect(filters.period).toBeNull();
  input('import-end', '2025');
  expect(filters.period).toEqual({ start: 2025, end: 2025 });
  input('import-start', '');
  expect(filters.period).toBeNull();
  fireEvent.change(view.getByRole('combobox', { name: 'Unit' }), { target: { value: 'NR' } });
  filters.dimensions.other = 'KEEP';
  fireEvent.change(view.getByRole('combobox', { name: 'Unit' }), { target: { value: '__all__' } });
  expect(filters.dimensions).toEqual({ other: 'KEEP' });
  filters.dimensions = undefined;
  fireEvent.change(view.getByRole('combobox', { name: 'Unit' }), { target: { value: '__all__' } });
  expect(filters.dimensions).toEqual({});
  fireEvent.change(view.getByRole('combobox', { name: 'plateJs.dataView.prepareTitle' }), {
    target: { value: 'full' },
  });
  expect(setRestrictImport).toHaveBeenCalledWith(false);
  fireEvent.change(view.getByRole('combobox', { name: 'plateJs.dataView.prepareTitle' }), {
    target: { value: 'scope' },
  });
  expect(setRestrictImport).toHaveBeenCalledWith(true);
  view.rerender(
    <DataViewDialogView
      model={model({
        stage: 'prepare',
        preparation,
        restrictImport: true,
        importFilters: {
          area: 'DE',
          period: { start: 2025, end: 2025 },
          dimensions: { unit: 'PC' },
        },
        setImportFilters,
      })}
    />
  );
  expect((view.getByRole('combobox', { name: 'Unit' }) as HTMLSelectElement).value).toBe('PC');
});
it('handles missing preparations, invalid year limits and providers that require scoped imports', () => {
  const view = render(
    <DataViewDialogView model={model({ stage: 'prepare', preparation: null })} />
  );
  expect(view.queryByText('plateJs.dataView.prepareHint')).toBeNull();
  const preparation = {
    title: 'Unknown-size data',
    dimensions: [],
    estimatedBytes: 0,
    importAllowed: false,
  };
  for (const period of [
    { start: 1700, end: 2025 },
    { start: 2025, end: 2200 },
  ]) {
    view.rerender(
      <DataViewDialogView
        model={model({
          stage: 'prepare',
          preparation,
          restrictImport: true,
          importFilters: { period },
        })}
      />
    );
    expect(
      (view.getByRole('button', { name: 'plateJs.dataView.importSelection' }) as HTMLButtonElement)
        .disabled
    ).toBe(true);
    expect(view.queryByRole('option', { name: 'plateJs.dataView.fullImport' })).toBeNull();
  }
});
it('requires provider dimensions in the builder and preserves existing query filters on selection', () => {
  const builder = model({
    stage: 'build',
    requiredSelections: [
      { id: 'unit', label: 'Unit', values: [{ id: 'NR', label: 'Number' }, { id: 'PC' }] },
    ],
  });
  const view = render(<DataViewDialogView model={builder} />);
  fireEvent.change(view.getByRole('combobox', { name: 'Unit' }), { target: { value: 'NR' } });
  expect(builder.setQuery.mock.calls.at(-1)![0](builder.query).filters).toEqual({
    Year: '2025',
    unit: 'NR',
  });
  view.rerender(
    <DataViewDialogView
      model={model({
        ...builder,
        query: { ...builder.query, filters: { unit: 'PC' } },
        snapshot: { ...builder.snapshot, provenance: { importScope: { unit: ['PC'] } } },
      })}
    />
  );
  expect(view.getByText('plateJs.dataView.scopedSnapshot')).toBeTruthy();
  view.rerender(
    <DataViewDialogView
      model={model({
        ...builder,
        snapshot: { ...builder.snapshot, provenance: { importScope: {} } },
      })}
    />
  );
  expect(view.queryByText('plateJs.dataView.scopedSnapshot')).toBeNull();
});
it('displays precise coverage evidence, unconfirmed periods and the absence of confirmed matches', () => {
  const view = render(<DataViewDialogView model={model()} />);
  const cases = [
    {
      group: 'matching',
      area: { label: 'Germany', source: 'text', status: 'match' },
      period: { start: 2024, end: 2025, source: 'text', status: 'match' },
    },
    {
      group: 'other',
      area: { source: 'unknown', status: 'different' },
      period: { start: 2024, source: 'metadata', status: 'different' },
    },
    {
      group: 'other',
      area: { source: 'metadata', status: 'unknown' },
      period: { end: 2025, source: 'text', status: 'unknown' },
    },
    {
      group: 'matching',
      area: { source: 'unknown', status: 'unknown' },
      period: { source: 'unknown', status: 'unknown' },
    },
  ];
  for (const [index, searchMatch] of cases.entries()) {
    const source = { ...result, searchMatch };
    view.rerender(
      <DataViewDialogView
        model={model({
          searchQuery: 'Population',
          searchResults: [source],
          selectedResult: source,
          searchIntent: {
            topic: 'Population',
            area: index === 0 ? 'Germany' : null,
            period:
              index === 0
                ? { start: 2024, end: 2025 }
                : index === 3
                  ? { start: 2025, end: 2025 }
                  : null,
          },
        })}
      />
    );
    expect(view.getAllByText(/plateJs.dataView.searchArea/).length).toBeGreaterThan(0);
    if (searchMatch.group === 'other') {
      expect(view.getByText('plateJs.dataView.noConfirmedMatches')).toBeTruthy();
      fireEvent.click(view.getByTestId('expand-other'));
    }
    if (index === 2) expect(view.getByText('plateJs.dataView.periodUnconfirmed')).toBeTruthy();
  }
  view.rerender(
    <DataViewDialogView
      model={model({
        searchResults: [{ ...result, searchMatch: cases[0] }],
        selectedResult: null,
        searchIntent: { topic: 'Population', area: null, period: null },
      })}
    />
  );
  expect(view.getByText('plateJs.dataView.matchingSearch')).toBeTruthy();
});
it('shows source selection, pending lookup and missing-topic states while reporting incomplete metadata', () => {
  const view = render(
    <DataViewDialogView model={model({ providers: [], selectedResult: null })} />
  );
  expect(view.getByText('plateJs.dataView.chooseSearchSource')).toBeTruthy();
  view.rerender(<DataViewDialogView model={model({ searching: true, selectedResult: null })} />);
  expect(view.getByText('plateJs.dataView.searchingDatasets')).toBeTruthy();
  view.rerender(
    <DataViewDialogView
      model={model({
        searchQuery: 'Germany 2025',
        searchIntent: { topic: '', area: 'Germany', period: { start: 2025, end: 2025 } },
        searchResults: [],
        selectedResult: null,
        providerErrors: [
          { provider: 'EUROSTAT', message: 'Incomplete', code: 'incomplete_metadata' },
        ],
      })}
    />
  );
  expect(view.getByText('plateJs.dataView.addSearchTopic')).toBeTruthy();
  expect(view.getByText('plateJs.dataView.coverageIncomplete')).toBeTruthy();
});
it('clears an inferred time range when an explicit observation filter replaces it', () => {
  const builder = model({
    stage: 'build',
    filterableProfiles: [{ ...dimensionProfile, role: 'time' }],
    query: { ...model().query, timeRange: { column: 'Year', startYear: 2024, endYear: 2025 } },
  });
  const view = render(<DataViewDialogView model={builder} />);
  fireEvent.change(view.container.querySelector('#filter-Year')!, { target: { value: '2024' } });
  expect(builder.setQuery.mock.calls.at(-1)![0](builder.query)).toMatchObject({
    timeRange: null,
    filters: { Year: '2024' },
  });
});

it('opens scoped import from keyboard and retains busy and failed authorization feedback', async () => {
  const user = userEvent.setup();
  const source = { ...result, provider: 'EUROSTAT', providerDatasetId: 'population' };
  const finder = model({ selectedResult: source, searchResults: [source] });
  const view = render(<DataViewDialogView model={finder} />);
  const scope = view.getByRole('button', { name: 'plateJs.dataView.restrictImport' });
  scope.focus();
  expect(document.activeElement).toBe(scope);
  await user.keyboard('{Enter}');
  expect(finder.useSelectedDataset).toHaveBeenCalledWith(true);
  for (const error of ['Dataset failed', 'unauthorized']) {
    view.rerender(<DataViewDialogView model={model({ selectedResult: source, error })} />);
    expect(view.getByText(error)).toBeTruthy();
    expect(
      (view.getByRole('button', { name: 'plateJs.dataView.restrictImport' }) as HTMLButtonElement)
        .disabled
    ).toBe(false);
  }
  view.rerender(<DataViewDialogView model={model({ selectedResult: source, preparing: true })} />);
  expect(view.getByRole('status').getAttribute('aria-busy')).toBe('true');
  expect(view.queryByRole('button', { name: 'plateJs.dataView.restrictImport' })).toBeNull();
});

vi.mock('@/features/shared/ui/ui/toggle-group', async () => {
  const { createContext, useContext } = await import('react');
  const ToggleContext = createContext<(value: string) => void>(() => undefined);
  return {
    ToggleGroup: ({
      children,
      onValueChange,
    }: {
      children: ReactNode;
      onValueChange: (value: string) => void;
    }) => <ToggleContext.Provider value={onValueChange}>{children}</ToggleContext.Provider>,
    ToggleGroupItem: ({
      children,
      value,
      ...props
    }: {
      children: ReactNode;
      value: string;
      disabled?: boolean;
      'data-action-id'?: string;
      'aria-label'?: string;
    }) => {
      const onValueChange = useContext(ToggleContext);
      return (
        <button type="button" onClick={() => onValueChange(value)} {...props}>
          {children}
        </button>
      );
    },
  };
});

vi.mock('@/features/file-upload/ui/FileDropzone', () => ({
  FileDropzone: ({
    onFilesRejected,
    onFilesSelected,
  }: {
    onFilesRejected: (rejections: { code?: string }[]) => void;
    onFilesSelected: (files: File[]) => void;
  }) => (
    <div data-testid="file-dropzone">
      <button
        data-testid="reject-file"
        type="button"
        onClick={() =>
          onFilesRejected([{ code: 'file-size', file: new File(['a,b'], 'rejected.csv') } as any])
        }
      />
      <button data-testid="select-no-file" type="button" onClick={() => onFilesSelected([])} />
      {['file-size', 'too-many-files', 'file-invalid-type'].map(code => (
        <button
          data-testid={`reject-${code}`}
          key={code}
          type="button"
          onClick={() => onFilesRejected([{ code }])}
        />
      ))}
    </div>
  ),
}));

vi.mock('../ChartRenderer', () => ({
  ChartRenderer: () => <div data-testid="chart-renderer" />,
}));

vi.mock('../DataViewAttribution', () => ({
  DataViewAttribution: () => <div data-testid="attribution" />,
}));

vi.mock('../ManualChartTableEditor', () => ({
  ManualChartTableEditor: () => <div data-testid="manual-table" />,
}));

vi.mock('../DatasetExplorer', () => ({
  DatasetExplorer: ({
    title,
    onApply,
    onBack,
  }: {
    title: string;
    onApply: (selection: any) => void;
    onBack: () => void;
  }) => (
    <div data-testid="dataset-explorer">
      <p data-testid="explorer-title">{title}</p>
      <button onClick={onBack}>Back to builder</button>
      <button
        onClick={() =>
          onApply({ filters: {}, rowFilters: {}, rowConditions: [], columns: ['Year'] })
        }
      >
        Apply table
      </button>
    </div>
  ),
}));

afterEach(cleanup);

const dimensionProfile = {
  distinctCount: 2,
  label: 'Year',
  name: 'Year',
  role: 'dimension' as const,
  type: 'date' as const,
};
const valueProfile = {
  distinctCount: 2,
  label: 'Value',
  name: 'Value',
  role: 'measure' as const,
  type: 'number' as const,
};
const otherValueProfile = {
  distinctCount: 2,
  label: 'Other value',
  name: 'OtherValue',
  role: 'measure' as const,
  type: 'number' as const,
};
const categoryProfile = {
  distinctCount: 2,
  label: 'Category',
  name: 'Category',
  role: 'dimension' as const,
  type: 'string' as const,
};
const result = {
  byteSize: 100,
  description: 'A result',
  id: 'result-1',
  provider: 'GOVDATA' as const,
  publisher: 'Publisher',
  title: 'Employment',
};

type TestDataViewDialogModel = DataViewDialogModel & {
  setPresentation: ReturnType<typeof vi.fn>;
  setProviders: ReturnType<typeof vi.fn>;
  setQuery: ReturnType<typeof vi.fn>;
};

function model(overrides: Record<string, unknown> = {}): TestDataViewDialogModel {
  return {
    activeFilterCount: 1,
    canInsert: true,
    canManageDatasets: true,
    canUploadDatasets: true,
    changeDataset: vi.fn(),
    chartType: 'bar',
    columnProfiles: [dimensionProfile, valueProfile, otherValueProfile],
    dimensionProfiles: [dimensionProfile],
    editingElement: undefined,
    error: null,
    filterableProfiles: [dimensionProfile],
    filterValues: { Year: ['2025'] },
    filterValuesLoading: false,
    loadFilterValues: vi.fn(),
    manualTable: { columns: ['Category', 'Value'], rows: [{ Category: '', Value: '' }] },
    numericProfiles: [valueProfile, otherValueProfile],
    open: true,
    preparing: false,
    presentation: { showGrid: true, showLegend: true, title: '' },
    projection: null,
    projectionError: null,
    projectionLoading: false,
    providerErrors: [],
    providers: ['EUROSTAT', 'GENESIS_DESTATIS', 'GOVDATA', 'UPLOAD'],
    query: {
      aggregation: 'sum',
      dimensionColumn: 'Year',
      filters: { Year: '2025' },
      layout: 'long',
      limit: 10,
      measureColumn: 'Value',
      sort: { column: 'Year', direction: 'asc' },
      valueColumns: ['Value', 'OtherValue'],
    },
    save: vi.fn(),
    searchQuery: '',
    searchFilters: {},
    setSearchFilters: vi.fn(),
    retrySearch: vi.fn(),
    searchResults: [result],
    searching: false,
    selectedResult: result,
    selectedUploadGroupName: 'Group',
    setChartType: vi.fn(),
    setError: vi.fn(),
    setManualTable: vi.fn(),
    setOpen: vi.fn(),
    setPresentation: vi.fn(),
    setProviders: vi.fn(),
    setQuery: vi.fn(),
    setSearchQuery: vi.fn(),
    setSelectedResult: vi.fn(),
    setUploadDescription: vi.fn(),
    setUploadError: vi.fn(),
    setUploadFile: vi.fn(),
    setUploadGroupId: vi.fn(),
    setUploadMode: vi.fn(),
    setUploadOpen: vi.fn(),
    setUploadTitle: vi.fn(),
    setView: vi.fn(),
    snapshot: {
      byteSize: 100,
      columnCount: 3,
      columnProfiles: [dimensionProfile, valueProfile, otherValueProfile],
      columns: ['Year', 'Value', 'OtherValue'],
      datasetId: 'dataset-1',
      provider: 'GOVDATA',
      rowCount: 2,
      rows: [],
      snapshotId: 'snapshot-1',
      snapshotKey: 'snapshot-key',
      snapshotTakenAt: '2026-08-01T00:00:00Z',
      title: 'Employment',
    },
    stage: 'find',
    submitUpload: vi.fn(),
    uploadDescription: '',
    uploadError: null,
    uploadFile: new File(['a,b'], 'data.csv', { type: 'text/csv' }),
    uploadGroupId: 'group-1',
    uploadGroups: [{ id: 'group-1', name: 'Group' }],
    uploadGroupsLoading: false,
    uploading: false,
    uploadMode: 'file',
    uploadOpen: true,
    uploadTitle: 'Data',
    useSelectedDataset: vi.fn(),
    openDatasetExplorer: vi.fn(),
    view: 'chart',
    ...overrides,
  } as unknown as TestDataViewDialogModel;
}

function actionIds(container: HTMLElement) {
  return new Set(
    Array.from(container.querySelectorAll('[data-action-id]')).map(element =>
      element.getAttribute('data-action-id')
    )
  );
}

it('requires explicit metric choices, hides their redundant selectors and removes replaced predicates', () => {
  const options = [
    { id: 'count', label: 'People', unit: 'Number', filters: { value_unit: 'Number' } },
    { id: 'rate', label: 'Rate', unit: 'Percent', filters: { value_unit: 'Percent' } },
  ];
  const dimensions = [
    { id: 'value_unit', label: 'Unit', values: [{ id: 'Number' }] },
    { id: 'Region', label: 'Region', values: [{ id: 'DE', label: 'Germany' }] },
  ];
  const builder = model({
    stage: 'build',
    needsMeasure: true,
    measureOptions: options,
    chooseMeasure: vi.fn(),
    requiredSelections: dimensions,
    query: {
      ...model().query,
      rowConditions: [
        { column: 'Year', operator: 'empty' },
        { column: 'Region', operator: 'empty' },
      ],
    },
  });
  const view = render(<DataViewDialogView model={builder} />);
  expect(view.getByText('plateJs.dataView.chooseMeasureRequired')).toBeTruthy();
  expect(view.queryByLabelText('Unit')).toBeNull();
  fireEvent.change(view.getByLabelText('plateJs.dataView.measureAndUnit'), {
    target: { value: 'rate' },
  });
  expect(builder.chooseMeasure).toHaveBeenCalledWith('rate');
  fireEvent.change(view.container.querySelector('#filter-Year')!, { target: { value: '2024' } });
  const updated = builder.setQuery.mock.lastCall?.[0](builder.query);
  expect(updated.rowConditions).toEqual([{ column: 'Region', operator: 'empty' }]);
  view.rerender(
    <DataViewDialogView
      model={model({
        stage: 'build',
        measureOptions: options,
        selectedMeasure: options[0],
        requiredSelections: dimensions,
      })}
    />
  );
  expect(view.getAllByText('People · Number').length).toBeGreaterThan(0);
});

it('exposes recovery downloads for finder, projection, builder and upload errors', () => {
  const recoverable = { ...result, providerDatasetId: 'package', providerResourceId: 'csv' };
  const view = render(
    <DataViewDialogView
      model={model({
        selectedResult: recoverable,
        sampleDownloadAvailable: true,
        dataPreviewError: 'Sample failed',
      })}
    />
  );
  expect(view.getByRole('button', { name: 'plateJs.dataView.rawDownload.full' })).toBeTruthy();
  view.rerender(
    <DataViewDialogView
      model={model({
        selectedResult: { ...recoverable, byteSize: 60 * 1024 * 1024 },
        dataPreviewError: 'Sample failed',
      })}
    />
  );
  expect(view.getByText('plateJs.dataView.tooLarge')).toBeTruthy();
  view.rerender(
    <DataViewDialogView
      model={model({
        stage: 'build',
        selectedResult: recoverable,
        projectionError: 'Projection failed',
        projectionDownloadAvailable: true,
        dataPreviewError: 'Sample failed',
        sampleDownloadAvailable: true,
        error: 'Import failed',
        errorDownloadAvailable: true,
      })}
    />
  );
  expect(view.getAllByRole('button', { name: 'plateJs.dataView.rawDownload.full' })).toHaveLength(
    3
  );
  const rejectUploadFile = vi.fn();
  const rejected = model({ rejectUploadFile });
  view.rerender(<DataViewDialogView model={rejected} />);
  fireEvent.click(view.getByTestId('reject-file'));
  expect(rejectUploadFile).toHaveBeenCalledWith(
    expect.objectContaining({ name: 'rejected.csv' }),
    'plateJs.dataView.fileTooLarge'
  );
  fireEvent.click(view.getByTestId('reject-file-size'));
  expect(rejectUploadFile).toHaveBeenCalledWith(null, 'plateJs.dataView.fileTooLarge');
  for (const files of [
    { rejectedUploadFile: new File(['x'], 'rejected.csv'), uploadFile: null },
    { rejectedUploadFile: null, uploadFile: new File(['x'], 'selected.csv') },
  ]) {
    view.rerender(
      <DataViewDialogView
        model={model({ uploadError: 'File failed', uploadDownloadAvailable: true, ...files })}
      />
    );
    expect(
      view.getByRole('button', { name: 'plateJs.dataView.rawDownload.original' })
    ).toBeTruthy();
  }
  view.rerender(
    <DataViewDialogView
      model={model({
        uploadError: 'File failed',
        uploadDownloadAvailable: true,
        rejectedUploadFile: null,
        uploadFile: null,
      })}
    />
  );
  expect(view.queryByRole('button', { name: 'plateJs.dataView.rawDownload.original' })).toBeNull();
});

it('renders preview attribution for open-ended and explicit periods', () => {
  const view = render(<DataViewDialogView model={model({ stage: 'build' })} />);
  for (const timeRange of [
    { column: 'Year', startYear: 1800, endYear: 2199 },
    { column: 'Year', startYear: 2024, endYear: 2025 },
  ]) {
    view.rerender(
      <DataViewDialogView
        model={model({
          stage: 'build',
          query: { ...model().query, timeRange },
          snapshot: { ...model().snapshot, provenance: { sourceUpdatedAt: '2026-01-01' } },
          projection: { view: 'chart', points: [], rowCount: 0, snapshotId: 'snapshot-1' },
        })}
      />
    );
    expect(view.getByTestId('attribution')).toBeTruthy();
  }
  view.rerender(<DataViewDialogView model={model({ editingElement: { type: 'data_view' } })} />);
  expect(view.getByRole('heading', { name: 'plateJs.dataView.editTitle' })).toBeTruthy();
});

it('opens the explorer with and without a selected title and applies or closes its table selection', () => {
  const applyDatasetExplorer = vi.fn();
  const closeDatasetExplorer = vi.fn();
  const explorer = model({
    datasetExplorerOpen: true,
    explorerRequest: { provider: 'EUROSTAT', providerDatasetId: 'demo' },
    applyDatasetExplorer,
    closeDatasetExplorer,
  });
  const view = render(<DataViewDialogView model={explorer} />);
  expect(view.getByTestId('explorer-title').textContent).toBe('Employment');
  fireEvent.click(view.getByRole('button', { name: 'Apply table' }));
  expect(applyDatasetExplorer).toHaveBeenCalledWith({
    filters: {},
    rowFilters: {},
    rowConditions: [],
    columns: ['Year'],
  });
  fireEvent.click(view.getByRole('button', { name: 'Back to builder' }));
  expect(closeDatasetExplorer).toHaveBeenCalledOnce();
  view.rerender(
    <DataViewDialogView
      model={model({
        datasetExplorerOpen: true,
        explorerRequest: { provider: 'EUROSTAT' },
        selectedResult: null,
      })}
    />
  );
  expect(view.getByTestId('explorer-title').textContent).toBe('');
});

describe('DataViewDialogView action contracts', () => {
  it('exposes and drives stable finder and source actions across result states', () => {
    const finder = model();
    const view = render(<DataViewDialogView model={finder} />);
    const ids = actionIds(view.container);

    for (const id of [
      'charts.data-view.sources.open',
      'charts.data-view.sources.toggle-provider',
      'charts.data-view.sources.select-all',
      'charts.data-view.sources.clear',
      'charts.data-view.search.use-suggestion',
      'charts.data-view.select-result',
      'charts.data-view.back-to-results',
      'charts.data-view.use-dataset',
    ]) {
      expect(ids.has(id)).toBe(true);
    }

    fireEvent.click(
      view.container.querySelector('[data-action-id="charts.data-view.select-result"]')!
    );
    expect(finder.setSelectedResult).toHaveBeenCalledWith(result);
    fireEvent.click(
      view.container.querySelector('[data-action-id="charts.data-view.sources.select-all"]')!
    );
    expect(finder.setProviders).toHaveBeenCalled();
    fireEvent.click(
      view.container.querySelector('[data-action-id="charts.data-view.sources.clear"]')!
    );
    expect(finder.setProviders).toHaveBeenCalledWith([]);
    fireEvent.click(
      view.container.querySelector('[data-action-id="charts.data-view.use-dataset"]')!
    );
    expect(finder.openDatasetExplorer).toHaveBeenCalledOnce();

    const noResults = model({ searchQuery: 'missing', searchResults: [], selectedResult: null });
    view.rerender(<DataViewDialogView model={noResults} />);
    expect(actionIds(view.container).has('charts.data-view.upload.open.no-results')).toBe(true);
    fireEvent.click(
      view.container.querySelector('[data-action-id="charts.data-view.upload.open.no-results"]')!
    );
    expect(noResults.setUploadOpen).toHaveBeenCalledWith(true);
    view.rerender(
      <DataViewDialogView model={model({ searchResults: [], selectedResult: null })} />
    );
    expect(actionIds(view.container).has('charts.data-view.upload.open.empty')).toBe(true);
  });

  it('exposes stable chart, table, metric, upload and save configuration actions', () => {
    const chart = model({ stage: 'build' });
    const view = render(<DataViewDialogView model={chart} />);
    const allIds = actionIds(view.container);

    for (const id of [
      'charts.data-view.change-dataset',
      'charts.data-view.view.chart',
      'charts.data-view.view.table',
      'charts.data-view.view.stat',
      'charts.data-view.filters.open',
      'charts.data-view.filters.clear',
      'charts.data-view.chart.reset-values',
      'charts.data-view.chart.toggle-value',
      'charts.data-view.chart.aggregation',
      'charts.data-view.chart.select-type',
      'charts.data-view.options.toggle',
      'charts.data-view.chart.toggle-legend',
      'charts.data-view.chart.toggle-grid',
      'charts.data-view.upload.mode.file',
      'charts.data-view.upload.mode.manual',
      'charts.data-view.upload.remove-file',
      'charts.data-view.upload.cancel',
      'charts.data-view.upload.submit',
      'charts.data-view.save',
    ]) {
      expect(allIds.has(id)).toBe(true);
    }

    fireEvent.click(
      view.container.querySelector('[data-action-id="charts.data-view.view.table"]')!
    );
    expect(chart.setView).toHaveBeenCalledWith('table');
    fireEvent.click(
      view.container.querySelector('[data-action-id="charts.data-view.view.chart"]')!
    );
    expect(chart.setView).toHaveBeenCalledWith('chart');
    fireEvent.click(
      view.container.querySelector('[data-action-id="charts.data-view.chart.select-type"]')!
    );
    expect(chart.setChartType).toHaveBeenCalled();
    fireEvent.click(view.container.querySelector('[data-action-id="charts.data-view.save"]')!);
    expect(chart.save).toHaveBeenCalledOnce();

    view.rerender(<DataViewDialogView model={model({ stage: 'build', view: 'table' })} />);
    for (const id of [
      'charts.data-view.table.reset-columns',
      'charts.data-view.table.toggle-column',
      'charts.data-view.table.sort.ascending',
      'charts.data-view.table.sort.descending',
    ]) {
      expect(actionIds(view.container).has(id)).toBe(true);
    }

    view.rerender(<DataViewDialogView model={model({ stage: 'build', view: 'stat' })} />);
    expect(actionIds(view.container).has('charts.data-view.stat.aggregation')).toBe(true);
  });

  it('renders finder metadata, partial states, provider mutations, and oversized details', () => {
    const richResult = {
      ...result,
      byteSize: 2_500_000,
      groupId: 'group-1',
      license: 'CC-BY',
      modified: '2026-07-01T00:00:00Z',
      snapshotTakenAt: '2026-08-01T00:00:00Z',
      spatialCoverage: ['Berlin', 'Brandenburg', 'Ignored'],
      structureSummary: '3 columns',
      timeCoverage: { start: '2020', end: '2025' },
      valueSummary: '20 rows',
    };
    const sparseResult = {
      ...result,
      id: 'sparse',
      byteSize: null,
      description: null,
      publisher: null,
      spatialCoverage: { label: null },
      timeCoverage: { start: '2024' },
    };
    const endOnlyResult = {
      ...result,
      id: 'end-only',
      spatialCoverage: { label: 'Europe' },
      timeCoverage: { end: '2025' },
    };
    const finder = model({
      providerErrors: [{ provider: 'GOVDATA', error: 'offline' }],
      providers: ['EUROSTAT'],
      searching: false,
      searchResults: [richResult, sparseResult, endOnlyResult],
      selectedResult: richResult,
    });
    const view = render(<DataViewDialogView model={finder} />);
    expect(view.getByText(/MB/)).toBeTruthy();
    expect(view.getByText('2020–2025 · Berlin, Brandenburg')).toBeTruthy();

    const providerToggles = Array.from(
      view.container.querySelectorAll('[data-action-id="charts.data-view.sources.toggle-provider"]')
    );
    fireEvent.click(providerToggles[0]!);
    fireEvent.click(providerToggles[1]!);
    const providerUpdaters = finder.setProviders.mock.calls
      .map((call: unknown[]) => call[0])
      .filter(
        (value: unknown): value is (providers: string[]) => string[] => typeof value === 'function'
      );
    expect(providerUpdaters[0](['EUROSTAT'])).toEqual([]);
    expect(providerUpdaters[1]([])).toEqual(['GENESIS_DESTATIS']);
    expect(providerUpdaters[1](['GENESIS_DESTATIS'])).toEqual(['GENESIS_DESTATIS']);

    const details = model({
      preparing: true,
      searchResults: [richResult],
      selectedResult: { ...richResult, byteSize: 60 * 1024 * 1024 },
    });
    view.rerender(<DataViewDialogView model={details} />);
    expect(view.getByRole('status').getAttribute('aria-busy')).toBe('true');
    expect(view.getByText('plateJs.dataView.loading')).toBeTruthy();
    expect(view.container.querySelector('.polity-presentation-loading-arc')).toBeTruthy();
    expect(view.queryByText('plateJs.dataView.tooLarge')).toBeNull();
    view.rerender(
      <DataViewDialogView
        model={model({
          preparing: false,
          searchResults: [richResult],
          selectedResult: { ...richResult, byteSize: 60 * 1024 * 1024 },
        })}
      />
    );
    expect(view.getByText('plateJs.dataView.tooLarge')).toBeTruthy();

    view.rerender(
      <DataViewDialogView
        model={model({
          canUploadDatasets: false,
          preparing: false,
          searchQuery: 'missing',
          searchResults: [],
          selectedResult: null,
        })}
      />
    );
    expect(actionIds(view.container).has('charts.data-view.upload.open.no-results')).toBe(false);
    view.rerender(
      <DataViewDialogView
        model={model({
          canUploadDatasets: false,
          searchQuery: '',
          searchResults: [],
          selectedResult: null,
        })}
      />
    );
    expect(actionIds(view.container).has('charts.data-view.upload.open.empty')).toBe(false);
    view.rerender(
      <DataViewDialogView
        model={model({
          preparing: false,
          searchResults: [sparseResult],
          selectedResult: sparseResult,
        })}
      />
    );
    expect(view.queryByText('plateJs.dataView.tooLarge')).toBeNull();
  });

  it('drives builder callbacks through chart, table, wide, stat, and empty-profile boundaries', () => {
    const chart = model({ stage: 'build', chartType: 'pie' });
    const view = render(<DataViewDialogView model={chart} />);

    for (const select of Array.from(view.container.querySelectorAll('select'))) {
      const options = Array.from(select.querySelectorAll('option'));
      if (options.length > 0)
        fireEvent.change(select, { target: { value: options.at(-1)!.value } });
    }
    for (const checkbox of Array.from(view.container.querySelectorAll('input[type="checkbox"]'))) {
      fireEvent.click(checkbox);
    }
    for (const toggle of Array.from(
      view.container.querySelectorAll('[data-action-id="charts.data-view.chart.toggle-value"]')
    )) {
      fireEvent.click(toggle);
    }
    fireEvent.click(
      view.container.querySelector('[data-action-id="charts.data-view.chart.reset-values"]')!
    );
    fireEvent.click(view.getAllByTestId('open-popover').at(-1)!);
    expect(chart.loadFilterValues).toHaveBeenCalledOnce();

    for (const [updater] of chart.setQuery.mock.calls) {
      if (typeof updater === 'function') updater(chart.query);
    }
    for (const [updater] of chart.setPresentation.mock.calls) {
      if (typeof updater === 'function') updater(chart.presentation);
    }
    expect(chart.setChartType).toHaveBeenCalled();

    const noSelection = model({
      stage: 'build',
      selectedResult: null,
      query: { ...chart.query, valueColumns: undefined, measureColumn: 'Missing' },
    });
    view.rerender(<DataViewDialogView model={noSelection} />);
    for (const select of Array.from(view.container.querySelectorAll('select'))) {
      const option = select.querySelector('option');
      if (option) fireEvent.change(select, { target: { value: option.value } });
    }

    const chartBoundaries = model({
      activeFilterCount: 0,
      chartType: 'pie',
      columnProfiles: [dimensionProfile, categoryProfile, valueProfile, otherValueProfile],
      dimensionProfiles: [dimensionProfile, categoryProfile],
      filterValues: {},
      filterValuesLoading: true,
      query: {
        ...chart.query,
        dimensionColumn: null,
        filters: {},
        measureColumn: null,
        seriesColumn: null,
        valueColumns: ['Value'],
      },
      stage: 'build',
    });
    view.rerender(<DataViewDialogView model={chartBoundaries} />);
    const boundarySelects = Array.from(view.container.querySelectorAll('select'));
    for (const select of boundarySelects) {
      const options = Array.from(select.querySelectorAll('option'));
      for (const option of options) {
        fireEvent.change(select, { target: { value: option.value } });
      }
    }
    const valueToggles = Array.from(
      view.container.querySelectorAll('[data-action-id="charts.data-view.chart.toggle-value"]')
    );
    fireEvent.click(valueToggles[0]!);
    fireEvent.click(valueToggles[1]!);
    fireEvent.click(
      view.container.querySelector('[data-action-id="charts.data-view.chart.reset-values"]')!
    );
    for (const [updater] of chartBoundaries.setQuery.mock.calls) {
      if (typeof updater === 'function') updater(chartBoundaries.query);
    }

    const nonPie = model({ stage: 'build', chartType: 'bar' });
    view.rerender(<DataViewDialogView model={nonPie} />);
    fireEvent.click(
      view.container.querySelector('[data-action-id="charts.data-view.chart.reset-values"]')!
    );

    const singleMeasure = model({
      stage: 'build',
      numericProfiles: [valueProfile],
      query: { ...chart.query, valueColumns: undefined, measureColumn: null },
    });
    view.rerender(<DataViewDialogView model={singleMeasure} />);

    const wide = model({
      stage: 'build',
      query: { ...chart.query, dimensionColumn: null, layout: 'wide', valueColumns: [] },
      presentation: {
        description: undefined,
        showGrid: false,
        showLegend: false,
        title: undefined,
      },
    });
    view.rerender(<DataViewDialogView model={wide} />);
    for (const select of Array.from(view.container.querySelectorAll('select'))) {
      const option = select.querySelector('option');
      if (option) fireEvent.change(select, { target: { value: option.value } });
    }

    const table = model({
      stage: 'build',
      view: 'table',
      query: {
        ...chart.query,
        columns: ['Year', 'Value'],
        limit: undefined,
        sort: { column: 'Year', direction: 'asc' },
      },
    });
    view.rerender(<DataViewDialogView model={table} />);
    for (const checkbox of Array.from(view.container.querySelectorAll('input[type="checkbox"]'))) {
      fireEvent.click(checkbox);
    }
    for (const select of Array.from(view.container.querySelectorAll('select'))) {
      const options = Array.from(select.querySelectorAll('option'));
      for (const option of options) {
        fireEvent.change(select, { target: { value: option.value } });
      }
    }
    fireEvent.click(
      view.container.querySelector('[data-action-id="charts.data-view.table.sort.descending"]')!
    );
    for (const [updater] of table.setQuery.mock.calls) {
      if (typeof updater === 'function') {
        updater({ ...table.query, columns: ['Year'], sort: { column: 'Year', direction: 'asc' } });
        updater({ ...table.query, columns: ['Year'], sort: null });
        updater({ ...table.query, columns: undefined, sort: { column: 'Year', direction: 'asc' } });
      }
    }

    view.rerender(
      <DataViewDialogView
        model={model({
          stage: 'build',
          view: 'table',
          query: { ...chart.query, columns: ['Year'], sort: null },
        })}
      />
    );

    view.rerender(<DataViewDialogView model={model({ stage: 'build', view: 'stat' })} />);
  });

  it('renders every projection and dialog state boundary', () => {
    const view = render(
      <DataViewDialogView model={model({ stage: 'build', projectionLoading: true })} />
    );
    view.rerender(
      <DataViewDialogView model={model({ stage: 'build', projectionError: 'Preview failed' })} />
    );
    expect(view.getByText('Preview failed')).toBeTruthy();
    view.rerender(<DataViewDialogView model={model({ stage: 'build', projection: null })} />);

    const chartProjection = {
      view: 'chart',
      points: [{ x: '2026', value: 1 }],
      rowCount: 1,
      snapshotId: 'snapshot-1',
    };
    view.rerender(
      <DataViewDialogView
        model={model({ stage: 'build', projection: chartProjection, snapshot: null })}
      />
    );
    const statProjection = {
      view: 'stat',
      label: 'Value',
      value: 1,
      aggregation: 'sum',
      rowCount: 1,
      snapshotId: 'snapshot-1',
    };
    view.rerender(
      <DataViewDialogView
        model={model({
          stage: 'build',
          projection: statProjection,
          presentation: { showGrid: true, showLegend: true, title: '' },
        })}
      />
    );
    const tableProjection = {
      view: 'table',
      columns: ['Year'],
      rows: [{ Year: '2026' }],
      rowCount: 1,
      snapshotId: 'snapshot-1',
    };
    view.rerender(
      <DataViewDialogView
        model={model({
          stage: 'build',
          projection: tableProjection,
          presentation: { description: 'Description', title: 'Table title' },
        })}
      />
    );
    view.rerender(
      <DataViewDialogView
        model={model({
          stage: 'build',
          projection: tableProjection,
          presentation: { description: '', title: 'Table title' },
        })}
      />
    );
    view.rerender(
      <DataViewDialogView
        model={model({
          stage: 'build',
          projection: tableProjection,
          presentation: { description: '', title: '' },
        })}
      />
    );
    view.rerender(
      <DataViewDialogView
        model={model({
          editingElement: { type: 'data_view' },
          error: 'Dialog error',
          projectionLoading: true,
          stage: 'build',
          view: 'stat',
        })}
      />
    );
    expect(view.getByText('Dialog error')).toBeTruthy();
  });

  it('covers upload rejection, empty-group, manual, no-file, error, and busy states', () => {
    const upload = model();
    const view = render(<DataViewDialogView model={upload} />);
    for (const code of ['file-size', 'too-many-files', 'file-invalid-type']) {
      fireEvent.click(view.getByTestId(`reject-${code}`));
    }
    fireEvent.click(view.getByTestId('select-no-file'));
    expect(upload.setUploadError).toHaveBeenCalledTimes(3);
    expect(upload.setUploadFile).toHaveBeenCalledWith(null);

    view.rerender(
      <DataViewDialogView
        model={model({
          uploadError: 'Upload failed',
          uploadFile: null,
          uploadGroups: [],
          uploadGroupId: '',
          uploadMode: 'manual',
          uploadOpen: true,
        })}
      />
    );
    expect(view.getByText('plateJs.dataView.noUploadGroups')).toBeTruthy();
    expect(view.getByText('Upload failed')).toBeTruthy();
    view.rerender(<DataViewDialogView model={model({ uploadFile: null, uploadMode: 'file' })} />);
    expect(
      view.getByRole('button', { name: 'plateJs.dataView.useOwnData' }).hasAttribute('disabled')
    ).toBe(true);
    view.rerender(
      <DataViewDialogView
        model={model({
          selectedUploadGroupName: null,
          uploadGroupsLoading: true,
          uploading: true,
          uploadFile: null,
          uploadOpen: true,
        })}
      />
    );
  });

  it('invokes every dialog, finder, builder, filter, option, and upload handler', () => {
    const finder = model();
    const view = render(<DataViewDialogView model={finder} />);
    fireEvent.click(
      view.container.querySelector('[data-action-id="charts.data-view.back-to-results"]')!
    );
    for (const testId of ['dialog-escape', 'dialog-pointer-outside', 'dialog-interact-outside']) {
      fireEvent.click(view.getByTestId(testId));
    }

    const emptyFinder = model({ searchResults: [], selectedResult: null });
    view.rerender(<DataViewDialogView model={emptyFinder} />);
    fireEvent.change(view.getByLabelText('plateJs.dataView.searchLabel'), {
      target: { value: 'population' },
    });
    fireEvent.click(
      view.container.querySelector('[data-action-id="charts.data-view.search.use-suggestion"]')!
    );
    fireEvent.click(
      view.container.querySelector('[data-action-id="charts.data-view.upload.open.empty"]')!
    );

    const builder = model({
      activeFilterCount: 1,
      chartType: 'bar',
      numericProfiles: [valueProfile],
      query: { ...model().query, valueColumns: undefined },
      stage: 'build',
    });
    view.rerender(<DataViewDialogView model={builder} />);
    for (const select of Array.from(view.container.querySelectorAll('select'))) {
      const options = Array.from(select.querySelectorAll('option'));
      if (options.length > 0) fireEvent.change(select, { target: { value: options[0]!.value } });
    }
    fireEvent.change(view.container.querySelector('#filter-Year')!, { target: { value: '2024' } });
    fireEvent.click(
      view.container.querySelector('[data-action-id="charts.data-view.filters.clear"]')!
    );
    for (const id of ['data-view-title', 'data-view-x-label', 'data-view-y-label']) {
      fireEvent.change(view.container.querySelector(`#${id}`)!, { target: { value: 'Updated' } });
    }
    fireEvent.change(view.getByRole('textbox', { name: 'plateJs.dataView.description' }), {
      target: { value: 'Updated' },
    });
    fireEvent.click(
      view.container.querySelector('[data-action-id="charts.data-view.chart.toggle-grid"]')!
    );
    fireEvent.click(view.container.querySelector('[data-action-id="charts.data-view.view.stat"]')!);
    for (const [updater] of builder.setQuery.mock.calls) {
      if (typeof updater === 'function') updater(builder.query);
    }
    for (const [updater] of builder.setPresentation.mock.calls) {
      if (typeof updater === 'function') updater(builder.presentation);
    }
    expect(
      builder.setPresentation.mock.calls.some(
        ([updater]) =>
          typeof updater === 'function' && updater(builder.presentation).description === 'Updated'
      )
    ).toBe(true);

    const table = model({ stage: 'build', view: 'table' });
    view.rerender(<DataViewDialogView model={table} />);
    fireEvent.click(
      view.container.querySelector('[data-action-id="charts.data-view.table.reset-columns"]')!
    );
    for (const [updater] of table.setQuery.mock.calls) {
      if (typeof updater === 'function') updater(table.query);
    }

    const wide = model({ stage: 'build', query: { ...model().query, layout: 'wide' } });
    view.rerender(<DataViewDialogView model={wide} />);
    const rowLabel = view.getByLabelText('plateJs.dataView.rowLabel');
    fireEvent.change(rowLabel, { target: { value: 'Year' } });
    for (const [updater] of wide.setQuery.mock.calls) {
      if (typeof updater === 'function') updater(wide.query);
    }

    const upload = model();
    view.rerender(<DataViewDialogView model={upload} />);
    for (const actionId of [
      'charts.data-view.upload.mode.file',
      'charts.data-view.upload.mode.manual',
      'charts.data-view.upload.remove-file',
      'charts.data-view.upload.cancel',
      'charts.data-view.upload.submit',
    ]) {
      fireEvent.click(view.container.querySelector(`[data-action-id="${actionId}"]`)!);
    }
    for (const testId of ['sheet-escape', 'sheet-pointer-outside', 'sheet-interact-outside']) {
      fireEvent.click(view.getByTestId(testId));
    }
    expect(upload.submitUpload).toHaveBeenCalledOnce();
  });
});
