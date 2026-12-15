import { useTranslation } from '@/features/shared/hooks/use-translation';
import { Avatar, AvatarFallback, AvatarImage } from '@/features/shared/ui/ui/avatar';
import type { AgendaCardPerson } from '../logic/agendaUiHelpers';

export function AgendaPersonAttribution({ person }: { person: AgendaCardPerson }) {
  const { t } = useTranslation();
  const initials = person.name
    .replace(/^@/, '')
    .split(/\s+/)
    .slice(0, 2)
    .map(part => part.charAt(0).toUpperCase())
    .join('');

  return (
    <div className="text-muted-foreground flex min-w-0 items-center gap-2 text-sm">
      <Avatar className="h-6 w-6">
        <AvatarImage src={person.avatar} alt="" />
        <AvatarFallback className="text-xs">{initials}</AvatarFallback>
      </Avatar>
      <span className="truncate">
        {person.roleKey
          ? t('features.events.agenda.leadBy', { role: t(person.roleKey), name: person.name })
          : t('features.events.agenda.by', { name: person.name })}
      </span>
    </div>
  );
}
