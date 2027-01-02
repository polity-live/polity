'use client';

import { useRef, type ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { CheckCircle2, Circle } from 'lucide-react';

import { EntityMark } from '@/features/shared/ui/collections/EntityMark';

import { ScrollableDialogContent } from '@/features/shared/ui/dialog';
import { Avatar, AvatarFallback, AvatarImage } from '@/features/shared/ui/ui/avatar';
import { Button } from '@/features/shared/ui/ui/button';
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/features/shared/ui/ui/dialog';
import { choiceSelect, listItem, staggerContainer } from '@/features/shared/motion';
import { cn } from '@/features/shared/utils/utils';
import { VotePasswordInput } from './VotePasswordInput';
import { VotingPhaseBadge, type VotingPhaseValue } from './VotingControls';

export interface VoteCastCandidate {
  id: string;
  name: string;
  avatar?: string;
}

export interface VoteCastChoice {
  id: string;
  label: string;
  semanticKey?: string | null;
}

export type VoteCastDialogStep = 'choice' | 'confirm' | 'password';

export interface VoteCastDialogViewLabels {
  castVote: ReactNode;
  confirmWithPassword: ReactNode;
  cancel: ReactNode;
  confirm: ReactNode;
  yourChoice: ReactNode;
  selectUpTo?: ReactNode;
  assignedVotes?: ReactNode;
  remainingVotes?: ReactNode;
  electionModeSummary?: ReactNode;
}

export interface VoteCastDialogViewProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  step: VoteCastDialogStep;
  phase: VotingPhaseValue;
  title?: ReactNode;
  candidates?: VoteCastCandidate[];
  choices?: VoteCastChoice[];
  selectedCandidateIds: string[];
  selectedChoiceId: string | null;
  maxVotes: number;
  isMultiSelect?: boolean;
  isListElection?: boolean;
  requirePassword?: boolean;
  passwordError?: string | null;
  noVotingPasswordSettingsHref?: string;
  isPasswordVerifying?: boolean;
  isLoading?: boolean;
  submissionActive?: boolean;
  forwardingPreviewContent?: ReactNode;
  documentPreviewContent?: ReactNode;
  submissionOverlay?: ReactNode;
  tutorialAnchor?: string;
  labels: VoteCastDialogViewLabels;
  onToggleCandidate: (candidateId: string) => void;
  onSelectChoice: (choiceId: string) => void;
  onConfirm: () => void;
  onCancel: () => void;
  onPasswordSubmit: (password: string) => void | Promise<void>;
}

