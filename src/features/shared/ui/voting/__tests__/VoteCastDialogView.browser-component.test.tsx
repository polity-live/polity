import { render, screen } from '@testing-library/react';
import { useState } from 'react';
import { expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';

import '@/styles.css';
import { VoteCastDialogView } from '../VoteCastDialogView';

function Ballot() {
  const [selected, select] = useState<string[]>([]);
  return (
    <VoteCastDialogView
      open
      phase="indication"
      step="choice"
      title="Sitzungsleitung für das Mobilitätsforum"
      candidates={[
        { id: 'mara', name: 'Mara Schneider' },
        { id: 'jonas', name: 'Jonas Keller' },
      ]}
      maxVotes={1}
      selectedCandidateIds={selected}
      selectedChoiceId={null}
      labels={{
        castVote: 'Stimme abgeben',
        confirm: 'Bestätigen',
        cancel: 'Abbrechen',
        confirmWithPassword: 'Mit PIN bestätigen',
        yourChoice: 'Deine Wahl',
      }}
      onToggleCandidate={id => select([id])}
      onSelectChoice={vi.fn()}
      onConfirm={vi.fn()}
      onCancel={vi.fn()}
      onOpenChange={vi.fn()}
      onPasswordSubmit={vi.fn()}
    />
  );
}

it.each([320, 1280])(
  'keeps the next candidate in place after selecting a person at %i px',
  async width => {
    await page.viewport(width, 800);
    render(<Ballot />);
    const dialog = screen.getByRole('dialog');
    const next = screen.getByRole('button', { name: 'Jonas Keller' });
    const confirm = screen.getByRole('button', { name: 'Bestätigen' }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    await document.fonts.ready;
    await Promise.allSettled(
      dialog
        .getAnimations({ subtree: true })
        .filter(a => a.effect?.getTiming().iterations !== Infinity)
        .map(a => a.finished)
    );
    const target = () => {
      const { x, y, width, height } = next.getBoundingClientRect();
      return [x, y, width, height].map(n => Math.round(n));
    };
    await expect.poll(() => next.getBoundingClientRect().width).toBeGreaterThan(220);
    const position = target();
    await page.getByRole('button', { name: 'Mara Schneider' }).click();
    expect(screen.getByText('Deine Wahl')).toBeTruthy();
    expect(confirm.disabled).toBe(false);
    await expect.poll(target).toEqual(position);
    expect(dialog.scrollWidth).toBe(dialog.clientWidth);
    expect(dialog.querySelector('[data-slot="dialog-close"]')?.clientWidth).toBeGreaterThanOrEqual(
      44
    );
  }
);
