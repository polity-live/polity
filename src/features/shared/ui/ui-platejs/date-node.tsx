import type { TDateElement } from 'platejs';
import type { PlateElementProps } from 'platejs/react';

import { PlateElement, useReadOnly } from 'platejs/react';
import { useTranslation } from 'react-i18next';

import { Calendar } from '@/features/shared/ui/ui/calendar.tsx';
import { Popover, PopoverContent, PopoverTrigger } from '@/features/shared/ui/ui/popover.tsx';

export function DateElement(props: PlateElementProps<TDateElement>) {
  const { editor, element } = props;
  const { t } = useTranslation();
  const readOnly = useReadOnly();

  const dateClassName = 'bg-muted text-muted-foreground w-fit rounded-sm px-1';
  const parsedDate = element.date ? new Date(element.date) : undefined;
  const selectedDate = parsedDate && Number.isFinite(parsedDate.getTime()) ? parsedDate : undefined;
  let dateLabel: string = t('dateElement.pickDate');

  if (selectedDate) {
    const today = new Date();
    const isToday = selectedDate.toDateString() === today.toDateString();
    const isYesterday =
      new Date(today.setDate(today.getDate() - 1)).toDateString() === selectedDate.toDateString();
    const isTomorrow =
      new Date(today.setDate(today.getDate() + 2)).toDateString() === selectedDate.toDateString();

    if (isToday) dateLabel = t('dateElement.today');
    else if (isYesterday) dateLabel = t('dateElement.yesterday');
    else if (isTomorrow) dateLabel = t('dateElement.tomorrow');
    else {
      dateLabel = selectedDate.toLocaleDateString(undefined, {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });
    }
  }

  if (readOnly) {
    return (
      <span className={dateClassName} contentEditable={false} draggable>
        {dateLabel}
      </span>
    );
  }

  return (
    <PlateElement
      {...props}
      className="inline-block"
      attributes={{
        ...props.attributes,
        contentEditable: false,
      }}
    >
      <Popover>
        <PopoverTrigger asChild>
          <button type="button" className={`${dateClassName} cursor-pointer`} draggable>
            {dateLabel}
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0">
          <Calendar
            selected={selectedDate}
            defaultMonth={selectedDate}
            onSelect={date => {
              if (!date) return;

              editor.tf.setNodes({ date: date.toDateString() }, { at: element });
            }}
            mode="single"
            autoFocus
          />
        </PopoverContent>
      </Popover>
      {props.children}
    </PlateElement>
  );
}
