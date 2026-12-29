export const DAILY_REWARD_KEY = 'bbm_daily_reward_ledger_v1';
import { DAILY_QUOTA_CONFIG, getDailyQuotaConfig } from './holidayBonus.js';

// Backward-compatible alias for consumers that still need the base quota.
export const DAILY_REWARD_LIMIT = DAILY_QUOTA_CONFIG.base_quota;
export const DAILY_LEDGER_MIGRATION_KEY = 'bbm_ledger_unify_v1';
export const DAILY_LEDGER_BACKUP_KEY = 'bbm_daily_reward_ledger_backup_v1';

type Ledger = Record<string, any> & { date?: string; total?: number; days?: Record<string, number> };
type LedgerStorage = Pick<Storage, 'getItem' | 'setItem'>;

export const getTodayKeyWIB = (now: Date = new Date()): string => {
  const d = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
};

const shiftDateKey = (key: string, days: number): string => {
  const [year, month, day] = key.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.getUTCFullYear() + '-' + String(date.getUTCMonth() + 1).padStart(2, '0') + '-' + String(date.getUTCDate()).padStart(2, '0');
};

const isHolidayOrIbadahDay = (storage: LedgerStorage, now: Date): boolean => {
  const today = getTodayKeyWIB(now);
  try {
    const all = JSON.parse(storage.getItem('bbm_daily_activity_notes_v1') || '{}');
    const note = all && typeof all === 'object' ? all[today] : null;
    const fallback = JSON.parse(storage.getItem('bbm_daily_activity_note_v1') || 'null');
    const active = note || (fallback?.date === today ? fallback : null);
    return ['Hari Libur', 'Libur Sekolah'].includes(String(active?.status || '')) ||
      Boolean(String(active?.ibadah || '').trim());
  } catch { return false; }
};

const getDailyCapMinutes = (storage: LedgerStorage, now: Date, ledger?: Ledger | null): number => {
  const quota = getDailyQuotaConfig(now);
  const today = getTodayKeyWIB(now);
  const extended = ledger?.ibadahQuotaAwardedDate === today || isHolidayOrIbadahDay(storage, now);
  return extended ? Math.max(480, quota.effectiveQuotaMinutes) : quota.effectiveQuotaMinutes;
};

const clampMinutes = (value: unknown): number => Math.max(0, Number(value) || 0);

const parseLedger = (raw: string | null): Ledger | null => {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
};

/**
 * Backup-first one-time migration.
 * Existing days[today] wins. A legacy total may seed today only when its
 * own date is today; yesterday's total must never carry into a new day.
 */
export const ensureDailyLedgerUnified = (
  storage: LedgerStorage = localStorage,
  now: Date = new Date()
): boolean => {
  try {
    const markerRaw = storage.getItem(DAILY_LEDGER_MIGRATION_KEY);
    let marker: any = null;
    try { marker = markerRaw ? JSON.parse(markerRaw) : null; } catch {}
    if (Number(marker?.version) >= 2) return true;

    const raw = storage.getItem(DAILY_REWARD_KEY);
    if (storage.getItem(DAILY_LEDGER_BACKUP_KEY) === null) {
      storage.setItem(DAILY_LEDGER_BACKUP_KEY, raw === null ? '__MISSING__' : raw);
    }
    const parsed = parseLedger(raw);
    if (raw !== null && !parsed) return false;
    const backupRaw = storage.getItem(DAILY_LEDGER_BACKUP_KEY);
    const backup = backupRaw && backupRaw !== '__MISSING__' ? parseLedger(backupRaw) : null;

    const today = getTodayKeyWIB(now);
    const yesterday = shiftDateKey(today, -1);
    const days = parsed?.days && typeof parsed.days === 'object' && !Array.isArray(parsed.days)
      ? { ...parsed.days }
      : {};
    const hasToday = Object.prototype.hasOwnProperty.call(days, today);
    let usedToday = hasToday
      ? clampMinutes(days[today])
      : parsed?.date === today ? clampMinutes(parsed.total) : 0;

    // Repair v1 migrations that copied yesterday's total into today's entry.
    if (Number(marker?.version) === 1 && marker?.date === today && backup?.date === yesterday && hasToday) {
      const baseline = backup.days && Object.prototype.hasOwnProperty.call(backup.days, today)
        ? clampMinutes(backup.days[today])
        : clampMinutes(backup.total);
      usedToday = Math.max(0, usedToday - baseline);
    }

    days[today] = usedToday;
    const migrated: Ledger = { ...(parsed || {}), date: today, total: usedToday, days };
    storage.setItem(DAILY_REWARD_KEY, JSON.stringify(migrated));
    storage.setItem(DAILY_LEDGER_MIGRATION_KEY, JSON.stringify({
      version: 2, completedAt: now.toISOString(), date: today, backupKey: DAILY_LEDGER_BACKUP_KEY
    }));
    return true;
  } catch {
    return false;
  }
};
export const readDailyLedger = (storage: LedgerStorage = localStorage, now: Date = new Date()): Ledger | null => {
  ensureDailyLedgerUnified(storage, now);
  return parseLedger(storage.getItem(DAILY_REWARD_KEY));
};

