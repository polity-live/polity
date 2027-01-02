'use client';

import {
  useCountdownTimerController,
  useEndedAgoController,
} from '../hooks/useCountdownTimerController';

import { translate as translateText } from '@/features/shared/hooks/use-translation';
import { CountdownTimerView, EndedAgoView } from './CountdownTimerView';

export interface CountdownTimerProps {
  endsAt: Date | string;
  className?: string;
  showIcon?: boolean;
  compact?: boolean;
  estimated?: boolean;
  compactLabel?: string;
  onExpire?: () => void;
}

export function CountdownTimer({
  endsAt,
  className,
  showIcon = true,
  compact = false,
  estimated = false,
  compactLabel,
  onExpire,
}: CountdownTimerProps) {
  const controller = useCountdownTimerController({ endsAt, onExpire });

  return (
    <CountdownTimerView
      className={className}
      showIcon={showIcon}
      compact={compact}
      {...controller}
      compactLabel={
        estimated ? translateText('features.decisionTerminal.status.estimatedEnd') : compactLabel
      }
      labels={
        estimated
          ? { ended: translateText('features.decisionTerminal.status.noDeadline') }
          : controller.labels
      }
    />
  );
}

export function EndedAgo({ endedAt, className }: { endedAt: Date | string; className?: string }) {
  const controller = useEndedAgoController(endedAt);

  return <EndedAgoView className={className} {...controller} />;
}
