/* @vitest-environment jsdom */

import { act, renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';

import { useStatementEditDialog } from '../useStatementEditDialog';

it('prepares and resets statement edit snapshots with defaults and explicit values', () => {
  const { result } = renderHook(() => useStatementEditDialog());
  act(() => result.current.prepareEdit({}));
  expect(result.current).toMatchObject({
    editTitle: '',
    editText: '',
    editVisibility: 'public',
    editSurveyOptions: ['', ''],
  });
  act(() =>
    result.current.prepareEdit({
      title: 'T',
      text: 'B',
      imageUrl: 'I',
      videoUrl: 'V',
      isStory: true,
      visibility: 'private',
      survey: {
        id: 'survey',
        ends_at: 1_000,
        question: 'Q',
        options: [
          { label: 'B', position: 1 },
          { label: 'A', position: 0 },
        ],
      },
    })
  );
  expect(result.current).toMatchObject({
    editTitle: 'T',
    editText: 'B',
    editIsStory: true,
    editVisibility: 'private',
    editSurveyQuestion: 'Q',
    editSurveyOptions: ['A', 'B'],
  });
  act(() => result.current.setSurveyRemoved(true));
  expect(result.current.surveyRemoved).toBe(true);
  expect(result.current.editSurveyOptions).toEqual(['A', 'B']);
  act(() => result.current.prepareEdit({}));
  expect(result.current.surveyRemoved).toBe(false);
});
