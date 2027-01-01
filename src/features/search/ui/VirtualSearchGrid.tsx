import {
  useSearchMasonry,
  useVirtualSearchGridController,
} from '../hooks/useVirtualSearchGridController';
import type { SearchListContext } from '../types/search-document.types';
import { VirtualSearchGridView } from './VirtualSearchGridView';

interface VirtualSearchGridProps {
  compact?: boolean;
  context: SearchListContext;
  permalinkID?: string | null;
  onTotalChange?: (total: number | null) => void;
}

export function VirtualSearchGrid(props: VirtualSearchGridProps) {
  return props.compact ? <CompactGrid {...props} /> : <SearchMasonry {...props} />;
}
function SearchMasonry(props: VirtualSearchGridProps) {
  const { items, lanes, ...controller } = useSearchMasonry(props);
  return (
    <VirtualSearchGridView {...controller} cells={[]} totalHeight={0} masonry={{ items, lanes }} />
  );
}
function CompactGrid({ context, permalinkID, onTotalChange, compact }: VirtualSearchGridProps) {
  const controller = useVirtualSearchGridController({
    context,
    permalinkID,
    onTotalChange,
    compact,
  });

  return <VirtualSearchGridView {...controller} />;
}
