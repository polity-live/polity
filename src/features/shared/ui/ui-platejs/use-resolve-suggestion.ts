import * as React from 'react';
import {
  getSuggestionKey,
  keyId2SuggestionId,
  type TResolvedSuggestion,
} from '@platejs/suggestion';
import {
  type NodeEntry,
  type Path,
  type TElement,
  type TSuggestionText,
  ElementApi,
  KEYS,
  PathApi,
  TextApi,
} from 'platejs';
import { useEditorPlugin, usePluginOption } from 'platejs/react';

import { DATA_VIEW_NODE_TYPE, type TDataViewElement } from '@/features/charts/types';
import { BLOCK_SUGGESTION_MARKER as BLOCK_SUGGESTION } from '@/features/change-requests/logic/suggestionBlockLabels';
import { useTranslation } from '@/features/shared/hooks/use-translation';
import {
  type TComment,
  type TDiscussion,
  discussionPlugin,
} from '@/features/shared/ui/kit-platejs/discussion-plugin';
import { useModeContext } from '@/features/shared/ui/kit-platejs/mode-context.tsx';
import { suggestionPlugin } from '@/features/shared/ui/kit-platejs/suggestion-plugin';

export interface ResolvedSuggestion extends TResolvedSuggestion {
  comments: TComment[];
  title?: string;
  crId?: string; // Format: CR-x (e.g., CR-1, CR-2, etc.)
  displayCrId?: string;
  changeRequestEntityId?: string;
  votes?: {
    id: string;
    vote: string;
    voterId: string;
  }[];
  votesFor?: number;
  votesAgainst?: number;
  votesAbstain?: number;
  votingDeadline?: number | null;
  closeTrigger?: string | null;
  eligibleVoterCount?: number;
  votedCollaboratorCount?: number;
  resolutionMethod?: string | null;
  visibilityScope?: string | null;
  resolvedInMode?: string | null;
  votingStatus?: string | null;
  confirmationStatus?: 'pending' | 'confirmed';
  confirmedAt?: number;
  changeRequestStatus?: string | null;
}

type TypeTextMap = Record<string, (node?: TElement) => string>;

const useTypeTextMap = () => {
  const { t } = useTranslation();

  const TYPE_TEXT_MAP = React.useMemo<TypeTextMap>(
    () => ({
      [KEYS.audio]: () => t('plateJs.toolbar.audio'),
      [KEYS.blockquote]: () => t('plateJs.quote'),
      [KEYS.callout]: () => t('plateJs.layout.callout'),
      [KEYS.codeBlock]: () => t('plateJs.code'),
      [KEYS.column]: () => t('plateJs.layout.column'),
      [KEYS.columnGroup]: () => t('plateJs.layout.threeColumns'),
      [KEYS.date]: () => t('plateJs.toolbar.date'),
      [DATA_VIEW_NODE_TYPE]: node => {
        const view = (node as Partial<TDataViewElement> | undefined)?.view;

        switch (view) {
          case 'chart':
            return t('plateJs.dataView.chart');
          case 'table':
            return t('plateJs.dataView.table');
          case 'stat':
            return t('plateJs.dataView.stat');
          default:
            return t('plateJs.dataView.insertTitle');
        }
      },
      [KEYS.equation]: () => t('plateJs.equation.newEquation'),
      [KEYS.file]: () => t('plateJs.toolbar.file'),
      [KEYS.h1]: () => t('plateJs.headings.heading1'),
      [KEYS.h2]: () => t('plateJs.headings.heading2'),
      [KEYS.h3]: () => t('plateJs.headings.heading3'),
      [KEYS.h4]: () => t('plateJs.headings.heading4'),
      [KEYS.h5]: () => t('plateJs.headings.heading5'),
      [KEYS.h6]: () => t('plateJs.headings.heading6'),
      [KEYS.hr]: () => t('plateJs.toolbar.divider'),
      [KEYS.img]: () => t('plateJs.toolbar.image'),
      [KEYS.inlineEquation]: () => t('plateJs.toolbar.inlineEquation'),
      [KEYS.link]: () => t('plateJs.toolbar.link'),
      [KEYS.mediaEmbed]: () => t('plateJs.media.embed'),
      [KEYS.p]: node => {
        if (node?.[KEYS.listType] === KEYS.listTodo) return t('plateJs.lists.todo');
        if (node?.[KEYS.listType] === KEYS.ol) return t('plateJs.lists.numbered');
        if (node?.[KEYS.listType] === KEYS.ul) return t('plateJs.lists.bulleted');

        return t('plateJs.text');
      },
      [KEYS.table]: () => t('plateJs.toolbar.tableButton'),
      [KEYS.toc]: () => t('plateJs.toolbar.tableOfContents.title'),
      [KEYS.toggle]: () => t('plateJs.lists.toggle'),
      [KEYS.video]: () => t('plateJs.toolbar.video'),
    }),
    [t]
  );

  const getTypeText = React.useCallback(
    (node: TElement) => TYPE_TEXT_MAP[node.type]?.(node) ?? t('plateJs.blockSuggestion.block'),
    [TYPE_TEXT_MAP, t]
  );

  return { getTypeText };
};

