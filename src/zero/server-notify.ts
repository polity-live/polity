/**
 * Server-side notification dispatcher.
 *
 * Thin wrapper around notification-helpers. Server mutator overrides may
 * either fire-and-forget or await the returned promise when delivery must
 * finish before the mutation returns. Errors are logged but never bubble up
 * to the caller.
 */
import * as helpers from '@/features/notifications/utils/notification-helpers.ts';
import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';
import { mutationDiagnostic } from '@/server/zero-mutation-diagnostics';
import { afterCommit } from '@/server/after-commit';

const LOG = '[ServerNotify]';

type NotificationName = Extract<keyof typeof helpers, `notify${string}`>;
type NotificationParams<Name extends NotificationName> = Parameters<(typeof helpers)[Name]>[0];
type Deliver = () => Promise<void>;
const pendingNotificationStorage = new AsyncLocalStorage<Set<Promise<void>>>();
const deferredNotifications = new AsyncLocalStorage<Map<string, Deliver>>();

/** Publish only after a successful transaction; a rollback drops the entire set. */
export async function withDeferredNotifications<T>(work: () => Promise<T>): Promise<T> {
  const pending = new Map<string, Deliver>();
  const result = await deferredNotifications.run(pending, work);
  for (const [key, deliver] of pending) await afterCommit(key, deliver);
  return result;
}

/**
 * Keeps fire-and-forget notification work alive until the enclosing mutation
 * request has finished. This preserves existing call-site semantics while
 * preventing serverless request teardown from dropping pending inserts.
 */
export async function withNotificationDeliveryQueue<T>(callback: () => Promise<T>): Promise<T> {
  const pending = new Set<Promise<void>>();
  return pendingNotificationStorage.run(pending, async () => {
    try {
      return await callback();
    } finally {
      const started = performance.now();
      while (pending.size > 0) {
        await Promise.all([...pending]);
      }
      mutationDiagnostic('delivery', started);
    }
  });
}

/**
 * Calls the named notification helper and returns its completion promise.
 * Callers may ignore the promise for fire-and-forget delivery. Errors are
 * swallowed so notification failures never affect the mutation.
 */
export function fireNotification<Name extends NotificationName>(
  helperName: Name,
  params: NoInfer<NotificationParams<Name>>
): Promise<void> {
  const hash = createHash('sha256').update(JSON.stringify(params)).digest('hex');
  const key = `notification:${helperName}:${hash}`;
  const deliver = () => {
    const helper = helpers[helperName] as (input: NotificationParams<Name>) => Promise<unknown>;
    if (typeof helper !== 'function') {
      console.error(LOG, `Unknown helper: ${helperName}`);
      return Promise.resolve();
    }
    const completion = Promise.resolve()
      .then(() => helper(params))
      .then(() => undefined)
      .catch((err: unknown) => console.error(LOG, `${helperName} failed:`, err));
    const pending = pendingNotificationStorage.getStore();
    pending?.add(completion);
    void completion.finally(() => pending?.delete(completion));
    return completion;
  };
  const deferred = deferredNotifications.getStore();
  if (deferred) {
    deferred.set(key, deliver);
    return Promise.resolve();
  }
  return afterCommit(key, deliver)?.then(() => undefined) ?? Promise.resolve();
}
