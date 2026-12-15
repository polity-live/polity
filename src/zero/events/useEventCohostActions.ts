import { useZero } from '@rocicorp/zero/react';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import { gatedToast as toast } from '@/features/notifications/utils/gated-toast';
import { mutators } from '../mutators';
import { serverConfirmed } from '../mutate-with-server-check';

export function useEventCohostActions() {
  const zero = useZero();
  const { t } = useTranslation();

  async function save(result: Parameters<typeof serverConfirmed>[0], success: string) {
    try {
      await serverConfirmed(result);
      toast.success(success);
      return true;
    } catch {
      toast.error(t('features.events.cohosts.saveError'));
      return false;
    }
  }

  return {
    invite: (eventId: string, groupIds: string[]) =>
      save(
        zero.mutate(mutators.events.inviteCohostGroups({ event_id: eventId, group_ids: groupIds })),
        t('features.events.cohosts.invited', { count: groupIds.length })
      ),
    respond: (id: string, decision: 'accept' | 'decline') =>
      save(
        zero.mutate(mutators.events.respondToCohostInvitation({ id, decision })),
        t(
          decision === 'accept'
            ? 'features.events.cohosts.accepted'
            : 'features.events.cohosts.declined'
        )
      ),
    remove: (id: string, status: 'pending' | 'accepted') =>
      save(
        zero.mutate(mutators.events.removeCohostGroup({ id, status })),
        t(
          status === 'pending'
            ? 'features.events.cohosts.withdrawn'
            : 'features.events.cohosts.removed'
        )
      ),
  };
}