export function VoteCastDialogView({
  open,
  onOpenChange,
  step,
  phase,
  title,
  candidates,
  choices,
  selectedCandidateIds,
  selectedChoiceId,
  maxVotes,
  isMultiSelect = false,
  isListElection = false,
  passwordError,
  noVotingPasswordSettingsHref,
  isPasswordVerifying,
  isLoading,
  submissionActive = false,
  forwardingPreviewContent,
  documentPreviewContent,
  submissionOverlay,
  tutorialAnchor,
  labels,
  onToggleCandidate,
  onSelectChoice,
  onConfirm,
  onCancel,
  onPasswordSubmit,
}: VoteCastDialogViewProps) {
  const opener = useRef<HTMLElement | null>(null);
  const isElection = Boolean(candidates?.length);
  const selectedCandidates =
    candidates?.filter(candidate => selectedCandidateIds.includes(candidate.id)) ?? [];
  const selectedChoice = choices?.find(choice => choice.id === selectedChoiceId);
  const assignedVoteCount = selectedCandidateIds.length;
  const remainingVoteCount = Math.max(0, maxVotes - assignedVoteCount);
  const hasSelection = isElection ? selectedCandidateIds.length > 0 : Boolean(selectedChoiceId);
  const reducedMotion = useReducedMotion();
  const voteProgressPercent =
    maxVotes > 0 ? Math.min(100, Math.max(0, (assignedVoteCount / maxVotes) * 100)) : 0;
  // Only an actual preview needs a second column. Selecting a name must
  // not move the remaining targets out from under a pointer or finger.
  const hasPreview = Boolean(
    documentPreviewContent || (step === 'choice' && forwardingPreviewContent)
  );
  const animateOptions = !reducedMotion && (candidates?.length || choices?.length || 0) <= 6;
  const dialogContentClassName = submissionActive
    ? '!z-[140] h-dvh max-h-none !max-h-none w-screen max-w-none overflow-hidden rounded-none border-0 bg-transparent p-0 shadow-none sm:max-w-none'
    : '!z-[140] h-dvh max-h-none !max-h-none w-screen max-w-none overflow-y-auto rounded-none border-0 bg-background p-0 shadow-none sm:max-w-none';
  // The ballot resets as it closes. Keeping the surface mounted for an exit animation
  // briefly shows the reset selection and delays returning control to the agenda.
  const dialogMotionClassName = 'data-[state=closed]:animate-none! motion-reduce:animate-none!';

  return (
    <Dialog open={open} onOpenChange={onOpenChange} modal={!tutorialAnchor}>
      <ScrollableDialogContent
        presentation="fullscreen"
        className={cn(dialogContentClassName, dialogMotionClassName)}
        overlayClassName={dialogMotionClassName}
        showCloseButton={!submissionActive}
        onOpenAutoFocus={() => {
          // A controlled ballot can be opened from several virtualized lists,
          // without a colocated DialogTrigger for Radix to restore.
          const active = document.activeElement;
          opener.current =
            active instanceof HTMLElement && active.matches('button, a[href], [role="button"]')
              ? active
              : null;
        }}
        onCloseAutoFocus={event => {
          const previous = opener.current;
          opener.current = null;
          if (tutorialAnchor || !previous?.isConnected || previous.matches(':disabled')) return;
          const active = document.activeElement;
          if (
            active &&
            active !== document.body &&
            !(event.target instanceof Node && event.target.contains(active))
          )
            return;
          event.preventDefault();
          previous.focus({ preventScroll: true });
        }}
        onInteractOutside={event => {
          if (tutorialAnchor) event.preventDefault();
        }}
        onEscapeKeyDown={event => {
          if (tutorialAnchor) event.preventDefault();
        }}
      >
        {!submissionActive ? (
          <div data-slot="ballot-canvas" className="bg-background min-h-dvh">
            <div
              className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col justify-center px-5 pt-16 pb-5 sm:px-8 sm:pb-12"
              data-slot="vote-cast-centered-shell"
            >
              <div className={cn('mx-auto w-full', !hasPreview && 'max-w-xl')} data-ui-flow="vote">
                <motion.div
                  className="pb-2"
                  initial={reducedMotion ? false : { opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                >
                  <div className="mx-auto flex w-full flex-col gap-4">
                    <DialogHeader className="gap-3 text-left sm:text-left">
                      <DialogTitle className="flex items-center gap-3 text-3xl leading-tight font-bold tracking-tight sm:text-4xl">
                        <EntityMark type={isElection ? 'election' : 'vote'} className="size-10" />
                        <span className="min-w-0 wrap-anywhere">
                          {step === 'password' ? labels.confirmWithPassword : labels.castVote}
                        </span>
                      </DialogTitle>
                      <DialogDescription asChild>
                        <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
                          {title ? (
                            <span className="text-foreground w-full text-base leading-snug font-semibold wrap-anywhere">
                              {title}
                            </span>
                          ) : null}
                          <VotingPhaseBadge
                            phase={phase}
                            className="text-muted-foreground animate-none border-none bg-transparent p-0 text-[0.8125rem] font-semibold shadow-none hover:bg-transparent"
                          />
                          {labels.electionModeSummary ? (
                            <span>{labels.electionModeSummary}</span>
                          ) : null}
                        </div>
                      </DialogDescription>
                    </DialogHeader>

                    {step === 'choice' && isMultiSelect ? (
                      <motion.div
                        className="grid gap-2"
                        variants={staggerContainer}
                        initial={reducedMotion ? false : 'initial'}
                        animate="animate"
                      >
                        {labels.selectUpTo ? (
                          <motion.div
                            variants={reducedMotion ? undefined : listItem}
                            className="flex flex-wrap items-center gap-2"
                          >
                            <span className="text-sm font-semibold">{labels.selectUpTo}</span>
                          </motion.div>
                        ) : null}

                        <motion.div
                          variants={reducedMotion ? undefined : listItem}
                          className="flex flex-wrap justify-between gap-x-2 gap-y-1 text-[0.8125rem] tabular-nums"
                          aria-live="polite"
                          aria-atomic="true"
                        >
                          <p className="font-medium">
                            {isListElection && labels.assignedVotes
                              ? labels.assignedVotes
                              : `${assignedVoteCount}/${maxVotes}`}
                          </p>
                          <p className="font-medium">
                            {labels.remainingVotes
                              ? labels.remainingVotes
                              : `${remainingVoteCount} offen`}
                          </p>
                        </motion.div>

                        <motion.div
                          variants={reducedMotion ? undefined : listItem}
                          className="bg-foreground/10 h-1.5 overflow-hidden rounded-full"
                          aria-hidden="true"
                        >
                          <motion.div
                            className="bg-primary h-full rounded-full"
                            initial={reducedMotion ? false : { width: 0 }}
                            animate={{ width: `${voteProgressPercent}%` }}
                            transition={{
                              duration: reducedMotion ? 0 : 0.32,
                              ease: [0.16, 1, 0.3, 1],
                            }}
                          />
                        </motion.div>
                      </motion.div>
                    ) : null}
                  </div>
                </motion.div>

                {step === 'choice' ? (
                  <main className="pt-4">
                    <div
                      className={cn(
                        'grid w-full grid-cols-1 items-start gap-3',
                        hasPreview && 'lg:grid-cols-[minmax(0,1fr)_minmax(17rem,22rem)] lg:gap-8'
                      )}
                    >
                      <motion.div
                        className="grid min-w-0 grid-cols-1 gap-2.5"
                        data-tutorial-anchor={
                          tutorialAnchor === 'agenda-election-vote'
                            ? 'agenda-election-option'
                            : undefined
                        }
                        variants={animateOptions ? staggerContainer : undefined}
                        initial={animateOptions ? 'initial' : false}
                        animate="animate"
                      >
                        {isElection && candidates
                          ? candidates.map(candidate => {
                              const isSelected = selectedCandidateIds.includes(candidate.id);

                              return (
                                <motion.div
                                  key={candidate.id}
                                  variants={animateOptions ? listItem : undefined}
                                >
                                  <motion.div
                                    layout={!reducedMotion}
                                    variants={reducedMotion ? undefined : choiceSelect}
                                    initial="rest"
                                    animate={isSelected ? 'selected' : 'rest'}
                                    whileTap={reducedMotion ? undefined : 'tap'}
                                  >
                                    <Button
                                      type="button"
                                      variant="outline"
                                      aria-pressed={isSelected}
                                      data-ui-choice=""
                                      className="flex h-auto w-full min-w-0 items-center justify-start gap-3 px-4 py-3 text-left whitespace-normal"
                                      onClick={() => onToggleCandidate(candidate.id)}
                                    >
                                      <Avatar aria-hidden="true" className="size-10 shrink-0">
                                        <AvatarImage src={candidate.avatar} alt="" />
                                        <AvatarFallback className="border-border bg-muted text-foreground border">
                                          {candidate.name.charAt(0).toUpperCase()}
                                        </AvatarFallback>
                                      </Avatar>
                                      <span className="min-w-0 flex-1 break-words">
                                        {candidate.name}
                                      </span>
                                      <SelectionStateIcon
                                        isSelected={isSelected}
                                        reducedMotion={Boolean(reducedMotion)}
                                      />
                                    </Button>
                                  </motion.div>
                                </motion.div>
                              );
                            })
                          : choices?.map(choice => {
                              const isSelected = selectedChoiceId === choice.id;

                              return (
                                <motion.div
                                  key={choice.id}
                                  variants={animateOptions ? listItem : undefined}
                                >
                                  <motion.div
                                    layout={!reducedMotion}
                                    variants={reducedMotion ? undefined : choiceSelect}
                                    initial="rest"
                                    animate={isSelected ? 'selected' : 'rest'}
                                    whileTap={reducedMotion ? undefined : 'tap'}
                                  >
                                    <Button
                                      type="button"
                                      variant="outline"
                                      aria-pressed={isSelected}
                                      data-ui-choice=""
                                      data-tutorial-anchor={
                                        tutorialAnchor === 'agenda-amendment-vote' &&
                                        (choice.semanticKey === 'accept' ||
                                          /^(ja|yes)$/i.test(choice.label.trim()))
                                          ? 'agenda-amendment-yes'
                                          : undefined
                                      }
                                      onClick={() => onSelectChoice(choice.id)}
                                      className="flex h-auto w-full min-w-0 items-center justify-start gap-3 px-4 py-3 text-left whitespace-normal"
                                    >
                                      <span className="min-w-0 flex-1 break-words">
                                        {choice.label}
                                      </span>
                                      <SelectionStateIcon
                                        isSelected={isSelected}
                                        reducedMotion={Boolean(reducedMotion)}
                                      />
                                    </Button>
                                  </motion.div>
                                </motion.div>
                              );
                            })}
                      </motion.div>

                      <div className="min-w-0 space-y-3">
                        <div data-slot="ballot-summary" className="min-h-10">
                          <AnimatePresence initial={false}>
                            {hasSelection ? (
                              <motion.div
                                layout={!reducedMotion}
                                initial={reducedMotion ? false : { opacity: 0, y: 8 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={reducedMotion ? undefined : { opacity: 0, y: -6 }}
                                transition={{ duration: 0.18 }}
                                className="flex min-h-10 flex-wrap items-center justify-between gap-x-4 gap-y-2"
                              >
                                <p className="text-muted-foreground text-sm font-medium">
                                  {labels.yourChoice}
                                </p>
                                {isElection && selectedCandidates.length > 0 ? (
                                  <div className="flex min-w-0 flex-wrap gap-x-4 gap-y-2">
                                    {selectedCandidates.map(candidate => (
                                      <motion.div
                                        key={candidate.id}
                                        layout={!reducedMotion}
                                        className="flex min-w-0 items-center gap-2"
                                      >
                                        <Avatar aria-hidden="true" className="h-8 w-8 shrink-0">
                                          <AvatarImage src={candidate.avatar} alt="" />
                                          <AvatarFallback>
                                            {candidate.name.charAt(0).toUpperCase()}
                                          </AvatarFallback>
                                        </Avatar>
                                        <span className="min-w-0 flex-1 text-sm font-semibold wrap-anywhere">
                                          {candidate.name}
                                        </span>
                                      </motion.div>
                                    ))}
                                  </div>
                                ) : selectedChoice ? (
                                  <div className="min-w-0 text-sm font-semibold wrap-anywhere">
                                    {selectedChoice.label}
                                  </div>
                                ) : null}
                              </motion.div>
                            ) : null}
                          </AnimatePresence>
                        </div>
                        {forwardingPreviewContent}
                        {documentPreviewContent}
                      </div>
                    </div>
                  </main>
                ) : null}

                {step === 'password' ? (
                  <main className="py-6">
                    <div
                      className={cn(
                        'mx-auto grid w-full grid-cols-1 gap-4',
                        documentPreviewContent
                          ? 'lg:grid-cols-[minmax(0,1fr)_minmax(17rem,22rem)]'
                          : 'max-w-xl'
                      )}
                    >
                      <motion.div
                        className="w-full"
                        data-tutorial-anchor={
                          tutorialAnchor === 'agenda-election-vote'
                            ? 'agenda-election-password'
                            : tutorialAnchor === 'agenda-amendment-vote'
                              ? 'agenda-amendment-password'
                              : undefined
                        }
                        initial={reducedMotion ? false : { opacity: 0, y: 8, scale: 0.99 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                      >
                        <VotePasswordInput
                          onSubmit={onPasswordSubmit}
                          error={passwordError}
                          noVotingPasswordSettingsHref={noVotingPasswordSettingsHref}
                          isLoading={isPasswordVerifying}
                        />
                      </motion.div>
                      {documentPreviewContent ? (
                        <aside className="space-y-3">{documentPreviewContent}</aside>
                      ) : null}
                    </div>
                  </main>
                ) : null}

                <footer className="pt-3">
                  <DialogFooter className="mx-auto w-full max-w-5xl gap-2 sm:flex-row sm:items-center sm:justify-end">
                    <Button variant="outline" className="w-full sm:w-auto" onClick={onCancel}>
                      {labels.cancel}
                    </Button>
                    {step === 'choice' ? (
                      <Button
                        className="w-full sm:w-auto sm:min-w-32"
                        data-tutorial-anchor={
                          tutorialAnchor === 'agenda-election-vote'
                            ? 'agenda-election-submit'
                            : tutorialAnchor === 'agenda-amendment-vote'
                              ? 'agenda-amendment-submit'
                              : undefined
                        }
                        onClick={onConfirm}
                        disabled={isLoading || !hasSelection}
                      >
                        {labels.confirm}
                      </Button>
                    ) : null}
                  </DialogFooter>
                </footer>
              </div>
            </div>
          </div>
        ) : null}

        {submissionOverlay}
      </ScrollableDialogContent>
    </Dialog>
  );
}

function SelectionStateIcon({
  isSelected,
  reducedMotion,
}: {
  isSelected: boolean;
  reducedMotion: boolean;
}) {
  return (
    <AnimatePresence mode="wait" initial={false}>
      {isSelected ? (
        <motion.span
          key="selected"
          initial={reducedMotion ? false : { opacity: 0, scale: 0.75 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={reducedMotion ? undefined : { opacity: 0, scale: 0.75 }}
          transition={{ duration: 0.16 }}
          className="shrink-0"
        >
          <CheckCircle2 className="fill-primary stroke-primary-foreground size-5!" />
        </motion.span>
      ) : (
        <motion.span
          key="idle"
          initial={reducedMotion ? false : { opacity: 0, scale: 0.75 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={reducedMotion ? undefined : { opacity: 0, scale: 0.75 }}
          transition={{ duration: 0.16 }}
          className="shrink-0"
        >
          <Circle className="text-muted-foreground size-5!" />
        </motion.span>
      )}
    </AnimatePresence>
  );
}