export const useResolveSuggestion = (
  suggestionNodes: NodeEntry<TElement | TSuggestionText>[],
  blockPath: Path
) => {
  const discussions = usePluginOption(discussionPlugin, 'discussions');
  const uniquePathMap = usePluginOption(suggestionPlugin, 'uniquePathMap');
  const { getTypeText } = useTypeTextMap();
  const { currentMode } = useModeContext();

  const { api, editor, getOption, setOption } = useEditorPlugin(suggestionPlugin);

  React.useEffect(() => {
    suggestionNodes.forEach(([node]) => {
      const id = api.suggestion.nodeId(node);
      const map = getOption('uniquePathMap');

      if (!id) return;

      const previousPath = map.get(id);

      // If there are no suggestion nodes in the corresponding path in the map, then update it.
      if (PathApi.isPath(previousPath)) {
        const nodes = api.suggestion.node({ id, at: previousPath, isText: true });
        const parentNode = api.node(previousPath);
        let lineBreakId: string | null = null;

        if (parentNode && ElementApi.isElement(parentNode[0])) {
          lineBreakId = api.suggestion.nodeId(parentNode[0]) ?? null;
        }

        if (!nodes && lineBreakId !== id) {
          setOption('uniquePathMap', new Map(map).set(id, blockPath));
          return;
        }

        return;
      }
      setOption('uniquePathMap', new Map(map).set(id, blockPath));
    });
  }, [api, blockPath, getOption, setOption, suggestionNodes]);

  const resolvedSuggestion: ResolvedSuggestion[] = React.useMemo(() => {
    const map = uniquePathMap;

    if (suggestionNodes.length === 0) return [];

    const suggestionIds = new Set(
      suggestionNodes
        .flatMap(([node]) => {
          if (TextApi.isText(node)) {
            const dataList = api.suggestion.dataList(node);
            const includeUpdate = dataList.some(data => data.type === 'update');

            if (!includeUpdate) return api.suggestion.nodeId(node);

            return dataList.filter(data => data.type === 'update').map(d => d.id);
          }
          if (ElementApi.isElement(node)) {
            return api.suggestion.nodeId(node);
          }
        })
        .filter(Boolean)
    );

    const res: ResolvedSuggestion[] = [];

    suggestionIds.forEach(rawId => {
      // filter(Boolean) above guarantees every retained identifier is a string.
      const id = rawId as string;
      const path = map.get(id);

      if (!path || !PathApi.isPath(path)) return;
      if (!PathApi.equals(path, blockPath)) return;

      const entries = [
        ...editor.api.nodes<TElement | TSuggestionText>({
          at: [],
          mode: 'all',
          match: n =>
            (n[KEYS.suggestion] && n[getSuggestionKey(id)]) ||
            api.suggestion.nodeId(n as TElement) === id,
        }),
      ];

      // move line break to the end
      entries.sort(([, path1], [, path2]) => {
        return PathApi.isChild(path1, path2) ? -1 : 1;
      });

      let newText = '';
      let text = '';
      let properties: Record<string, unknown> = {};
      let newProperties: Record<string, unknown> = {};

      // overlapping suggestion
      entries.forEach(([node]) => {
        if (TextApi.isText(node)) {
          const dataList = api.suggestion.dataList(node);

          dataList.forEach(data => {
            if (data.id !== id) return;

            switch (data.type) {
              case 'insert': {
                newText += node.text;

                break;
              }
              case 'remove': {
                text += node.text;

                break;
              }
              case 'update': {
                properties = {
                  ...properties,
                  ...data.properties,
                };

                newProperties = {
                  ...newProperties,
                  ...data.newProperties,
                };

                newText += node.text;

                break;
              }
              // No default
            }
          });
        } else {
          const lineBreakData = api.suggestion.isBlockSuggestion(node)
            ? node.suggestion
            : undefined;

          if (lineBreakData?.id !== keyId2SuggestionId(id)) return;
          if (lineBreakData.type === 'insert') {
            newText += lineBreakData.isLineBreak
              ? BLOCK_SUGGESTION
              : BLOCK_SUGGESTION + getTypeText(node);
          } else if (lineBreakData.type === 'remove') {
            text += lineBreakData.isLineBreak
              ? BLOCK_SUGGESTION
              : BLOCK_SUGGESTION + getTypeText(node);
          }
        }
      });

      if (entries.length === 0) return;

      const nodeData = api.suggestion.suggestionData(entries[0][0]);

      if (!nodeData) return;

      // Find the discussion for this suggestion to get comments AND title
      const discussion = discussions.find((s: TDiscussion) => s.id === id);
      const comments = discussion?.comments || [];
      const title = discussion?.title; // Get the title from the discussion
      const crId = discussion?.crId; // Get the CR-x ID from the discussion
      const displayCrId = discussion?.displayCrId ?? crId;
      const changeRequestEntityId = discussion?.changeRequestEntityId;
      const votes = discussion?.votes; // Get the votes from the discussion
      const votesFor = discussion?.votesFor;
      const votesAgainst = discussion?.votesAgainst;
      const votesAbstain = discussion?.votesAbstain;
      const votingDeadline = discussion?.votingDeadline;
      const closeTrigger = discussion?.closeTrigger;
      const eligibleVoterCount = discussion?.eligibleVoterCount;
      const votedCollaboratorCount = discussion?.votedCollaboratorCount;
      const resolutionMethod = discussion?.resolutionMethod;
      const visibilityScope = discussion?.visibilityScope;
      const resolvedInMode = discussion?.resolvedInMode;
      const votingStatus = discussion?.votingStatus;
      const changeRequestStatus = discussion?.changeRequestStatus ?? null;
      const confirmationStatus = discussion?.confirmationStatus;
      const confirmedAt = discussion?.confirmedAt;
      const createdAt = new Date(nodeData.createdAt);

      const keyId = getSuggestionKey(id);

      if (nodeData.type === 'update') {
        return res.push({
          comments,
          crId, // Include the CR-x ID
          displayCrId,
          changeRequestEntityId,
          votes, // Include the votes
          votesFor,
          votesAgainst,
          votesAbstain,
          votingDeadline,
          closeTrigger,
          eligibleVoterCount,
          votedCollaboratorCount,
          resolutionMethod,
          visibilityScope,
          resolvedInMode,
          votingStatus,
          confirmationStatus,
          confirmedAt,
          changeRequestStatus,
          createdAt,
          keyId,
          newProperties,
          newText,
          properties,
          suggestionId: keyId2SuggestionId(id),
          title, // Include the title
          type: 'update',
          userId: nodeData.userId,
        });
      }
      if (newText.length > 0 && text.length > 0) {
        return res.push({
          comments,
          crId, // Include the CR-x ID
          displayCrId,
          changeRequestEntityId,
          votes, // Include the votes
          votesFor,
          votesAgainst,
          votesAbstain,
          votingDeadline,
          closeTrigger,
          eligibleVoterCount,
          votedCollaboratorCount,
          resolutionMethod,
          visibilityScope,
          resolvedInMode,
          votingStatus,
          confirmationStatus,
          confirmedAt,
          changeRequestStatus,
          createdAt,
          keyId,
          newText,
          suggestionId: keyId2SuggestionId(id),
          text,
          title, // Include the title
          type: 'replace',
          userId: nodeData.userId,
        });
      }
      if (newText.length > 0) {
        return res.push({
          comments,
          crId, // Include the CR-x ID
          displayCrId,
          changeRequestEntityId,
          votes, // Include the votes
          votesFor,
          votesAgainst,
          votesAbstain,
          votingDeadline,
          closeTrigger,
          eligibleVoterCount,
          votedCollaboratorCount,
          resolutionMethod,
          visibilityScope,
          resolvedInMode,
          votingStatus,
          confirmationStatus,
          confirmedAt,
          changeRequestStatus,
          createdAt,
          keyId,
          newText,
          suggestionId: keyId2SuggestionId(id),
          title, // Include the title
          type: 'insert',
          userId: nodeData.userId,
        });
      }
      if (text.length > 0) {
        return res.push({
          comments,
          crId, // Include the CR-x ID
          displayCrId,
          changeRequestEntityId,
          votes, // Include the votes
          votesFor,
          votesAgainst,
          votesAbstain,
          votingDeadline,
          closeTrigger,
          eligibleVoterCount,
          votedCollaboratorCount,
          resolutionMethod,
          visibilityScope,
          resolvedInMode,
          votingStatus,
          confirmationStatus,
          confirmedAt,
          changeRequestStatus,
          createdAt,
          keyId,
          suggestionId: keyId2SuggestionId(id),
          text,
          title, // Include the title
          type: 'remove',
          userId: nodeData.userId,
        });
      }
    });

    return res;
  }, [
    api.suggestion,
    blockPath,
    discussions,
    editor.api,
    getTypeText,
    suggestionNodes,
    uniquePathMap,
  ]);

  // Effect to ensure all suggestions have CR IDs
  React.useEffect(() => {
    const documentId = editor.getOption(discussionPlugin, 'documentId');

    if (!documentId || resolvedSuggestion.length === 0) return;

    const assignMissingIds = async () => {
      const currentDiscussions = editor.getOption(discussionPlugin, 'discussions') || [];
      let needsUpdate = false;
      const updatedDiscussions = [...currentDiscussions];

      for (const suggestion of resolvedSuggestion) {
        if (suggestion.crId) continue; // Already has CR ID

        // Find or create discussion for this suggestion
        // Every resolved suggestion is created above with getSuggestionKey(id).
        const discussionId = suggestion.keyId.replace('suggestion_', '');
        const discussion = updatedDiscussions.find((d: TDiscussion) => d.id === discussionId);

        if (!discussion) {
          // Create new discussion with CR ID
          try {
            const { getNextSuggestionIdFromDiscussions } =
              await import('@/features/shared/utils/suggestion-utils.ts');
            const crId = getNextSuggestionIdFromDiscussions(updatedDiscussions);

            const newDiscussion: TDiscussion = {
              id: discussionId,
              comments: [],
              createdAt: suggestion.createdAt,
              isResolved: false,
              userId: suggestion.userId,
              crId,
              confirmationStatus: currentMode === 'suggest_event' ? 'pending' : undefined,
            };

            updatedDiscussions.push(newDiscussion);
            needsUpdate = true;
          } catch (error) {
            console.error('Failed to assign CR ID to suggestion:', error);
          }
        } else if (!discussion.crId) {
          // Discussion exists but doesn't have crId
          try {
            const { getNextSuggestionIdFromDiscussions } =
              await import('@/features/shared/utils/suggestion-utils.ts');
            const crId = getNextSuggestionIdFromDiscussions(updatedDiscussions);

            const index = updatedDiscussions.findIndex(d => d.id === discussionId);
            if (index !== -1) {
              updatedDiscussions[index] = {
                ...updatedDiscussions[index],
                crId,
                confirmationStatus:
                  currentMode === 'suggest_event'
                    ? (updatedDiscussions[index].confirmationStatus ?? 'pending')
                    : updatedDiscussions[index].confirmationStatus,
              };
              needsUpdate = true;
            }
          } catch (error) {
            console.error('Failed to assign CR ID to discussion:', error);
          }
        }
      }

      if (needsUpdate) {
        editor.setOption(discussionPlugin, 'discussions', updatedDiscussions);
      }
    };

    // Run async assignment
    assignMissingIds();
  }, [currentMode, resolvedSuggestion, editor]);

  return resolvedSuggestion;
};

export const isResolvedSuggestion = (
  suggestion: ResolvedSuggestion | TDiscussion
): suggestion is ResolvedSuggestion => {
  return 'suggestionId' in suggestion;
};
