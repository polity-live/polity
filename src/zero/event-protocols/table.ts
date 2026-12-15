import { json, number, string, table } from '@rocicorp/zero';
import type { MutableJSONValue } from '../shared/helpers';
import type { ProtocolSnapshot } from './schema';

export const eventProtocol = table('event_protocol')
  .columns({
    event_id: string(),
    draft_revision: number(),
    document_id: string(),
    phase: string<'draft' | 'suggestions' | 'final_vote' | 'approved'>(),
    workflow_revision: number(),
  })
  .primaryKey('event_id');

export const eventProtocolNote = table('event_protocol_note')
  .columns({
    event_id: string(),
    agenda_item_id: string(),
    content: json<MutableJSONValue>(),
    section_revision: number(),
  })
  .primaryKey('event_id', 'agenda_item_id');

export const eventProtocolVersion = table('event_protocol_version')
  .columns({
    event_id: string(),
    version: number(),
    request_id: string(),
    published_at: number(),
    published_by_id: string().optional(),
    published_by_name: string().optional(),
    content_hash: string(),
    content: json<ProtocolSnapshot>(),
  })
  .primaryKey('event_id', 'version');
