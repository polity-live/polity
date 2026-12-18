/* @vitest-environment jsdom */

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SegmentedChoiceField } from '../SegmentedChoiceField';

afterEach(cleanup);

describe('SegmentedChoiceField shape', () => {
  it('uses rounded-corner icon options instead of circular controls', () => {
    render(
      <SegmentedChoiceField
        value="one"
        onValueChange={vi.fn()}
        size="icon"
        options={[
          { value: 'one', label: 'One' },
          { value: 'two', label: 'Two' },
        ]}
      />
    );

    expect(screen.getByRole('button', { name: 'One', pressed: true })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Two', pressed: false })).toBeTruthy();

    for (const button of screen.getAllByRole('button')) {
      expect(button.className).toContain('rounded-md');
      expect(button.className).not.toContain('rounded-full');
    }
  });

  it('maps the selected destructive tone to the danger badge tokens', () => {
    render(
      <SegmentedChoiceField
        value="remove"
        onValueChange={vi.fn()}
        options={[{ value: 'remove', label: 'Remove', tone: 'destructive' }]}
      />
    );

    expect(screen.getByRole('button', { name: 'Remove' }).className).toContain('--badge-danger-bg');
  });
});
