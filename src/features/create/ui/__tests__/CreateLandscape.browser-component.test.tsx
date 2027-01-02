import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import '@/styles.css';
import { PageFrame } from '@/layout/page-frame';
import { CreateFormShellView } from '../CreateFormShellView';

vi.mock('../CreateStepRenderer', () => ({
  CreateStepRenderer: ({ step }: { step: { label: string } }) => (
    <div style={{ height: step.label === 'Titel' ? 600 : 980 }}>
      <input aria-label={step.label} style={{ height: 44 }} />
    </div>
  ),
}));
vi.mock('../../hooks/useFormStyleSelectorController', () => ({
  useFormStyleSelectorController: () => ({ selectedFormStyle: 'auto', handleStyleChange: vi.fn() }),
}));
vi.mock('../CreateSubmissionOverlay', () => ({ CreateSubmissionOverlay: () => null }));

function CreateExample() {
  const [index, setIndex] = useState(0);
  return (
    <div style={{ '--app-shell-mobile-bottom-offset': '64px' } as React.CSSProperties}>
      <PageFrame frame="contained">
        <CreateFormShellView
          title="Neues Todo erstellen"
          entityType="todo"
          selectedFormStyle="auto"
          isCarouselLayout
          steps={['Titel', 'Einstellungen'].map(label => ({
            label,
            isValid: () => true,
            fields: [],
          }))}
          currentStep={index}
          isSubmitting={false}
          onFormStyleChange={vi.fn()}
          onStepChange={setIndex}
          onSubmit={vi.fn()}
          submission={{
            status: 'idle',
            target: null,
            error: null,
            progressSteps: [],
            onBack: vi.fn(),
            onRetry: vi.fn(),
          }}
        />
      </PageFrame>
    </div>
  );
}

it('keeps the active step reachable above the action bar when rotating a short phone', async () => {
  await page.viewport(667, 375);
  const { container } = render(<CreateExample />);
  const next = container.querySelector<HTMLButtonElement>('[data-create-action=next-step]')!;
  const bar = container.querySelector<HTMLElement>('[data-create-action-bar]')!;
  const visibleField = () => {
    const rect = screen.getByRole('textbox').getBoundingClientRect();
    const actions = bar.getBoundingClientRect();
    return (
      rect.left >= 0 &&
      rect.right <= innerWidth &&
      rect.top >= 0 &&
      rect.bottom <= actions.top &&
      actions.bottom <= innerHeight - 63
    );
  };
  await expect.poll(visibleField).toBe(true);
  expect(document.documentElement.scrollHeight).toBeLessThan(980);
  await expect.poll(() => next.disabled).toBe(false);
  window.scrollTo(0, 400);
  fireEvent.click(next);
  await expect
    .poll(() => screen.getByRole('textbox').getAttribute('aria-label'))
    .toBe('Einstellungen');
  await expect.poll(visibleField).toBe(true);
  await page.viewport(390, 844);
  await expect.poll(visibleField).toBe(true);
  expect(document.documentElement.scrollWidth).toBe(innerWidth);
});
