import { Link } from '@tanstack/react-router';
import { Archive, ArchiveRestore, LayoutGrid, List, Plus } from 'lucide-react';

import { Button } from '@/features/shared/ui/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/features/shared/ui/ui/card';
import {
  translate as translateText,
  useTranslation,
} from '@/features/shared/hooks/use-translation';
import { KanbanBoard } from '@/features/todos/ui/kanban-board.tsx';
import { TodoDetailDialog } from '@/features/todos/ui/todo-detail-dialog.tsx';
import { TodoList } from '@/features/todos/ui/todo-list.tsx';
import { TodosFilters } from '@/features/todos/ui/TodosFilters';
import type { Todo } from '@/features/todos/types/todo.types';

import type { TodoViewMode } from '../types/group.types';
import type { useTodosSectionController } from '../hooks/useTodosSectionController';
import { resolveAppTutorialFixtureValue } from '@/features/app-tutorial/fixture-copy';

interface TodosSectionViewProps extends ReturnType<typeof useTodosSectionController> {
  canManageTodos: boolean;
  groupId: string;
  viewMode: TodoViewMode;
  onViewModeChange: (mode: TodoViewMode) => void;
  onToggleComplete: (todo: Todo) => void;
}

export function TodosSectionView({
  canManageTodos,
  groupId,
  viewMode,
  onViewModeChange,
  onToggleComplete,
  fields,
  quickFilters,
  searchQuery,
  setSearchQuery,
  quickFilterValues,
  setQuickFilterValues,
  toggleQuickFilterValue,
  clearQuickFilter,
  savedFilters,
  saveCustomFilter,
  deleteCustomFilter,
  activeCustomFilterIds,
  toggleCustomFilter,
  filteredTodos,
  hasActiveFilters,
  isDetailDialogOpen,
  selectedTodo,
  onDetailDialogOpenChange,
  onTodoClick,
  archiveMode,
  setArchiveMode,
  archivedCount,
}: TodosSectionViewProps) {
  const { language } = useTranslation();
  const displayTodos = filteredTodos.map(todo =>
    resolveAppTutorialFixtureValue(todo, {
      tutorialRunId: todo.tutorial_run_id,
      language,
    })
  );
  const rawTodoFor = (todo: Todo) =>
    filteredTodos.find(candidate => candidate.id === todo.id) ?? todo;

  return (
    <>
      <Card surface="canvas">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle>{translateText('navigation.primary.todos')}</CardTitle>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                data-action-id="groups.todos.toggle.archive"
                variant={archiveMode === 'archived' ? 'secondary' : 'outline'}
                size="sm"
                onClick={() => setArchiveMode(archiveMode === 'archived' ? 'active' : 'archived')}
              >
                {archiveMode === 'archived' ? (
                  <ArchiveRestore className="mr-2 h-4 w-4" />
                ) : (
                  <Archive className="mr-2 h-4 w-4" />
                )}
                {archiveMode === 'archived'
                  ? translateText('features.todos.archive.showActive')
                  : `${translateText('features.todos.archive.showArchive')} (${archivedCount})`}
              </Button>
              {archiveMode === 'active' ? (
                <div
                  className="flex rounded-md border"
                  role="group"
                  aria-label={translateText('features.todos.title')}
                >
                  <Button
                    data-action-id="groups.todos.select.kanban"
                    variant={viewMode === 'kanban' ? 'secondary' : 'ghost'}
                    aria-label={translateText('features.todos.view.kanban')}
                    aria-pressed={viewMode === 'kanban'}
                    size="sm"
                    className="rounded-r-none border-0"
                    onClick={() => onViewModeChange('kanban')}
                  >
                    <LayoutGrid className="h-4 w-4" />
                  </Button>
                  <Button
                    data-action-id="groups.todos.select.list"
                    variant={viewMode === 'list' ? 'secondary' : 'ghost'}
                    aria-label={translateText('features.todos.view.list')}
                    aria-pressed={viewMode === 'list'}
                    size="sm"
                    className="rounded-l-none border-0"
                    onClick={() => onViewModeChange('list')}
                  >
                    <List className="h-4 w-4" />
                  </Button>
                </div>
              ) : null}
              {canManageTodos ? (
                <Button asChild size="sm">
                  <Link
                    to="/create/todo"
                    search={{
                      groupId,
                      returnSection: 'todos',
                    }}
                  >
                    <Plus className="h-4 w-4" />
                    {translateText('generated.inline.0632_add_task_44e578a5')}
                  </Link>
                </Button>
              ) : null}
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <TodosFilters
            fields={fields}
            searchQuery={searchQuery}
            setSearchQuery={setSearchQuery}
            quickFilters={quickFilters}
            quickFilterValues={quickFilterValues}
            onQuickFilterValuesChange={setQuickFilterValues}
            onQuickFilterToggle={toggleQuickFilterValue}
            onQuickFilterClear={clearQuickFilter}
            savedFilters={savedFilters}
            activeCustomFilterIds={activeCustomFilterIds}
            onCustomFilterToggle={toggleCustomFilter}
            onCustomFilterDelete={deleteCustomFilter}
            onCustomFilterSave={saveCustomFilter}
          />

          {displayTodos.length === 0 ? (
            <p className="text-muted-foreground py-8 text-center">
              {archiveMode === 'archived' && !hasActiveFilters
                ? translateText('features.todos.archive.empty')
                : hasActiveFilters
                  ? translateText(
                      'generated.inline.0114_no_tasks_match_the_current_search_and_filters_48d73ae2'
                    )
                  : translateText(
                      'generated.inline.0115_no_tasks_yet_add_the_first_task_to_get_starte_4ec568a6'
                    )}
            </p>
          ) : viewMode === 'kanban' && archiveMode === 'active' ? (
            <KanbanBoard canManageTodos={canManageTodos} todos={displayTodos} />
          ) : (
            <TodoList
              windowScroll
              canManageTodos={canManageTodos}
              todos={displayTodos}
              onToggleComplete={todo => onToggleComplete(rawTodoFor(todo))}
              onTodoClick={todo => onTodoClick(rawTodoFor(todo))}
            />
          )}
        </CardContent>
      </Card>

      {selectedTodo ? (
        <TodoDetailDialog
          canManageTodos={canManageTodos}
          todo={selectedTodo}
          open={isDetailDialogOpen}
          onOpenChange={onDetailDialogOpenChange}
        />
      ) : null}
    </>
  );
}
