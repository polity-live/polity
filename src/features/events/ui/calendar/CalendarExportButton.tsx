import { CalendarExportButton as CalendarExportButtonControl } from '@/features/shared/ui/calendar';
import { downloadICalFile } from '@/features/events/logic/icalExport';
import type { CalendarEvent } from '@/features/events/hooks/useCalendarView';

interface CalendarExportButtonProps {
  events: CalendarEvent[];
  filename?: string;
  iconOnly?: boolean;
  'data-action-id'?: string;
}

function toTimestamp(value: number | string) {
  return typeof value === 'number' ? value : Date.parse(value);
}

export function CalendarExportButton({
  events,
  filename,
  iconOnly,
  'data-action-id': dataActionId,
}: CalendarExportButtonProps) {
  const exportableEvents = events.filter(event => {
    const start = toTimestamp(event.start_date);
    return event.status !== 'cancelled' && Number.isFinite(start) && start !== 0;
  });

  const handleExport = () => {
    const icalEvents = exportableEvents.map(e => ({
      id: e.id,
      title: e.title,
      description: e.description ?? null,
      location_name: e.location ?? null,
      start_date: toTimestamp(e.start_date),
      end_date: toTimestamp(e.end_date),
      creator: e.organizer ? { name: e.organizer.name } : null,
    }));
    downloadICalFile(icalEvents, filename);
  };

  return (
    <CalendarExportButtonControl
      iconOnly={iconOnly}
      disabled={exportableEvents.length === 0}
      onExport={handleExport}
      data-action-id={dataActionId}
    />
  );
}
