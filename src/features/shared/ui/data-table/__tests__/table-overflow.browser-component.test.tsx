import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';

import '@/styles.css';

import { RoleTag } from '@/features/groups/ui/RoleTag';
import { Button } from '@/features/shared/ui/ui/button';
import { DataTable, EntityCell, UserTableCell, VirtualDataTable, type ColumnDef } from '..';

const { descriptions, longName, longRole, rows, windowRows } = vi.hoisted(() => {
  const descriptions = [
    'Kurze Beschreibung',
    'Eine ausführliche Beschreibung der Mitgliedschaft. '.repeat(24).trim(),
    'UntrennbareBeschreibung'.repeat(50),
  ];
  const longName = 'UntrennbarerPersonenname'.repeat(12);
  const longRole = 'UntrennbarerRollenname'.repeat(12);
  const rows = descriptions.map((description, index) => ({ id: String(index), description }));
  const windowRows = Array.from({ length: 24 }, (_, index) => ({
    id: String(index),
    description: `Window row ${index + 1}`,
  }));
  return { descriptions, longName, longRole, rows, windowRows };
});

vi.mock('@/features/shared/virtualization', () => ({
  usePolityZeroList: ({ scrollStateKey }: { scrollStateKey: string }) => {
    const visible = scrollStateKey === 'window-test' ? windowRows : rows;
    return {
      items: visible.map((row, index) => ({ index, key: row.id, row })),
      rowsEmpty: false,
      spaceAfter: 0,
      spaceBefore: 0,
      total: visible.length,
    };
  },
}));

it('renders every loaded row in a virtual window larger than the default table page', () => {
  const columns: ColumnDef<(typeof windowRows)[number]>[] = [
    { id: 'description', header: 'Description', cell: ({ row }) => row.original.description },
  ];
  render(
    <VirtualDataTable
      columns={columns}
      source={{
        context: {},
        historyKey: 'window-test',
        getPageQuery: vi.fn(),
        getSingleQuery: vi.fn(),
        getRowKey: row => row.id,
        toStartRow: row => row.id,
      }}
    />
  );
  expect(screen.getAllByRole('row')).toHaveLength(25);
  expect(screen.getByText('Window row 24')).toBeTruthy();
});

const layouts = [
  { width: 1095, virtual: false },
  { width: 1095, virtual: true },
  { width: 375, virtual: false },
  { width: 375, virtual: true },
];

it('lets keyboard users scroll a named read-only table when it overflows', async () => {
  await page.viewport(1095, 800);
  const columns: ColumnDef<(typeof windowRows)[number]>[] = [
    { id: 'description', header: 'Description', cell: ({ row }) => row.original.description },
  ];
  render(
    <div data-testid="models-layout" style={{ width: 320 }}>
      <DataTable
        ariaLabel="Available models"
        columns={columns}
        data={windowRows.slice(0, 1)}
        tableClassName="min-w-[36rem]"
        enablePagination={false}
      />
    </div>
  );
  const viewport = screen.getByRole('table').parentElement!;

  expect(viewport.scrollWidth).toBeGreaterThan(viewport.clientWidth);
  expect(screen.getByRole('region', { name: 'Available models' })).toBe(viewport);
  await userEvent.tab();
  expect(document.activeElement).toBe(viewport);
  await userEvent.keyboard('{ArrowRight}');
  await expect.poll(() => viewport.scrollLeft).toBeGreaterThan(0);

  const observedWidths: number[] = [];
  const observer = new ResizeObserver(entries => {
    for (const entry of entries) observedWidths.push(entry.contentRect.width);
  });
  observer.observe(viewport);
  try {
    screen.getByTestId('models-layout').style.width = '100%';
    await expect
      .poll(() => ({
        horizontal: viewport.scrollWidth - viewport.clientWidth,
        vertical: viewport.scrollHeight - viewport.clientHeight,
      }))
      .toEqual({ horizontal: 0, vertical: 0 });
    await expect
      .poll(() => ({
        hasTabStop: viewport.hasAttribute('tabindex'),
        observedWidths: [...observedWidths],
        layoutWidth: viewport.clientWidth,
        swipeLocked: viewport.hasAttribute('data-swipe-lock'),
        focused: document.activeElement === viewport,
        documentVisibility: document.visibilityState,
      }))
      .toMatchObject({ hasTabStop: false });
  } finally {
    observer.disconnect();
  }
  expect(screen.queryByRole('region', { name: 'Available models' })).toBeNull();
});

