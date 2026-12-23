import { FormControlLabel } from '@/features/shared/ui/form';
import { Calendar } from '@/features/shared/ui/ui/calendar';
import { Button } from '@/features/shared/ui/ui/button';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import { formatLocalDateInput, parseLocalDateInput } from '@/features/shared/logic/localDateTime';
import { CreateInputField } from '@/features/shared/ui/form';

const calendarClassName =
  'max-w-full rounded-lg border p-1 [--cell-size:min(2rem,calc((100cqw_-_0.625rem)/7))] sm:p-3 sm:[--cell-size:min(2rem,calc((100cqw_-_1.625rem)/7))]';

interface DateTimeRangeInputProps {
  startDate: string;
  startTime: string;
  endDate?: string;
  endTime?: string;
  onChange: (field: 'startDate' | 'startTime' | 'endDate' | 'endTime', value: string) => void;
  showEnd?: boolean;
  minDate?: string;
  minTime?: string;
  maxDate?: string;
  maxTime?: string;
  heading?: string;
  hint?: string;
  startDateLabel?: string;
  startTimeLabel?: string;
  endDateLabel?: string;
  endTimeLabel?: string;
  startTimeDisabled?: boolean;
  endTimeDisabled?: boolean;
  timeStep?: number;
}

export function DateTimeRangeInput({
  startDate,
  startTime,
  endDate = '',
  endTime = '',
  onChange,
  showEnd = true,
  minDate = '',
  minTime = '',
  maxDate = '',
  maxTime = '',
  heading,
  hint,
  startDateLabel,
  startTimeLabel,
  endDateLabel,
  endTimeLabel,
  startTimeDisabled = false,
  endTimeDisabled = false,
  timeStep,
}: DateTimeRangeInputProps) {
  const { t } = useTranslation();
  const selectedStartDate = parseLocalDateInput(startDate);
  const selectedEndDate = showEnd ? parseLocalDateInput(endDate) : undefined;
  const minSelectableDate = parseLocalDateInput(minDate);
  const maxSelectableDate = parseLocalDateInput(maxDate);

  const isOutsideSchedulingWindow = (date: Date) => {
    if (minSelectableDate && date.getTime() < minSelectableDate.getTime()) {
      return true;
    }
    if (maxSelectableDate && date.getTime() > maxSelectableDate.getTime()) {
      return true;
    }
    return false;
  };
  const getTimeBoundaryProps = (dateValue: string) => ({
    min: minTime && dateValue === minDate ? minTime : undefined,
    max: maxTime && dateValue === maxDate ? maxTime : undefined,
  });
  const startTimeBoundaryProps = getTimeBoundaryProps(startDate);
  const endTimeBoundaryProps = getTimeBoundaryProps(endDate);

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <FormControlLabel>{heading ?? t('pages.create.event.dateTime')}</FormControlLabel>
        <p className="text-muted-foreground text-sm">
          {hint ?? t('pages.create.event.tips.dateTime')}
        </p>
      </div>
      <div className={showEnd ? 'grid grid-cols-1 gap-4 lg:grid-cols-2' : 'grid grid-cols-1 gap-4'}>
        <div className="border-border/70 bg-background/70 @container min-w-0 space-y-3 rounded-xl border p-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <FormControlLabel>
                {startDateLabel ?? t('pages.create.event.startDate')}
              </FormControlLabel>
              {selectedStartDate ? (
                <Button
                  data-action-id="create.date-time.start-date.clear"
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => onChange('startDate', '')}
                >
                  {t('common.clear')}
                </Button>
              ) : null}
            </div>
            <Calendar
              mode="single"
              selected={selectedStartDate}
              defaultMonth={selectedStartDate}
              onSelect={value => onChange('startDate', formatLocalDateInput(value))}
              className={calendarClassName}
              disabled={date => isOutsideSchedulingWindow(date)}
            />
          </div>
          <CreateInputField
            label={startTimeLabel ?? t('pages.create.event.startTime')}
            hint={t('common.validation.timeHint')}
            type="time"
            value={startTime}
            onValueChange={value => onChange('startTime', value)}
            min={startTimeBoundaryProps.min}
            max={startTimeBoundaryProps.max}
            disabled={startTimeDisabled}
            step={timeStep}
          />
        </div>
        {showEnd ? (
          <div className="border-border/70 bg-background/70 @container min-w-0 space-y-3 rounded-xl border p-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <FormControlLabel>
                  {endDateLabel ?? t('pages.create.event.endDate')}
                </FormControlLabel>
                {selectedEndDate ? (
                  <Button
                    data-action-id="create.date-time.end-date.clear"
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => onChange('endDate', '')}
                  >
                    {t('common.clear')}
                  </Button>
                ) : null}
              </div>
              <Calendar
                mode="single"
                selected={selectedEndDate}
                defaultMonth={selectedEndDate}
                onSelect={value => onChange('endDate', formatLocalDateInput(value))}
                className={calendarClassName}
                disabled={date =>
                  isOutsideSchedulingWindow(date) ||
                  (selectedStartDate ? date.getTime() < selectedStartDate.getTime() : false)
                }
              />
            </div>
            <CreateInputField
              label={endTimeLabel ?? t('pages.create.event.endTime')}
              hint={t('common.validation.timeHint')}
              type="time"
              value={endTime}
              onValueChange={value => onChange('endTime', value)}
              min={endTimeBoundaryProps.min}
              max={endTimeBoundaryProps.max}
              disabled={endTimeDisabled}
              step={timeStep}
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}
