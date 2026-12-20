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
