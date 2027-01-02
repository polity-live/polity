import { CircleAlert } from 'lucide-react';
import type { ReactNode } from 'react';

import { useTranslation } from '@/features/shared/hooks/use-translation';
import { cn } from '@/features/shared/utils/utils';

interface CreateSubmitInvalidNoticeProps {
  reason: ReactNode;
  className?: string;
}

export function CreateSubmitInvalidNotice({ reason, className }: CreateSubmitInvalidNoticeProps) {
  const { t } = useTranslation();

  return (
    <div
      role="alert"
      id="create-invalid-notice"
      className={cn('text-destructive flex items-start gap-2 text-sm leading-5', className)}
    >
      <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
      <span className="sr-only">{t('pages.create.validation.blockedTitle')}</span>
      <div>{reason}</div>
    </div>
  );
}
