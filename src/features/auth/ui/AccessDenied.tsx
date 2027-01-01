'use client';

import { featureThemeClassName } from '@/features/shared/theme';
import { Button } from '@/features/shared/ui/ui/button.tsx';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/features/shared/ui/ui/card.tsx';
import { Home, ArrowLeft, ShieldAlert } from 'lucide-react';
import { Link } from '@tanstack/react-router';
import { useTranslation } from '@/features/shared/hooks/use-translation.ts';
import { GITHUB_ISSUES_URL, SUPPORT_EMAIL } from '@/features/shared/constants.ts';

interface AccessDeniedProps {
  description?: string;
  title?: string;
}

export function AccessDenied({ description, title }: AccessDeniedProps) {
  const { t } = useTranslation();

  return (
    <div className="flex min-h-[50vh] items-center justify-center p-4">
      <Card surface="canvas" data-ui-page="access" className="w-full max-w-md">
        <CardHeader className="pb-4">
          <div className={featureThemeClassName('authAccessDeniedDangerRoundIcon')}>
            <ShieldAlert className={featureThemeClassName('authAccessDeniedDangerIcon')} />
          </div>
          <CardTitle className="text-2xl">{title ?? t('errors.accessDenied.title')}</CardTitle>
          <CardDescription className="text-base">
            {description ?? t('errors.accessDenied.description')}
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="space-y-3">
            <Button
              data-action-id="auth.access-denied.history.back"
              onClick={() => window.history.back()}
              variant="outline"
              className="w-full"
            >
              <ArrowLeft className="mr-2 h-4 w-4" />
              {t('common.goBack')}
            </Button>

            <Button asChild data-action-id="auth.access-denied.home.open" className="w-full">
              <Link to="/" data-action-id="auth.access-denied.home.open">
                <Home className="mr-2 h-4 w-4" />
                {t('common.goHome')}
              </Link>
            </Button>
          </div>

          <div className="border-t pt-4">
            <p className="text-muted-foreground mb-3 text-sm">
              {t('errors.contactHint')}{' '}
              <a
                data-action-id="auth.access-denied.support-email.open"
                href={`mailto:${SUPPORT_EMAIL}`}
                className="hover:text-foreground underline"
              >
                {SUPPORT_EMAIL}
              </a>{' '}
              {t('errors.contactHintOr')}{' '}
              <a
                data-action-id="auth.access-denied.github-issues.open"
                href={GITHUB_ISSUES_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-foreground underline"
              >
                {t('errors.contactHintFileIssue')}
              </a>
              .
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
