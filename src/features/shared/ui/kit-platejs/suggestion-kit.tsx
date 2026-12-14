import { SuggestionBreakCleanupPlugin } from '@/features/shared/logic/suggestionBreakCleanupPlugin';
import { SuggestionForeignInsertPlugin } from '@/features/shared/logic/suggestionForeignInsertPlugin';
import { FilteredBlockSuggestion } from '@/features/shared/ui/ui-platejs/block-suggestion.tsx';
import {
  SuggestionLeaf,
  SuggestionLineBreak,
} from '@/features/shared/ui/ui-platejs/suggestion-node.tsx';

import { suggestionPlugin } from './suggestion-plugin';

export const SuggestionKit = [
  suggestionPlugin.configure({
    render: {
      // @ts-expect-error - SuggestionConfig extends the base plugin config but Plate's internal WithAnyKey wrapper changes the generic
      belowNodes: SuggestionLineBreak,
      node: SuggestionLeaf,
      belowRootNodes: ({ api, element }) => {
        if (!api.suggestion?.isBlockSuggestion(element)) {
          return null;
        }

        return <FilteredBlockSuggestion element={element} />;
      },
    },
  }),
  SuggestionBreakCleanupPlugin,
  SuggestionForeignInsertPlugin,
];
