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

const getWeekKeyWIB = (now: Date): string => {
  const d = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
};

const reconcileLegacyDailyClaims = (storage: LedgerStorage, now: Date, ledger: Ledger): Ledger => {
  const today = getTodayKeyWIB(now);
  if (ledger.date !== today || !Array.isArray(ledger.sessions) || !ledger.sessions.length) return ledger;
  const pending = ledger.sessions.filter((row: any) =>
    row?.mapid && row.baseRewardMinutes === undefined && row.baseRewardMinutes === null
  );
  // Legacy session rows may have only {mapid, reward}; weekly results retain
  // the original question count needed to restore the missing base award.
  const legacyRows = ledger.sessions.filter((row: any) =>
    row?.mapid && row.baseRewardMinutes === undefined && !Object.prototype.hasOwnProperty.call(row, 'baseRewardMinutes')
  );
  if (!legacyRows.length) return ledger;
  let progress: any = null;
  try {
    progress = JSON.parse(storage.getItem('progress-minggu-' + getWeekKeyWIB(now)) || 'null');
    if (!progress || progress.week !== getWeekKeyWIB(now)) {
      progress = JSON.parse(storage.getItem('bbm_weekly_progress_v1') || 'null');
    }
  } catch {}
  const results = Array.isArray(progress?.results) ? progress.results : [];
  if (!results.length) return ledger;
  const todayUsed = clampMinutes(
    ledger.days && Object.prototype.hasOwnProperty.call(ledger.days, today)
      ? ledger.days[today]
      : ledger.total
  );
  const quota = getDailyQuotaConfig(now);
  const cap = ledger.ibadahQuotaAwardedDate === today
    ? DAILY_QUOTA_CONFIG.base_quota
    : quota.effectiveQuotaMinutes;
  let remaining = Math.max(0, cap - todayUsed);
  let addedBase = 0;
  let changed = false;
  const sessions = ledger.sessions.map((row: any) => {
    if (!row?.mapid || Object.prototype.hasOwnProperty.call(row, 'baseRewardMinutes')) return row;
    const result = results.find((item: any) =>
      String(item?.mapid || '') === String(row.mapid) && Number(item?.mode ?? 2) === 2
    );
    const count = Math.max(0, Math.floor(Number(result?.n) || 0));
    if (!count) return row;
    const base = count * 5;
    const bonus = Math.max(0, Math.floor(Number(row.reward ?? result?.hadiah ?? 0) || 0));
    const baseClaimed = Math.min(base, remaining);
    remaining = Math.max(0, remaining - baseClaimed);
    addedBase += baseClaimed;
    changed = true;
    return {
      ...row,
      sessionId: String(row.mapid),
      baseRewardMinutes: base,
      bonusRewardMinutes: bonus,
      baseClaimedMinutes: baseClaimed,
      bonusClaimedMinutes: bonus,
      claimedMinutes: baseClaimed + bonus
    };
  });
  if (!changed) return ledger;
  const total = Math.min(cap, todayUsed + addedBase);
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
  // Once today's Ibadah allowance is awarded, the daily cap is exactly 7 hours,
  // including during calendar holiday-bonus windows.
  const ibadahAwarded = ledger?.ibadahQuotaAwardedDate === getTodayKeyWIB(now);
  const effectiveQuotaMinutes = ibadahAwarded ? DAILY_QUOTA_CONFIG.base_quota : quota.effectiveQuotaMinutes;
  const remaining = Math.max(0, effectiveQuotaMinutes - used);
  return { ...quota, effectiveQuotaMinutes, ibadahAwarded, used, remaining, maxQuestions: Math.floor(remaining / 6) };
};

export const recordDailyClaim = (
  sessionId: string,
  baseRewardMinutes: number,
  bonusRewardMinutes = 0,
  storage: LedgerStorage = localStorage,
  now: Date = new Date()
) => {
  const id = String(sessionId || '').trim();
  if (!id) throw new Error('Daily claim requires a stable session ID');
  ensureDailyLedgerUnified(storage, now);
  const existing = readDailyLedger(storage, now) || {};
  const today = getTodayKeyWIB(now);
  const sameDay = existing.date === today;
  const sessions = sameDay && Array.isArray(existing.sessions) ? [...existing.sessions] : [];
  const priorIndex = sessions.findIndex((item: any) =>
    String(item?.sessionId || item?.mapid || '') === id
  );
  const prior = priorIndex >= 0 ? sessions[priorIndex] : null;
  // Legacy rows stored only the weekly bonus in "reward"; subtract it before
  // replacing the row so a same-ID replay upgrades the old record exactly once.
  const priorClaimed = Math.max(0, Number(
    prior?.claimedMinutes ?? prior?.claimed ?? prior?.reward ?? 0
  ) || 0);
  const usedBefore = getDailyUsedMinutes(storage, now);
  const quota = getDailyQuotaState(storage, now);
  const cap = Math.max(0, Number(quota.effectiveQuotaMinutes) || 0);
  const usedWithoutPrior = Math.max(0, usedBefore - priorClaimed);
  const available = Math.max(0, cap - usedWithoutPrior);
  const base = Math.max(0, Math.floor(Number(baseRewardMinutes) || 0));
  const bonus = Math.max(0, Math.floor(Number(bonusRewardMinutes) || 0));
  // Preserve the base award first; only the portion that still fits is
  // claimable from the bonus. Total daily claims can never exceed the cap.
  const baseClaimed = Math.min(base, available);
  const bonusClaimed = Math.min(bonus, Math.max(0, available - baseClaimed));
  const claimedMinutes = baseClaimed + bonusClaimed;
  const row = {
    ...(prior || {}),
    sessionId: id,
    mapid: id,
    baseRewardMinutes: base,
    bonusRewardMinutes: bonus,
    baseClaimedMinutes: baseClaimed,
    bonusClaimedMinutes: bonusClaimed,
    claimedMinutes,
    // Keep the legacy field for readers that still display the bonus amount.
    reward: bonus
  };
  if (priorIndex >= 0) sessions[priorIndex] = row;
  else sessions.push(row);
  const total = Math.min(cap, usedWithoutPrior + claimedMinutes);
  const ledger = writeDailyLedgerDay(total, storage, now, {
    sessions,
    ...(existing.ibadahQuotaAwardedDate ? { ibadahQuotaAwardedDate: existing.ibadahQuotaAwardedDate } : {})
  });
  return {
    baseRewardMinutes: base,
    bonusRewardMinutes: bonus,
    claimedMinutes,
    capped: claimedMinutes < base + bonus,
    used: total,
    remaining: Math.max(0, cap - total),
    ledger
  };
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
