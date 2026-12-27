import { useEffect, useRef } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { toast } from '@/features/shared/ui/ui/sonner';

import { createClient } from '@/lib/supabase/client';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import { consumePendingGoogleLanguage } from '@/features/auth/logic/authLanguage';
import { consumeChatGptLinkUser } from '@/features/auth/logic/chatgptAuth';
import {
  completeAuthCallback,
  type AuthCallbackGateway,
  type AuthCallbackUser,
  type AuthCallbackOutcome,
} from '@/features/auth/logic/authCallbackService';

export function useAuthCallbackPageController() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const completion = useRef<Promise<AuthCallbackOutcome> | null>(null);
  const linkUserId = useRef<string | null>(null);

  useEffect(() => {
    let isActive = true;

    const finalizeAuthCallback = async () => {
      try {
        const supabase = createClient();
        const gateway: AuthCallbackGateway = {
          exchangeCodeForSession: async code => {
            const { error } = await supabase.auth.exchangeCodeForSession(code);
            return { error };
          },
          getUser: async () => {
            const { data, error } = await supabase.auth.getUser();
            return { user: data.user as AuthCallbackUser | null, error };
          },
          updateLanguage: async language => {
            const { error } = await supabase.auth.updateUser({ data: { language } });
            return { error };
          },
        };
        if (!completion.current) {
          linkUserId.current = consumeChatGptLinkUser();
          completion.current = completeAuthCallback({
            gateway,
            pendingLanguage: consumePendingGoogleLanguage(),
            search: window.location.search,
            expectedLinkUserId: linkUserId.current,
          });
        }
        const outcome = await completion.current;

        if (!outcome.ok) {
          if (isActive) {
            toast.error(
              t(
                outcome.source === 'external'
                  ? 'auth.callback.externalFailed'
                  : 'auth.callback.failed'
              )
            );
            if (outcome.linkSettingsUserId) {
              navigate({
                to: '/user/$id/settings',
                params: { id: outcome.linkSettingsUserId },
                search: { tab: 'ai' },
                replace: true,
              });
            } else {
              navigate({ to: outcome.destination });
            }
          }
          return;
        }

        if (outcome.isNewUser) {
          sessionStorage.setItem('polity_onboarding', 'true');
        }

        if (isActive) {
          if (
            new URLSearchParams(window.location.search).get('chatgpt') === 'link' &&
            linkUserId.current
          ) {
            navigate({
              to: '/user/$id/settings',
              params: { id: linkUserId.current },
              search: { tab: 'ai' },
            });
          } else {
            if (outcome.destination === '/' || outcome.destination === '/auth/reset-password') {
              navigate({ to: outcome.destination });
            } else {
              navigate({
                to: '/invite/$token',
                params: { token: outcome.destination.slice('/invite/'.length) },
              });
            }
          }
        }
      } catch (error) {
        console.error('Failed to complete auth callback:', error);

        if (isActive) {
          toast.error(t('auth.callback.failed'));
          navigate({ to: '/auth/sign-in' });
        }
      }
    };

    void finalizeAuthCallback();

    return () => {
      isActive = false;
    };
  }, [navigate, t]);
}
