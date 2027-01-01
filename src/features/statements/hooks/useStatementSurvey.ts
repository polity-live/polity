import { useEffect, useMemo, useState } from 'react';

interface SurveyVote {
  id: string;
  option_id: string;
  user_id: string;
}

interface SurveyOption {
  id: string;
  label: string;
  vote_count: number;
  position: number;
  votes?: SurveyVote[];
}

interface Survey {
  id: string;
  question: string;
  ends_at: number;
  options?: SurveyOption[];
}

interface UseStatementSurveyOptions {
  survey: Survey | null | undefined;
  userId?: string;
}

export function useStatementSurvey({ survey, userId }: UseStatementSurveyOptions) {
  const options = useMemo(
    () => [...(survey?.options ?? [])].sort((a, b) => a.position - b.position),
    [survey?.options]
  );

  // The nested ballots include only the viewer's vote. The option carries the aggregate.
  const totalVotes = useMemo(
    () => options.reduce((sum, option) => sum + option.vote_count, 0),
    [options]
  );

  const percentages = useMemo(
    () =>
      options.map(o => {
        const voteCount = o.vote_count;
        return {
          optionId: o.id,
          label: o.label,
          voteCount,
          percent: totalVotes > 0 ? Math.round((voteCount / totalVotes) * 100) : 0,
        };
      }),
    [options, totalVotes]
  );

  // Votes are nested inside each option (from query: surveys → options → votes)
  const userVote = useMemo(() => {
    if (!userId) return null;
    for (const opt of options) {
      const vote = opt.votes?.find(v => v.user_id === userId);
      if (vote) return vote;
    }
    return null;
  }, [userId, options]);

  const deadline = survey?.ends_at;
  const remaining = deadline === undefined ? 0 : deadline - Date.now();
  const isExpired = deadline !== undefined && remaining <= 0;
  const [, setClockTick] = useState(0);
  useEffect(() => {
    if (deadline === undefined || isExpired) return;
    let timer: ReturnType<typeof setTimeout>;
    const scheduleTick = () => {
      const delay = Math.max(0, Math.min(60_000, deadline - Date.now()));
      timer = setTimeout(() => {
        setClockTick(tick => tick + 1);
        if (Date.now() < deadline) scheduleTick();
      }, delay);
    };
    scheduleTick();
    return () => clearTimeout(timer);
  }, [deadline, isExpired]);

  let timeRemaining: string | null = null;
  if (remaining > 0) {
    const hours = Math.floor(remaining / 3_600_000);
    const minutes = Math.floor((remaining % 3_600_000) / 60_000);
    if (hours >= 24) timeRemaining = `${Math.floor(hours / 24)}d`;
    else timeRemaining = hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
  }

  return {
    survey,
    options,
    totalVotes,
    percentages,
    userVote,
    isExpired,
    timeRemaining,
  };
}
