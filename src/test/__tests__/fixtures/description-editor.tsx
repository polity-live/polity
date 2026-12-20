export function DescriptionEditor({
  id,
  label,
  ariaLabel,
  value,
  onChange,
  placeholder,
  disabled,
}: {
  id?: string;
  label?: string;
  ariaLabel?: string;
  value: unknown;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
}) {
  return (
    <textarea
      id={id}
      aria-label={ariaLabel ?? label}
      value={typeof value === 'string' ? value : ''}
      placeholder={placeholder}
      disabled={disabled}
      onChange={event => onChange(event.currentTarget.value)}
    />
  );
}
