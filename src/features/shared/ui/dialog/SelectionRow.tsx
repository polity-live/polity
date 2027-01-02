import { useId, useLayoutEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { translate as t } from '@/features/shared/hooks/use-translation';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/features/shared/ui/ui/tooltip';

/** The disclosure is a sibling of the selection target. Inspecting a name
 * must never start a conversation, send a share or change the selection. */
export function SelectionRow({
  children,
  name,
  detail,
}: {
  children: ReactElement;
  name: string;
  detail?: string | null;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [overflow, setOverflow] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  useLayoutEffect(() => {
    const row = root.current;
    if (!row || expanded) return;
    const labels = Array.from(row.querySelectorAll<HTMLElement>('[data-preview-text]'));
    const measure = () =>
      setOverflow(labels.some(label => label.scrollWidth > label.clientWidth + 1));
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    labels.forEach(label => observer.observe(label));
    return () => observer.disconnect();
  }, [name, detail, expanded]);

  return (
    <div ref={root} data-selection-row="" data-expanded={expanded}>
      <div id={id} className="min-w-0">
        <Tooltip>
          <TooltipTrigger asChild>{children}</TooltipTrigger>
          {overflow && !expanded && (
            <TooltipContent className="max-w-[min(24rem,85vw)] [overflow-wrap:anywhere] whitespace-normal">
              <strong>{name}</strong>
              {detail && <div>{detail}</div>}
            </TooltipContent>
          )}
        </Tooltip>
      </div>
      {overflow && (
        <button
          type="button"
          data-action-id="shared.selection.preview.toggle"
          aria-expanded={expanded}
          aria-controls={id}
          aria-label={
            t(expanded ? 'common.actions.collapse' : 'common.actions.expand') + ' · ' + name
          }
          className="hover:bg-accent grid size-11 place-items-center rounded-lg"
          onMouseDown={event => event.preventDefault()}
          onClick={() => setExpanded(open => !open)}
        >
          <ChevronDown
            aria-hidden="true"
            className="size-4 transition-transform motion-reduce:transition-none"
          />
        </button>
      )}
    </div>
  );
}

export function SelectionLabel({
  name,
  detail,
  badges,
}: {
  name: string;
  detail?: string | null;
  badges?: ReactNode;
}) {
  return (
    <span data-selection-label="">
      <span className="flex min-w-0 items-center gap-2">
        <span data-preview-text="" className="font-semibold">
          {name}
        </span>
        {badges}
      </span>
      {detail && (
        <span data-preview-text="" className="text-muted-foreground text-[0.8125rem]">
          {detail}
        </span>
      )}
    </span>
  );
}
