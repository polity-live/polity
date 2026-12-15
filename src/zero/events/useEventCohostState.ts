import { useQuery } from '@/zero/observed-query';
import { queries } from '../queries';

export function useEventCohostsForManagement(eventId: string) {
  const [cohosts, result] = useQuery(queries.events.cohostsForEventManagement({ eventId }));
  return { cohosts, isLoading: result.type === 'unknown' };
}

export function useGroupEventCohostsForManagement(groupId: string) {
  const [cohosts, result] = useQuery(queries.events.cohostsForGroupManagement({ groupId }));
  return { cohosts, isLoading: result.type === 'unknown' };
}

export function useCohostGroupOptions(primaryGroupId: string) {
  const [primaryGroup, primaryGroupResult] = useQuery(queries.groups.byId({ id: primaryGroupId }));
  const [groups, result] = useQuery(queries.groups.search({ query: '' }));
  return {
    primaryGroup,
    groups,
    isLoading: primaryGroupResult.type === 'unknown' || result.type === 'unknown',
  };
}
