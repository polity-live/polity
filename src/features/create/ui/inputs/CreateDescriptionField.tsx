import { useId } from 'react';
import { FormControlLabel } from '@/features/shared/ui/form';
import { DescriptionEditor } from '@/features/shared/ui/form/DescriptionEditor';

interface CreateDescriptionFieldProps {
  label: string;
  hint?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}

export function CreateDescriptionField({ label, hint, ...editor }: CreateDescriptionFieldProps) {
  const id = useId();
  return (
    <div className="space-y-2">
      <FormControlLabel htmlFor={id}>{label}</FormControlLabel>
      {hint && <p className="text-muted-foreground text-xs">{hint}</p>}
      <DescriptionEditor id={id} ariaLabel={label} {...editor} />
    </div>
  );
}
