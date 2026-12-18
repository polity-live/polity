import { useProjectTextSelection } from '@/features/project-chat/hooks/editor-bridge';
import * as React from 'react';

import { type Value, type TElement } from 'platejs';
import { usePlateEditor } from 'platejs/react';

import {
  EditorKit,
  EditorKitWithoutFixedToolbar,
} from '@/features/shared/ui/kit-platejs/editor-kit.tsx';
import type { ChartDatasetContextValue } from '@/features/charts/context/ChartDatasetContext';
import { discussionPlugin } from '@/features/shared/ui/kit-platejs/discussion-plugin';
import { suggestionPlugin } from '@/features/shared/ui/kit-platejs/suggestion-plugin';
import { Editor, EditorContainer } from '@/features/shared/ui/ui-platejs/editor.tsx';
import {
  editorSelectionDebugLog,
  getActiveElementDebugInfo,
  isActiveElementInSlateEditor,
  summarizeDiscussions,
  summarizeRichTextValue,
  summarizeSelection,
} from '@/features/shared/logic/editorSelectionDebug';
import {
  areEditorValuesEqual,
  hasEditorContentOperations,
  replaceEditorValuePreservingSelection,
} from '@/features/shared/logic/editorContentSync';
import type { TDiscussion } from '@/features/shared/ui/kit-platejs/discussion-plugin';
import type { ResolvedSuggestion } from '@/features/shared/ui/ui-platejs/block-suggestion.tsx';
import type { EditorMode } from '@/features/editor/types';

