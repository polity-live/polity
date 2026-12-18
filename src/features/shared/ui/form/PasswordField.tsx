import type { ComponentProps, ReactNode } from 'react';

import { useTranslation } from '@/features/shared/hooks/use-translation';
import { Input } from '@/features/shared/ui/ui/input';
import { usePasswordFieldController } from '@/features/shared/hooks/usePasswordFieldController';
import { PasswordFieldView } from './PasswordFieldView';

interface PasswordFieldProps extends Omit<ComponentProps<typeof Input>, 'type'> {
  label?: ReactNode;
  labelAction?: ReactNode;
  description?: ReactNode;
  error?: ReactNode;
  invalid?: boolean;
  required?: boolean;
  fieldClassName?: string;
  labelClassName?: string;
  descriptionClassName?: string;
  errorClassName?: string;
  inputClassName?: string;
  onValueChange?: (value: string) => void;
  showPasswordLabel?: string;
  hidePasswordLabel?: string;
}

export function PasswordField({
  label,
  labelAction,
  description,
  error,
  invalid,
  required,
  fieldClassName,
  labelClassName,
  descriptionClassName,
  errorClassName,
  inputClassName,
  onValueChange,
  showPasswordLabel,
  hidePasswordLabel,
  className,
  id,
  onChange,
  ...props
}: PasswordFieldProps) {
  const { t } = useTranslation();

  return (
    <PasswordFieldView
      label={label}
      labelAction={labelAction}
      description={description}
      error={error}
      invalid={invalid}
      required={required}
      fieldClassName={fieldClassName}
      labelClassName={labelClassName}
      descriptionClassName={descriptionClassName}
      errorClassName={errorClassName}
      inputClassName={inputClassName}
      onValueChange={onValueChange}
      showPasswordLabel={showPasswordLabel ?? t('common.accessibility.showPassword')}
      hidePasswordLabel={hidePasswordLabel ?? t('common.accessibility.hidePassword')}
      className={className}
      id={id}
      onChange={onChange}
      {...props}
      {...usePasswordFieldController()}
    />
  );
}
