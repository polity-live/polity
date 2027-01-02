import { useTranslation } from '@/features/shared/hooks/use-translation';
import { isTodoStatus } from '../types/todo.types';
import { TodoStatusIcon } from './TodoStatusIcon';

export function TodoStatusLabel({ status }: { status?: string | null }) {
  const { t } = useTranslation();
  const value = isTodoStatus(status) ? status : 'pending';
  return (
    <div className="flex items-center gap-2">
      <TodoStatusIcon status={value} />
      <span>{t(`features.todos.status.${value}`)}</span>
    </div>
  );
}