interface PlateEditorProps {
  initialValue?: Value;
  value?: Value; // Controlled mode
  onChange?: (value: Value) => void;
  id?: string;
  placeholder?: string;
  containerClassName?: string;
  editorClassName?: string;
  containerVariant?: React.ComponentProps<typeof EditorContainer>['variant'];
  editorVariant?: React.ComponentProps<typeof Editor>['variant'];
  currentUser?: {
    id: string;
    name: string;
    avatar?: string;
  };
  users?: Record<string, { id: string; name: string; avatarUrl: string }>;
  discussions?: TDiscussion[]; // Discussions/comments data
  onDiscussionsChange?: (discussions: TDiscussion[]) => void;
  onSuggestionAccepted?: (suggestion: ResolvedSuggestion) => void;
  onSuggestionDeclined?: (suggestion: ResolvedSuggestion) => void;
  onVoteAccept?: (suggestion: ResolvedSuggestion) => void; // Vote accept callback
  onVoteReject?: (suggestion: ResolvedSuggestion) => void; // Vote reject callback
  onVoteAbstain?: (suggestion: ResolvedSuggestion) => void; // Vote abstain callback
  onFinalizeInternalVote?: (suggestion: ResolvedSuggestion) => void;
  onEventSuggestionConfirm?: (suggestion: ResolvedSuggestion) => void | Promise<void>;
  onEventSuggestionCancel?: (suggestion: ResolvedSuggestion) => void | Promise<void>;
  documentId?: string; // Document ID for suggestion ID generation
  documentTitle?: string; // Document title to show in discussions/suggestions
  currentMode?: EditorMode; // Current editing mode from DB
  modeDisabledReasons?: Partial<Record<EditorMode, string>>;
  onModeChange?: (mode: EditorMode) => void | Promise<void>; // Mode change callback
  isOwnerOrCollaborator?: boolean; // Whether user can change modes
  readOnly?: boolean;
  showFixedToolbar?: boolean;
  extraPlugins?: NonNullable<Parameters<typeof usePlateEditor>[0]>['plugins'];
  showSettingsDialog?: boolean;
  selectedCrIds?: Set<string> | null; // Filter suggestions to selected CRs
  onSelectedCrIdsChange?: (crIds: Set<string> | null) => void;
  /** Remote cursor sync props */
  remoteCursors?: {
    entityId: string;
    userId?: string;
    userName?: string;
    userColor?: string;
    enabled?: boolean;
    onActiveCursorsChange?: (userIds: Set<string>) => void;
  };
  datasetContext?: ChartDatasetContextValue | null;
}
import { PlateEditorView } from './PlateEditorView';
export function PlateEditor({
  initialValue,
  value,
  onChange,
  id,
  placeholder,
  containerClassName,
  editorClassName,
  containerVariant,
  editorVariant = 'demo',
  currentUser,
  users,
  discussions,
  onDiscussionsChange,
  onSuggestionAccepted,
  onSuggestionDeclined,
  onVoteAccept,
  onVoteReject,
  onVoteAbstain,
  onFinalizeInternalVote,
  onEventSuggestionConfirm,
  onEventSuggestionCancel,
  documentId,
  documentTitle,
  currentMode,
  modeDisabledReasons,
  onModeChange,
  isOwnerOrCollaborator = true,
  readOnly = false,
  showFixedToolbar = true,
  extraPlugins,
  showSettingsDialog = true,
  selectedCrIds,
  onSelectedCrIdsChange,
  remoteCursors,
  datasetContext,
}: PlateEditorProps) {
  const onChangeRef = React.useRef(onChange);
  const isControlled = value !== undefined;
  const prevValueRef = React.useRef(value);

  // Capture the initial value in a ref so the editor is created once,
  // not re-created on every controlled value change.
  const initialValueRef = React.useRef(isControlled ? value : initialValue || defaultValue);

  // Update the ref when onChange changes, but don't cause re-render
  React.useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  // Memoize the editor configuration to prevent unnecessary re-creations.
  // `value` is intentionally NOT a dependency — the initial value is captured
  // in a ref above, and subsequent controlled updates go through the effect below.
  const editorConfig = React.useMemo(() => {
    const baseValue = initialValueRef.current;
    const basePlugins = showFixedToolbar ? EditorKit : EditorKitWithoutFixedToolbar;
    const plugins = extraPlugins ? [...basePlugins, ...extraPlugins] : basePlugins;

    if (currentUser && users) {
      return {
        plugins,
        value: baseValue,
        override: {
          plugins: {
            discussion: {
              options: {
                currentUserId: currentUser.id,
                users: users,
                discussions: discussions || [],
                documentTitle: documentTitle || '',
                documentId: documentId || '',
              },
            },
          },
        },
      };
    }

    return {
      plugins,
      value: baseValue,
    };
  }, [
    isControlled,
    initialValue,
    currentUser,
    users,
    documentTitle,
    documentId,
    showFixedToolbar,
    extraPlugins,
  ]);

  const editor = usePlateEditor(editorConfig);
  useProjectTextSelection(documentId, () => editor.selection);

  const hasLoggedDebugReady = React.useRef(false);
  React.useEffect(() => {
    if (hasLoggedDebugReady.current) return;

    hasLoggedDebugReady.current = true;
    editorSelectionDebugLog('debug-ready', {
      component: 'PlateEditor',
      discussionSummary: summarizeDiscussions(discussions),
      documentId,
      editorId: id,
      editorVariant,
      isControlled,
      readOnly,
      selection: summarizeSelection(editor.selection),
      showFixedToolbar,
    });
  }, [
    discussions,
    documentId,
    editor,
    editorVariant,
    id,
    isControlled,
    readOnly,
    showFixedToolbar,
  ]);

  // Load initial discussions from props on first mount
  const hasLoadedInitialDiscussions = React.useRef(false);
  React.useEffect(() => {
    if (editor && discussions && discussions.length > 0 && !hasLoadedInitialDiscussions.current) {
      editorSelectionDebugLog('plate-discussions-sync:initial-before', {
        documentId,
        nextDiscussionSummary: summarizeDiscussions(discussions),
        selectionBefore: summarizeSelection(editor.selection),
      });
      editor.setOptions(discussionPlugin, {
        discussions: discussions,
      });
      editorSelectionDebugLog('plate-discussions-sync:initial-after', {
        documentId,
        nextDiscussionSummary: summarizeDiscussions(discussions),
        selectionAfter: summarizeSelection(editor.selection),
      });
      hasLoadedInitialDiscussions.current = true;
    }
  }, [documentId, editor, discussions]);

  // Track the last discussions prop value we synced into the editor so we only
  // push when props genuinely change — not when the effect re-runs due to other
  // deps (users, documentTitle). This prevents stale props from overwriting
  // in-memory editor discussions that have a newly added comment or vote.
  const lastSyncedDiscussionsRef = React.useRef<string>('');

  React.useEffect(() => {
    if (currentUser && users && editor) {
      const currentEditorDiscussions = editor.getOption(discussionPlugin, 'discussions') || [];

      const propsDiscussionsStr = JSON.stringify(discussions || []);
      const propsChanged = propsDiscussionsStr !== lastSyncedDiscussionsRef.current;
      const nextEditorDiscussions = propsChanged ? discussions || [] : currentEditorDiscussions;

      editorSelectionDebugLog('plate-discussions-sync:props-before', {
        currentEditorDiscussionSummary: summarizeDiscussions(currentEditorDiscussions),
        documentId,
        nextDiscussionSummary: summarizeDiscussions(nextEditorDiscussions),
        propsChanged,
        selectionBefore: summarizeSelection(editor.selection),
      });

      // Update discussion plugin options
      editor.setOptions(discussionPlugin, {
        currentUserId: currentUser.id,
        users: users,
        documentTitle: documentTitle || '',
        // Only overwrite editor discussions when the props value itself has
        // changed (e.g. remote poke arrived). Otherwise keep whatever the
        // editor plugin currently holds — it may contain a comment the user
        // just added that hasn't round-tripped through Zero yet.
        discussions: nextEditorDiscussions,
      });

      editorSelectionDebugLog('plate-discussions-sync:props-after', {
        currentEditorDiscussionSummary: summarizeDiscussions(
          editor.getOption(discussionPlugin, 'discussions') || []
        ),
        documentId,
        propsChanged,
        selectionAfter: summarizeSelection(editor.selection),
      });

      if (propsChanged) {
        lastSyncedDiscussionsRef.current = propsDiscussionsStr;
      }

      // Also update suggestion plugin's currentUserId
      editor.setOptions(suggestionPlugin, {
        currentUserId: currentUser.id,
      });
    }
  }, [currentUser, users, discussions, documentTitle, editor]);

  // Watch for changes in discussions and call callback
  React.useEffect(() => {
    if (!editor || !onDiscussionsChange) return;

    // Set up an interval to check for discussion changes
    const interval = setInterval(() => {
      const currentDiscussions = editor.getOption(discussionPlugin, 'discussions');

      // Clean up orphaned discussions (where the comment/suggestion marks no longer exist in content)
      if (currentDiscussions && currentDiscussions.length > 0) {
        const activeDiscussionIds = new Set<string>();

        // Scan the editor content for comment marks
        const commentNodes = editor.api.nodes({
          at: [],
          match: (n: TElement) => {
            if (!n) return false;
            // Check if node has comment_* properties
            return Object.keys(n).some(key => key.startsWith('comment_') && key !== 'comment');
          },
        });

        for (const [node] of commentNodes) {
          Object.keys(node).forEach(key => {
            if (key.startsWith('comment_') && key !== 'comment') {
              const discussionId = key.replace('comment_', '');
              activeDiscussionIds.add(discussionId);
            }
          });
        }

        // Also scan for suggestion marks
        const suggestionNodes = editor.api.nodes({
          at: [],
          match: (n: TElement) => {
            if (!n) return false;
            // Check if node has suggestion_* properties or has suggestion data
            return Object.keys(n).some(key => key.startsWith('suggestion_')) || n.suggestion;
          },
        });

        for (const [node] of suggestionNodes) {
          // Extract suggestion IDs from suggestion_* keys
          Object.keys(node).forEach(key => {
            if (key.startsWith('suggestion_')) {
              const suggestionId = key.replace('suggestion_', '');
              activeDiscussionIds.add(suggestionId);
            }
          });

          // Also check the suggestion property for block suggestions
          if (node.suggestion && typeof node.suggestion === 'object' && 'id' in node.suggestion) {
            activeDiscussionIds.add(node.suggestion.id as string);
          }
        }

        // A resolved discussion deliberately has no active mark.
        const cleanedDiscussions = currentDiscussions.filter(
          (d: TDiscussion) => d.isResolved || activeDiscussionIds.has(d.id)
        );

        if (cleanedDiscussions.length !== currentDiscussions.length) {
          editorSelectionDebugLog('plate-discussions-sync:cleanup-before', {
            currentEditorDiscussionSummary: summarizeDiscussions(currentDiscussions),
            documentId,
            nextDiscussionSummary: summarizeDiscussions(cleanedDiscussions),
            selectionBefore: summarizeSelection(editor.selection),
          });
          editor.setOptions(discussionPlugin, {
            discussions: cleanedDiscussions,
          });
          editorSelectionDebugLog('plate-discussions-sync:cleanup-after', {
            currentEditorDiscussionSummary: summarizeDiscussions(
              editor.getOption(discussionPlugin, 'discussions') || []
            ),
            documentId,
            selectionAfter: summarizeSelection(editor.selection),
          });

          onDiscussionsChange(cleanedDiscussions);
          return;
        }
      }

      // Always call onChange with current discussions
      if (currentDiscussions) {
        onDiscussionsChange(currentDiscussions);
      }
    }, 2000); // Check every 2 seconds

    return () => {
      clearInterval(interval);
    };
  }, [editor, onDiscussionsChange]); // Removed 'discussions' from dependencies

  // Update editor value when controlled value changes (without destroying selection)
  const isUpdatingFromProps = React.useRef(false);
  const contentRef = React.useRef<HTMLDivElement>(null);
  const restoreContentFocus = React.useRef(false);
  const [contentVersion, setContentVersion] = React.useState(0);

  React.useLayoutEffect(() => {
    if (!restoreContentFocus.current) return;
    restoreContentFocus.current = false;
    editor.tf.focus();
  }, [editor, contentVersion]);

  React.useEffect(() => {
    // This effect now only fires for genuine external changes (init, remote
    // content, version restore) because local edits no longer update the
    // content state in useEditor — so the `value` prop stays stable.
    if (isControlled && value && prevValueRef.current !== value) {
      let resetAfterSlateFlush = false;
      try {
        if (areEditorValuesEqual(editor.children, value)) {
          editorSelectionDebugLog('plate-value-sync:semantic-noop', {
            activeElement: getActiveElementDebugInfo(),
            contentSignature: summarizeRichTextValue(value),
            documentId,
            selection: summarizeSelection(editor.selection),
            syncClassification: 'semantic-noop',
          });
          prevValueRef.current = value;
          return;
        }

        const preserveSelection = isActiveElementInSlateEditor();
        const contentWasFocused =
          contentRef.current != null &&
          document.activeElement?.closest('[data-slate-editor="true"]') === contentRef.current;
        const selectionBefore = editor.selection;
        editorSelectionDebugLog('plate-value-sync:start', {
          activeElement: getActiveElementDebugInfo(),
          contentSignature: summarizeRichTextValue(value),
          documentId,
          isControlled,
          isEditorFocused: preserveSelection,
          selectionBefore: summarizeSelection(selectionBefore),
          syncClassification: 'genuine-remote',
          valueChanged: prevValueRef.current !== value,
        });

        isUpdatingFromProps.current = true;
        resetAfterSlateFlush = true;
        const restoredSelection = replaceEditorValuePreservingSelection(
          editor,
          value as Value,
          preserveSelection
        );
        // The previous editable still has Slate path subscriptions for the replaced nodes.
        restoreContentFocus.current = contentWasFocused;
        setContentVersion(version => version + 1);
        editorSelectionDebugLog('plate-value-sync:end', {
          activeElement: getActiveElementDebugInfo(),
          contentSignature: summarizeRichTextValue(editor.children),
          documentId,
          isControlled,
          isEditorFocused: preserveSelection,
          selectionBefore: summarizeSelection(selectionBefore),
          selectionAfter: summarizeSelection(editor.selection),
          selectionRestored: Boolean(restoredSelection),
          syncClassification: 'genuine-remote',
          valueChanged: true,
        });
      } catch (e) {
        editorSelectionDebugLog('plate-value-sync:error', {
          documentId,
          error: e instanceof Error ? { message: e.message, name: e.name } : String(e),
        });
        console.warn('Failed to update editor value:', e);
      } finally {
        if (resetAfterSlateFlush) {
          // Slate batches transform onChange callbacks into a microtask. Keep the
          // guard active until that flush so external content is not persisted
          // back to the server as if it were a local keystroke.
          queueMicrotask(() => {
            isUpdatingFromProps.current = false;
          });
        } else {
          isUpdatingFromProps.current = false;
        }
      }
      prevValueRef.current = value;
    }
  }, [value, isControlled, editor, documentId]);

  // Handle changes from the editor using ref to avoid recreating function
  const handleEditorChange = React.useCallback(
    ({ value: newValue }: { value: Value }) => {
      // Skip onChange triggered by controlled value updates to prevent feedback loops
      if (isUpdatingFromProps.current) return;
      // Cursor movement and DOM selection reconciliation do not change the
      // document and must not trigger persistence or realtime broadcasts.
      if (!hasEditorContentOperations(editor.operations)) return;
      if (onChangeRef.current) {
        onChangeRef.current(newValue);
      }
    },
    [documentId, editor]
  );
  return (
    <PlateEditorView
      initialValue={initialValue}
      value={value}
      onChange={onChange}
      id={id}
      placeholder={placeholder}
      containerClassName={containerClassName}
      editorClassName={editorClassName}
      containerVariant={containerVariant}
      editorVariant={editorVariant}
      currentUser={currentUser}
      users={users}
      discussions={discussions}
      onDiscussionsChange={onDiscussionsChange}
      onSuggestionAccepted={onSuggestionAccepted}
      onSuggestionDeclined={onSuggestionDeclined}
      onVoteAccept={onVoteAccept}
      onVoteReject={onVoteReject}
      onVoteAbstain={onVoteAbstain}
      onFinalizeInternalVote={onFinalizeInternalVote}
      onEventSuggestionConfirm={onEventSuggestionConfirm}
      onEventSuggestionCancel={onEventSuggestionCancel}
      documentId={documentId}
      documentTitle={documentTitle}
      currentMode={currentMode}
      modeDisabledReasons={modeDisabledReasons}
      onModeChange={onModeChange}
      isOwnerOrCollaborator={isOwnerOrCollaborator}
      readOnly={readOnly}
      showFixedToolbar={showFixedToolbar}
      showSettingsDialog={showSettingsDialog}
      selectedCrIds={selectedCrIds}
      onSelectedCrIdsChange={onSelectedCrIdsChange}
      remoteCursors={remoteCursors}
      datasetContext={datasetContext}
      onChangeRef={onChangeRef}
      isControlled={isControlled}
      prevValueRef={prevValueRef}
      initialValueRef={initialValueRef}
      editorConfig={editorConfig}
      editor={editor}
      contentRef={contentRef}
      contentVersion={contentVersion}
      hasLoadedInitialDiscussions={hasLoadedInitialDiscussions}
      lastSyncedDiscussionsRef={lastSyncedDiscussionsRef}
      isUpdatingFromProps={isUpdatingFromProps}
      handleEditorChange={handleEditorChange}
    />
  );
}

