'use client';

import {
  useGroupNetworkFlowController,
  type GroupNetworkFlowProps as GroupNetworkFlowControllerProps,
} from '../hooks/useGroupNetworkFlowController';
import { GroupNetworkFlowContentView } from './GroupNetworkFlowContentView';

export type GroupNetworkFlowProps = GroupNetworkFlowControllerProps & { showMiniMap?: boolean };

export function GroupNetworkFlow({ showMiniMap, ...props }: GroupNetworkFlowProps) {
  const viewModel = useGroupNetworkFlowController(props);

  return <GroupNetworkFlowContentView {...viewModel} showMiniMap={showMiniMap} />;
}
