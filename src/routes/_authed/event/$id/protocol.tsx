import { createFileRoute } from '@tanstack/react-router';
import { EventProtocolPage } from '@/features/events/ui/protocol/EventProtocolPage';

export const Route = createFileRoute('/_authed/event/$id/protocol')({
  component: EventProtocolRoute,
});

function EventProtocolRoute() {
  const { id } = Route.useParams();
  return <EventProtocolPage key={id} eventId={id} />;
}
