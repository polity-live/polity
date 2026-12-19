'use client';

import type { MutableJSONValue } from '@/zero/shared/helpers';
import { richTextToFormValue } from '@/features/shared/logic/richText';
import { useState, useEffect, useRef } from 'react';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import { useAgendaActions } from '@/zero/agendas/useAgendaActions';
import { useElectionActions } from '@/zero/elections/useElectionActions';
import { useVoteActions } from '@/zero/votes/useVoteActions';
import { type Visibility } from '@/features/auth/logic/checkEntityAccess';
import {
  resolveElectionBallotVisibility,
  resolveVoteBallotVisibility,
  type BallotVisibility,
} from '@/zero/shared';
import { serverConfirmed, waitForClientApply } from '@/zero/mutate-with-server-check';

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

const EMPTY_VOTE_CHOICES: VoteChoice[] = [];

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
export function useEditElectionVoteDialogController({
  open,
  onOpenChange,
  agendaItemId,
  agendaItemType,
  agendaItemLeadUserId,
  agendaItemTitle,
  agendaItemDescription,
  agendaItemDuration,
  election: linkedElection,
  vote: linkedVote,
  choices = EMPTY_VOTE_CHOICES,
}: EditElectionVoteDialogProps) {
  const { t } = useTranslation();
  const agendaActions = useAgendaActions();
  const electionActions = useElectionActions();
  const voteActionsHook = useVoteActions();

  const isAgendaOnly =
    agendaItemType === 'discussion' ||
    agendaItemType === 'speech' ||
    agendaItemType === 'accreditation';
  const election = isAgendaOnly || agendaItemType === 'vote' ? undefined : linkedElection;
  const vote = isAgendaOnly || agendaItemType === 'election' ? undefined : linkedVote;
  const isElection = Boolean(election);
  const isVote = !isElection && Boolean(vote);
  const entity = election || vote;
  const entityId = entity?.id;
  const initialMajorityType = entity?.majority_type || 'relative';
  const initialClosingType = entity?.closing_type || 'moderator';
  const initialClosingDuration = entity?.closing_duration_seconds
    ? Math.round(entity.closing_duration_seconds / 60)
    : 5;
  const initialVisibility = (entity?.visibility as Visibility) ?? 'public';
  const initialBallotVisibility = isElection
    ? resolveElectionBallotVisibility(entity?.ballot_visibility)
    : resolveVoteBallotVisibility(entity?.ballot_visibility);
  const initialMaxVotes = election?.max_votes ?? 1;
  const initialTitle = agendaItemTitle ?? '';
  const initialDescription = richTextToFormValue(agendaItemDescription);
  const initialDuration =
    typeof agendaItemDuration === 'number' && agendaItemDuration > 0 ? agendaItemDuration : 30;

  const [majorityType, setMajorityType] = useState(initialMajorityType);
  const [closingType, setClosingType] = useState(initialClosingType);
  const [closingDuration, setClosingDuration] = useState(initialClosingDuration);
  const [visibility, setVisibility] = useState<Visibility>(initialVisibility);
  const [ballotVisibility, setBallotVisibility] =
    useState<BallotVisibility>(initialBallotVisibility);
  const [maxVotes, setMaxVotes] = useState(initialMaxVotes);
  const [title, setTitle] = useState(initialTitle);
  const [description, setDescription] = useState(initialDescription);
  const [duration, setDuration] = useState(initialDuration);
  const [localChoices, setLocalChoices] = useState(() => [...choices]);
  const [newChoiceLabel, setNewChoiceLabel] = useState('');
  const [saving, setSaving] = useState(false);
  const [leadUserDraft, setLeadUserId] = useState<string | null | undefined>(undefined);
  const leadUserId = leadUserDraft === undefined ? (agendaItemLeadUserId ?? null) : leadUserDraft;
  const leadSaveAttemptedRef = useRef(false);

  useEffect(() => {
    leadSaveAttemptedRef.current = false;
    setLeadUserId(undefined);
  }, [open, agendaItemId]);

  // Live query rows can change identity while the settings they carry stay the same.
  useEffect(() => {
    if (!open || leadSaveAttemptedRef.current) return;
    setMajorityType(initialMajorityType);
    setClosingType(initialClosingType);
    setClosingDuration(initialClosingDuration);
    setVisibility(initialVisibility);
    setBallotVisibility(initialBallotVisibility);
    setMaxVotes(initialMaxVotes);
    setTitle(initialTitle);
    setDescription(initialDescription);
    setDuration(initialDuration);
  }, [
    open,
    agendaItemId,
    entityId,
    initialMajorityType,
    initialClosingType,
    initialClosingDuration,
    initialVisibility,
    initialBallotVisibility,
    initialMaxVotes,
    initialTitle,
    initialDescription,
    initialDuration,
  ]);

  useEffect(() => {
    if (!open || leadSaveAttemptedRef.current) return;
    setLocalChoices([...choices]);
    setNewChoiceLabel('');
  }, [open, agendaItemId, entityId, choices]);

  const handleAddChoice = () => {
    const label = newChoiceLabel.trim();
    if (!label) return;
    setLocalChoices(prev => {
      const lastPosition = prev.reduce(
        (highest, choice) => Math.max(highest, choice.order_index ?? -1),
        -1
      );
      return [...prev, { id: crypto.randomUUID(), label, order_index: lastPosition + 1 }];
    });
    setNewChoiceLabel('');
  };

  const handleRemoveChoice = (id: string) => {
    setLocalChoices(prev => prev.filter(c => c.id !== id));
  };

  const handleSave = async () => {
    if (!agendaItemId && !entity) return;
    setSaving(true);
    try {
      const closingSettingsChanged =
        closingType !== initialClosingType ||
        (closingType === 'time' && closingDuration !== initialClosingDuration);
      const closingSettings = closingSettingsChanged
        ? {
            closing_type: closingType,
            closing_duration_seconds: closingType === 'time' ? closingDuration * 60 : null,
          }
        : {};
      const normalizedTitle = title.trim() || null;
      const normalizedDescription = description.trim() || null;
      const normalizedDuration = Number.isFinite(duration) ? Math.max(1, duration) : 30;

      if (agendaItemId) {
        const hasLeadUserEdit = leadUserDraft !== undefined;
        if (hasLeadUserEdit) leadSaveAttemptedRef.current = true;
        const result = agendaActions.updateAgendaItem({
          id: agendaItemId,
          title: normalizedTitle,
          description: normalizedDescription,
          duration: normalizedDuration,
          ...(hasLeadUserEdit ? { lead_user_id: leadUserDraft } : {}),
        });
        await waitForClientApply(result);
        if (hasLeadUserEdit) await serverConfirmed(result);
      }

      if (isElection && election) {
        await waitForClientApply(
          electionActions.updateElection({
            id: election.id,
            description: normalizedDescription,
            majority_type: majorityType,
            ...closingSettings,
            visibility,
            ballot_visibility: ballotVisibility,
            max_votes: maxVotes,
          })
        );
      } else if (vote) {
        await waitForClientApply(
          voteActionsHook.updateVote({
            id: vote.id,
            description: normalizedDescription,
            majority_type: majorityType,
            ...closingSettings,
            visibility,
            ballot_visibility: ballotVisibility,
          })
        );

        // Sync choices — add new, remove deleted
        const existingIds = new Set(choices.map(c => c.id));
        const localIds = new Set(localChoices.map(c => c.id));

        // Add new choices
        for (const lc of localChoices) {
          if (!existingIds.has(lc.id)) {
            await waitForClientApply(
              voteActionsHook.createVoteChoice({
                id: lc.id,
                vote_id: vote.id,
                label: lc.label,
                order_index: lc.order_index,
              })
            );
          }
        }

        // Remove deleted choices
        for (const ec of choices) {
          if (!localIds.has(ec.id)) {
            await waitForClientApply(voteActionsHook.deleteVoteChoice(ec.id));
          }
        }
      }

      onOpenChange(false);
    } catch {
      // toast handled by action hooks
    } finally {
      setSaving(false);
    }
  };
  return {
    open,
    onOpenChange,
    agendaItemId,
    agendaItemType,
    agendaItemTitle,
    agendaItemDescription,
    agendaItemDuration,
    election,
    vote,
    choices,
    t,
    agendaActions,
    electionActions,
    voteActionsHook,
    isElection,
    isVote,
    entity,
    majorityType,
    setMajorityType,
    closingType,
    setClosingType,
    closingDuration,
    setClosingDuration,
    visibility,
    setVisibility,
    ballotVisibility,
    setBallotVisibility,
    maxVotes,
    setMaxVotes,
    title,
    setTitle,
    description,
    setDescription,
    duration,
    setDuration,
    leadUserId,
    setLeadUserId,
    localChoices,
    setLocalChoices,
    newChoiceLabel,
    setNewChoiceLabel,
    saving,
    setSaving,
    handleAddChoice,
    handleRemoveChoice,
    handleSave,
  };
}
