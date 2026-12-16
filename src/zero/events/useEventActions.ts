import { useCallback } from 'react';
import { useZero } from '@rocicorp/zero/react';
import { gatedToast as toast } from '@/features/notifications/utils/gated-toast';
import {
  useTranslation,
  translate as translateText,
} from '@/features/shared/hooks/use-translation';
import { mutators } from '../mutators';
import { onServerError, serverConfirmed } from '../mutate-with-server-check';
import {
  trackCreationUnlessSilent,
  type CreationMutationOptions,
} from '@/features/notifications/utils/mutation-finalization';

/**
 * Action hook for event mutations.
 * Every function is a thin wrapper around a custom mutator + sonner toast.
 * Mutations are optimistic — toasts show instantly, server errors appear in the background.
 */
export function useEventActions() {
  const zero = useZero();
  const { t } = useTranslation();

  // ── CRUD ───────────────────────────────────────────────────────────
  const createEvent = useCallback(
    (args: Parameters<typeof mutators.events.create>[0], options?: CreationMutationOptions) => {
      const result = zero.mutate(mutators.events.create(args));
      trackCreationUnlessSilent(result, 'event', options, args.id);
      return result;
    },
    [zero, t]
  );

  const createFullEvent = useCallback(
    (args: Parameters<typeof mutators.events.createFull>[0], options?: CreationMutationOptions) => {
      const result = zero.mutate(mutators.events.createFull(args));
      trackCreationUnlessSilent(result, 'event', options, args.event.id);
      return result;
    },
    [zero]
  );

  const updateEvent = useCallback(
    (
      args: Parameters<typeof mutators.events.update>[0],
      options?: { monitorServerError?: boolean }
    ) => {
      const result = zero.mutate(mutators.events.update(args));
      if (options?.monitorServerError !== false) {
        onServerError(result, () => toast.error(t('features.events.toasts.updateFailed')));
      }
      return result;
    },
    [zero, t]
  );

  const cancelEvent = useCallback(
    (
      args: Parameters<typeof mutators.events.cancel>[0],
      options?: { monitorServerError?: boolean }
    ) => {
      const result = zero.mutate(mutators.events.cancel(args));
      if (options?.monitorServerError !== false) {
        toast.success(t('features.events.toasts.cancelled'));
        onServerError(result, () => toast.error(t('features.events.toasts.cancelFailed')));
      }
      return result;
    },
    [zero, t]
  );

  const createOfflineParticipant = useCallback(
    (
      args: Parameters<typeof mutators.events.createOfflineParticipant>[0],
      options?: CreationMutationOptions
    ) => {
      const result = zero.mutate(mutators.events.createOfflineParticipant(args));
      trackCreationUnlessSilent(result, 'participant', options, args.id);
      return result;
    },
    [zero]
  );

  const updateOfflineParticipant = useCallback(
    (args: Parameters<typeof mutators.events.updateOfflineParticipant>[0]) => {
      const result = zero.mutate(mutators.events.updateOfflineParticipant(args));
      onServerError(result, () =>
        toast.error(
          translateText('generated.inline.1275_failed_to_update_offline_participant_0ec2531a')
        )
      );
      return result;
    },
    [zero]
  );

  const deleteOfflineParticipant = useCallback(
    (args: Parameters<typeof mutators.events.deleteOfflineParticipant>[0]) => {
      const result = zero.mutate(mutators.events.deleteOfflineParticipant(args));
      toast.success(translateText('generated.inline.1276_offline_participant_removed_4b7615af'));
      onServerError(result, () =>
        toast.error(
          translateText('generated.inline.1277_failed_to_remove_offline_participant_c1409b6f')
        )
      );
      return result;
    },
    [zero]
  );

  const importOfflineParticipants = useCallback(
    (args: Parameters<typeof mutators.events.importOfflineParticipants>[0]) => {
      const result = zero.mutate(mutators.events.importOfflineParticipants(args));
      toast.success(translateText('generated.inline.1278_offline_participants_imported_732491c1'));
      onServerError(result, () =>
        toast.error(
          translateText('generated.inline.1279_failed_to_import_offline_participants_0f41e206')
        )
      );
      return result;
    },
    [zero]
  );

  // ── Participation ──────────────────────────────────────────────────
  const joinEvent = useCallback(
    (
      args: Parameters<typeof mutators.events.joinEvent>[0],
      options?: { monitorServerError?: boolean }
    ) => {
      const result = zero.mutate(mutators.events.joinEvent(args));
      if (options?.monitorServerError !== false) {
        toast.success(t('features.events.toasts.joined'));
        onServerError(result, () => toast.error(t('features.events.toasts.joinFailed')));
      }
      return result;
    },
    [zero, t]
  );

  const inviteParticipant = useCallback(
    (
      args: Parameters<typeof mutators.events.inviteParticipant>[0],
      options?: CreationMutationOptions
    ) => {
      const result = zero.mutate(mutators.events.inviteParticipant(args));
      trackCreationUnlessSilent(result, 'invitation', options, args.id);
      return result;
    },
    [zero, t]
  );

  const inviteGroupMembers = useCallback(
    async (args: Parameters<typeof mutators.events.inviteGroupMembers>[0]) => {
      try {
        await serverConfirmed(zero.mutate(mutators.events.inviteGroupMembers(args)));
        toast.success(t('features.events.participants.groupInvitation.success'));
        return true;
      } catch {
        toast.error(t('features.events.participants.groupInvitation.error'));
        return false;
      }
    },
    [zero, t]
  );

  const leaveEvent = useCallback(
    (
      args: Parameters<typeof mutators.events.leaveEvent>[0],
      options?: { monitorServerError?: boolean }
    ) => {
      const result = zero.mutate(mutators.events.leaveEvent(args));
      if (options?.monitorServerError !== false) {
        toast.success(t('features.events.toasts.left'));
        onServerError(result, () => toast.error(t('features.events.toasts.leaveFailed')));
      }
      return result;
    },
    [zero, t]
  );

  const updateParticipant = useCallback(
    (
      args: Parameters<typeof mutators.events.updateParticipant>[0],
      options?: { monitorServerError?: boolean }
    ) => {
      const result = zero.mutate(mutators.events.updateParticipant(args));
      if (options?.monitorServerError !== false) {
        onServerError(result, () =>
          toast.error(t('features.events.toasts.updateParticipantFailed'))
        );
      }
      return result;
    },
    [zero, t]
  );

  const addParticipantRole = useCallback(
    (args: Parameters<typeof mutators.events.addParticipantRole>[0]) => {
      const result = zero.mutate(mutators.events.addParticipantRole(args));
      onServerError(result, () => toast.error(t('features.events.toasts.updateParticipantFailed')));
      return result;
    },
    [zero, t]
  );

  const removeParticipantRole = useCallback(
    (args: Parameters<typeof mutators.events.removeParticipantRole>[0]) => {
      const result = zero.mutate(mutators.events.removeParticipantRole(args));
      onServerError(result, () => toast.error(t('features.events.toasts.updateParticipantFailed')));
      return result;
    },
    [zero, t]
  );

  const syncParticipantRoles = useCallback(
    (args: Parameters<typeof mutators.events.syncParticipantRoles>[0]) => {
      const result = zero.mutate(mutators.events.syncParticipantRoles(args));
      onServerError(result, () => toast.error(t('features.events.toasts.updateParticipantFailed')));
      return result;
    },
    [zero, t]
  );

  // ── Delegates ──────────────────────────────────────────────────────
  const finalizeDelegates = useCallback(
    (args: Parameters<typeof mutators.events.finalizeDelegates>[0]) => {
      const result = zero.mutate(mutators.events.finalizeDelegates(args));
      toast.success(t('features.events.toasts.delegatesFinalized'));
      onServerError(result, () => toast.error(t('features.events.toasts.delegatesFinalizeFailed')));
      return result;
    },
    [zero, t]
  );

  // ── Roles ──────────────────────────────────────────────────────────
  const createRole = useCallback(
    (args: Parameters<typeof mutators.events.createRole>[0], options?: CreationMutationOptions) => {
      const result = zero.mutate(mutators.events.createRole(args));
      trackCreationUnlessSilent(result, 'role', options, args.id);
      return result;
    },
    [zero, t]
  );

  const updateRole = useCallback(
    (args: Parameters<typeof mutators.events.updateRole>[0]) => {
      const result = zero.mutate(mutators.events.updateRole(args));
      onServerError(result, () => toast.error(t('features.events.toasts.roleUpdateFailed')));
      return result;
    },
    [zero, t]
  );

  const deleteRole = useCallback(
    (args: Parameters<typeof mutators.events.deleteRole>[0]) => {
      const result = zero.mutate(mutators.events.deleteRole(args));
      toast.success(t('features.events.toasts.roleDeleted'));
      onServerError(result, () => toast.error(t('features.events.toasts.roleDeleteFailed')));
      return result;
    },
    [zero, t]
  );

  // ── Event Exceptions ───────────────────────────────────────────────
  const createException = useCallback(
    (
      args: Parameters<typeof mutators.events.createException>[0],
      options?: CreationMutationOptions
    ) => {
      const result = zero.mutate(mutators.events.createException(args));
      trackCreationUnlessSilent(result, 'eventException', options, args.id);
      return result;
    },
    [zero, t]
  );

  const updateException = useCallback(
    (args: Parameters<typeof mutators.events.updateException>[0]) => {
      const result = zero.mutate(mutators.events.updateException(args));
      toast.success(t('features.events.toasts.exceptionUpdated'));
      onServerError(result, () => toast.error(t('features.events.toasts.exceptionUpdateFailed')));
      return result;
    },
    [zero, t]
  );

  const deleteException = useCallback(
    (args: Parameters<typeof mutators.events.deleteException>[0]) => {
      const result = zero.mutate(mutators.events.deleteException(args));
      toast.success(t('features.events.toasts.exceptionDeleted'));
      onServerError(result, () => toast.error(t('features.events.toasts.exceptionDeleteFailed')));
      return result;
    },
    [zero, t]
  );

  return {
    // CRUD
    createEvent,
    createFullEvent,
    updateEvent,
    cancelEvent,
    createOfflineParticipant,
    updateOfflineParticipant,
    deleteOfflineParticipant,
    importOfflineParticipants,

    // Participation
    joinEvent,
    inviteParticipant,
    inviteGroupMembers,
    leaveEvent,
    updateParticipant,
    addParticipantRole,
    removeParticipantRole,
    syncParticipantRoles,

    // Delegates
    finalizeDelegates,

    // Roles
    createRole,
    updateRole,
    deleteRole,

    // Exceptions
    createException,
    updateException,
    deleteException,
  };
}
