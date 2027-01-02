import { FormControlLabel } from '@/features/shared/ui/form';
import { Button } from '@/features/shared/ui/ui/button';
import { useTranslation } from '@/features/shared/hooks/use-translation';

type TodoStatus = 'pending' | 'in_progress' | 'completed' | 'cancelled';

interface StatusInputProps {
  value: TodoStatus;
  onChange: (status: TodoStatus) => void;
}

export function StatusInput({ value, onChange }: StatusInputProps) {
  const { t } = useTranslation();

  const options: { value: TodoStatus; label: string }[] = [
    { value: 'pending', label: t('pages.create.todo.status.todo') },
    { value: 'in_progress', label: t('pages.create.todo.status.inProgress') },
    { value: 'completed', label: t('pages.create.todo.status.completed') },
  ];

  return (
    <div className="space-y-2">
      <FormControlLabel>{t('pages.create.todo.statusLabel')}</FormControlLabel>
      <div className="grid gap-2 sm:grid-cols-3">
        {options.map(opt => (
          <Button
            data-action-id="create.todo-status.select"
            key={opt.value}
            type="button"
            variant={value === opt.value ? 'default' : 'outline'}
            aria-pressed={value === opt.value}
            className="min-w-0 justify-center wrap-anywhere whitespace-normal"
            onClick={() => onChange(opt.value)}
            data-create-option={opt.value}
          >
            {opt.label}
          </Button>
        ))}
      </div>
    </div>
  );
}
