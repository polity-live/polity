'use client';

import { useRef } from 'react';
import { DescriptionEditor } from '@/features/shared/ui/form/DescriptionEditor';
import {
  FormControlInput,
  FormControlLabel,
  FormControlSelect,
  FormControlRadioGroup,
  FormControlSelectContent,
  FormControlSelectItem,
  FormControlSelectTrigger,
  FormControlSelectValue,
  FormControlRadioGroupItem,
} from '@/features/shared/ui/form';
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/features/shared/ui/ui/dialog';
import { Button } from '@/features/shared/ui/ui/button';
import { VisibilityInput } from '@/features/create/ui/inputs/VisibilityInput';
import { Loader2, Plus, X } from 'lucide-react';
import { translate as translateText } from '@/features/shared/hooks/use-translation';
import { BallotVisibilityInput } from './BallotVisibilityInput';
import { AgendaDialogBody, AgendaDialogContent } from './AgendaUiSystem';
import { AgendaLeadUserField } from './AgendaLeadUserField';
export interface EditElectionVoteDialogViewProps {
  open: any;
  onOpenChange: any;
  agendaItemId: any;
  agendaItemType?: string | null;
  agendaItemTitle: any;
  agendaItemDescription: any;
  agendaItemDuration: any;
  election: any;
  vote: any;
  choices: readonly unknown[];
  t: any;
  agendaActions: any;
  electionActions: any;
  voteActionsHook: any;
  isElection: boolean;
  isVote: boolean;
  entity: any;
  majorityType: any;
  setMajorityType: any;
  closingType: any;
  setClosingType: any;
  closingDuration: any;
  setClosingDuration: any;
  visibility: any;
  setVisibility: any;
  ballotVisibility: any;
  setBallotVisibility: any;
  maxVotes: any;
  setMaxVotes: any;
  title: any;
  setTitle: any;
  description: any;
  setDescription: any;
  duration: any;
  setDuration: any;
  leadUserId: string | null;
  setLeadUserId: (userId: string | null) => void;
  localChoices: any[];
  setLocalChoices: any;
  newChoiceLabel: any;
  setNewChoiceLabel: any;
  saving: any;
  setSaving: any;
  handleAddChoice: any;
  handleRemoveChoice: any;
  handleSave: any;
}

