'use client';

import { useEffect, useRef, useState } from 'react';

import { usePushSubscription } from '@/features/pwa/hooks/usePushSubscription.ts';
import { pushApiFetch } from '@/features/pwa/push-api';
import { toast } from '@/features/shared/ui/ui/sonner';
import { useTranslation } from '@/features/shared/hooks/use-translation.ts';
import { PushNotificationToggleView } from './PushNotificationToggleView';
import { localizeAppError, parseAppError } from '@/features/shared/errors/app-error';

interface PushNotificationToggleProps {
  variant?: 'default' | 'card' | 'minimal' | 'settings';
  showDescription?: boolean;
  showDiagnostics?: boolean;
}

interface PushTestState {
  jobId: string;
  status: 'pending' | 'processing' | 'sent' | 'skipped' | 'failed';
  skipReason?: string | null;
  error?: string | null;
}

const TEST_STATUS_CHECK_LIMIT = 6;

function isPendingTest(status: PushTestState['status']) {
  return status === 'pending' || status === 'processing';
}

export function PushNotificationToggle({
  variant = 'default',
  showDescription = true,
  showDiagnostics = false,
}: PushNotificationToggleProps) {
  const { t } = useTranslation();
  const push = usePushSubscription();
  const {
    isSupported,
    isSubscribed,
    isLoading,
    isOnline = true,
    permission,
    error,
    subscribe,
    unsubscribe,
    deviceId,
  } = push;
  const [testState, setTestState] = useState<PushTestState | null>(null);
  const [testLoading, setTestLoading] = useState(false);
  const testTimer = useRef<number | null>(null);
  const testRun = useRef(0);

  useEffect(() => {
    const jobId = testState?.jobId;
    const handleVisible = () => {
      if (document.visibilityState === 'visible' && jobId) {
        const run = testRun.current;
        void pushApiFetch<PushTestState>(`/api/push/test/${jobId}`, { method: 'GET' })
          .then(status => {
            if (testRun.current === run) {
              setTestState(current =>
                current?.jobId === jobId &&
                (isPendingTest(current.status) || !isPendingTest(status.status))
                  ? status
                  : current
              );
            }
          })
          .catch(() => undefined);
      }
    };
    document.addEventListener('visibilitychange', handleVisible);
    return () => {
      document.removeEventListener('visibilitychange', handleVisible);
    };
  }, [testState?.jobId]);

  useEffect(
    () => () => {
      testRun.current += 1;
      if (testTimer.current) window.clearTimeout(testTimer.current);
    },
    []
  );

  const handleToggle = async () => {
    if (isLoading || (!isOnline && !isSubscribed)) return;
    try {
      if (isSubscribed) {
        const result = await unsubscribe();
        if (result === 'pending') {
          toast.info(t('components.pushNotifications.deactivatedOnDevice'));
        } else {
          toast.success(t('components.pushNotifications.deactivated'));
        }
      } else {
        await subscribe();
        // Only show success if subscribe didn't throw
        toast.success(t('components.pushNotifications.activated'));
      }
    } catch (err: unknown) {
      console.error('[PushNotificationToggle] Error:', err);
      toast.error(
        parseAppError(err)
          ? localizeAppError(err)
          : err instanceof Error
            ? err.message
            : t('components.pushNotifications.error')
      );
    }
  };

  const handleTest = async () => {
    if (!deviceId || !isSubscribed || !isOnline || testLoading) return;
    const run = ++testRun.current;
    setTestState(null);
    setTestLoading(true);

    const scheduleStatusCheck = (jobId: string, delay: number, checksLeft: number) => {
      testTimer.current = window.setTimeout(async () => {
        try {
          const status = await pushApiFetch<PushTestState>(`/api/push/test/${jobId}`, {
            method: 'POST',
          });
          if (testRun.current !== run) return;
          setTestState(current =>
            current && !isPendingTest(current.status) && isPendingTest(status.status)
              ? current
              : status
          );
          if (isPendingTest(status.status) && checksLeft > 1) {
            scheduleStatusCheck(jobId, 1500, checksLeft - 1);
            return;
          }
        } catch (testError) {
          if (testRun.current !== run) return;
          setTestState(current =>
            current && isPendingTest(current.status)
              ? { jobId, status: 'failed', error: localizeAppError(testError) }
              : current
          );
        }
        testTimer.current = null;
        setTestLoading(false);
      }, delay);
    };

    try {
      const scheduled = await pushApiFetch<PushTestState>('/api/push/test', {
        method: 'POST',
        body: JSON.stringify({
          deviceId,
          title: t('components.pushNotifications.test.title'),
          message: t('components.pushNotifications.test.message'),
        }),
      });
      if (testRun.current !== run) return;
      setTestState(scheduled);
      if (isPendingTest(scheduled.status)) {
        scheduleStatusCheck(scheduled.jobId, 5500, TEST_STATUS_CHECK_LIMIT);
      } else {
        setTestLoading(false);
      }
    } catch (testError) {
      if (testRun.current !== run) return;
      setTestLoading(false);
      toast.error(localizeAppError(testError));
    }
  };

  return (
    <PushNotificationToggleView
      variant={variant}
      showDescription={showDescription}
      t={t}
      isSupported={isSupported}
      isSubscribed={isSubscribed}
      isLoading={isLoading}
      isOnline={isOnline}
      permission={permission}
      error={error}
      serviceWorkerReady={push.serviceWorkerReady}
      serverSynchronized={push.serverSynchronized}
      serverRemovalPending={push.serverRemovalPending}
      requiresIosInstall={push.requiresIosInstall}
      showDiagnostics={showDiagnostics}
      testState={testState}
      testLoading={testLoading}
      handleToggle={handleToggle}
      handleTest={handleTest}
    />
  );
}
