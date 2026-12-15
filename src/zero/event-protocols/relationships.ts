import { relationships } from '@rocicorp/zero';
import { event } from '../events/table';
import { eventProtocol, eventProtocolNote, eventProtocolVersion } from './table';

export const protocolRelationships = [
  relationships(eventProtocol, ({ one }) => ({
    event: one({ sourceField: ['event_id'], destSchema: event, destField: ['id'] }),
  })),
  relationships(eventProtocolNote, ({ one }) => ({
    event: one({ sourceField: ['event_id'], destSchema: event, destField: ['id'] }),
  })),
  relationships(eventProtocolVersion, ({ one }) => ({
    event: one({ sourceField: ['event_id'], destSchema: event, destField: ['id'] }),
  })),
] as const;
