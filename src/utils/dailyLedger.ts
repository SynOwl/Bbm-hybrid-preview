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

export const getDailyUsedMinutes = (storage: LedgerStorage = localStorage, now: Date = new Date()): number => {
  const today = getTodayKeyWIB(now);
  const ledger = readDailyLedger(storage, now);
  if (!ledger) return 0;
  const hasToday = ledger.days && Object.prototype.hasOwnProperty.call(ledger.days, today);
  return clampMinutes(hasToday ? ledger.days?.[today] : ledger.date === today ? ledger.total : 0);
};

export const getDailyQuotaState = (storage: LedgerStorage = localStorage, now: Date = new Date()) => {
  const used = getDailyUsedMinutes(storage, now);
  const quota = getDailyQuotaConfig(now);
  const ledger = readDailyLedger(storage, now);
  // Once today's Ibadah allowance is awarded, the daily cap is exactly 7 hours,
  // including during calendar holiday-bonus windows.
  const ibadahAwarded = ledger?.ibadahQuotaAwardedDate === getTodayKeyWIB(now);
  const effectiveQuotaMinutes = ibadahAwarded ? DAILY_QUOTA_CONFIG.base_quota : quota.effectiveQuotaMinutes;
  const remaining = Math.max(0, effectiveQuotaMinutes - used);
  return { ...quota, effectiveQuotaMinutes, ibadahAwarded, used, remaining, maxQuestions: Math.floor(remaining / 6) };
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
