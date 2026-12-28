import { useCallback } from 'react';
import { useZero } from '@rocicorp/zero/react';
import { gatedToast as toast } from '@/features/notifications/utils/gated-toast';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import { mutators } from '../mutators';
import { trackServerFinalization, type MutationResultLike } from '../mutate-with-server-check';
import {
  trackCreationUnlessSilent,
  type CreationMutationOptions,
} from '@/features/notifications/utils/mutation-finalization';

interface GroupConnectionMutationOptions {
  silent?: boolean;
}

export function useGroupConnectionActions() {
  const zero = useZero();
  const { t } = useTranslation();

  const trackRelationshipChange = useCallback(
    (result: MutationResultLike, successKey: string) => {
      trackServerFinalization(result, {
        onSuccess: () => toast.success(t(successKey)),
        onError: () => toast.error(t('common.network.relationshipSaveError')),
      });
    },
    [t]
  );

  const createGroupConnection = useCallback(
    (
      args: Parameters<typeof mutators.network.createGroupConnection>[0],
      options?: CreationMutationOptions
    ) => {
      const result = zero.mutate(mutators.network.createGroupConnection(args));
      trackCreationUnlessSilent(result, 'groupConnection', options, args.id);
      return result;
    },
    [zero, t]
  );

  const updateGroupConnection = useCallback(
    (args: Parameters<typeof mutators.network.updateGroupConnection>[0]) => {
      const result = zero.mutate(mutators.network.updateGroupConnection(args));
      trackRelationshipChange(result, 'common.network.relationshipsUpdated');
      return result;
    },
    [zero, trackRelationshipChange]
  );

  const deleteGroupConnection = useCallback(
    (args: Parameters<typeof mutators.network.deleteGroupConnection>[0]) => {
      const result = zero.mutate(mutators.network.deleteGroupConnection(args));
      trackRelationshipChange(result, 'common.network.relationshipsDeleted');
      return result;
    },
    [zero, trackRelationshipChange]
  );

  const proposeGroupConnectionChange = useCallback(
    (
      args: Parameters<typeof mutators.network.proposeGroupConnectionChange>[0],
      options?: GroupConnectionMutationOptions
    ) => {
      const result = zero.mutate(mutators.network.proposeGroupConnectionChange(args));
      if (!options?.silent) {
        trackRelationshipChange(result, 'common.network.relationshipsUpdated');
      }
      return result;
    },
    [zero, trackRelationshipChange]
  );

  const approveGroupConnectionRequest = useCallback(
    (
      args: Parameters<typeof mutators.network.approveGroupConnectionRequest>[0],
      options?: GroupConnectionMutationOptions
    ) => {
      const result = zero.mutate(mutators.network.approveGroupConnectionRequest(args));
      if (!options?.silent) {
        trackRelationshipChange(result, 'common.network.relationshipsUpdated');
      }
      return result;
    },
    [zero, trackRelationshipChange]
  );

  const rejectGroupConnectionRequest = useCallback(
    (args: Parameters<typeof mutators.network.rejectGroupConnectionRequest>[0]) => {
      const result = zero.mutate(mutators.network.rejectGroupConnectionRequest(args));
      trackRelationshipChange(result, 'common.network.relationshipsDeleted');
      return result;
    },
    [zero, trackRelationshipChange]
  );

  return {
    createGroupConnection,
    updateGroupConnection,
    deleteGroupConnection,
    proposeGroupConnectionChange,
    approveGroupConnectionRequest,
    rejectGroupConnectionRequest,
  };
}
