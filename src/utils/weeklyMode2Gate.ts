import { repairWeeklyQuotaProgress, weeklyQuotaWeekKeyWIB, type WeeklyQuotaStorage } from './weeklyQuotaRepair.ts';

export const WEEKLY_MODE2_SESSION_LIMIT = 3;

const SUBJECT_CODES: Record<string, string> = {
  bing: 'bing', 'b. inggris': 'bing', 'b inggris': 'bing', 'bahasa inggris': 'bing',
  bindo: 'bindo', 'b. indonesia': 'bindo', 'b indonesia': 'bindo', 'bahasa indonesia': 'bindo',
  ppkn: 'ppkn', pkn: 'ppkn', pjok: 'pjok', ipas: 'ipas',
  mtk: 'mtk', matematika: 'mtk', pabd: 'pabd', 'pabd kristen': 'pabd',
  potek: 'potek', sbdp: 'sbdp', literasi: 'literasi',
  'pem. literasi': 'literasi', 'pem literasi': 'literasi'
};

export const getWeeklyMode2SubjectCode = (mapel: unknown): string => {
  const normalized = String(mapel || '').toLowerCase().replace(/\\s+/g, ' ').trim();
  return SUBJECT_CODES[normalized] || '';
};

export const getWeeklyMode2Gate = (
  storage: WeeklyQuotaStorage,
  mapel: unknown,
  now: Date = new Date()
) => {
  const week = weeklyQuotaWeekKeyWIB(now);
  const subjectCode = getWeeklyMode2SubjectCode(mapel);
  const repaired = repairWeeklyQuotaProgress(storage, now);
  const used = subjectCode ? Math.max(0, Number(repaired.counts[subjectCode]) || 0) : 0;
  return {
    week,
    subjectCode,
    used,
    limit: WEEKLY_MODE2_SESSION_LIMIT,
    remaining: Math.max(0, WEEKLY_MODE2_SESSION_LIMIT - used),
    allowed: !subjectCode || used < WEEKLY_MODE2_SESSION_LIMIT
  };
};
