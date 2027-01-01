import type { Heading } from '@platejs/toc';
import { cva } from 'class-variance-authority';
import type { SlateElementProps } from 'platejs/static';
import { SlateElement } from 'platejs/static';

import { Button } from '@/features/shared/ui/ui/button.tsx';

const headingItemVariants = cva(
  'block h-auto w-full cursor-pointer truncate rounded-none px-0.5 py-1.5 text-left font-medium text-muted-foreground underline decoration-[0.5px] underline-offset-4 hover:bg-accent hover:text-muted-foreground',
  {
    variants: {
      depth: {
        1: 'pl-0.5',
        2: 'pl-[26px]',
        3: 'pl-[50px]',
      },
    },
  }
);

interface TocElementStaticViewProps extends SlateElementProps {
  headingList: Heading[];
  emptyLabel: string;
}

export function TocElementStaticView({
  headingList,
  emptyLabel,
  ...props
}: TocElementStaticViewProps) {
  return (
    <SlateElement {...props} className="mb-1 p-0">
      <div>
        {headingList.length > 0 ? (
          headingList.map(item => (
            <Button
              key={item.id ?? item.path.join('.')}
              type="button"
              variant="ghost"
              className={headingItemVariants({
                depth: item.depth as 1 | 2 | 3,
              })}
              onClick={event => {
                const editor = event.currentTarget.closest('[data-slate-editor="true"]');
                const target = Array.from(editor?.querySelectorAll('[data-block-id]') ?? []).find(
                  heading => heading.getAttribute('data-block-id') === item.id
                );
                target?.scrollIntoView({ block: 'center' });
              }}
            >
              {item.title}
            </Button>
          ))
        ) : (
          <div className="text-muted-foreground text-sm">{emptyLabel}</div>
        )}
      </div>
      {props.children}
    </SlateElement>
  );
}
