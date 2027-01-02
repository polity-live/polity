import { createContext, useContext } from 'react';
import { Link } from '@tanstack/react-router';
import {
  BaseSuggestionPlugin,
  getInlineSuggestionData,
  getSuggestionKey,
} from '@platejs/suggestion';
import { nanoid, RangeApi, TextApi, type Path } from 'platejs';
import { createPlatePlugin, PlateElement, type PlateElementProps } from 'platejs/react';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import { discussionPlugin } from '@/features/shared/ui/kit-platejs/discussion-plugin';
import type { ProtocolItem } from '@/zero/event-protocols/schema';
import { ProtocolAgendaMetadata } from './EventProtocolReport';

export const agendaHeadingKey = 'protocol-agenda-heading';
export const ProtocolAgendaContext = createContext<{
  eventId: string;
  timeZone: string | null;
  items: ReadonlyMap<string, { item: ProtocolItem; order: number }>;
} | null>(null);

function ProtocolAgendaHeading(props: PlateElementProps) {
  const agenda = useContext(ProtocolAgendaContext);
  const { t } = useTranslation();
  const row = agenda?.items.get(String(props.element.agendaItemId));
  return (
    <PlateElement
      {...props}
      as="section"
      className="mt-8 mb-2 border-t pt-4 first:mt-0 first:border-0 first:pt-0"
      data-protocol-agenda-heading
    >
      {row && agenda ? (
        <div contentEditable={false}>
          <h3 className="text-xl leading-tight font-semibold [overflow-wrap:anywhere]">
            <Link
              data-action-id="events.protocol.section.open.agenda-item"
              to="/event/$id/agenda/$agendaItemId"
              params={{ id: agenda.eventId, agendaItemId: row.item.id }}
            >
              {row.order}. {row.item.title || t('features.events.protocol.untitledItem')}
            </Link>
          </h3>
          <ProtocolAgendaMetadata item={row.item} timeZone={agenda.timeZone} />
        </div>
      ) : null}
      {props.children}
    </PlateElement>
  );
}

const ProtocolAgendaHeadingPlugin = createPlatePlugin({
  key: agendaHeadingKey,
  node: { isElement: true, isVoid: true, component: ProtocolAgendaHeading },
  handlers: {
    onKeyDown: ({ editor, event }) => {
      const { selection, children } = editor;
      if (!selection || event.key === 'Tab' || event.key.startsWith('Arrow')) return;
      function headingIndex(path: Path) {
        const topLevelIndex = path[0];
        if (topLevelIndex === undefined) return -1;
        for (let index = topLevelIndex; index >= 0; index--) {
          if (children[index]?.type === agendaHeadingKey) return index;
        }
        return -1;
      }
      const { anchor, focus } = selection;
      const anchorIndex = anchor.path[0];
      const focusIndex = focus.path[0];
      if (anchorIndex === undefined || focusIndex === undefined) return;
      const shortcut = event.ctrlKey || event.metaKey;
      if (shortcut && ['a', 'c'].includes(event.key.toLowerCase())) return;
      const crossesHeading =
        headingIndex(anchor.path) !== headingIndex(focus.path) ||
        children[anchorIndex]?.structureProtected === true ||
        children[focusIndex]?.structureProtected === true;
      const backspaceAtHeading =
        event.key === 'Backspace' &&
        RangeApi.isCollapsed(selection) &&
        children[anchorIndex - 1]?.structureProtected === true &&
        editor.api.isStart(anchor, [anchorIndex]);
      const deleteAtHeading =
        event.key === 'Delete' &&
        RangeApi.isCollapsed(selection) &&
        children[anchorIndex + 1]?.structureProtected === true &&
        editor.api.isEnd(anchor, [anchorIndex]);
      if (!crossesHeading && !backspaceAtHeading && !deleteAtHeading) return;
      event.preventDefault();
      return true;
    },
  },
});

// Plate otherwise extends the author's existing insertion at the cursor. An
// already submitted proposal must keep the exact text that went to a vote.
const ProtocolSubmittedProposalPlugin = createPlatePlugin({
  key: 'protocol-submitted-proposal',
}).overrideEditor(({ editor, tf: { insertText } }) => ({
  transforms: {
    insertText(text, options) {
      const { selection } = editor;
      if (
        !editor.getOption(BaseSuggestionPlugin, 'isSuggesting') ||
        !selection ||
        !RangeApi.isCollapsed(selection)
      ) {
        return insertText(text, options);
      }
      const [leaf] = editor.api.leaf(selection) ?? [];
      const mark = TextApi.isText(leaf) ? getInlineSuggestionData(leaf) : undefined;
      const confirmed =
        mark?.type === 'insert' &&
        editor
          .getOption(discussionPlugin, 'discussions')
          ?.some(
            discussion => discussion.id === mark.id && discussion.confirmationStatus === 'confirmed'
          );
      if (!confirmed) return insertText(text, options);
      const id = nanoid();
      editor.getApi(BaseSuggestionPlugin).suggestion.withoutSuggestions(() => {
        editor.tf.insertNodes(
          {
            text,
            suggestion: true,
            [getSuggestionKey(id)]: {
              id,
              type: 'insert',
              userId: editor.getOption(BaseSuggestionPlugin, 'currentUserId'),
              createdAt: Date.now(),
            },
          },
          { at: selection, select: true }
        );
      });
    },
  },
}));

export const protocolEditorPlugins = [ProtocolAgendaHeadingPlugin, ProtocolSubmittedProposalPlugin];
