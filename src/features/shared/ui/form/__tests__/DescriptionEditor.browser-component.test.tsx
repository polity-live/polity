import { render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '@/styles.css';
import { DescriptionEditor } from '../DescriptionEditor';
import { TooltipProvider } from '@/features/shared/ui/ui/tooltip';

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
      <DescriptionEditor label="Beschreibung" value={saved} onChange={onChange} />
    </TooltipProvider>
  );
  const reopened = screen.getByRole('textbox', { name: 'Beschreibung' });
  expect(reopened.textContent).toBe('Wichtiger Hinweis!');
  expect(reopened.querySelector('strong')?.textContent).toContain('Wichtiger Hinweis');
});
