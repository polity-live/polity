export function blogSupportChoice(vote: number | null | undefined): -1 | 0 | 1 {
  if (!vote) return 0;
  return vote > 0 ? 1 : -1;
}
