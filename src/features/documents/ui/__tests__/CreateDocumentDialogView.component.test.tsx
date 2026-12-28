/* @vitest-environment jsdom */

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CreateDocumentDialogView } from '../CreateDocumentDialogView';

vi.mock('@/features/shared/hooks/use-translation', () => ({ translate: (key: string) => key }));

afterEach(cleanup);

describe('CreateDocumentDialogView', () => {
  it('opens and submits a titled document through stable disabled-aware actions', () => {
    const onCreate = vi.fn();
    const onTitleChange = vi.fn();
    const { container } = render(
      <CreateDocumentDialogView
        groupName="Council"
        hasError={false}
        isCreating={false}
        isOpen
        onCreate={onCreate}
        onKeyDown={vi.fn()}
        onOpenChange={vi.fn()}
        onTitleChange={onTitleChange}
        title="Policy"
      />
    );
    const open = container.querySelector<HTMLElement>('[data-action-id="documents.create.open"]')!;
    const submit = document.querySelector<HTMLElement>(
      '[data-action-id="documents.create.submit"]'
    )!;
    open.focus();
    fireEvent.keyDown(open, { key: 'Enter' });
    submit.focus();
    fireEvent.keyDown(submit, { key: 'Enter' });
    fireEvent.click(submit);
    expect(onCreate).toHaveBeenCalledOnce();
    const input = screen.getByRole('textbox', {
      name: 'generated.inline.0407_document_title_73ee9605',
    });
    fireEvent.change(input, { target: { value: 'Updated' } });
    expect(onTitleChange).toHaveBeenCalledWith('Updated');
  });

  it('links the rejection to the title and restores focus after saving ends', () => {
    const props = {
      isOpen: true,
      onCreate: vi.fn(),
      onKeyDown: vi.fn(),
      onOpenChange: vi.fn(),
      onTitleChange: vi.fn(),
      title: 'Council briefing',
    };
    const { rerender } = render(
      <CreateDocumentDialogView {...props} isCreating hasError={false} />
    );

    rerender(<CreateDocumentDialogView {...props} isCreating={false} hasError />);
    const input = screen.getByDisplayValue(props.title);
    const error = screen.getByRole('alert');

    expect(document.activeElement).toBe(input);
    expect(input.getAttribute('aria-describedby')).toBe(error.id);
  });
});
