import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/providers/auth-provider';
import { eventProtocolActionFn, eventProtocolWorkspaceFn } from '@/server/event-protocol-preview';
import type { ProtocolWorkflowAction } from '@/zero/event-protocols/schema';
import { useQuery } from '@/zero/observed-query';
import { queries } from '@/zero/queries';
import type { ProtocolWorkspace } from './ProtocolWorkflow';

export function useProtocolWorkspace(eventId: string, view: 'document' | 'section') {
  const { session, loading: authLoading } = useAuth();
  const accessToken = session?.access_token;
  const viewerId = session?.user?.id;
  const [state, stateResult] = useQuery(queries.eventProtocols.workspaceState({ eventId }));
  const [minutes, minutesResult] = useQuery(queries.eventProtocols.minutesAccess({ eventId }));
  const [agenda] = useQuery(
    state && view === 'document' ? queries.eventProtocols.agenda({ eventId }) : undefined
  );
  const [loaded, setLoaded] = useState<{
    eventId: string;
    viewerId?: string;
    data: ProtocolWorkspace | null;
  }>();
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const actionInFlight = useRef(false);
  const request = useRef(0);

  const load = useCallback(async () => {
    if (!accessToken || authLoading) return;
    const generation = ++request.current;
    try {
      const data = await eventProtocolWorkspaceFn({
        data: { eventId },
        headers: { Authorization: 'Bearer ' + accessToken },
      });
      if (request.current === generation) setLoaded({ eventId, viewerId, data });
    } catch (failure) {
      if (request.current === generation) setError(failure);
    }
  }, [accessToken, authLoading, eventId, viewerId]);

  useEffect(() => {
    if (state && (view === 'document' || state.phase !== 'draft')) void load();
    return () => {
      request.current += 1;
    };
  }, [load, state, agenda, minutes, view]);

  async function run(action: ProtocolWorkflowAction) {
    if (busy || actionInFlight.current || authLoading || !accessToken) return false;
    actionInFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      await eventProtocolActionFn({
        data: { eventId, ...action },
        headers: { Authorization: 'Bearer ' + accessToken },
      });
      await load();
      return true;
    } catch (failure) {
      setError(failure);
      return false;
    } finally {
      actionInFlight.current = false;
      setBusy(false);
    }
  }

  const workspace =
    state && loaded?.eventId === eventId && loaded.viewerId === viewerId ? loaded.data : null;
  const canEditText = Boolean(
    workspace?.canEditText &&
    (minutes || (workspace.phase === 'draft' && workspace.manager)) &&
    state?.phase !== 'final_vote' &&
    state?.phase !== 'approved'
  );

  return {
    workspace,
    canEditText,
    minutes,
    minutesResult,
    state,
    stateResult,
    accessToken,
    viewerId,
    authLoading,
    load,
    run,
    error,
    setError,
    busy,
    setBusy,
  };
}
