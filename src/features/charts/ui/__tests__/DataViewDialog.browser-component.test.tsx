import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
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

it('edits a dataset description from the full editor toolbar', async () => {
  await page.viewport(1280, 900);
  render(
    <TooltipProvider>
      <ZeroReadyContext.Provider value>
        <ChartDatasetContextProvider value={{ canUploadDatasets: true }}>
          <SimpleRichTextEditor value={[]} onChange={vi.fn()} />
        </ChartDatasetContextProvider>
      </ZeroReadyContext.Provider>
    </TooltipProvider>
  );

  await page.getByRole('button', { name: /^(Insert data|Daten einfügen)$/ }).click();
  await page.getByRole('button', { name: /^(Add a dataset|Datensatz hinzufügen)$/ }).click();

  const description = await screen.findByRole('textbox', { name: /^(Description|Beschreibung)$/ });
  await userEvent.click(description);
  await userEvent.keyboard('Figures for 2026');
  expect(description.textContent).toBe('Figures for 2026');
});
