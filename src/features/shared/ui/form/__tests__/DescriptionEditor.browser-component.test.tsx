import { render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '@/styles.css';
import { DescriptionEditor } from '../DescriptionEditor';
import { TooltipProvider } from '@/features/shared/ui/ui/tooltip';
import { CreateDescriptionField } from '@/features/create/ui/inputs/CreateDescriptionField';

it('reopens formatted content with a compact keyboard-accessible toolbar', async () => {
  await page.viewport(375, 600);
  const onChange = vi.fn<(value: string) => void>();
  const { unmount } = render(
    <TooltipProvider>
      <DescriptionEditor
        label="Beschreibung"
        value={[
          {
            type: 'p',
            children: [{ text: 'Wichtiger Hinweis', bold: true }],
          },
        ]}
        onChange={onChange}
      />
    </TooltipProvider>
  );

  const editor = screen.getByRole('textbox', { name: 'Beschreibung' });
  expect(editor.textContent).toBe('Wichtiger Hinweis');
  expect(editor.querySelector('strong')?.textContent).toBe('Wichtiger Hinweis');
  const buttons = within(screen.getByRole('toolbar')).getAllByRole('button');
  expect(buttons).toHaveLength(5);
  buttons[0].focus();
  await userEvent.keyboard('{ArrowRight}');
  expect(document.activeElement).toBe(buttons[1]);

  await page.getByRole('textbox', { name: 'Beschreibung' }).click();
  await userEvent.keyboard('{End}!');
  await expect.poll(() => onChange.mock.lastCall?.[0]).toContain('Wichtiger Hinweis!');
  const saved = onChange.mock.lastCall![0];
  unmount();

  render(
    <TooltipProvider>
      <CreateDescriptionField
        label="Beschreibung"
        hint="Format your description"
        value={saved}
        onChange={onChange}
      />
    </TooltipProvider>
  );
  const reopened = screen.getByRole('textbox', { name: 'Beschreibung' });
  expect(screen.getByText('Format your description')).toBeVisible();
  expect(reopened.textContent).toBe('Wichtiger Hinweis!');
  expect(reopened.querySelector('strong')?.textContent).toContain('Wichtiger Hinweis');
});

it('formats a description and opens the link editor using toolbar keys', async () => {
  const onChange = vi.fn<(value: string) => void>();
  const { container } = render(
    <TooltipProvider>
      <DescriptionEditor label="Description" value="Agenda notes" onChange={onChange} />
    </TooltipProvider>
  );
  const editor = page.getByRole('textbox', { name: 'Description' });

  const activate = async (action: string, select = false) => {
    await editor.click();
    await userEvent.keyboard(select ? '{Home}{Shift>}{End}{/Shift}' : '{End}');
    const control = container.querySelector<HTMLButtonElement>(
      `[data-action-id="forms.compact-rich-text.${action}"]`
    )!;
    control.focus();
    expect(document.activeElement).toBe(control);
    await userEvent.keyboard('{Enter}');
  };

  await activate('toggle.bold', true);
  await expect.poll(() => onChange.mock.lastCall?.[0]).toContain('"bold":true');
  await activate('toggle.italic', true);
  await expect.poll(() => onChange.mock.lastCall?.[0]).toContain('"italic":true');
  await activate('toggle.bulleted-list');
  await expect.poll(() => onChange.mock.lastCall?.[0]).toContain('"listStyleType":"disc"');
  await activate('toggle.numbered-list');
  await expect.poll(() => onChange.mock.lastCall?.[0]).toContain('"listStyleType":"decimal"');
  await activate('open.link', true);
  await expect.poll(() => document.activeElement?.tagName).toBe('INPUT');
});
