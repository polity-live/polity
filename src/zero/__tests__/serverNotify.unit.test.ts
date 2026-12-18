import { beforeEach, describe, expect, it, vi } from 'vitest';
import { withAfterCommit } from '@/server/after-commit';

const notificationHelperMock = vi.fn();

vi.mock('@/features/notifications/utils/notification-helpers.ts', () => ({
  notifyConversationRequest: undefined,
  notifyConversationAccepted: (...args: unknown[]) => notificationHelperMock(...args),
}));

import {
  fireNotification,
  withNotificationDeliveryQueue,
  withDeferredNotifications,
} from '../server-notify';

const params = {
  senderId: 'sender',
  senderName: 'Sender',
  recipientUserId: 'user',
  conversationId: 'conversation',
};

describe('fireNotification', () => {
  it('drops deferred notifications on rollback and publishes after successful completion', async () => {
    notificationHelperMock.mockResolvedValue(undefined);
    await expect(
      withDeferredNotifications(async () => {
        await fireNotification('notifyConversationAccepted', params);
        expect(notificationHelperMock).not.toHaveBeenCalled();
        throw new Error('rollback');
      })
    ).rejects.toThrow('rollback');
    expect(notificationHelperMock).not.toHaveBeenCalled();
    await withDeferredNotifications(async () => {
      await fireNotification('notifyConversationAccepted', params);
      expect(notificationHelperMock).not.toHaveBeenCalled();
    });
    expect(notificationHelperMock).toHaveBeenCalledTimes(1);
  });
  beforeEach(() => {
    notificationHelperMock.mockReset();
  });

  it('only dispatches once after the transaction commits', async () => {
    await expect(
      withAfterCommit(async () => {
        await fireNotification('notifyConversationAccepted', params);
        throw new Error('transaction rejected');
      })
    ).rejects.toThrow('transaction rejected');
    expect(notificationHelperMock).not.toHaveBeenCalled();

    await withAfterCommit(async () => {
      await fireNotification('notifyConversationAccepted', params);
      await fireNotification('notifyConversationAccepted', params);
      expect(notificationHelperMock).not.toHaveBeenCalled();
    });
    expect(notificationHelperMock).toHaveBeenCalledExactlyOnceWith(params);
  });

  it('returns a promise that settles after the helper completes', async () => {
    let resolveHelper: (() => void) | undefined;
    notificationHelperMock.mockReturnValueOnce(
      new Promise<void>(resolve => {
        resolveHelper = resolve;
      })
    );

    let dispatchCompleted = false;
    const dispatch = fireNotification('notifyConversationAccepted', params).then(() => {
      dispatchCompleted = true;
    });

    await Promise.resolve();
    expect(notificationHelperMock).toHaveBeenCalledWith(params);
    expect(dispatchCompleted).toBe(false);

    resolveHelper?.();
    await dispatch;

    expect(dispatchCompleted).toBe(true);
  });

  it('logs helper failures without rejecting the returned promise', async () => {
    const error = new Error('delivery failed');
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    notificationHelperMock.mockRejectedValueOnce(error);

    await expect(fireNotification('notifyConversationAccepted', params)).resolves.toBeUndefined();
    expect(consoleError).toHaveBeenCalledWith(
      '[ServerNotify]',
      'notifyConversationAccepted failed:',
      error
    );

    consoleError.mockRestore();
  });

  it('logs an unknown helper without dispatching notification work', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await expect(fireNotification('notifyConversationRequest', params)).resolves.toBeUndefined();
    expect(consoleError).toHaveBeenCalledWith(
      '[ServerNotify]',
      'Unknown helper: notifyConversationRequest'
    );
    expect(notificationHelperMock).not.toHaveBeenCalled();

    consoleError.mockRestore();
  });

  it('waits for unawaited notification work before finishing a mutation request', async () => {
    let resolveHelper: (() => void) | undefined;
    notificationHelperMock.mockReturnValueOnce(
      new Promise<void>(resolve => {
        resolveHelper = resolve;
      })
    );

    let requestCompleted = false;
    const request = withNotificationDeliveryQueue(async () => {
      void fireNotification('notifyConversationAccepted', params);
      return 'mutation-result';
    }).then(result => {
      requestCompleted = true;
      return result;
    });

    await Promise.resolve();
    expect(requestCompleted).toBe(false);
    resolveHelper?.();
    await expect(request).resolves.toBe('mutation-result');
    expect(requestCompleted).toBe(true);
  });
});
