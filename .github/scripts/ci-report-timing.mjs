export function elapsedSeconds({ started_at: started, completed_at: completed }) {
  if (!started || !completed) return null;
  const seconds = Math.round((Date.parse(completed) - Date.parse(started)) / 1000);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : null;
}

export function formatDuration(seconds) {
  if (seconds === null) return '—';
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(value => String(value).padStart(2, '0'))
    .join(':');
}

export function duration(entry) {
  return formatDuration(elapsedSeconds(entry));
}

export function workflowDuration(jobs, attempt, runStartedAt) {
  const thisAttempt = jobs.filter(job => Number(job.run_attempt) === attempt);
  const candidates = thisAttempt.length || attempt !== 1 ? thisAttempt : jobs;
  const completed = candidates.filter(job => elapsedSeconds(job) !== null);
  if (!completed.length) return '—';

  const reportedStart = Date.parse(runStartedAt);
  const started = Number.isFinite(reportedStart)
    ? reportedStart
    : Math.min(...completed.map(job => Date.parse(job.started_at)));
  const ended = Math.max(...completed.map(job => Date.parse(job.completed_at)));
  return formatDuration(ended >= started ? Math.round((ended - started) / 1000) : null);
}
