import { useEffect, useMemo, useRef, useState } from 'react';
import { eventProtocolSuggestionDraftFn } from '@/server/event-protocol-preview';
import {
  protocolSuggestionDraft,
  type ProtocolSuggestionDraft,
} from '@/zero/event-protocols/schema';

const emptyDrafts: ProtocolSuggestionDraft[] = [];

function recoverDrafts(key: string | undefined) {
  if (!key) return {};
  try {
    const raw = JSON.parse(window.sessionStorage.getItem(key) ?? '[]');
    if (!Array.isArray(raw)) return {};
    const drafts = [];
    for (const item of raw) {
      const parsed = protocolSuggestionDraft.safeParse(item);
      if (parsed.success) drafts.push([parsed.data.nativeId, parsed.data] as const);
    }
    return Object.fromEntries(drafts);
  } catch {
    return {};
  }
}

function updateBufferedDraft(
  key: string | undefined,
  draft: ProtocolSuggestionDraft,
  saved = false
) {
  if (!key) return;
  const buffered = recoverDrafts(key);
  const previous = buffered[draft.nativeId];
  if (
    saved ? previous?.updatedAt !== draft.updatedAt : (previous?.updatedAt ?? 0) > draft.updatedAt
  )
    return;
  if (saved) Reflect.deleteProperty(buffered, draft.nativeId);
  else buffered[draft.nativeId] = draft;
  try {
    if (Object.keys(buffered).length)
      window.sessionStorage.setItem(key, JSON.stringify(Object.values(buffered)));
    else window.sessionStorage.removeItem(key);
  } catch {
    // The server can still save the edit when this browser blocks storage.
  }
}

export function useProtocolSuggestionDrafts({
  eventId,
  viewerId,
  accessToken,
  enabled,
  serverDrafts = emptyDrafts,
}: {
  eventId: string;
  viewerId?: string;
  accessToken?: string;
  enabled: boolean;
  serverDrafts?: ProtocolSuggestionDraft[];
}) {
  const key = viewerId ? `polity:protocol:suggestions:${viewerId}:${eventId}` : undefined;
  const [queued, setQueued] = useState<Record<string, ProtocolSuggestionDraft>>(() =>
    recoverDrafts(key)
  );
  const queue = useRef(queued);
  const [acknowledged, setAcknowledged] = useState<Record<string, ProtocolSuggestionDraft>>({});
  const [failures, setFailures] = useState<Record<string, unknown>>({});
  const flying = useRef(new Set<string>());
  const clock = useRef(0);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const drafts = useMemo(() => {
    const latest = new Map<string, ProtocolSuggestionDraft>();
    for (const draft of [
      ...serverDrafts,
      ...Object.values(acknowledged),
      ...Object.values(queued),
    ]) {
      if ((latest.get(draft.nativeId)?.updatedAt ?? -1) <= draft.updatedAt)
        latest.set(draft.nativeId, draft);
    }
    return latest;
  }, [serverDrafts, acknowledged, queued]);

  function writeQueue(next: Record<string, ProtocolSuggestionDraft>) {
    queue.current = next;
    setQueued(next);
  }

  function retry(id: string) {
    setFailures(current => {
      const next = { ...current };
      Reflect.deleteProperty(next, id);
      return next;
    });
  }

  function stage(draft: Omit<ProtocolSuggestionDraft, 'updatedAt'>) {
    const queuedDraft = queue.current[draft.nativeId] ?? drafts.get(draft.nativeId);
    const buffered = recoverDrafts(key)[draft.nativeId];
    const previous =
      buffered && buffered.updatedAt > (queuedDraft?.updatedAt ?? 0) ? buffered : queuedDraft;
    if (
      previous?.markup === draft.markup &&
      previous.title === draft.title &&
      previous.sectionRevision === draft.sectionRevision
    )
      return;
    clock.current = Math.max(Date.now(), clock.current + 1, (previous?.updatedAt ?? 0) + 1);
    const next = { ...draft, updatedAt: clock.current };
    updateBufferedDraft(key, next);
    writeQueue({ ...queue.current, [draft.nativeId]: next });
    retry(draft.nativeId);
  }

  function forget(draft: ProtocolSuggestionDraft) {
    const next = { ...queue.current };
    Reflect.deleteProperty(next, draft.nativeId);
    updateBufferedDraft(key, draft, true);
    writeQueue(next);
    retry(draft.nativeId);
  }

  useEffect(() => {
    if (!enabled || !key || !accessToken) return;
    const pending = Object.values(queued).filter(
      draft => !flying.current.has(draft.nativeId) && !(draft.nativeId in failures)
    );
    if (!pending.length) return;
    const timer = setTimeout(() => {
      for (const draft of pending) {
        const id = draft.nativeId;
        if (queue.current[id] !== draft) continue;
        flying.current.add(id);
        void eventProtocolSuggestionDraftFn({
          data: { eventId, draft },
          headers: { Authorization: `Bearer ${accessToken}` },
        })
          .then(saved => {
            if (!mounted.current) return;
            setAcknowledged(current => ({ ...current, [id]: saved ?? { ...draft, markup: null } }));
            if (queue.current[id] === draft) forget(draft);
          })
          .catch(error => {
            if (mounted.current && queue.current[id] === draft)
              setFailures(current => ({ ...current, [id]: error }));
          })
          .finally(() => {
            flying.current.delete(id);
            if (mounted.current && queue.current[id] && queue.current[id] !== draft)
              setQueued({ ...queue.current });
          });
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [accessToken, enabled, eventId, failures, key, queued]);

  return {
    drafts,
    stage,
    retry,
    failures,
    saving: Object.keys(queued).length > Object.keys(failures).length,
  };
}
