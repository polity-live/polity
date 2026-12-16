import type { TodoWithRelationsRow } from '@/zero/todos/queries';

export type TodoStatus = 'pending' | 'in_progress' | 'completed' | 'cancelled';

export function isTodoStatus(status: string | null | undefined): status is TodoStatus {
  return (
    status === 'pending' ||
    status === 'in_progress' ||
    status === 'completed' ||
    status === 'cancelled'
  );
}

export type TodoTab = 'all' | TodoStatus | 'archived';
export type TodoPriority = 'low' | 'medium' | 'high' | 'urgent';

export interface TodoKanbanQuery {
  query: string;
  status?: TodoStatus;
}

export interface TodoFormData {
  title: string;
  description: string;
  status: TodoStatus;
  priority: TodoPriority;
  dueDate: string;
  dueTime: string;
}

export type Todo = TodoWithRelationsRow;
