/**
 * FINAL POLICY — DAILY TIME LIMIT (approved by Mami, 2026-12-21).
 *
 * The daily BASE is fixed at 420 minutes (7 hours). It is not a mutable
 * reward balance and this app must never change Family Link limits.
 * 2026-12-21 through 2027-01-05 WIB: add a separate 60-minute holiday bonus
 * (8 hours total = 7-hour base + 1-hour bonus). After that window, bonus = 0
 * and the base remains 420 minutes.
 *
 * Mode 1 may recommend bonus time; Mode 2 may record a session reward; the app
 * only logs/recommends. Any actual time-limit/reward approval is manual by
 * Mami in Family Link. Never raise base_quota or automate Family Link changes
 * without Mami's explicit, documented approval.
 *
 * This module is policy/UI calculation only: it never reads or writes reward
 * ledgers, weekly quotas, claimMode, or the result protocol.
 */
export const DAILY_QUOTA_CONFIG = Object.freeze({
  base_quota: 7 * 60,
  holiday_bonus: 60,
  holiday_start_wib: '2026-12-21',
  holiday_end_wib: '2027-01-05',
});

export const getWIBDateKey = (now = new Date()) => {
  const d = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
};

export const isHolidayBonusWindow = (now = new Date()) => {
  const key = getWIBDateKey(now);
  return key >= DAILY_QUOTA_CONFIG.holiday_start_wib && key <= DAILY_QUOTA_CONFIG.holiday_end_wib;
};

export const getDailyQuotaConfig = (now = new Date()) => {
  const isHolidayBonus = isHolidayBonusWindow(now);
  const baseQuotaMinutes = DAILY_QUOTA_CONFIG.base_quota;
  const bonusMinutes = isHolidayBonus ? DAILY_QUOTA_CONFIG.holiday_bonus : 0;
  return {
    date: getWIBDateKey(now),
    base_quota: baseQuotaMinutes,
    bonusMinutes,
    effectiveQuotaMinutes: baseQuotaMinutes + bonusMinutes,
    isHolidayBonus,
  };
};

export const formatQuotaHours = (minutes) => {
  const safe = Math.max(0, Math.round(Number(minutes) || 0));
  const hours = Math.floor(safe / 60);
  const rest = safe % 60;
  return hours ? hours + ' jam' + (rest ? ' ' + rest + ' menit' : '') : rest + ' menit';
};
