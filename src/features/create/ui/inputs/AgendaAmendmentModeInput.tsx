import { useId } from 'react';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import {
  FormControlRadioGroup,
  FormControlRadioGroupItem,
} from '@/features/shared/ui/form/FormControls';

const modes = ['none', 'existing', 'quick'] as const;
export type AgendaAmendmentMode = (typeof modes)[number];

const labels = {
  none: 'features.events.agendaBatch.noAmendment',
  existing: 'features.events.agendaBatch.chooseAmendment',
  quick: 'features.events.agendaBatch.quickAmendment',
};

export function AgendaAmendmentModeInput({
  value,
  onChange,
}: {
  value: AgendaAmendmentMode;
  onChange: (mode: AgendaAmendmentMode) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const labelId = `${id}-label`;
  const hintId = `${id}-hint`;

  return (
    <div className="space-y-2">
      <p id={labelId} className="text-sm font-medium">
        {t('features.events.agendaBatch.amendmentMode')}
      </p>
      <FormControlRadioGroup
        name={id}
        value={value}
        onValueChange={nextValue => {
          const mode = modes.find(option => option === nextValue);
          if (mode) onChange(mode);
        }}
        aria-labelledby={labelId}
        aria-describedby={value === 'quick' ? hintId : undefined}
      >
        {modes.map(mode => {
          const optionId = `${id}-${mode}`;

          return (
            <div key={mode} className="flex items-center gap-2">
              <FormControlRadioGroupItem
                id={optionId}
                value={mode}
                data-action-id="create.agenda-amendment-mode.select.option"
                className="shrink-0"
              />
              <label htmlFor={optionId} className="cursor-pointer text-sm">
                {t(labels[mode])}
              </label>
            </div>
          );
        })}
      </FormControlRadioGroup>
      {value === 'quick' && (
        <p id={hintId} className="text-muted-foreground text-sm">
          {t('features.events.agendaBatch.quickAmendmentHint')}
        </p>
      )}
    </div>
  );
}
