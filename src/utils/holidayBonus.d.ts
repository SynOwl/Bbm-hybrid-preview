export declare const DAILY_QUOTA_CONFIG: {
  readonly base_quota: number;
  readonly holiday_bonus: number;
  readonly holiday_start_wib: string;
  readonly holiday_end_wib: string;
};
export declare function getWIBDateKey(now?: Date): string;
export declare function isHolidayBonusWindow(now?: Date): boolean;
export declare function getDailyQuotaConfig(now?: Date): {
  date: string;
  base_quota: number;
  bonusMinutes: number;
  effectiveQuotaMinutes: number;
  isHolidayBonus: boolean;
};
export declare function formatQuotaHours(minutes: number): string;
