interface GroupOperationPageContainerProps {
  groupId: string;
  hash: string;
  section?: string;
}

import { useGroupOperationPageContainerController } from './useGroupOperationPageContainerController';
import { GroupOperationPageContainerView } from './GroupOperationPageContainerView';

export function GroupOperationPageContainer({
  groupId,
  hash,
  section,
}: GroupOperationPageContainerProps) {
  const viewProps = useGroupOperationPageContainerController({ groupId, hash });

  return <GroupOperationPageContainerView {...viewProps} section={section} />;
}
