import type { Transaction } from '@rocicorp/zero';
import { applyEventQueryAccess } from '../rbac/query-access';
import { zql, type Schema } from '../schema';

export async function readEventNotificationAudience(
  tx: Transaction<Schema>,
  eventId: string,
  senderId: string
): Promise<string[]> {
  const participants = await tx.run(
    zql.event_participant
      .where('event_id', eventId)
      .where('status', 'IN', ['active', 'confirmed', 'member', 'admin'])
  );
  const ids = [...new Set((participants ?? []).map(row => row.user_id))].filter(
    (id): id is string => !!id && id !== senderId
  );
  const event = zql.event.where('id', eventId);
  const readable = await Promise.all(
    ids.map(async id => ({
      id,
      event: await tx.run(applyEventQueryAccess(event, id).one()),
    }))
  );
  return readable.filter(row => row.event).map(row => row.id);
}
