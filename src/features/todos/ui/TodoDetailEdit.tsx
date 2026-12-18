import { useId } from 'react';
import { DescriptionEditor } from '@/features/shared/ui/form/DescriptionEditor';
import { featureThemeClassName } from '@/features/shared/theme';
import {
  FormControlLabel,
  FormControlSelect,
  FormControlSelectContent,
  FormControlSelectItem,
  FormControlSelectTrigger,
  FormControlSelectValue,
} from '@/features/shared/ui/form';
import { Circle, Clock, CheckCircle2, XCircle, Flag, AlertCircle } from 'lucide-react';
import { TodoFormData, TodoStatus, TodoPriority, TodoLinkSource } from '../types/todo.types';
import { translate as translateText } from '@/features/shared/hooks/use-translation';
import { TodoDeadlineInput } from '@/features/create/ui/inputs/TodoDeadlineInput';
import { TodoLinkEditor } from './TodoLinkEditor';

interface TodoDetailEditProps {
  formData: TodoFormData;
  todo?: TodoLinkSource;
  onUpdate: (updates: Partial<TodoFormData>) => void;
  isTutorialTodo?: boolean;
}

export function TodoDetailEdit({
  formData,
  todo,
  onUpdate,
  isTutorialTodo = false,
}: TodoDetailEditProps) {
  const statusId = useId();
  const priorityId = useId();
  const descriptionId = useId();

  return (
    <div className="space-y-6">
      {/* Status and Priority */}
      <div className="grid grid-cols-2 gap-4">
        <div>
          <FormControlLabel htmlFor={statusId} className="mb-2 block text-sm font-medium">
            {translateText('generated.inline.0688_status_bae7d5be')}
          </FormControlLabel>
          <div data-tutorial-anchor={isTutorialTodo ? 'todo-status-in-progress' : undefined}>
            <FormControlSelect
              value={formData.status}
              onValueChange={(v: TodoStatus) => onUpdate({ status: v })}
              data-action-id="todos.detail-edit.status.select"
            >
              <FormControlSelectTrigger
                id={statusId}
                data-action-id="todos.detail-edit.status.select"
              >
                <FormControlSelectValue />
              </FormControlSelectTrigger>
              <FormControlSelectContent>
                <FormControlSelectItem
                  value="pending"
                  data-action-id="todos.detail-edit.status.pending"
                >
                  <div className="flex items-center gap-2">
                    <Circle className="h-4 w-4" />
                    {translateText('generated.inline.0370_pending_96f608c1')}
                  </div>
                </FormControlSelectItem>
                <FormControlSelectItem
                  value="in_progress"
                  data-action-id="todos.detail-edit.status.in-progress"
                >
                  <div className="flex items-center gap-2">
                    <Clock className="h-4 w-4" />
                    {translateText('generated.inline.1168_in_progress_f61eadaf')}
                  </div>
                </FormControlSelectItem>
                <FormControlSelectItem
                  value="completed"
                  data-action-id="todos.detail-edit.status.completed"
                >
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4" />
                    {translateText('generated.inline.0057_completed_1798b3ba')}
                  </div>
                </FormControlSelectItem>
                <FormControlSelectItem
                  value="cancelled"
                  data-action-id="todos.detail-edit.status.cancelled"
                >
                  <div className="flex items-center gap-2">
                    <XCircle className="h-4 w-4" />
                    {translateText('generated.inline.1169_cancelled_a1bf92ef')}
                  </div>
                </FormControlSelectItem>
              </FormControlSelectContent>
            </FormControlSelect>
          </div>
        </div>

        <div>
          <FormControlLabel htmlFor={priorityId} className="mb-2 block text-sm font-medium">
            {translateText('generated.inline.0637_priority_886cbff9')}
          </FormControlLabel>
          <FormControlSelect
            value={formData.priority}
            onValueChange={(v: TodoPriority) => onUpdate({ priority: v })}
            data-action-id="todos.detail-edit.priority.select"
          >
            <FormControlSelectTrigger
              id={priorityId}
              data-action-id="todos.detail-edit.priority.select"
            >
              <FormControlSelectValue />
            </FormControlSelectTrigger>
            <FormControlSelectContent>
              <FormControlSelectItem value="low" data-action-id="todos.detail-edit.priority.low">
                <div className="flex items-center gap-2">
                  <Flag className={featureThemeClassName('eventCancelEventDialogInfoIcon')} />
                  {translateText('generated.inline.0638_low_a124947c')}
                </div>
              </FormControlSelectItem>
              <FormControlSelectItem
                value="medium"
                data-action-id="todos.detail-edit.priority.medium"
              >
                <div className="flex items-center gap-2">
                  <Flag
                    className={featureThemeClassName('agendaAgendaElectionSectionWarningIcon')}
                  />
                  {translateText('generated.inline.0639_medium_d404968e')}
                </div>
              </FormControlSelectItem>
              <FormControlSelectItem value="high" data-action-id="todos.detail-edit.priority.high">
                <div className="flex items-center gap-2">
                  <Flag className={featureThemeClassName('positionPositionsTableWarningIcon')} />
                  {translateText('generated.inline.0640_high_b1a5954a')}
                </div>
              </FormControlSelectItem>
              <FormControlSelectItem
                value="urgent"
                data-action-id="todos.detail-edit.priority.urgent"
              >
                <div className="flex items-center gap-2">
                  <AlertCircle
                    className={featureThemeClassName('paymentSubscriptionStatusDangerIcon')}
                  />
                  {translateText('generated.inline.0641_urgent_ecb26f46')}
                </div>
              </FormControlSelectItem>
            </FormControlSelectContent>
          </FormControlSelect>
        </div>
      </div>

      {/* Description */}
      <div>
        <FormControlLabel htmlFor={descriptionId} className="mb-2 block text-sm font-medium">
          {translateText('generated.inline.0030_description_55f8ebc8')}
        </FormControlLabel>
        <DescriptionEditor
          id={descriptionId}
          ariaLabel={translateText('generated.inline.0030_description_55f8ebc8')}
          value={formData.description}
          onChange={value => onUpdate({ description: value })}
          placeholder={translateText('generated.inline.1170_add_a_description_8c1d830e')}
        />
      </div>

      <TodoDeadlineInput
        dueDate={formData.dueDate}
        dueTime={formData.dueTime}
        onChange={onUpdate}
      />
      <TodoLinkEditor
        current={todo}
        links={formData.links}
        onChange={links => onUpdate({ links })}
      />
    </div>
  );
}
