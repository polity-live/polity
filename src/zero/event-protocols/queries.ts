import { defineQuery } from '@rocicorp/zero';
import { z } from 'zod';
import {
  applyEventManagerQueryAccess,
  applyEventMinutesQueryAccess,
  applyEventQueryAccess,
  whereConfirmedEventParticipant,
} from '../rbac/query-access';
import { zql } from '../schema';
import { protocolEventInput, protocolNoteInput } from './schema';

const eventManager = (query: typeof zql.event, userID: string) =>
  applyEventManagerQueryAccess(applyEventQueryAccess(query, userID), userID);
const minutesEditor = (query: typeof zql.event, userID: string, eventId: string) =>
  applyEventMinutesQueryAccess(applyEventQueryAccess(query, userID), userID, eventId);

export function protocolParticipant(query: typeof zql.event, userID: string) {
  return whereConfirmedEventParticipant(applyEventQueryAccess(query, userID), userID);
}

export const eventProtocolQueries = {
  managerAccess: defineQuery(protocolEventInput, ({ args, ctx: { userID } }) =>
    eventManager(zql.event, userID).where('id', args.eventId).one()
  ),
  minutesAccess: defineQuery(protocolEventInput, ({ args, ctx: { userID } }) =>
    minutesEditor(zql.event, userID, args.eventId).where('id', args.eventId).one()
  ),
  draft: defineQuery(protocolEventInput, ({ args, ctx: { userID } }) =>
    zql.event_protocol
      .where('event_id', args.eventId)
      .where(({ or, exists }) =>
        or(
          exists('event', query => eventManager(query, userID)),
          exists('event', query => minutesEditor(query, userID, args.eventId))
        )
      )
      .one()
  ),
  note: defineQuery(protocolNoteInput, ({ args, ctx: { userID } }) =>
    zql.event_protocol_note
      .where('event_id', args.eventId)
      .where('agenda_item_id', args.agendaItemId)
      .where(({ or, exists }) =>
        or(
          exists('event', query => eventManager(query, userID)),
          exists('event', query => minutesEditor(query, userID, args.eventId))
        )
      )
      .one()
  ),
  latestPublished: defineQuery(
    protocolEventInput.extend({ version: z.number().int().positive().optional() }),
    ({ args, ctx: { userID } }) => {
      const history = zql.event_protocol_version
        .where('event_id', args.eventId)
        .where(({ or, exists }) =>
          or(
            exists('event', query => eventManager(query, userID)),
            exists('event', query => protocolParticipant(query, userID))
          )
        );
      return args.version === undefined
        ? history.orderBy('version', 'desc').one()
        : history.where('version', args.version).one();
    }
  ),
  workspaceState: defineQuery(protocolEventInput, ({ args, ctx: { userID } }) =>
    zql.event_protocol
      .where('event_id', args.eventId)
      .where(({ and, or, cmp, exists }) =>
        or(
          exists('event', query => eventManager(query, userID)),
          exists('event', query => minutesEditor(query, userID, args.eventId)),
          and(
            cmp('phase', '!=', 'draft'),
            exists('event', query => protocolParticipant(query, userID))
          )
        )
      )
      .one()
  ),
  agenda: defineQuery(protocolEventInput, ({ args, ctx: { userID } }) =>
    applyEventQueryAccess(zql.event, userID)
      .where('id', args.eventId)
      .related('agenda_items', items =>
        items
          .orderBy('order_index', 'asc')
          .orderBy('id', 'asc')
          .related('lead_user', person =>
            person.where('visibility', 'IN', ['public', 'authenticated'])
          )
          .related('speaker_list', list =>
            list
              .orderBy('order_index', 'asc')
              .orderBy('id', 'asc')
              .related('user', person =>
                person.where('visibility', 'IN', ['public', 'authenticated'])
              )
          )
          .related('votes', vote => vote.where('visibility', 'IN', ['public', 'authenticated']))
          .related('election', election =>
            election.where('visibility', 'IN', ['public', 'authenticated'])
          )
      )
      .one()
  ),
};