it('does not add a vertical tab stop for visual overflow below the table rows', async () => {
  await page.viewport(1095, 800);
  const columns: ColumnDef<(typeof windowRows)[number]>[] = [
    {
      id: 'description',
      header: 'Description',
      cell: ({ row }) => (
        <>
          {row.original.description}
          <span
            aria-hidden
            style={{ position: 'absolute', bottom: -8, left: 0, width: 8, height: 8 }}
          />
        </>
      ),
    },
  ];
  render(
    <DataTable
      ariaLabel="Available models"
      columns={columns}
      data={windowRows.slice(0, 1)}
      enablePagination={false}
    />
  );
  const table = screen.getByRole('table');
  const viewport = table.parentElement!;
  expect(viewport.scrollHeight).toBeGreaterThan(viewport.clientHeight);
  expect(table.offsetHeight).toBe(viewport.clientHeight);
  expect(viewport.hasAttribute('tabindex')).toBe(false);
  expect(screen.queryByRole('region', { name: 'Available models' })).toBeNull();
});

it('gives an overflowing virtual table its own keyboard stop before row actions', async () => {
  await page.viewport(320, 740);
  const columns: ColumnDef<(typeof windowRows)[number]>[] = [
    { id: 'description', header: 'Description', cell: ({ row }) => row.original.description },
    { id: 'actions', header: 'Actions', cell: () => <Button>Manage</Button> },
  ];
  render(
    <VirtualDataTable
      ariaLabel="Group members"
      columns={columns}
      source={{
        context: {},
        historyKey: 'window-test',
        getPageQuery: vi.fn(),
        getSingleQuery: vi.fn(),
        getRowKey: row => row.id,
        toStartRow: row => row.id,
      }}
      tableClassName="min-w-[36rem]"
      viewportClassName="max-h-60"
    />
  );
  const viewport = screen.getByRole('table').parentElement!;

  expect(viewport.scrollWidth).toBeGreaterThan(viewport.clientWidth);
  expect(viewport.scrollHeight).toBeGreaterThan(viewport.clientHeight);
  await userEvent.tab();
  expect(document.activeElement).toBe(viewport);
  expect(screen.getByRole('region', { name: 'Group members' })).toBe(viewport);
  await userEvent.keyboard('{ArrowRight}');
  await expect.poll(() => viewport.scrollLeft).toBeGreaterThan(0);
  await userEvent.keyboard('{ArrowDown}');
  await expect.poll(() => viewport.scrollTop).toBeGreaterThan(0);
  await userEvent.tab();
  expect(document.activeElement).toBe(screen.getAllByRole('button', { name: 'Manage' })[0]);

  await page.viewport(1095, 800);
  await expect.poll(() => viewport.scrollWidth - viewport.clientWidth).toBe(0);
  await expect.poll(() => viewport.hasAttribute('data-swipe-lock')).toBe(false);
  expect(viewport.scrollHeight).toBeGreaterThan(viewport.clientHeight);
  expect(viewport.tabIndex).toBe(0);
  viewport.style.maxHeight = 'none';
  await expect.poll(() => viewport.scrollHeight - viewport.clientHeight).toBe(0);
  await expect.poll(() => viewport.hasAttribute('tabindex')).toBe(false);
  expect(screen.queryByRole('region', { name: 'Group members' })).toBeNull();
});

