/* @vitest-environment jsdom */

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { type ComponentProps, useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import type { TodoLinks, TodoLinkSource } from '../../types/todo.types';
import { TodoLinkEditor } from '../TodoLinkEditor';

vi.mock('@/features/shared/hooks/use-translation', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  translate: (key: string, values?: { label?: string }) =>
    key === 'features.search.removeItem' ? `Remove ${values?.label}` : key,
}));

vi.mock('@tanstack/react-router', () => ({
  Link: ({
    to,
    resetScroll: _resetScroll,
    ...props
  }: ComponentProps<'a'> & { to: string; resetScroll?: boolean }) => <a href={to} {...props} />,
}));

vi.mock('@/features/shared/hooks/useTypeaheadData', () => {
  const events = [{ id: 'event-2', entityType: 'event', label: 'New event' }];
  const amendments = [
    { id: 'amendment-2', entityType: 'amendment', label: 'New amendment' },
    { id: 'private-amendment', entityType: 'amendment', label: 'Private amendment title' },
  ];
  return {
    useTypeaheadData: ({ entityTypes }: { entityTypes: string[] }) => ({
      items: entityTypes.includes('event') ? events : amendments,
    }),
  };
});

afterEach(cleanup);

function renderEditor(current?: TodoLinkSource) {
  const onChange = vi.fn();
  function Editor() {
    const [links, setLinks] = useState<TodoLinks>({});
    return (
      <TodoLinkEditor
        current={current}
        links={links}
        onChange={nextLinks => {
          setLinks(nextLinks);
          onChange(nextLinks);
        }}
      />
    );
  }

  render(<Editor />);
  return onChange;
}

const eventLabel = 'features.todos.links.fieldLabel.event';
const amendmentLabel = 'features.todos.links.fieldLabel.amendment';
const hiddenLabel = 'features.todos.links.hidden';

function selectWithKeyboard(label: string, query: string) {
  const input = screen.getByRole('textbox', { name: label });
  fireEvent.change(input, { target: { value: query } });
  fireEvent.keyDown(input, { key: 'Enter' });
}

it('shows both text fields immediately and clears only the selected target', () => {
  const onChange = renderEditor();

  expect(screen.getByRole('textbox', { name: eventLabel })).toBeTruthy();
  expect(screen.getByRole('textbox', { name: amendmentLabel })).toBeTruthy();
  expect(screen.queryByRole('button')).toBeNull();

  selectWithKeyboard(eventLabel, 'New event');
  selectWithKeyboard(amendmentLabel, 'New amendment');

  expect(screen.getByRole('link', { name: 'New event' }).getAttribute('href')).toBe(
    '/event/event-2'
  );
  expect(screen.getByRole('link', { name: 'New amendment' })).toBeTruthy();
  expect(onChange).toHaveBeenLastCalledWith({
    event: { id: 'event-2', title: 'New event' },
    amendment: { id: 'amendment-2', title: 'New amendment' },
  });

  fireEvent.click(screen.getByRole('button', { name: 'Remove New event' }));
  expect(screen.getByRole<HTMLInputElement>('textbox', { name: eventLabel }).value).toBe('');
  expect(screen.getByRole('link', { name: 'New amendment' })).toBeTruthy();
  expect(onChange).toHaveBeenLastCalledWith({
    event: null,
    amendment: { id: 'amendment-2', title: 'New amendment' },
  });
});

it('shows stored selections immediately and replaces or clears them independently', () => {
  const onChange = renderEditor({
    event_id: 'event-1',
    event: { id: 'event-1', title: 'Old event' },
    amendment_id: 'private-amendment',
  });

  expect(screen.getByRole('link', { name: 'Old event' })).toBeTruthy();
  expect(screen.getByText(hiddenLabel)).toBeTruthy();
  expect(screen.queryByRole('link', { name: hiddenLabel })).toBeNull();
  expect(screen.queryByText('Private amendment title')).toBeNull();

  fireEvent.click(screen.getByRole('link', { name: 'Old event' }));
  expect(screen.getByRole('textbox', { name: eventLabel })).toBeTruthy();
  selectWithKeyboard(eventLabel, 'New event');
  expect(screen.getByRole('link', { name: 'New event' })).toBeTruthy();
  expect(screen.getByText(hiddenLabel)).toBeTruthy();
  expect(onChange).toHaveBeenLastCalledWith({ event: { id: 'event-2', title: 'New event' } });

  fireEvent.click(screen.getByRole('button', { name: `Remove ${hiddenLabel}` }));
  const amendmentSearch = screen.getByRole<HTMLInputElement>('textbox', { name: amendmentLabel });
  expect(amendmentSearch.value).toBe('');
  fireEvent.focus(amendmentSearch);
  expect(screen.queryByText('Private amendment title')).toBeNull();
  expect(onChange).toHaveBeenLastCalledWith({
    event: { id: 'event-2', title: 'New event' },
    amendment: null,
  });
});

it('reopens an unavailable selection without disclosing its target and can replace it', () => {
  const onChange = renderEditor({ amendment_id: 'private-amendment' });

  fireEvent.click(screen.getByText(hiddenLabel));
  expect(screen.getByRole('textbox', { name: amendmentLabel })).toBeTruthy();
  expect(screen.queryByText('Private amendment title')).toBeNull();
  selectWithKeyboard(amendmentLabel, 'New amendment');

  expect(screen.getByRole('link', { name: 'New amendment' })).toBeTruthy();
  expect(onChange).toHaveBeenLastCalledWith({
    amendment: { id: 'amendment-2', title: 'New amendment' },
  });
});
