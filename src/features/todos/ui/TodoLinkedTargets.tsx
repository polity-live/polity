import { Calendar, FileText } from 'lucide-react';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import { SmartLink } from '@/features/shared/ui/navigation/SmartLink';
import { TODO_LINK_KINDS } from '../logic/todoLinks';
import type { TodoLinks } from '../types/todo.types';

export function TodoLinkedTargets({ links }: { links?: TodoLinks | null }) {
  const { t } = useTranslation();
  if (!links?.event && !links?.amendment) return null;

  return (
    <ul className="flex min-w-0 flex-wrap gap-x-3 gap-y-1 text-xs">
      {TODO_LINK_KINDS.map(kind => {
        const target = links[kind];
        if (!target) return null;
        const Icon = kind === 'event' ? Calendar : FileText;
        const label = t(`features.todos.links.${kind}`);
        return (
          <li key={kind} className="max-w-full min-w-0">
            <SmartLink
              href={`/${kind}/${target.id}`}
              data-action-id="todos.linked-targets.open.target"
              className="text-muted-foreground hover:text-foreground inline-flex max-w-full items-center gap-1.5 hover:underline"
              onClick={event => event.stopPropagation()}
              onKeyDown={event => event.stopPropagation()}
            >
              <Icon className="size-3.5 shrink-0" aria-hidden />
              <span className="sr-only">{label} </span>
              <span className="truncate">{target.title || label}</span>
            </SmartLink>
          </li>
        );
      })}
    </ul>
  );
}
