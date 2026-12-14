import { BlockDiscussion } from '@/features/shared/ui/ui-platejs/block-discussion.tsx';

import { discussionPlugin } from './discussion-plugin';

export type { TDiscussion } from './discussion-plugin';

export const DiscussionKit = [
  discussionPlugin.configure({ render: { aboveNodes: BlockDiscussion } }),
];
