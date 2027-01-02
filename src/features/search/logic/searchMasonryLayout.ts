import { masonryLayout, type LayoutFactory, type MasonryState } from '@rocicorp/zero-virtual/react';

// A partial first page can arrive before the newest results. Zero keeps each
// lane's previous anchor, leaving empty space above some first cards. When
// the user is at the very top, align those anchors via Zero's restore API.
// Never touch lane padding or disturb an in-flight scroll or history restore.
export const searchMasonryLayout: LayoutFactory = host => {
  const layout = masonryLayout(host);
  return {
    lanes: () => layout.lanes(),
    save: () => layout.save(),
    restore: state => layout.restore(state),
    get version() {
      return layout.version;
    },
    afterRender() {
      layout.afterRender();
      if (
        host.lanes < 2 ||
        !host.settled ||
        !host.rows.atStart ||
        host.landing ||
        host.restoreScrollTop !== null ||
        host.pendingJump ||
        host.reportedScrollTop !== 0
      )
        return;
      const visible = layout.save() as MasonryState | undefined;
      if (!visible) return;
      const top = Math.min(...visible.map(lane => lane?.offset ?? Infinity));
      if (!visible.some(lane => lane && lane.offset > top + 0.5)) return;
      layout.restore(visible.map(lane => lane && { ...lane, offset: top }));
      layout.afterRender();
    },
  };
};
