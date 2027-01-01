/**
 * useAgendaNavigation Hook
 *
 * Provides functionality for navigating through agenda items,
 * activating/completing items, and sending notifications.
 */

import { useState, useMemo, useCallback } from 'react';
import { useAgendaActions } from '@/zero/agendas/useAgendaActions';
import { useEventActions } from '@/zero/events/useEventActions';
import { useEventWithAgendaAndParticipants } from '@/zero/events/useEventState';
import { useAuth } from '@/providers/auth-provider';
import { usePermissions } from '@/zero/rbac';
import { toast } from '@/features/shared/ui/ui/sonner';
import { translate as translateText } from '@/features/shared/hooks/use-translation';
import {
  serverConfirmed,
  trackServerFinalization,
  waitForClientApply,
} from '@/zero/mutate-with-server-check';
import {
  isAppTutorialActiveInDocument,
  reportAppTutorialAction,
} from '@/features/app-tutorial/events';
import { localizeAppError } from '@/features/shared/errors/app-error';

interface AgendaItem {
  id: string;
  title: string | null;
  type: string | null;
  status: string | null;
  order: number;
  activatedAt?: number;
  completedAt?: number;
}

interface UseAgendaNavigationResult {
  currentAgendaItem: AgendaItem | null;
  startableAgendaItem: AgendaItem | null;
  currentIndex: number;
  totalItems: number;
  canNavigate: boolean;
  isLoading: boolean;
  activateAgendaItem: (itemId: string) => Promise<void>;
  startFirstPendingItem: () => Promise<void>;
  moveToNextItem: () => Promise<void>;
  moveToPreviousItem: () => Promise<void>;
  completeCurrentItem: () => Promise<void>;
  hasNextItem: boolean;
  hasPreviousItem: boolean;
  hasStartableItem: boolean;
  canMoveToNextItem: boolean;
  isCurrentItemCompleted: boolean;
}

type NavigationEvent = NonNullable<ReturnType<typeof useEventWithAgendaAndParticipants>['event']>;
export interface AgendaNavigationProjection {
  event: Pick<NavigationEvent, 'current_agenda_item_id'> | null | undefined;
  agendaItems: NavigationEvent['agenda_items'];
  isLoading: boolean;
}

