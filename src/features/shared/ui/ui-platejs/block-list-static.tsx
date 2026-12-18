import type { TListElement } from 'platejs';
import type { RenderStaticNodeWrapper } from 'platejs';
import type { SlateRenderElementProps } from 'platejs/static';

import { isOrderedList } from '@platejs/list';
import { CheckIcon } from 'lucide-react';

import { translate as translateText } from '@/features/shared/hooks/use-translation';
import { cn } from '@/features/shared/utils/utils.ts';

const config: Record<
  string,
  {
    Li: React.FC<SlateRenderElementProps>;
    Marker: React.FC<SlateRenderElementProps>;
  }
> = {
  todo: {
    Li: TodoLiStatic,
    Marker: TodoMarkerStatic,
  },
};

export const BlockListStatic: RenderStaticNodeWrapper = props => {
  if (!props.element.listStyleType) return;

  return props => <List {...props} />;
};

function List(props: SlateRenderElementProps) {
  const { listStart, listStyleType } = props.element as TListElement;
  const { Li, Marker } = config[listStyleType] ?? {};
  const List = isOrderedList(props.element) ? 'ol' : 'ul';

  return (
    <List className="relative m-0 p-0" style={{ listStyleType }} start={listStart}>
      {Marker && <Marker {...props} />}
      {Li ? <Li {...props} /> : <li>{props.children}</li>}
    </List>
  );
}

function TodoMarkerStatic(props: SlateRenderElementProps) {
  const checked = props.element.checked as boolean;

  return (
    <div contentEditable={false}>
      <span
        className={cn(
          'border-primary bg-background data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground pointer-events-none absolute top-1 -left-6 size-4 shrink-0 rounded-sm border',
          props.className
        )}
        role="checkbox"
        aria-label={translateText('common.entities.todo')}
        aria-checked={checked}
        aria-readonly="true"
        data-state={checked ? 'checked' : 'unchecked'}
      >
        <span className="flex items-center justify-center text-current">
          {checked && <CheckIcon aria-hidden="true" className="size-4" />}
        </span>
      </span>
    </div>
  );
}

function TodoLiStatic(props: SlateRenderElementProps) {
  return (
    <li
      className={cn(
        'list-none',
        (props.element.checked as boolean) && 'text-muted-foreground line-through'
      )}
    >
      {props.children}
    </li>
  );
}
