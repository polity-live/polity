import '@/styles.css';
import { cleanup, render } from '@testing-library/react';
import { afterEach, it, expect } from 'vitest';
import { useLanguageStore } from '@/features/shared/global-state/language.store';
import { TodoTimestamps } from '../TodoTimestamps';

const original = useLanguageStore.getState().language;
afterEach(() => {
  cleanup();
  useLanguageStore.setState({ language: original });
});

it.each(['de', 'en'] as const)(
  'keeps task dates readable on narrow and wide surfaces in %s',
  language => {
    useLanguageStore.setState({ language });
    const date = new Date(2027, 8, 22, 17, 45).getTime();
    const content = (
      <TodoTimestamps todo={{ created_at: date, updated_at: date, completed_at: date }} />
    );
    const { container, rerender } = render(<div style={{ width: 260 }}>{content}</div>);
    const list = container.querySelector('dl')!;
    const values = Array.from(list.querySelectorAll('dd'));
    expect(values).toHaveLength(3);
    expect(values[0].textContent).toContain(language === 'de' ? '17:45' : '5:45');
    expect(list.scrollWidth).toBeLessThanOrEqual(list.clientWidth);
    expect(values[1].getBoundingClientRect().top).toBeGreaterThan(
      values[0].getBoundingClientRect().top
    );
    rerender(<div style={{ width: 700 }}>{content}</div>);
    expect(values[1].getBoundingClientRect().left).toBeGreaterThan(
      values[0].getBoundingClientRect().right
    );
    expect(list.scrollWidth).toBeLessThanOrEqual(list.clientWidth);
  }
);
