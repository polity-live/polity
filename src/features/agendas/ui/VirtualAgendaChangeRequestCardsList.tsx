import type { ComponentProps } from 'react';

import { ChangeRequestCardsList } from './ChangeRequestCardsList';

type ChangeRequestCardsListProps = ComponentProps<typeof ChangeRequestCardsList>;

export function VirtualAgendaChangeRequestCardsList({
  agendaItemId,
  items,
  virtualize = false,
  ...props
}: ChangeRequestCardsListProps & { agendaItemId: string; virtualize?: boolean }) {
  if (virtualize && items.length === 0) return null;

  return (
    <ChangeRequestCardsList
      {...props}
      agendaItemId={agendaItemId}
      items={items}
      virtualize={virtualize}
    />
  );
}
