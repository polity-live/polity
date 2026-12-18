import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { throwAppError } from '@/features/shared/errors';
import { getSession } from '@/lib/supabase/server';
import {
  protocolEventInput,
  protocolSuggestionDraftInput,
  protocolWorkflowInput,
} from '@/zero/event-protocols/schema';
import { assertProtocolDraftEditor } from '@/zero/event-protocols/storage.server';
import {
  buildProtocolSnapshot,
  protocolSnapshotHash,
} from '@/zero/event-protocols/snapshot.server';
import { zql } from '@/zero/schema';
import {
  performProtocolAction,
  readProtocolWorkspace,
  writeProtocolSuggestionDraft,
} from '@/zero/event-protocols/workflow.server';
import { createZeroContext, executeZeroRead, executeZeroTransaction } from './zero-mutate';

async function protocolContext() {
  setResponseHeader('Cache-Control', 'private, no-store');
  const session = await getSession(getRequest());
  if (!session) throwAppError('permission_denied');
  return createZeroContext(session.user.id, session.user.email);
}

export const eventProtocolPreviewFn = createServerFn({ method: 'POST' })
  .validator(protocolEventInput.parse)
  .handler(async ({ data: { eventId } }) => {
    const ctx = await protocolContext();
    return executeZeroRead(async tx => {
      await assertProtocolDraftEditor(tx, ctx, eventId);
      const draft = await tx.run(zql.event_protocol.where('event_id', eventId).one());
      if (!draft) throwAppError('resource_not_found');
      const snapshot = await buildProtocolSnapshot(tx, eventId);
      return {
        snapshot,
        revision: draft.draft_revision,
        hash: protocolSnapshotHash(snapshot),
      };
    });
  });

export const eventProtocolWorkspaceFn = createServerFn({ method: 'POST' })
  .validator(protocolEventInput.parse)
  .handler(async ({ data }) => {
    const ctx = await protocolContext();
    return executeZeroRead(tx => readProtocolWorkspace(tx, ctx, data.eventId));
  });

export const eventProtocolActionFn = createServerFn({ method: 'POST' })
  .validator(protocolWorkflowInput.parse)
  .handler(async ({ data }) => {
    const ctx = await protocolContext();
    await executeZeroTransaction(ctx, tx => performProtocolAction(tx, ctx, data));
    return true;
  });

export const eventProtocolSuggestionDraftFn = createServerFn({ method: 'POST' })
  .validator(protocolSuggestionDraftInput.parse)
  .handler(async ({ data }) => {
    const ctx = await protocolContext();
    return executeZeroTransaction(ctx, tx =>
      writeProtocolSuggestionDraft(tx, ctx, data.eventId, data.draft)
    );
  });
