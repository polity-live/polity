import { defineMutator } from '@rocicorp/zero';
import { protocolEventInput, publishProtocolInput, saveProtocolNoteInput } from './schema';

// Draft changes and publication become visible after server confirmation.
export const eventProtocolSharedMutators = {
  createDraft: defineMutator(protocolEventInput, async () => undefined),
  saveNote: defineMutator(saveProtocolNoteInput, async () => undefined),
  publish: defineMutator(publishProtocolInput, async () => undefined),
};
