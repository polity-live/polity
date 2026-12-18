/**
 * Auth Sign-In Hook
 * Business logic for email+password sign-in and magic link fallback
 */

import { useState, useCallback } from 'react';
import { toast } from '@/features/shared/ui/ui/sonner';
import { createClient } from '@/lib/supabase/client';
import { useAuthStore } from '../auth';
import { useTranslation } from '@/features/shared/hooks/use-translation';

interface SignInResult {
  success: boolean;
  isNewUser: boolean;
  error?: string;
}

interface UseAuthSignInReturn {
  isSigningIn: boolean;
  isSendingMagicLink: boolean;
  signIn: (email: string, password: string) => Promise<SignInResult>;
  sendMagicLink: (email: string) => Promise<{ success: boolean; error?: string }>;
  resetPassword: (email: string) => Promise<{ success: boolean; error?: string }>;
}

/**
 * Hook for handling email+password sign-in
 * Also provides magic link fallback and password reset
 */
export function useAuthSignIn(): UseAuthSignInReturn {
  const { t } = useTranslation();
  const [pendingAction, setPendingAction] = useState<'password' | 'magic-link' | 'reset' | null>(
    null
  );
  const {
    signInWithPassword,
    requestMagicCode,
    resetPassword: storeResetPassword,
  } = useAuthStore();

  const signIn = useCallback(
    async (email: string, password: string): Promise<SignInResult> => {
      setPendingAction('password');

      try {
        const success = await signInWithPassword(email, password);

        if (!success) {
          return {
            success: false,
            isNewUser: false,
            error: t('auth.signIn.invalidCredentials'),
          };
        }

        // Check if new user (created_at within last 60 seconds)
        const supabase = createClient();
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (!user?.id) {
          return {
            success: false,
            isNewUser: false,
            error: t('features.auth.errors.authenticationFailed'),
          };
        }

        const createdAt = new Date(user.created_at).getTime();
        const isNewUser = Date.now() - createdAt < 300_000;

        return { success: true, isNewUser };
      } catch (error) {
        console.error('Password sign-in failed:', error);
        const errorMessage = t('features.auth.errors.unexpectedError');
        toast.error(errorMessage);
        return { success: false, isNewUser: false, error: errorMessage };
      } finally {
        setPendingAction(null);
      }
    },
    [signInWithPassword, t]
  );

  const sendMagicLink = useCallback(
    async (email: string): Promise<{ success: boolean; error?: string }> => {
      setPendingAction('magic-link');
      try {
        const success = await requestMagicCode(email);
        if (!success) {
          return { success: false, error: t('features.auth.errors.magicLinkFailed') };
        }
        return { success: true };
      } catch (error) {
        console.error('Magic-link sign-in failed:', error);
        const errorMessage = t('features.auth.errors.unexpectedError');
        toast.error(errorMessage);
        return { success: false, error: errorMessage };
      } finally {
        setPendingAction(null);
      }
    },
    [requestMagicCode, t]
  );

  const resetPassword = useCallback(
    async (email: string): Promise<{ success: boolean; error?: string }> => {
      setPendingAction('reset');
      try {
        const success = await storeResetPassword(email);
        if (!success) {
          return { success: false, error: t('auth.forgotPassword.sendFailed') };
        }
        return { success: true };
      } catch (error) {
        console.error('Password reset request failed:', error);
        const errorMessage = t('features.auth.errors.unexpectedError');
        toast.error(errorMessage);
        return { success: false, error: errorMessage };
      } finally {
        setPendingAction(null);
      }
    },
    [storeResetPassword, t]
  );

  return {
    isSigningIn: pendingAction !== null,
    isSendingMagicLink: pendingAction === 'magic-link',
    signIn,
    sendMagicLink,
    resetPassword,
  };
}
