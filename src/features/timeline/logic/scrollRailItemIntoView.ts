export function scrollRailItemIntoView(itemId: string, behavior: ScrollBehavior = 'smooth') {
  if (typeof document === 'undefined') return false;

  const escapedId = itemId.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const element = document.querySelector<HTMLElement>(`[data-timeline-item-id="${escapedId}"]`);
  element?.scrollIntoView({ behavior, block: 'center' });
  return Boolean(element);
}
