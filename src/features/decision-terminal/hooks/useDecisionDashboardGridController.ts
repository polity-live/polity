'use client';

import { useCallback, useMemo, useState } from 'react';
import { clamp, cloneLayout, moveElement, verticalCompactor } from 'react-grid-layout/core';
import type { Layout, ResponsiveLayouts } from 'react-grid-layout/legacy';

import type {
  DecisionTerminalDashboardConfig,
  DecisionTerminalGridLayoutItem,
} from '@/zero/preferences';

import {
  getDecisionTerminalColumnsForBreakpoint,
  type DecisionTerminalGridBreakpoint,
} from '../logic/dashboard-config';

export type DecisionWidgetMoveKey = 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight';

function toDashboardLayout(layout: Layout): DecisionTerminalGridLayoutItem[] {
  return layout.map(item => ({
    i: item.i,
    x: item.x,
    y: item.y,
    w: item.w,
    h: item.h,
    minW: item.minW,
    minH: item.minH,
    static: item.static,
  }));
}

function toGridLayouts(
  layouts: Record<string, DecisionTerminalGridLayoutItem[]>
): ResponsiveLayouts<DecisionTerminalGridBreakpoint> {
  return Object.fromEntries(
    Object.entries(layouts).map(([breakpoint, layout]) => [
      breakpoint,
      layout.map(item => ({
        i: item.i,
        x: item.x,
        y: item.y,
        w: item.w,
        h: item.h,
        minW: item.minW,
        minH: item.minH,
        static: item.static,
      })),
    ])
  ) as ResponsiveLayouts<DecisionTerminalGridBreakpoint>;
}

interface UseDecisionDashboardGridControllerOptions {
  config: DecisionTerminalDashboardConfig;
  onConfigChange: (config: DecisionTerminalDashboardConfig) => void;
}

export function useDecisionDashboardGridController({
  config,
  onConfigChange,
}: UseDecisionDashboardGridControllerOptions) {
  const [activeBreakpoint, setActiveBreakpoint] = useState<DecisionTerminalGridBreakpoint>('lg');
  const layouts = useMemo(() => toGridLayouts(config.layouts), [config.layouts]);

  const persistActiveLayout = useCallback(
    (layout: Layout) => {
      onConfigChange({
        ...config,
        layouts: {
          ...config.layouts,
          [activeBreakpoint]: toDashboardLayout(layout),
        },
      });
    },
    [activeBreakpoint, config, onConfigChange]
  );

  const handleBreakpointChange = useCallback((breakpoint: string) => {
    setActiveBreakpoint(breakpoint as DecisionTerminalGridBreakpoint);
  }, []);

  const moveWidget = useCallback(
    (id: string, key: DecisionWidgetMoveKey) => {
      const current = layouts[activeBreakpoint] ?? [];
      const layout = cloneLayout(current);
      const item = layout.find(widget => widget.i === id);
      if (!item || item.static) return;

      const columns = getDecisionTerminalColumnsForBreakpoint(activeBreakpoint);
      let { x, y } = item;
      if (key === 'ArrowLeft' || key === 'ArrowRight') {
        x = clamp(x + (key === 'ArrowLeft' ? -1 : 1), 0, columns - item.w);
      } else {
        // Move to the next occupied row so vertical compaction cannot undo a one-cell move.
        const rows = layout
          .filter(widget => widget.x < item.x + item.w && widget.x + widget.w > item.x)
          .map(widget => widget.y)
          .filter(row => (key === 'ArrowUp' ? row < y : row > y));
        if (rows.length === 0) return;
        y = key === 'ArrowUp' ? Math.max(...rows) : Math.min(...rows);
      }

      if (item.x === x && item.y === y) return;
      const moved = moveElement(layout, item, x, y, true, false, 'vertical', columns);
      const next = verticalCompactor.compact(moved, columns);
      if (
        next.some(
          (widget, index) => widget.x !== current[index]?.x || widget.y !== current[index]?.y
        )
      ) {
        persistActiveLayout(next);
      }
    },
    [activeBreakpoint, layouts, persistActiveLayout]
  );

  return {
    layouts,
    handleBreakpointChange,
    persistActiveLayout,
    moveWidget,
  };
}