const getWeekKeyWIB = (now: Date): string => {
  const d = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
};

const bonusMapelName = (key: string): string => ({
  bing: 'B. Inggris', bindo: 'B. Indonesia', ppkn: 'PPKn', pabd: 'PABD Kristen',
  potek: 'POTEK', ipas: 'IPAS', mtk: 'Matematika', literasi: 'Pem. Literasi',
  pjok: 'PJOK', sbdp: 'SBdP'
} as Record<string, string>)[String(key || '')] || String(key || '');

const ensureLegacyBonusArchived = (result: any, bonusMinutes: number, storage: LedgerStorage, now: Date) => {
  const minutes = Math.max(0, Math.floor(Number(bonusMinutes) || 0));
  if (!minutes) return;
  const mapel = bonusMapelName(String(result?.mapel || ''));
  if (!mapel) return;
  const resultDate = new Date(result?.tanggal || now.toISOString());
  const week = getWeekKeyWIB(Number.isNaN(resultDate.getTime()) ? now : resultDate);
  try {
    const current = parseLedger(storage.getItem('bbm_weekly_bonus_v1')) as any;
    const archiveRaw = storage.getItem('bbm_weekly_bonus_archive_v1');
    let archive: any[] = [];
    try { archive = Array.isArray(JSON.parse(archiveRaw || '[]')) ? JSON.parse(archiveRaw || '[]') : []; } catch {}
    let target: any;
    if (week === getWeekKeyWIB(now)) {
      target = current?.week === week && Array.isArray(current.bonuses)
        ? current
        : { week, bonuses: [], claimed: [] };
    } else {
      const archived = archive.find((item: any) => item?.week === week && Array.isArray(item?.bonuses));
      target = archived || { week, bonuses: [], claimed: [] };
    }
    const bonuses = Array.isArray(target.bonuses) ? [...target.bonuses] : [];
    const existingIndex = bonuses.findIndex((item: any) => item?.mapel === mapel);
    if (existingIndex >= 0) {
      bonuses[existingIndex] = { ...bonuses[existingIndex], menit: Math.max(minutes, Number(bonuses[existingIndex].menit) || 0) };
    } else {
      const id = Math.max(0, ...bonuses.map((item: any) => Number(item?.id) || 0)) + 1;
      bonuses.push({ id, mapel, menit: minutes, diambil: false });
    }
    const next = { ...target, bonuses, claimed: Array.isArray(target.claimed) ? target.claimed : [] };
    if (week === getWeekKeyWIB(now)) storage.setItem('bbm_weekly_bonus_v1', JSON.stringify(next));
    else {
      const nextArchive = archive.filter((item: any) => item?.week !== week);
      nextArchive.unshift(next);
      storage.setItem('bbm_weekly_bonus_archive_v1', JSON.stringify(nextArchive));
    }
  } catch {}
};