export function EditElectionVoteDialogView({
  open,
  onOpenChange,
  agendaItemId,
  agendaItemType,
  t,
  isElection,
  isVote,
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
  newChoiceLabel,
  setNewChoiceLabel,
  saving,
  handleAddChoice,
  handleRemoveChoice,
  handleSave,
}: EditElectionVoteDialogViewProps) {
  const opener = useRef<HTMLElement | null>(null);
  const showsBallotSettings = isElection || isVote;
  const titleKey = isElection
    ? 'features.events.agenda.editElectionSettings'
    : isVote
      ? 'features.events.agenda.editVoteSettings'
      : 'features.events.agenda.editAgendaItemTitle';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <AgendaDialogContent
        size="standard"
        className="max-h-[calc(100dvh-2rem)] grid-rows-[auto_minmax(0,1fr)_auto]"
        onOpenAutoFocus={() => {
          const active = document.activeElement;
          opener.current =
            active instanceof HTMLElement && active !== document.body ? active : null;
        }}
        onCloseAutoFocus={event => {
          const target = opener.current;
          opener.current = null;
          if (!target?.isConnected) return;
          event.preventDefault();
          target.focus();
        }}
      >
        <DialogHeader separator>
          <DialogTitle>{t(titleKey)}</DialogTitle>
          <DialogDescription>
            {showsBallotSettings
              ? t('features.events.agenda.editSettingsDescription')
              : t('features.events.agenda.editAgendaItemDescription')}
          </DialogDescription>
        </DialogHeader>

        <AgendaDialogBody data-slot="agenda-dialog-body" className="min-h-0 space-y-5">
          <div className="space-y-2">
            <FormControlLabel htmlFor="agenda-title">
              {t('features.events.agenda.item.title')}
            </FormControlLabel>
            <FormControlInput
              id="agenda-title"
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder={t('features.events.agenda.editItemTitlePlaceholder')}
            />
          </div>

          <div className="space-y-2">
            <FormControlLabel htmlFor="agenda-description">
              {t('features.events.agenda.item.description')}
            </FormControlLabel>
            <DescriptionEditor
              id="agenda-description"
              ariaLabel={t('features.events.agenda.item.description')}
              value={description}
              onChange={setDescription}
              placeholder={t('features.events.agenda.editItemDescriptionPlaceholder')}
            />
          </div>

          <div className="space-y-2">
            <FormControlLabel htmlFor="agenda-duration">
              {t('features.events.agenda.duration')}
            </FormControlLabel>
            <FormControlInput
              id="agenda-duration"
              type="number"
              min={1}
              max={480}
              value={duration}
              onChange={e => setDuration(Number(e.target.value) || 1)}
            />
          </div>

          {agendaItemId && (
            <AgendaLeadUserField
              agendaItemType={agendaItemType}
              value={leadUserId}
              onChange={setLeadUserId}
              disablePortal
              disabled={saving}
            />
          )}

          {showsBallotSettings && (
            <>
              {/* Majority type */}
              <div className="space-y-2">
                <FormControlLabel htmlFor="agenda-majority-type">
                  {t('features.events.agenda.majorityType')}
                </FormControlLabel>
                <FormControlSelect
                  data-action-scope="presentation"
                  value={majorityType}
                  onValueChange={setMajorityType}
                >
                  <FormControlSelectTrigger
                    id="agenda-majority-type"
                    data-action-id="agendas.edit-vote.majority.open"
                    data-action-kind="interaction"
                  >
                    <FormControlSelectValue />
                  </FormControlSelectTrigger>
                  <FormControlSelectContent>
                    <FormControlSelectItem
                      value="relative"
                      data-action-id="agendas.edit-vote.majority.relative"
                      data-action-kind="selection"
                    >
                      {t('features.events.agenda.majorityRelative')}
                    </FormControlSelectItem>
                    <FormControlSelectItem
                      value="absolute"
                      data-action-id="agendas.edit-vote.majority.absolute"
                      data-action-kind="selection"
                    >
                      {t('features.events.agenda.majorityAbsolute')}
                    </FormControlSelectItem>
                    <FormControlSelectItem
                      value="two_thirds_absolute"
                      data-action-id="agendas.edit-vote.majority.two-thirds"
                      data-action-kind="selection"
                    >
                      {t('features.events.agenda.majorityTwoThirds')}
                    </FormControlSelectItem>
                  </FormControlSelectContent>
                </FormControlSelect>
              </div>

              {/* Closing type */}
              <div className="space-y-2">
                <FormControlLabel id="agenda-closing-type-label">
                  {t('features.events.agenda.closingType')}
                </FormControlLabel>
                <FormControlRadioGroup
                  aria-labelledby="agenda-closing-type-label"
                  value={closingType}
                  onValueChange={setClosingType}
                >
                  <div className="flex items-center space-x-2">
                    <FormControlRadioGroupItem
                      value="moderator"
                      id="closing-moderator"
                      data-action-id="agendas.edit-vote.closing.moderator"
                      data-action-kind="selection"
                    />
                    <FormControlLabel htmlFor="closing-moderator">
                      {t('features.events.agenda.closingModerator')}
                    </FormControlLabel>
                  </div>
                  <div className="flex items-center space-x-2">
                    <FormControlRadioGroupItem
                      value="time"
                      id="closing-time"
                      data-action-id="agendas.edit-vote.closing.time"
                      data-action-kind="selection"
                    />
                    <FormControlLabel htmlFor="closing-time">
                      {t('features.events.agenda.closingTime')}
                    </FormControlLabel>
                  </div>
                </FormControlRadioGroup>
              </div>

              {/* Duration (only when time-based) */}
              {closingType === 'time' && (
                <div className="space-y-2">
                  <FormControlLabel htmlFor="agenda-closing-duration">
                    {t('features.events.agenda.closingDuration')}
                  </FormControlLabel>
                  <FormControlInput
                    id="agenda-closing-duration"
                    type="number"
                    min={1}
                    max={120}
                    value={closingDuration}
                    onChange={e => setClosingDuration(Number(e.target.value) || 1)}
                  />
                </div>
              )}

              {/* Visibility */}
              <VisibilityInput value={visibility} onChange={setVisibility} />

              <BallotVisibilityInput
                value={ballotVisibility}
                onChange={setBallotVisibility}
                hint={translateText(
                  'generated.inline.0048_geheime_abstimmungen_bleiben_aggregiert_namen_aa853b0e'
                )}
              />
            </>
          )}

          {/* Max votes (elections only) */}
          {isElection && (
            <div className="space-y-2">
              <FormControlLabel htmlFor="agenda-election-max-votes">
                {t('features.events.agenda.maxVotes')}
              </FormControlLabel>
              <FormControlInput
                id="agenda-election-max-votes"
                type="number"
                min={1}
                value={maxVotes}
                onChange={e => setMaxVotes(Number(e.target.value) || 1)}
              />
            </div>
          )}

          {/* Choices list (votes only) */}
          {isVote && (
            <div className="space-y-2">
              <FormControlLabel>{t('features.events.agenda.choices')}</FormControlLabel>
              <div className="space-y-2">
                {localChoices.map((choice: any) => (
                  <div key={choice.id} className="flex items-center gap-2">
                    <span className="flex-1 text-sm">{choice.label}</span>
                    <Button
                      data-action-id="agendas.edit-vote.choice.remove"
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-6 w-6"
                      aria-label={t('features.events.agenda.removeChoice', {
                        label: choice.label ?? '',
                      })}
                      onClick={() => handleRemoveChoice(choice.id)}
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
                <div className="flex items-center gap-2">
                  <FormControlInput
                    placeholder={t('features.events.agenda.newChoice')}
                    value={newChoiceLabel}
                    onChange={e => setNewChoiceLabel(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddChoice();
                      }
                    }}
                  />
                  <Button
                    data-action-id="agendas.edit-vote.choice.add"
                    data-action-kind="interaction"
                    type="button"
                    size="icon"
                    variant="outline"
                    aria-label={t('features.events.agenda.addChoice')}
                    onClick={handleAddChoice}
                    disabled={!newChoiceLabel.trim()}
                  >
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </div>
          )}
        </AgendaDialogBody>

        <DialogFooter separator surface="background">
          <Button
            data-action-id="agendas.edit-vote.dialog.cancel"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            {t('common.actions.cancel')}
          </Button>
          <Button
            data-action-id="agendas.edit-vote.dialog.save"
            onClick={handleSave}
            disabled={saving}
          >
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {t('common.actions.save')}
          </Button>
        </DialogFooter>
      </AgendaDialogContent>
    </Dialog>
  );
}
