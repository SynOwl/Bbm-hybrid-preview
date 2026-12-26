// Nomor permanen khusus Builder; terpisah dari ID bonus mingguan.
export const BUILDER_MAPEL_NUMBER: Record<string, number> = {
  'B. Indonesia': 1,
  'B. Inggris': 2,
  IPAS: 3,
  Matematika: 4,
  PABD: 5,
  'Pem. Literasi': 6,
  PJOK: 7,
  POTEK: 8,
  PPKn: 9,
  SBdP: 10,
};

export const MODE1_BONUS_REQUEST_KEY = 'bbm_mode1_bonus_request_v1';
export const MODE1_QUOTA_NOTICE_SEEN_KEY = 'bbm_mode1_quota_notice_seen_v1';

export type Mode1BonusRequestItem = { builderNumber: number; mapel: string; jam: number; menit: number; totalMenit: number };
export type Mode1BonusRequest = {
  id: string;
  createdAt: string;
  dateWIB: string;
  status: 'REKOMENDASI_MENUNGGU_PERSETUJUAN';
  items: Mode1BonusRequestItem[];
  totalMenit: number;
};

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

export const getWibDateKey = (now: Date = new Date()): string => {
  const d = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
};

export const formatBonusMinutes = (value: number): string => {
  const total = Math.max(0, Math.floor(Number(value) || 0));
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  return hours ? hours + ' jam' + (minutes ? ' ' + minutes + ' menit' : '') : minutes + ' menit';
};

export const buildMode1BonusRequest = (
  rows: Array<{ mapel: string; jam: number; menit: number }>
): { items: Mode1BonusRequestItem[]; totalMenit: number } => {
  const seen = new Set<string>();
  const items = (Array.isArray(rows) ? rows : []).map((row) => {
    const mapel = String(row?.mapel || '').trim();
    const jam = Math.max(0, Math.floor(Number(row?.jam) || 0));
    const menit = Math.max(0, Math.min(59, Math.floor(Number(row?.menit) || 0)));
    if (!mapel || seen.has(mapel)) return null;
    seen.add(mapel);
    const totalMenit = jam * 60 + menit;
    const builderNumber = BUILDER_MAPEL_NUMBER[mapel];
    return totalMenit > 0 && Number.isInteger(builderNumber) ? { builderNumber, mapel, jam, menit, totalMenit } : null;
  }).filter((item): item is Mode1BonusRequestItem => Boolean(item));
  return { items, totalMenit: items.reduce((sum, item) => sum + item.totalMenit, 0) };
};

export const saveMode1BonusRequest = (
  rows: Array<{ mapel: string; jam: number; menit: number }>,
  storage: StorageLike = localStorage,
  now: Date = new Date()
): Mode1BonusRequest | null => {
  const built = buildMode1BonusRequest(rows);
  if (!built.items.length || built.totalMenit <= 0) return null;
  const request: Mode1BonusRequest = {
    id: 'mode1-bonus-' + now.getTime(),
    createdAt: now.toISOString(),
    dateWIB: getWibDateKey(now),
    status: 'REKOMENDASI_MENUNGGU_PERSETUJUAN',
    items: built.items,
    totalMenit: built.totalMenit,
  };
  storage.setItem(MODE1_BONUS_REQUEST_KEY, JSON.stringify(request));
  return request;
};

export const readMode1BonusRequest = (storage: StorageLike = localStorage, now: Date = new Date()): Mode1BonusRequest | null => {
  try {
    const value = JSON.parse(storage.getItem(MODE1_BONUS_REQUEST_KEY) || 'null');
    if (!value || value.status !== 'REKOMENDASI_MENUNGGU_PERSETUJUAN' || !Array.isArray(value.items) || value.dateWIB !== getWibDateKey(now)) return null;
    const built = buildMode1BonusRequest(value.items);
    if (!built.items.length) return null;
    return { ...value, items: built.items, totalMenit: built.totalMenit };
  } catch {
    return null;
  }
};

export const buildMode1BonusRequestLines = (request: Mode1BonusRequest | null): string[] => {
  if (!request?.items?.length) return [];
  return [
    '',
    '🎁 REKOMENDASI BONUS TIME MODE 1 — BELUM DISETUJUI',
    ...request.items.map((item) => '• Pilihan Builder #' + item.builderNumber + ' — ' + item.mapel + ' — ' + formatBonusMinutes(item.totalMenit)),
    '• TOTAL DIMINTA: ' + formatBonusMinutes(request.totalMenit) + ' (' + request.totalMenit + ' menit)',
    '• Status: rekomendasi untuk ditinjau Mami; tidak diterapkan otomatis ke Family Link atau ledger.',
  ];
};
