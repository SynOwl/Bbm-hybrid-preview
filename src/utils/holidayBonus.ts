/**
 * Holiday entitlement configuration. Values are minutes; base_quota is a
 * placeholder until Mami supplies the SAS report-based quota in a later PR.
 * This module is policy/UI only: it never reads or writes reward ledgers.
 */
export const DAILY_QUOTA_CONFIG = {
  base_quota: 7 * 60,
  holiday_bonus: 60,
  holiday_start_wib: '2026-12-21',
  holiday_end_wib: '2027-01-05',
} as const;

export const getWIBDateKey = (now: Date = new Date()): string => {
  const d = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
};

export const isHolidayBonusWindow = (now: Date = new Date()): boolean => {
  const key = getWIBDateKey(now);
  return key >= DAILY_QUOTA_CONFIG.holiday_start_wib && key <= DAILY_QUOTA_CONFIG.holiday_end_wib;
};

export const getDailyQuotaConfig = (now: Date = new Date()) => {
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

export const formatQuotaHours = (minutes: number): string => {
  const safe = Math.max(0, Math.round(Number(minutes) || 0));
  const hours = Math.floor(safe / 60);
  const rest = safe % 60;
  return hours ? hours + ' jam' + (rest ? ' ' + rest + ' menit' : '') : rest + ' menit';
};