const reconcileLegacyDailyClaims = (storage: LedgerStorage, now: Date, ledger: Ledger): Ledger => {
  const today = getTodayKeyWIB(now);
  if (ledger.date !== today) return ledger;
  let progress: any = null;
  try {
    const week = getWeekKeyWIB(now);
    progress = JSON.parse(storage.getItem('progress-minggu-' + week) || 'null');
    if (!progress || progress.week !== week) progress = JSON.parse(storage.getItem('bbm_weekly_progress_v1') || 'null');
  } catch {}
  const results = Array.isArray(progress?.results) ? progress.results : [];
  const sourceRows = Array.isArray(ledger.sessions) ? [...ledger.sessions] : [];
  const knownIds = new Set(sourceRows.map((row: any) => String(row?.sessionId || row?.mapid || '')).filter(Boolean));
  results.forEach((result: any) => {
    if (Number(result?.mode ?? 2) !== 2 || !result?.mapid) return;
    const completed = new Date(result?.tanggal || '');
    if (Number.isNaN(completed.getTime()) || getTodayKeyWIB(completed) !== today) return;
    const id = String(result.mapid);
    if (!knownIds.has(id)) {
      sourceRows.push({ sessionId: id, mapid: id });
      knownIds.add(id);
    }
  });
  if (!sourceRows.length) return ledger;
  const cap = getDailyCapMinutes(storage, now, ledger);
  let used = 0;
  let changed = sourceRows.length !== (Array.isArray(ledger.sessions) ? ledger.sessions.length : 0);
  const sessions = sourceRows.map((row: any) => {
    const id = String(row?.sessionId || row?.mapid || '');
    if (!id) return row;
    const result = results.find((item: any) =>
      String(item?.mapid || '') === id && Number(item?.mode ?? 2) === 2
    );
    const count = Math.max(0, Math.floor(Number(result?.n) || 0));
    const base = count ? count * 6 : Math.max(0, Math.floor(Number(row?.baseRewardMinutes) || 0));
    const bonus = Math.max(0, Math.floor(Number(result?.hadiah) || 0), Math.floor(Number(row?.reward) || 0), Math.floor(Number(row?.bonusRewardMinutes) || 0));
    if (result && bonus > 0) ensureLegacyBonusArchived(result, bonus, storage, now);
    const baseClaimed = Math.min(base, Math.max(0, cap - used));
    used += baseClaimed;
    const normalized = {
      sessionId: id,
      mapid: id,
      baseRewardMinutes: base,
      baseClaimedMinutes: baseClaimed,
      claimedMinutes: baseClaimed
    };
    if (Number(row?.baseRewardMinutes) !== base ||
        Number(row?.baseClaimedMinutes) !== baseClaimed ||
        Number(row?.claimedMinutes) !== baseClaimed ||
        Object.prototype.hasOwnProperty.call(row || {}, 'bonusClaimedMinutes') ||
        Object.prototype.hasOwnProperty.call(row || {}, 'bonusRewardMinutes') ||
        Object.prototype.hasOwnProperty.call(row || {}, 'reward')) changed = true;
    return normalized;
  });
  const total = Math.min(cap, used);
  const currentTotal = clampMinutes(
    ledger.days && Object.prototype.hasOwnProperty.call(ledger.days, today) ? ledger.days[today] : ledger.total
  );
  if (!changed && currentTotal === total) return ledger;
  return writeDailyLedgerDay(total, storage, now, {
    sessions,
    ...(ledger.ibadahQuotaAwardedDate ? { ibadahQuotaAwardedDate: ledger.ibadahQuotaAwardedDate } : {})
  });
};

export const getDailyUsedMinutes = (storage: LedgerStorage = localStorage, now: Date = new Date()): number => {
  const today = getTodayKeyWIB(now);
  let ledger = readDailyLedger(storage, now);
  if (!ledger) return 0;
  ledger = reconcileLegacyDailyClaims(storage, now, ledger);
  const hasToday = ledger.days && Object.prototype.hasOwnProperty.call(ledger.days, today);
  return clampMinutes(hasToday ? ledger.days?.[today] : ledger.date === today ? ledger.total : 0);
};