export function useAgendaNavigation(
  eventId: string,
  projection?: AgendaNavigationProjection
): UseAgendaNavigationResult {
  const { user } = useAuth();
  const { updateAgendaItem } = useAgendaActions();
  const { updateEvent } = useEventActions();
  const { can } = usePermissions({ eventId });
  const [isLoading, setIsLoading] = useState(false);

  // Query event with agenda items
  const fallback = useEventWithAgendaAndParticipants(projection ? undefined : eventId);
  const event = useMemo(
    () =>
      projection
        ? projection.event
          ? {
              current_agenda_item_id: projection.event.current_agenda_item_id,
              agenda_items: projection.agendaItems,
            }
          : null
        : fallback.event,
    [projection?.event, projection?.agendaItems, fallback.event]
  );
  const queryLoading = projection ? projection.isLoading : fallback.isLoading;
  const agendaItems: AgendaItem[] = useMemo(() => {
    if (!event?.agenda_items) return [];
    return [...event.agenda_items]
      .map(item => ({
        id: item.id,
        title: item.title,
        type: item.type,
        status: item.status,
        order: item.order_index || 0,
        activatedAt: typeof item.activated_at === 'number' ? item.activated_at : undefined,
        completedAt: typeof item.completed_at === 'number' ? item.completed_at : undefined,
      }))
      .sort((a, b) => a.order - b.order);
  }, [event?.agenda_items]);

  const currentAgendaItemId = useMemo(() => {
    if (!event?.agenda_items) return null;

    const activeItem = [...event.agenda_items].find(item => {
      const isActive = item.status === 'in-progress' || item.status === 'active';
      const isCompleted = item.status === 'completed' || Boolean(item.completed_at);
      return isActive && !isCompleted;
    });

    if (activeItem) {
      return activeItem.id;
    }

    if (event.current_agenda_item_id) {
      const currentItem = event.agenda_items.find(item => item.id === event.current_agenda_item_id);
      // Keep an explicitly selected completed item addressable until the
      // event pointer advances. Navigation controls use that short-lived
      // state to enable moving to the next item.
      if (currentItem) {
        return currentItem.id;
      }
    }

    return null;
  }, [event?.agenda_items, event?.current_agenda_item_id]);

  const currentAgendaItem = useMemo(() => {
    if (!currentAgendaItemId) return null;
    return agendaItems.find(item => item.id === currentAgendaItemId);
  }, [currentAgendaItemId, agendaItems]);

  const currentIndex = useMemo(() => {
    if (!currentAgendaItemId) return -1;
    return agendaItems.findIndex(item => item.id === currentAgendaItemId);
  }, [currentAgendaItemId, agendaItems]);

  const canManageAgenda = can('manage', 'agendaItems');

  const hasNextItem = currentIndex < agendaItems.length - 1;
  const hasPreviousItem = currentIndex > 0;
  const startableAgendaItem = useMemo(
    () =>
      agendaItems.find(item => !(item.status === 'completed' || Boolean(item.completedAt))) ?? null,
    [agendaItems]
  );
  const hasStartableItem = !currentAgendaItem && Boolean(startableAgendaItem);
  const isCurrentItemCompleted =
    currentAgendaItem?.status === 'completed' || Boolean(currentAgendaItem?.completedAt);
  const canMoveToNextItem = hasNextItem && isCurrentItemCompleted;

  const activateAgendaItem = useCallback(
    async (itemId: string) => {
      if (!user || !canManageAgenda) {
        toast.error(
          translateText(
            'generated.inline.0002_you_do_not_have_permission_to_manage_the_agen_69bff3b4'
          )
        );
        return;
      }

      const item = agendaItems.find(i => i.id === itemId);
      if (!item) {
        toast.error(translateText('generated.inline.0003_agenda_item_not_found_b8a57489'));
        return;
      }

      setIsLoading(true);
      try {
        const tutorialIsActive = isAppTutorialActiveInDocument();
        const monitorTutorialMutation = (result: ReturnType<typeof updateAgendaItem>) => {
          trackServerFinalization(result, {
            onError: error => toast.error(localizeAppError(error)),
          });
        };

        // Deactivate current item if exists
        if (currentAgendaItem) {
          const deactivateResult = updateAgendaItem(
            isCurrentItemCompleted
              ? { id: currentAgendaItem.id, status: 'completed' }
              : {
                  id: currentAgendaItem.id,
                  status: 'pending',
                  activated_at: null,
                  start_time: null,
                }
          );
          await waitForClientApply(deactivateResult);
          if (tutorialIsActive) monitorTutorialMutation(deactivateResult);
          else await serverConfirmed(deactivateResult);
        }

        // Activate the new item
        const activateResult = updateAgendaItem({
          id: itemId,
          status: 'in-progress',
          start_time: Date.now(),
          activated_at: Date.now(),
          ...(item.status === 'completed' || item.completedAt
            ? { completed_at: null, end_time: null }
            : {}),
        });
        await waitForClientApply(activateResult);
        if (tutorialIsActive) monitorTutorialMutation(activateResult);
        else await serverConfirmed(activateResult);

        const eventResult = updateEvent({
          id: eventId,
          current_agenda_item_id: itemId,
          status: 'active',
        });
        await waitForClientApply(eventResult);
        const reportEventStarted = () =>
          reportAppTutorialAction({ type: 'mutation', event: 'event.started' });
        if (tutorialIsActive) {
          trackServerFinalization(eventResult, {
            onSuccess: reportEventStarted,
            onError: error => toast.error(localizeAppError(error)),
          });
        } else {
          await serverConfirmed(eventResult);
          reportEventStarted();
        }

        toast.success(translateText('features.agendas.toasts.activated', { title: item.title }));
      } catch (error) {
        console.error('Error activating agenda item:', error);
        toast.error(translateText('generated.inline.0004_failed_to_activate_agenda_item_e09b69b5'));
        throw error;
      } finally {
        setIsLoading(false);
      }
    },
    [user, canManageAgenda, eventId, currentAgendaItem, isCurrentItemCompleted, agendaItems]
  );

  const startFirstPendingItem = useCallback(async () => {
    if (!startableAgendaItem) {
      toast.info(translateText('generated.inline.0005_no_remaining_agenda_item_to_start_dc08d9b5'));
      return;
    }

    await activateAgendaItem(startableAgendaItem.id);
  }, [startableAgendaItem, activateAgendaItem]);

  const moveToNextItem = useCallback(async () => {
    if (!hasNextItem) {
      toast.info(translateText('generated.inline.0006_no_more_agenda_items_c574f6a7'));
      return;
    }

    if (!isCurrentItemCompleted) {
      toast.info(
        translateText('generated.inline.0007_complete_the_current_agenda_item_first_0cc77895')
      );
      return;
    }

    const nextItem = agendaItems[currentIndex + 1];
    await activateAgendaItem(nextItem.id);
  }, [hasNextItem, isCurrentItemCompleted, currentIndex, agendaItems, activateAgendaItem]);

  const moveToPreviousItem = useCallback(async () => {
    if (!hasPreviousItem) {
      toast.info(translateText('generated.inline.0008_no_previous_agenda_items_24759f3c'));
      return;
    }

    const prevItem = agendaItems[currentIndex - 1];
    await activateAgendaItem(prevItem.id);
  }, [hasPreviousItem, currentIndex, agendaItems, activateAgendaItem]);

  const completeCurrentItem = useCallback(async () => {
    if (!user || !canManageAgenda || !currentAgendaItem) {
      toast.error(translateText('generated.inline.0009_cannot_complete_agenda_item_6971a097'));
      return;
    }

    setIsLoading(true);
    try {
      const completedAt = Date.now();
      const completion = updateAgendaItem({
        id: currentAgendaItem.id,
        status: 'completed',
        start_time: currentAgendaItem.activatedAt ?? completedAt,
        end_time: completedAt,
        completed_at: completedAt,
      });
      await waitForClientApply(completion);
      await serverConfirmed(completion);

      const clearSelection = updateEvent({
        id: eventId,
        current_agenda_item_id: null,
      });
      await waitForClientApply(clearSelection);
      await serverConfirmed(clearSelection);

      toast.success(
        translateText('features.agendas.toasts.completed', {
          title: currentAgendaItem.title,
        })
      );
    } catch (error) {
      console.error('Error completing agenda item:', error);
      toast.error(translateText('generated.inline.0010_failed_to_complete_agenda_item_46abed2b'));
      throw error;
    } finally {
      setIsLoading(false);
    }
  }, [user, canManageAgenda, currentAgendaItem, eventId]);

  return {
    currentAgendaItem: currentAgendaItem ?? null,
    startableAgendaItem,
    currentIndex,
    totalItems: agendaItems.length,
    canNavigate: canManageAgenda,
    isLoading: isLoading || queryLoading,
    activateAgendaItem,
    startFirstPendingItem,
    moveToNextItem,
    moveToPreviousItem,
    completeCurrentItem,
    hasNextItem,
    hasPreviousItem,
    hasStartableItem,
    canMoveToNextItem,
    isCurrentItemCompleted,
  };
}
