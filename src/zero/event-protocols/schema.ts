import { z } from 'zod';
import type { MutableJSONValue } from '../shared/helpers';
import type { VoteResult } from '@/features/vote-cast/logic/computeVoteResults';

export const MAX_PROTOCOL_NOTE_LENGTH = 10_000;

export const protocolEventInput = z.object({ eventId: z.uuid() });
export const protocolNoteInput = protocolEventInput.extend({ agendaItemId: z.uuid() });
export const protocolSuggestionDraft = z.object({
  nativeId: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),
  agendaItemId: z.uuid(),
  sectionRevision: z.number().int().nonnegative(),
  markup: z.string().max(100_000).nullable(),
  title: z.string().trim().max(200).nullish(),
  updatedAt: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
});
export const protocolSuggestionDraftInput = protocolEventInput.extend({
  draft: protocolSuggestionDraft,
});
export type ProtocolSuggestionDraft = z.infer<typeof protocolSuggestionDraft>;
export const saveProtocolNoteInput = protocolNoteInput.extend({
  revision: z.number().int().nonnegative(),
  sectionRevision: z.number().int().nonnegative().optional(),
  content: z.string().max(100_000),
});
export const publishProtocolInput = protocolEventInput.extend({
  revision: z.number().int().nonnegative(),
  previewHash: z.string().regex(/^[a-f0-9]{64}$/),
  requestId: z.uuid(),
});

// oxlint-disable-next-line typescript/consistent-type-definitions -- Part of the JSON snapshot.
export type ProtocolTally = {
  label: string | null;
  count: number;
};

export type ProtocolResult =
  | { kind: 'pending' }
  | { kind: 'vote'; outcome: VoteResult; tallies: ProtocolTally[] }
  | { kind: 'election'; winners: (string | null)[]; tallies: ProtocolTally[] };

// oxlint-disable-next-line typescript/consistent-type-definitions -- Part of the JSON snapshot.
export type ProtocolItem = {
  id: string;
  title: string | null;
  status: string | null;
  activatedAt: number | null;
  completedAt: number | null;
  plannedStartAt?: number | null;
  plannedEndAt?: number | null;
  leadName?: string | null;
  speakers?: {
    id: string;
    name: string | null;
    completed: boolean;
    startAt: number | null;
    endAt: number | null;
  }[];
  note: MutableJSONValue;
  results: ProtocolResult[];
};

const protocolAnchor = z.object({
  blockId: z.string().max(200),
  start: z.number().int().nonnegative(),
  text: z.string().max(MAX_PROTOCOL_NOTE_LENGTH),
});

const protocolReply = z.object({
  id: z.string().min(1).max(128),
  content: z.string().min(1).max(24_000),
});

export type ProtocolAnchor = z.infer<typeof protocolAnchor>;
// oxlint-disable-next-line typescript/consistent-type-definitions -- Stored as a JSON object in event_protocol_entry.
export type ProtocolThread = {
  nativeId: string;
  title?: string;
  resolved: boolean;
  anchors: ProtocolAnchor[];
  replies: (z.infer<typeof protocolReply> & {
    userId: string;
    name: string | null;
    createdAt: number;
    edited: boolean;
  })[];
};

export const protocolWorkflowAction = z.discriminatedUnion('action', [
  z.object({ action: z.literal('beginSuggestions') }),
  z.object({
    action: z.literal('comment'),
    agendaItemId: z.uuid(),
    content: z.string().trim().min(1).max(4000),
  }),
  z.object({
    action: z.literal('suggest'),
    agendaItemId: z.uuid(),
    sectionRevision: z.number().int().nonnegative(),
    suggestionRevision: z.number().int().nonnegative(),
    content: z.string().max(100_000),
    markup: z.string().max(100_000),
    nativeId: z.string().min(1).max(128),
    title: z.string().trim().max(200).optional(),
  }),
  z.object({
    action: z.literal('saveDiscussion'),
    agendaItemId: z.uuid(),
    nativeId: z.string().min(1).max(128),
    entryId: z.uuid().optional(),
    title: z.string().trim().max(200).optional(),
    resolved: z.boolean().optional(),
    anchors: z.array(protocolAnchor).max(100).default([]),
    replies: z.array(protocolReply).max(20).default([]),
    removedReplyIds: z.array(z.string().max(128)).max(20).default([]),
  }),
  z.object({
    action: z.literal('saveVersion'),
    title: z.string().trim().min(1).max(200),
    revision: z.number().int(),
  }),
  z.object({
    action: z.literal('renameVersion'),
    title: z.string().trim().min(1).max(200),
    versionId: z.uuid(),
  }),
  z.object({
    action: z.literal('restoreVersion'),
    versionId: z.uuid(),
    revision: z.number().int(),
  }),
  z.object({ action: z.literal('withdraw'), entryId: z.uuid() }),
  z.object({ action: z.literal('startProposalVote'), entryId: z.uuid() }),
  z.object({
    action: z.literal('submitFinal'),
    revision: z.number().int().nonnegative(),
    previewHash: z.string().regex(/^[a-f0-9]{64}$/),
  }),
  z.object({
    action: z.literal('cast'),
    roundId: z.uuid(),
    choice: z.enum(['yes', 'no', 'abstain']),
  }),
  z.object({
    action: z.literal('offlineTally'),
    roundId: z.uuid(),
    yes: z.number().int().nonnegative(),
    no: z.number().int().nonnegative(),
    abstain: z.number().int().nonnegative(),
  }),
  z.object({ action: z.literal('close'), roundId: z.uuid() }),
]);

export const protocolWorkflowInput = protocolEventInput.and(protocolWorkflowAction);

export type ProtocolWorkflowInput = z.infer<typeof protocolWorkflowInput>;
export type ProtocolWorkflowAction = z.infer<typeof protocolWorkflowAction>;
export type ProtocolChoice = 'yes' | 'no' | 'abstain';

// oxlint-disable-next-line typescript/consistent-type-definitions -- Stored as a JSON object in event_protocol_version.
export type ProtocolSnapshot = {
  title: string | null;
  startAt: number | null;
  timeZone: string | null;
  items: ProtocolItem[];
};
