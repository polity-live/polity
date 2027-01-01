'use client';

import { ExternalLink, Loader2, Vote } from 'lucide-react';
import { Button } from '@/features/shared/ui/ui/button';
import { translate as translateText } from '@/features/shared/hooks/use-translation';
import { SmartLink } from '@/features/shared/ui/navigation/SmartLink';
export interface DecisionVoteButtonViewProps {
  decision: any;
  compact: any;
  onVote: any;
  canVote: any;
  isLoading: any;
}

export function DecisionVoteButtonView({
  decision,
  compact,
  onVote,
  canVote,
  isLoading,
}: DecisionVoteButtonViewProps) {
  if (decision.isClosed || !decision.canOpenVoteDialog || !decision.eventId) {
    const viewLabel = translateText('generated.inline.0347_view_69bd4ef9');
    const linkLabel = decision.isClosed
      ? translateText('features.timeline.terminal.viewResults')
      : viewLabel;
    return (
      <Button
        data-action-id="decision-terminal.vote.results.open"
        variant="ghost"
        size={compact ? 'sm' : 'default'}
        className="text-muted-foreground gap-2 rounded-md"
        asChild
      >
        <SmartLink
          href={decision.href}
          aria-label={compact ? linkLabel : undefined}
          data-action-id="decision-terminal.vote.results.open"
        >
          <ExternalLink className="h-4 w-4" />
          {!compact ? <span>{viewLabel}</span> : null}
        </SmartLink>
      </Button>
    );
  }

  if (isLoading) {
    return (
      <Button
        data-action-id="decision-terminal.vote.cast"
        variant="outline"
        size={compact ? 'sm' : 'default'}
        className="gap-2 rounded-md"
        disabled
        aria-label={compact ? translateText('common.entities.vote') : undefined}
        aria-busy="true"
      >
        <Loader2 className="h-4 w-4 animate-spin" />
        {!compact ? <span>{translateText('generated.inline.0011_vote_64f87291')}</span> : null}
      </Button>
    );
  }

  if (!canVote()) {
    return null;
  }

  return (
    <Button
      data-action-id="decision-terminal.vote.cast"
      size={compact ? 'sm' : 'default'}
      className="border-primary/30 bg-background text-primary hover:bg-primary/10 gap-2 rounded-md border font-semibold shadow-sm"
      variant="outline"
      aria-label={compact ? translateText('common.entities.vote') : undefined}
      onClick={event => {
        event.stopPropagation();
        onVote(decision);
      }}
    >
      <Vote className="h-4 w-4" />
      {!compact ? <span>{translateText('generated.inline.0011_vote_64f87291')}</span> : null}
    </Button>
  );
}
