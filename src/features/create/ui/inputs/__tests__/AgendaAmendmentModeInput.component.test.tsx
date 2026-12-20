/* @vitest-environment jsdom */

import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { AgendaAmendmentModeInput } from '../AgendaAmendmentModeInput';

vi.mock('@/features/shared/hooks/use-translation', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

it('offers existing and quick amendments and describes the quick choice when selected', async () => {
  const user = userEvent.setup();
  const onChange = vi.fn();
  const { rerender } = render(<AgendaAmendmentModeInput value="none" onChange={onChange} />);
  const group = screen.getByRole('radiogroup', {
    name: 'features.events.agendaBatch.amendmentMode',
  });
  expect(group.getAttribute('aria-describedby')).toBeNull();
  const none = screen.getByRole('radio', {
    name: 'features.events.agendaBatch.noAmendment',
  });
  const existing = screen.getByRole('radio', {
    name: 'features.events.agendaBatch.chooseAmendment',
  });
  await user.tab();
  expect(document.activeElement).toBe(none);
  await user.keyboard('{ArrowRight}');
  expect(document.activeElement).toBe(existing);
  await user.keyboard(' ');
  expect(onChange).toHaveBeenLastCalledWith('existing');
  fireEvent.click(
    screen.getByRole('radio', { name: 'features.events.agendaBatch.quickAmendment' })
  );
  expect(onChange).toHaveBeenLastCalledWith('quick');
  rerender(<AgendaAmendmentModeInput value="quick" onChange={onChange} />);
  const hint = screen.getByText('features.events.agendaBatch.quickAmendmentHint');
  expect(group.getAttribute('aria-describedby')).toBe(hint.id);
});
