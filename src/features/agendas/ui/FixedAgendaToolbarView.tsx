import { Toolbar } from '@/features/shared/ui/layout';

export function FixedAgendaToolbarView({
  children,
  ...props
}: React.ComponentProps<typeof Toolbar>) {
  return (
    <Toolbar data-agenda-toolbar {...props}>
      {children}
    </Toolbar>
  );
}
