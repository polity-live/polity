'use client';

import type { MutableJSONValue } from '@/zero/shared/helpers';
// ─── Types ───────────────────────────────────────────────────────────

interface ElectionSettings {
  id: string;
  majority_type?: string | null;
  closing_type?: string | null;
  closing_duration_seconds?: number | null;
  visibility?: string | null;
  ballot_visibility?: string | null;
  max_votes?: number;
}

interface VoteSettings {
  id: string;
  majority_type?: string | null;
  closing_type?: string | null;
  closing_duration_seconds?: number | null;
  visibility?: string | null;
  ballot_visibility?: string | null;
}

interface VoteChoice {
  id: string;
  label: string | null;
  order_index: number | null;
}

interface EditElectionVoteDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  agendaItemId?: string;
  agendaItemType?: string | null;
  agendaItemLeadUserId?: string | null;
  agendaItemTitle?: string | null;
  agendaItemDescription?: MutableJSONValue;
  agendaItemDuration?: number | null;
  /** Set for election agenda items */
  election?: ElectionSettings | null;
  /** Set for vote agenda items */
  vote?: VoteSettings | null;
  /** Current choices (for votes only) */
  choices?: readonly VoteChoice[];
}
import { useEditElectionVoteDialogController } from './useEditElectionVoteDialogController';
import { EditElectionVoteDialogView } from './EditElectionVoteDialogView';

export function EditElectionVoteDialog({
  open,
  onOpenChange,
  agendaItemId,
  agendaItemType,
  agendaItemLeadUserId,
  agendaItemTitle,
  agendaItemDescription,
  agendaItemDuration,
  election,
  vote,
  choices,
}: EditElectionVoteDialogProps) {
  const viewProps = useEditElectionVoteDialogController({
    open,
    onOpenChange,
    agendaItemId,
    agendaItemType,
    agendaItemLeadUserId,
    agendaItemTitle,
    agendaItemDescription,
    agendaItemDuration,
    election,
    vote,
    choices,
  });

  return <EditElectionVoteDialogView {...viewProps} />;
}
