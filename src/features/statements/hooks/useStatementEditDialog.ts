import { useState } from 'react';

type StatementVisibility = 'public' | 'authenticated' | 'private';

interface StatementEditSnapshot {
  imageUrl?: string | null;
  isStory?: boolean | null;
  survey?: {
    id: string;
    ends_at: number;
    question: string;
    options?: readonly { label: string; position: number }[] | null;
  } | null;
  text?: string | null;
  title?: string | null;
  videoUrl?: string | null;
  visibility?: string | null;
}

export function useStatementEditDialog() {
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editText, setEditText] = useState('');
  const [editImageUrl, setEditImageUrl] = useState('');
  const [editVideoUrl, setEditVideoUrl] = useState('');
  const [editIsStory, setEditIsStory] = useState(false);
  const [editVisibility, setEditVisibility] = useState<StatementVisibility>('public');
  const [editSurveyQuestion, setEditSurveyQuestion] = useState('');
  const [editSurveyOptions, setEditSurveyOptions] = useState<string[]>(['', '']);
  const [editSurveyDuration, setEditSurveyDuration] = useState<number | ''>(24);
  const [originalSurvey, setOriginalSurvey] = useState<StatementEditSnapshot['survey']>(null);
  const [surveyRemoved, setSurveyRemoved] = useState(false);

  const prepareEdit = (snapshot: StatementEditSnapshot) => {
    setEditTitle(snapshot.title ?? '');
    setEditText(snapshot.text ?? '');
    setEditImageUrl(snapshot.imageUrl ?? '');
    setEditVideoUrl(snapshot.videoUrl ?? '');
    setEditIsStory(Boolean(snapshot.isStory));
    setEditVisibility((snapshot.visibility ?? 'public') as StatementVisibility);
    const options = [...(snapshot.survey?.options ?? [])].sort((a, b) => a.position - b.position);
    setOriginalSurvey(snapshot.survey ? { ...snapshot.survey, options } : null);
    setSurveyRemoved(false);
    setEditSurveyQuestion(snapshot.survey?.question ?? '');
    setEditSurveyOptions(options.length ? options.map(option => option.label) : ['', '']);
    setEditSurveyDuration(snapshot.survey ? '' : 24);
  };

  return {
    deleteOpen,
    editImageUrl,
    editIsStory,
    editSurveyDuration,
    editSurveyOptions,
    editSurveyQuestion,
    editText,
    editTitle,
    editVideoUrl,
    editVisibility,
    originalSurvey,
    prepareEdit,
    setDeleteOpen,
    setEditImageUrl,
    setEditIsStory,
    setEditSurveyDuration,
    setEditSurveyOptions,
    setEditSurveyQuestion,
    setEditText,
    setEditTitle,
    setEditVideoUrl,
    setEditVisibility,
    setSurveyRemoved,
    surveyRemoved,
  };
}
