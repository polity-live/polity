import type { Descendant, Value } from 'platejs';
import type { Transaction } from '@rocicorp/zero';
import { applySuggestionToContent } from '@/features/change-requests/logic/applySuggestionToContent';
import { createChangeRequestDiffSnapshot } from '@/features/change-requests/utils/suggestion-extraction';
import { throwAppError } from '@/features/shared/errors/app-error';
import { areEditorValuesEqual } from '@/features/shared/logic/editorContentSync';
import { zql, type Schema } from '../schema';

export function isCityDesignChangeRequestSource(sourceType: string | null | undefined) {
  const normalized = sourceType?.trim().toLowerCase() ?? '';
  return normalized.startsWith('city_design_');
}

function normalizeTextLeaves(nodes: Descendant[]): Descendant[] {
  const result: Descendant[] = [];
  for (const node of nodes) {
    if ('children' in node && Array.isArray(node.children)) {
      const children = normalizeTextLeaves(node.children);
      result.push({ ...node, children: children.length ? children : [{ text: '' }] });
      continue;
    }
    if (node.text === '' && Object.keys(node).length === 1) continue;
    const previous = result.at(-1);
    if (previous && typeof previous.text === 'string' && typeof node.text === 'string') {
      const { text: previousText, ...previousMarks } = previous;
      const { text, ...marks } = node;
      if (areEditorValuesEqual(previousMarks, marks)) {
        result[result.length - 1] = { ...previousMarks, text: previousText + text };
        continue;
      }
    }
    result.push(node);
  }
  return result;
}

export function assertOnlyDocumentSuggestionChanged(
  previousContent: Value,
  nextContent: Value,
  suggestionId: string
) {
  const previous = normalizeTextLeaves(
    applySuggestionToContent(previousContent, suggestionId, 'reject')
  );
  const next = normalizeTextLeaves(applySuggestionToContent(nextContent, suggestionId, 'reject'));
  if (!areEditorValuesEqual(previous, next)) throwAppError('project_revision_conflict');
}

export function assertDocumentSuggestionIntegrity({
  changeRequestId,
  discussionId,
  discussions,
  content,
}: {
  changeRequestId: string;
  discussionId: string | null | undefined;
  discussions: unknown;
  content: unknown;
}) {
  const discussionList = Array.isArray(discussions) ? discussions : [];
  const discussion = discussionId
    ? discussionList.find(
        entry =>
          !!entry &&
          typeof entry === 'object' &&
          !Array.isArray(entry) &&
          (entry as { id?: unknown }).id === discussionId
      )
    : null;

  if (!discussionId || !discussion) {
    throw new Error(
      `Cannot create document change request ${changeRequestId}: linked discussion is not present in the document scope.`
    );
  }

  if (!Array.isArray(content)) {
    throw new Error(
      `Cannot create document change request ${changeRequestId}: document content not found.`
    );
  }

  const snapshot = createChangeRequestDiffSnapshot(discussionId, content as Value);
  if (!snapshot.change_type) {
    throw new Error(
      `Cannot create document change request ${changeRequestId}: linked suggestion is not present in the document. Save the suggestion before continuing.`
    );
  }

  return snapshot;
}

export async function assertPersistedDocumentChangeRequestIntegrity({
  tx,
  amendmentId,
  processBranchId,
  changeRequestId,
  discussionId,
}: {
  tx: Transaction<Schema>;
  amendmentId: string;
  processBranchId?: string | null;
  changeRequestId: string;
  discussionId?: string | null;
}) {
  const amendment = await tx.run(zql.amendment.where('id', amendmentId).one());
  if (!amendment) {
    throw new Error('Amendment not found');
  }

  const branch = processBranchId
    ? await tx.run(zql.amendment_process_branch.where('id', processBranchId).one())
    : null;
  if (processBranchId && !branch) {
    throw new Error('Amendment process branch not found');
  }

  if (branch) {
    const processRun = await tx.run(
      zql.amendment_process_run.where('id', branch.process_run_id).one()
    );
    if (!processRun || processRun.amendment_id !== amendmentId) {
      throw new Error('Change request process branch does not belong to the amendment');
    }
  }

  const documentId = branch?.document_id ?? amendment.document_id;
  const document = documentId ? await tx.run(zql.document.where('id', documentId).one()) : null;

  return assertDocumentSuggestionIntegrity({
    changeRequestId,
    discussionId,
    discussions: branch?.discussions ?? amendment.discussions,
    content: document?.content,
  });
}