it.each(layouts.flatMap(layout => ['light', 'dark'].map(theme => ({ ...layout, theme }))))(
  'matches the $theme table surface and exposes pinned actions at $width px (virtual: $virtual)',
  async ({ width, virtual, theme }) => {
    await page.viewport(width, 800);
    const onLeave = vi.fn();
    const columns: ColumnDef<(typeof rows)[number]>[] = [
      {
        id: 'group',
        header: 'Gruppe',
        meta: { className: 'w-1/2' },
        cell: ({ row }) => <EntityCell title="Gruppe" description={row.original.description} />,
      },
      {
        id: 'user',
        header: 'Mitglied',
        cell: () => <UserTableCell displayName={longName} secondaryLabel="mitglied@example.com" />,
      },
      {
        id: 'role',
        header: 'Rolle',
        cell: () => <RoleTag roleName={longRole} />,
      },
      {
        id: 'date',
        header: 'Beigetreten',
        cell: () => '13.12.2026',
      },
      {
        id: 'actions',
        header: 'Aktionen',
        meta: { pinToEnd: true },
        cell: ({ row }) => (
          <Button size="sm" onClick={() => onLeave(row.original.id)}>
            Verlassen
          </Button>
        ),
      },
    ];
    render(
      <div className={`bg-background p-4 ${theme}`} data-testid="page-surface">
        <div className="bg-card absolute size-0" data-testid="card-surface" />
        {virtual ? (
          <VirtualDataTable
            columns={columns}
            source={{
              context: {},
              historyKey: 'overflow-test',
              getPageQuery: vi.fn(),
              getSingleQuery: vi.fn(),
              getRowKey: row => row.id,
              toStartRow: row => row.id,
            }}
          />
        ) : (
          <DataTable columns={columns} data={rows} />
        )}
      </div>
    );

    const table = screen.getByRole('table');
    const viewport = table.parentElement!;
    const action = screen.getAllByRole('button', { name: 'Verlassen' })[0];
    const actionCell = action.closest('td')!;
    const actionRow = action.closest('tr')!;
    const pageSurface = screen.getByTestId('page-surface');
    const tableSurface = table.closest(
      '[data-slot="virtual-data-table"], [data-slot="data-table-surface"]'
    )!;
    await page.elementLocator(pageSurface).hover({ position: { x: 2, y: 2 } });
    const cardBackground = getComputedStyle(screen.getByTestId('card-surface')).backgroundColor;
    expect(cardBackground).not.toBe(getComputedStyle(pageSurface).backgroundColor);
    expect(getComputedStyle(tableSurface).backgroundColor).toBe(cardBackground);
    expect(getComputedStyle(actionCell).backgroundColor).toBe(cardBackground);
    if (width === 1095) {
      expect(viewport.scrollWidth).toBe(viewport.clientWidth);
      const short = screen.getByTitle(descriptions[0]);
      expect(short.scrollWidth).toBe(short.clientWidth);
    } else {
      expect(viewport.scrollWidth).toBeGreaterThan(viewport.clientWidth);
    }

    for (const preview of [
      ...descriptions.slice(1).map(text => screen.getByTitle(text)),
      screen.getAllByTitle(longName)[0],
      screen.getAllByTitle(longRole)[0],
    ]) {
      expect(preview.textContent).toBe(preview.title);
      expect(preview.clientWidth).toBeGreaterThan(0);
      expect(preview.scrollWidth).toBeGreaterThan(preview.clientWidth);
      expect(getComputedStyle(preview).textOverflow).toBe('ellipsis');
    }

    const scrollOffsets = new Set([0, viewport.scrollWidth - viewport.clientWidth]);
    for (const offset of scrollOffsets) {
      viewport.scrollLeft = offset;
      const bounds = action.getBoundingClientRect();
      const viewportBounds = viewport.getBoundingClientRect();
      expect(bounds.left).toBeGreaterThanOrEqual(viewportBounds.left);
      expect(bounds.right).toBeLessThanOrEqual(viewportBounds.right);
      const hit = document.elementFromPoint(
        bounds.x + bounds.width / 2,
        bounds.y + bounds.height / 2
      );
      expect(action.contains(hit)).toBe(true);
      action.click();
      expect(viewport.scrollLeft).toBe(offset);
    }
    expect(onLeave).toHaveBeenCalledTimes(scrollOffsets.size);
    expect(onLeave).toHaveBeenCalledWith('0');

    await page.elementLocator(action).hover();
    await expect
      .poll(
        () =>
          getComputedStyle(actionCell).backgroundColor ===
          getComputedStyle(actionRow).backgroundColor
      )
      .toBe(true);
  }
);