export const getDailyQuotaState = (storage: LedgerStorage = localStorage, now: Date = new Date()) => {
  const used = getDailyUsedMinutes(storage, now);
  const quota = getDailyQuotaConfig(now);
  const ledger = readDailyLedger(storage, now);
  const ibadahAwarded = ledger?.ibadahQuotaAwardedDate === getTodayKeyWIB(now);
  const effectiveQuotaMinutes = getDailyCapMinutes(storage, now, ledger);
  const remaining = Math.max(0, effectiveQuotaMinutes - used);
  return { ...quota, effectiveQuotaMinutes, ibadahAwarded, used, remaining, maxQuestions: Math.floor(remaining / 6) };
};

export const recordDailyClaim = (
  sessionId: string,
  baseRewardMinutes: number,
  storage: LedgerStorage = localStorage,
  now: Date = new Date()
) => {
  const id = String(sessionId || '').trim();
  if (!id) throw new Error('Daily Mode 2 claim requires a stable session ID');
  ensureDailyLedgerUnified(storage, now);
  const existing = readDailyLedger(storage, now) || {};
  const today = getTodayKeyWIB(now);
  const sameDay = existing.date === today;
  const sessions = sameDay && Array.isArray(existing.sessions) ? [...existing.sessions] : [];
  const priorIndex = sessions.findIndex((item: any) =>
    String(item?.sessionId || item?.mapid || '') === id
  );
  const prior = priorIndex >= 0 ? sessions[priorIndex] : null;
  const usedBefore = getDailyUsedMinutes(storage, now);
  const cap = Math.max(0, Number(getDailyQuotaState(storage, now).effectiveQuotaMinutes) || 0);
  const priorClaimed = Math.max(0, Number(prior?.baseClaimedMinutes ?? prior?.claimedMinutes ?? 0) || 0);
  const usedWithoutPrior = Math.max(0, usedBefore - priorClaimed);
  const base = Math.max(0, Math.floor(Number(baseRewardMinutes) || 0));
  const baseClaimed = Math.min(base, Math.max(0, cap - usedWithoutPrior));
  const row = {
    sessionId: id,
    mapid: id,
    baseRewardMinutes: base,
    baseClaimedMinutes: baseClaimed,
    claimedMinutes: baseClaimed
  };
  if (priorIndex >= 0) sessions[priorIndex] = row;
  else sessions.push(row);
  const total = Math.min(cap, usedWithoutPrior + baseClaimed);
  const ledger = writeDailyLedgerDay(total, storage, now, {
    sessions,
    ...(existing.ibadahQuotaAwardedDate ? { ibadahQuotaAwardedDate: existing.ibadahQuotaAwardedDate } : {})
  });
  return {
    baseRewardMinutes: base,
    claimedMinutes: baseClaimed,
    capped: baseClaimed < base,
    used: total,
    remaining: Math.max(0, cap - total),
    ledger
  };
};

export const markDailyIbadahQuota = (
  storage: LedgerStorage = localStorage,
  now: Date = new Date()
): Ledger => {
  const today = getTodayKeyWIB(now);
  const used = getDailyUsedMinutes(storage, now);
  const ledger = readDailyLedger(storage, now) || {};
  const sessions = ledger.date === today && Array.isArray(ledger.sessions) ? ledger.sessions : [];
  return writeDailyLedgerDay(used, storage, now, { sessions, ibadahQuotaAwardedDate: today });
};

export const writeDailyLedgerDay = (
  usedMinutes: number,
  storage: LedgerStorage = localStorage,
  now: Date = new Date(),
  extra: Record<string, any> = {}
): Ledger => {
  ensureDailyLedgerUnified(storage, now);
  const existing = parseLedger(storage.getItem(DAILY_REWARD_KEY)) || {};
  const today = getTodayKeyWIB(now);
  const days = existing.days && typeof existing.days === 'object' && !Array.isArray(existing.days)
    ? { ...existing.days }
    : {};
  const total = clampMinutes(usedMinutes);
  days[today] = total;
  const next: Ledger = { ...existing, ...extra, date: today, total, days };
  storage.setItem(DAILY_REWARD_KEY, JSON.stringify(next));
  return next;
};
