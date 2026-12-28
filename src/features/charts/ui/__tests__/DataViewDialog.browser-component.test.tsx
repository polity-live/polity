import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '@/styles.css';

import { ChartDatasetContextProvider } from '@/features/charts/context/ChartDatasetContext';
import { SimpleRichTextEditor } from '@/features/shared/ui/form/SimpleRichTextEditor';
import { TooltipProvider } from '@/features/shared/ui/ui/tooltip';
import { ZeroReadyContext } from '@/providers/zero-ready-context';

vi.mock('@/providers/auth-provider', async importOriginal => ({
  ...(await importOriginal<typeof import('@/providers/auth-provider')>()),
  useAuth: () => ({ session: { user: { id: 'editor-user' } } }),
}));

vi.mock('@/zero/groups/useGroupState', async importOriginal => {
  const groups = [{ id: 'data-group', name: 'Data group' }];
  return {
    ...(await importOriginal<typeof import('@/zero/groups/useGroupState')>()),
    useCurrentUserActiveGroups: () => ({ groups, isLoading: false }),
  };
});

function renderEditor() {
  render(
    <TooltipProvider>
      <ZeroReadyContext.Provider value>
        <ChartDatasetContextProvider value={{ canUploadDatasets: true }}>
          <SimpleRichTextEditor value={[]} onChange={vi.fn()} />
        </ChartDatasetContextProvider>
      </ZeroReadyContext.Provider>
    </TooltipProvider>
  );
}

afterEach(cleanup);

it('edits a dataset description from the full editor toolbar', async () => {
  await page.viewport(1280, 900);
  renderEditor();
  await page.getByRole('button', { name: /^(Insert data|Daten einfügen)$/ }).click();
  await page.getByRole('button', { name: /^(Add a dataset|Datensatz hinzufügen)$/ }).click();

  const description = await screen.findByRole('textbox', { name: /^(Description|Beschreibung)$/ });
  await userEvent.click(description);
  await userEvent.keyboard('Figures for 2026');
  expect(description.textContent).toBe('Figures for 2026');
});

it('opens and applies a year immediately after the area filter at 320 pixels', async () => {
  await page.viewport(320, 740);
  renderEditor();
  const delayedExit = document.createElement('style');
  delayedExit.textContent = `
    @keyframes dataset-filter-exit { from { opacity: 1; } to { opacity: 0; } }
    [data-slot="popover-content"][data-state="closed"]:has([data-action-id="charts.data-view.search.apply-filter"]) {
      animation: dataset-filter-exit 30s !important;
    }
  `;
  document.head.append(delayedExit);
  try {
    await page.getByRole('button', { name: 'Insert data', exact: true }).click();

    const applyFilter = page.getByRole('button', { name: 'Apply filter', exact: true });
    await page.getByRole('button', { name: 'Add area', exact: true }).click();
    await page.getByRole('textbox', { name: 'Area', exact: true }).fill('Germany');
    await applyFilter.click();
    await page.getByRole('button', { name: 'Add period', exact: true }).click();
    await page.getByRole('spinbutton', { name: 'From year', exact: true }).fill('2024');
    expect(screen.getAllByRole('button', { name: 'Apply filter', exact: true })).toHaveLength(1);
    await applyFilter.click();

    await expect.element(page.getByRole('button', { name: 'Area: Germany' })).toBeVisible();
    const editPeriod = page.getByRole('button', { name: 'Data period: 2024' });
    await expect.element(editPeriod).toHaveFocus();
  } finally {
    delayedExit.remove();
  }
});
