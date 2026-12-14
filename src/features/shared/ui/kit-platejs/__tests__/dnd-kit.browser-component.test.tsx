import { DndPlugin } from '@platejs/dnd';
import { render } from '@testing-library/react';
import { createPlateEditor } from 'platejs/react';
import { StrictMode, useEffect } from 'react';
import { useDrag, useDragDropManager } from 'react-dnd';
import { assert, expect, it, vi } from 'vitest';
import { DndKit } from '../dnd-kit';

type OnManager = (manager: ReturnType<typeof useDragDropManager>) => void;

function DragSource({ onManager }: { onManager: OnManager }) {
  const manager = useDragDropManager();
  useDrag({ type: 'block', item: { id: 'test-block' } });

  useEffect(() => {
    onManager(manager);
  }, [manager, onManager]);

  return null;
}

it('shares the HTML5 backend when editors mount separately and reopen in the same window', () => {
  const editor = createPlateEditor({ plugins: DndKit });
  const DndBoundary = editor.getPlugin(DndPlugin).render.aboveSlate;
  assert(DndBoundary);

  const renderSource = (onManager: OnManager) =>
    render(
      <StrictMode>
        <DndBoundary>
          <DragSource onManager={onManager} />
        </DndBoundary>
      </StrictMode>
    );

  const onFirstManager = vi.fn<OnManager>();
  const first = renderSource(onFirstManager);
  expect(onFirstManager).toHaveBeenCalled();
  const [manager] = onFirstManager.mock.calls[0];

  const onSecondManager = vi.fn<OnManager>();
  const second = renderSource(onSecondManager);
  expect(onSecondManager).toHaveBeenLastCalledWith(manager);

  first.unmount();
  second.unmount();

  const onReopenedManager = vi.fn<OnManager>();
  renderSource(onReopenedManager);
  expect(onReopenedManager).toHaveBeenLastCalledWith(manager);
});