// Kept as a non-production Plate reference document; the editor fallback below is neutral.
const platePlaygroundDemoValue = [
  {
    children: [{ text: 'Welcome to the Plate Playground!' }],
    type: 'h1',
  },
  {
    children: [
      { text: 'Experience a modern rich-text editor built with ' },
      { children: [{ text: 'Slate' }], type: 'a', url: 'https://slatejs.org' },
      { text: ' and ' },
      { children: [{ text: 'React' }], type: 'a', url: 'https://reactjs.org' },
      {
        text: ". This playground showcases just a part of Plate's capabilities. ",
      },
      {
        children: [{ text: 'Explore the documentation' }],
        type: 'a',
        url: '/docs',
      },
      { text: ' to discover more.' },
    ],
    type: 'p',
  },
  // Suggestions & Comments Section
  {
    children: [{ text: 'Collaborative Editing' }],
    type: 'h2',
  },
  {
    children: [
      { text: 'Review and refine content seamlessly. Use ' },
      {
        children: [
          {
            suggestion: true,
            suggestion_playground1: {
              id: 'playground1',
              createdAt: Date.now(),
              type: 'insert',
              userId: 'alice',
            },
            text: 'suggestions',
          },
        ],
        type: 'a',
        url: '/docs/suggestion',
      },
      {
        suggestion: true,
        suggestion_playground1: {
          id: 'playground1',
          createdAt: Date.now(),
          type: 'insert',
          userId: 'alice',
        },
        text: ' ',
      },
      {
        suggestion: true,
        suggestion_playground1: {
          id: 'playground1',
          createdAt: Date.now(),
          type: 'insert',
          userId: 'alice',
        },
        text: 'like this added text',
      },
      { text: ' or to ' },
      {
        suggestion: true,
        suggestion_playground2: {
          id: 'playground2',
          createdAt: Date.now(),
          type: 'remove',
          userId: 'bob',
        },
        text: 'mark text for removal',
      },
      { text: '. Discuss changes using ' },
      {
        children: [{ comment: true, comment_discussion1: true, text: 'comments' }],
        type: 'a',
        url: '/docs/comment',
      },
      {
        comment: true,
        comment_discussion1: true,
        text: ' on many text segments',
      },
      { text: '. You can even have ' },
      {
        comment: true,
        comment_discussion2: true,
        suggestion: true,
        suggestion_playground3: {
          id: 'playground3',
          createdAt: Date.now(),
          type: 'insert',
          userId: 'charlie',
        },
        text: 'overlapping',
      },
      { text: ' annotations!' },
    ],
    type: 'p',
  },
  // {
  //   children: [
  //     {
  //       text: 'Block-level suggestions are also supported for broader feedback.',
  //     },
  //   ],
  //   suggestion: {
  //     suggestionId: 'suggestionBlock1',
  //     type: 'block',
  //     userId: 'charlie',
  //   },
  //   type: 'p',
  // },
  // AI Section
  {
    children: [{ text: 'AI-Powered Editing' }],
    type: 'h2',
  },
  {
    children: [
      { text: 'Boost your productivity with integrated ' },
      {
        children: [{ text: 'AI SDK' }],
        type: 'a',
        url: '/docs/ai',
      },
      { text: '. Press ' },
      { kbd: true, text: '⌘+J' },
      { text: ' or ' },
      { kbd: true, text: 'Space' },
      { text: ' in an empty line to:' },
    ],
    type: 'p',
  },
  {
    children: [{ text: 'Generate content (continue writing, summarize, explain)' }],
    indent: 1,
    listStyleType: 'disc',
    type: 'p',
  },
  {
    children: [{ text: 'Edit existing text (improve, fix grammar, change tone)' }],
    indent: 1,
    listStyleType: 'disc',
    type: 'p',
  },
  // Core Features Section (Combined)
  {
    children: [{ text: 'Rich Content Editing' }],
    type: 'h2',
  },
  {
    children: [
      { text: 'Structure your content with ' },
      {
        children: [{ text: 'headings' }],
        type: 'a',
        url: '/docs/heading',
      },
      { text: ', ' },
      {
        children: [{ text: 'lists' }],
        type: 'a',
        url: '/docs/list',
      },
      { text: ', and ' },
      {
        children: [{ text: 'quotes' }],
        type: 'a',
        url: '/docs/blockquote',
      },
      { text: '. Apply ' },
      {
        children: [{ text: 'marks' }],
        type: 'a',
        url: '/docs/basic-marks',
      },
      { text: ' like ' },
      { bold: true, text: 'bold' },
      { text: ', ' },
      { italic: true, text: 'italic' },
      { text: ', ' },
      { text: 'underline', underline: true },
      { text: ', ' },
      { strikethrough: true, text: 'strikethrough' },
      { text: ', and ' },
      { code: true, text: 'code' },
      { text: '. Use ' },
      {
        children: [{ text: 'autoformatting' }],
        type: 'a',
        url: '/docs/autoformat',
      },
      { text: ' for ' },
      {
        children: [{ text: 'Markdown' }],
        type: 'a',
        url: '/docs/markdown',
      },
      { text: '-like shortcuts (e.g., ' },
      { kbd: true, text: '* ' },
      { text: ' for lists, ' },
      { kbd: true, text: '# ' },
      { text: ' for H1).' },
    ],
    type: 'p',
  },
  {
    children: [
      {
        children: [
          {
            text: 'Blockquotes are great for highlighting important information.',
          },
        ],
        type: 'p',
      },
    ],
    type: 'blockquote',
  },
  {
    children: [
      { children: [{ text: 'function hello() {' }], type: 'code_line' },
      {
        children: [{ text: "  console.info('Code blocks are supported!');" }],
        type: 'code_line',
      },
      { children: [{ text: '}' }], type: 'code_line' },
    ],
    lang: 'javascript',
    type: 'code_block',
  },
  {
    children: [
      { text: 'Create ' },
      {
        children: [{ text: 'links' }],
        type: 'a',
        url: '/docs/link',
      },
      { text: ', ' },
      {
        children: [{ text: '@mention' }],
        type: 'a',
        url: '/docs/mention',
      },
      { text: ' users like ' },
      { children: [{ text: '' }], type: 'mention', value: 'Alice' },
      { text: ', or insert ' },
      {
        children: [{ text: 'emojis' }],
        type: 'a',
        url: '/docs/emoji',
      },
      { text: ' ✨. Use the ' },
      {
        children: [{ text: 'slash command' }],
        type: 'a',
        url: '/docs/slash-command',
      },
      { text: ' (/) for quick access to elements.' },
    ],
    type: 'p',
  },
  // Table Section
  {
    children: [{ text: 'How Plate Compares' }],
    type: 'h3',
  },
  {
    children: [
      {
        text: 'Plate offers many features out-of-the-box as free, open-source plugins.',
      },
    ],
    type: 'p',
  },
  {
    children: [
      {
        children: [
          {
            children: [{ children: [{ bold: true, text: 'Feature' }], type: 'p' }],
            type: 'th',
          },
          {
            children: [
              {
                children: [{ bold: true, text: 'Plate (Free & OSS)' }],
                type: 'p',
              },
            ],
            type: 'th',
          },
          {
            children: [{ children: [{ bold: true, text: 'Tiptap' }], type: 'p' }],
            type: 'th',
          },
        ],
        type: 'tr',
      },
      {
        children: [
          {
            children: [{ children: [{ text: 'AI' }], type: 'p' }],
            type: 'td',
          },
          {
            children: [
              {
                attributes: { align: 'center' },
                children: [{ text: '✅' }],
                type: 'p',
              },
            ],
            type: 'td',
          },
          {
            children: [{ children: [{ text: 'Paid Extension' }], type: 'p' }],
            type: 'td',
          },
        ],
        type: 'tr',
      },
      {
        children: [
          {
            children: [{ children: [{ text: 'Comments' }], type: 'p' }],
            type: 'td',
          },
          {
            children: [
              {
                attributes: { align: 'center' },
                children: [{ text: '✅' }],
                type: 'p',
              },
            ],
            type: 'td',
          },
          {
            children: [{ children: [{ text: 'Paid Extension' }], type: 'p' }],
            type: 'td',
          },
        ],
        type: 'tr',
      },
      {
        children: [
          {
            children: [{ children: [{ text: 'Suggestions' }], type: 'p' }],
            type: 'td',
          },
          {
            children: [
              {
                attributes: { align: 'center' },
                children: [{ text: '✅' }],
                type: 'p',
              },
            ],
            type: 'td',
          },
          {
            children: [{ children: [{ text: 'Paid (Comments Pro)' }], type: 'p' }],
            type: 'td',
          },
        ],
        type: 'tr',
      },
      {
        children: [
          {
            children: [{ children: [{ text: 'Emoji Picker' }], type: 'p' }],
            type: 'td',
          },
          {
            children: [
              {
                attributes: { align: 'center' },
                children: [{ text: '✅' }],
                type: 'p',
              },
            ],
            type: 'td',
          },
          {
            children: [{ children: [{ text: 'Paid Extension' }], type: 'p' }],
            type: 'td',
          },
        ],
        type: 'tr',
      },
      {
        children: [
          {
            children: [{ children: [{ text: 'Table of Contents' }], type: 'p' }],
            type: 'td',
          },
          {
            children: [
              {
                attributes: { align: 'center' },
                children: [{ text: '✅' }],
                type: 'p',
              },
            ],
            type: 'td',
          },
          {
            children: [{ children: [{ text: 'Paid Extension' }], type: 'p' }],
            type: 'td',
          },
        ],
        type: 'tr',
      },
      {
        children: [
          {
            children: [{ children: [{ text: 'Drag Handle' }], type: 'p' }],
            type: 'td',
          },
          {
            children: [
              {
                attributes: { align: 'center' },
                children: [{ text: '✅' }],
                type: 'p',
              },
            ],
            type: 'td',
          },
          {
            children: [{ children: [{ text: 'Paid Extension' }], type: 'p' }],
            type: 'td',
          },
        ],
        type: 'tr',
      },
      {
        children: [
          {
            children: [{ children: [{ text: 'Realtime collaboration' }], type: 'p' }],
            type: 'td',
          },
          {
            children: [
              {
                attributes: { align: 'center' },
                children: [{ text: '✅' }],
                type: 'p',
              },
            ],
            type: 'td',
          },
          {
            children: [{ children: [{ text: 'External provider' }], type: 'p' }],
            type: 'td',
          },
        ],
        type: 'tr',
      },
    ],
    type: 'table',
  },
  // Media Section
  {
    children: [{ text: 'Images and Media' }],
    type: 'h3',
  },
  {
    children: [
      {
        text: 'Embed rich media like images directly in your content. Supports ',
      },
      {
        children: [{ text: 'Media uploads' }],
        type: 'a',
        url: '/docs/media',
      },
      {
        text: ' and ',
      },
      {
        children: [{ text: 'drag & drop' }],
        type: 'a',
        url: '/docs/dnd',
      },
      {
        text: ' for a smooth experience.',
      },
    ],
    type: 'p',
  },
  {
    attributes: { align: 'center' },
    caption: [
      {
        children: [{ text: 'Images with captions provide context.' }],
        type: 'p',
      },
    ],
    children: [{ text: '' }],
    type: 'img',
    url: 'https://images.unsplash.com/photo-1712688930249-98e1963af7bd?q=80&w=600&auto=format&fit=crop&ixlib=rb-4.0.3&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D',
    width: '75%',
  },
  {
    children: [{ text: '' }],
    isUpload: true,
    name: 'sample.pdf',
    type: 'file',
    url: 'https://s26.q4cdn.com/900411403/files/doc_downloads/test.pdf',
  },
  {
    children: [{ text: '' }],
    type: 'audio',
    url: 'https://samplelib.com/lib/preview/mp3/sample-3s.mp3',
  },
  {
    children: [{ text: 'Table of Contents' }],
    type: 'h3',
  },
  {
    children: [{ text: '' }],
    type: 'toc',
  },
  {
    children: [{ text: '' }],
    type: 'p',
  },
];

void platePlaygroundDemoValue;

const defaultValue: Value = [
  {
    type: 'p',
    children: [{ text: '' }],
  },
];
