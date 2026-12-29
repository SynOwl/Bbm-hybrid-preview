export type WeeklyBonusItem = { id: number; mapel: string; menit: number; diambil: boolean };
export type WeeklyBonusLedger = { week: string; bonuses: WeeklyBonusItem[]; claimed: string[] };
type BonusStorage = Pick<Storage, 'getItem' | 'setItem'>;
const DEVICE_TIME_KEY = 'bbm_device_time_bonus_v1';

export const getDeviceTimeBonusMinutes = (storage: BonusStorage = localStorage): number => {
  try { const value = JSON.parse(storage.getItem(DEVICE_TIME_KEY) || 'null'); return Math.max(0, Number(value?.totalMinutes) || 0); } catch { return 0; }
};

export const getWeeklyBonusWeekWIB = (now: Date = new Date()): string => {
  const d = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
};

export const archiveExpiredWeeklyBonus = (storage: BonusStorage = localStorage, now: Date = new Date()): WeeklyBonusLedger => {
  const week = getWeeklyBonusWeekWIB(now);
  let saved: any = null;
  try { saved = JSON.parse(storage.getItem('bbm_weekly_bonus_v1') || 'null'); } catch {}
  if (saved?.week && saved.week !== week && Array.isArray(saved.bonuses) && saved.bonuses.length) {
    let archive: WeeklyBonusLedger[] = [];
    try { const parsed = JSON.parse(storage.getItem('bbm_weekly_bonus_archive_v1') || '[]'); archive = Array.isArray(parsed) ? parsed : []; } catch {}
    if (!archive.some(item => item.week === saved.week)) {
      archive.unshift({ ...saved, claimed: Array.isArray(saved.claimed) ? saved.claimed : [] });
      storage.setItem('bbm_weekly_bonus_archive_v1', JSON.stringify(archive.slice(0, 52)));
    }
  }
  if (saved?.week === week && Array.isArray(saved.bonuses)) {
    return { ...saved, claimed: Array.isArray(saved.claimed) ? saved.claimed : [] };
  }
  const fresh: WeeklyBonusLedger = { week, bonuses: [], claimed: [] };
  storage.setItem('bbm_weekly_bonus_v1', JSON.stringify(fresh));
  return fresh;
};

export const saveWeeklyBonus = (
  mapel: string,
  menit = 30,
  storage: BonusStorage = localStorage,
  now: Date = new Date()
): boolean => {
  const name = String(mapel || '').trim();
  const minutes = Math.max(0, Math.floor(Number(menit) || 0));
  if (!name || !minutes) return false;
  const state = archiveExpiredWeeklyBonus(storage, now);
  if (state.claimed.includes(name) || state.bonuses.some(item => item.mapel === name)) return false;
  if (state.bonuses.length >= 10 || state.bonuses.reduce((sum, item) => sum + Math.max(0, Number(item.menit) || 0), 0) + minutes > 300) return false;
  const id = Math.max(0, ...state.bonuses.map(item => Number(item.id) || 0)) + 1;
  const next = { ...state, bonuses: [...state.bonuses, { id, mapel: name, menit: minutes, diambil: false }] };
  storage.setItem('bbm_weekly_bonus_v1', JSON.stringify(next));
  return true;
};

export const claimWeeklyBonus = (
  id: number,
  storage: BonusStorage = localStorage,
  now: Date = new Date()
): { ledger: WeeklyBonusLedger; item: WeeklyBonusItem | null; credited: boolean; deviceTimeMinutes: number } => {
  const current = archiveExpiredWeeklyBonus(storage, now);
  const item = current.bonuses.find(row => row.id === id && !row.diambil) || null;
  if (!item) return { ledger: current, item: null, credited: false, deviceTimeMinutes: getDeviceTimeBonusMinutes(storage) };
  const next: WeeklyBonusLedger = {
    ...current,
    bonuses: current.bonuses.map(row => row.id === id ? { ...row, diambil: true } : row),
    claimed: [...new Set([...(current.claimed || []), item.mapel])]
  };
  storage.setItem('bbm_weekly_bonus_v1', JSON.stringify(next));
  const creditKey = 'bbm_weekly_bonus_device_credited_v1';
  let creditedIds: string[] = [];
  try { const parsed = JSON.parse(storage.getItem(creditKey) || '[]'); creditedIds = Array.isArray(parsed) ? parsed : []; } catch {}
  const creditId = current.week + ':' + id;
  const credited = !creditedIds.includes(creditId);
  if (credited) {
    storage.setItem(creditKey, JSON.stringify([...creditedIds, creditId]));
    let deviceTime: any = {};
    try { deviceTime = JSON.parse(storage.getItem(DEVICE_TIME_KEY) || '{}') || {}; } catch {}
    const claims = Array.isArray(deviceTime.claims) ? deviceTime.claims : [];
    const minutes = Math.max(0, Number(item.menit) || 0);
    storage.setItem(DEVICE_TIME_KEY, JSON.stringify({
      totalMinutes: Math.max(0, Number(deviceTime.totalMinutes) || 0) + minutes,
      claims: [...claims, { week: current.week, id: item.id, mapel: item.mapel, minutes, claimedAt: now.toISOString() }]
    }));
  }
  return { ledger: next, item, credited, deviceTimeMinutes: getDeviceTimeBonusMinutes(storage) };
};
