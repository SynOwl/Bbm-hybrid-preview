export const WEEKLY_SUBJECT_SESSION_LIMIT = 3;

export const getWeeklyQuotaUsage = (
  history: Record<string, unknown> | null | undefined,
  mapel: string
) => {
  const raw = history && typeof history === 'object' ? history[mapel] : 0;
  const used = Math.max(0, Math.floor(Number(raw) || 0));
  return {
    used,
    limit: WEEKLY_SUBJECT_SESSION_LIMIT,
    remaining: Math.max(0, WEEKLY_SUBJECT_SESSION_LIMIT - used)
  };
};
