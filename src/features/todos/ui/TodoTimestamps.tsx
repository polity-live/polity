import { useTranslation } from '@/features/shared/hooks/use-translation';
import type { Todo } from '../types/todo.types';
import { formatTodoDateTime } from '../utils/todoFormatters';

type Timestamps = Pick<Todo, 'created_at' | 'updated_at' | 'completed_at'>;

export function TodoTimestamps({ todo }: { todo: Timestamps }) {
  const { t } = useTranslation();
  const dates = [
    { label: t('features.todos.detail.created'), value: todo.created_at },
    { label: t('features.todos.detail.updated'), value: todo.updated_at },
  ];
  if (todo.completed_at != null) {
    dates.push({ label: t('features.todos.status.completed'), value: todo.completed_at });
  }
  return (
    <dl
      data-slot="todo-timestamps"
      className="text-muted-foreground @container grid grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))] gap-x-4 gap-y-2 border-t pt-4 text-xs"
    >
      {dates.map(({ label, value }) => (
        <div
          key={label}
          className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 @sm:block"
        >
          <dt className="font-medium">{label}</dt>
          <dd className="text-foreground tabular-nums @sm:mt-1">
            {value == null ? '—' : formatTodoDateTime(value)}
          </dd>
        </div>
      ))}
    </dl>
  );
}
