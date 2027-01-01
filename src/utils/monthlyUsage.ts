const MAPEL_DEFAULT = ['B. Indonesia', 'B. Inggris', 'IPAS', 'Matematika', 'PABD', 'Pem. Literasi', 'PJOK', 'POTEK', 'PPKn', 'SBdP'];

export type MonthlyUsageItem = {
  id: string;
  stableId: string;
  mapel: string;
  jumlahSoal: number;
  waktu: string;
};

type RawUsageItem = Record<string, unknown> & {
  id?: unknown;
  mapel?: unknown;
  jumlahSoal?: unknown;
  jumlah_soal?: unknown;
  waktu?: unknown;
  status?: unknown;
  commitStatus?: unknown;
  statusSesi?: unknown;
  committed?: unknown;
  jenis?: unknown;
};

const LEGACY_STABLE_IDS: Record<string, string> = {
  'pabdk9des26': 'legacy:pabd:20261210:30',
  'bing-n': 'legacy:bing:20261215:30',
  'pabd-n': 'legacy:pabd:20261217:30',
  'ppkn-n': 'legacy:ppkn:20261217:30',
  'ppkn-n-1': 'legacy:ppkn:20261217:10',
  'bing-n-1': 'legacy:bing:20261218:30',
  'pabd-n-1': 'legacy:pabd:20261218:30',
  'ppkn-n-2': 'legacy:ppkn:20261218:10',
  'pabd-n-2': 'legacy:pabd:20261219:30',
};

export const normalizeMonthlySubject = (value: unknown): string => {
  const name = String(value || '').toLowerCase().replace(/\s+/g, ' ').trim();
  if (name === 'pabd kristen' || name === 'pabd') return 'PABD';
  const aliases: Record<string, string> = {
    bing: 'B. Inggris',
    'b inggris': 'B. Inggris',
    'bahasa inggris': 'B. Inggris',
    bindo: 'B. Indonesia',
    'b indonesia': 'B. Indonesia',
    'bahasa indonesia': 'B. Indonesia',
    pkn: 'PPKn',
    ppkn: 'PPKn',
    mtk: 'Matematika',
    matematika: 'Matematika',
    literasi: 'Pem. Literasi',
    'pem literasi': 'Pem. Literasi',
    'pem. literasi': 'Pem. Literasi',
    pjok: 'PJOK',
    potek: 'POTEK',
    ipas: 'IPAS',
    sbdp: 'SBdP',
  };
  return aliases[name] || MAPEL_DEFAULT.find((item) => item.toLowerCase() === name) || String(value || '').trim();
};

const monthKey = (value: Date): string =>
  value.getFullYear() + '-' + String(value.getMonth() + 1).padStart(2, '0');

const isPendingOrUncommitted = (item: RawUsageItem, id: string): boolean => {
  const status = [item.status, item.commitStatus, item.statusSesi]
    .map((value) => String(value || '').toLowerCase().trim())
    .join(' ');
  if (item.committed === false) return true;
  if (/pending|belum terkirim|belum commit|uncommitted|menunggu konfirmasi|ditolak/.test(status)) return true;
  return /pending|uncommitted|belum[-_ ]commit/i.test(id);
};

const stableSessionId = (id: string, mapel: string): string => {
  const legacy = LEGACY_STABLE_IDS[id.toLowerCase()];
  if (legacy) return legacy;
  // Preserve unknown IDs verbatim. Never infer identity from date/subject alone:
  // two legitimate sessions can share the same subject, date, and question count.
  return id || mapel;
};

export const buildMonthlyUsageItems = (
  rawItems: unknown,
  targetMonth: string
): MonthlyUsageItem[] => {
  if (!Array.isArray(rawItems)) return [];
  const seen = new Set<string>();
  const result: MonthlyUsageItem[] = [];

  for (const raw of rawItems as RawUsageItem[]) {
    const id = String(raw?.id || '').trim();
    const mapel = normalizeMonthlySubject(raw?.mapel);
    const waktu = String(raw?.waktu || '').trim();
    const date = waktu ? new Date(waktu) : null;
    const jumlahSoal = Math.max(0, Number(raw?.jumlahSoal ?? raw?.jumlah_soal) || 0);

    if (!id || !mapel || !date || Number.isNaN(date.getTime())) continue;
    if (monthKey(date) !== targetMonth || jumlahSoal <= 0) continue;
    if (raw?.jenis && raw.jenis !== 'Belajar') continue;
    if (isPendingOrUncommitted(raw, id)) continue;

    const stableId = stableSessionId(id, mapel);
    if (seen.has(stableId)) continue;
    seen.add(stableId);
    result.push({ id, stableId, mapel, jumlahSoal, waktu });
  }

  return result.sort((a, b) => a.waktu.localeCompare(b.waktu));
};

export const getMonthlySubjectCounts = (items: MonthlyUsageItem[]) =>
  MAPEL_DEFAULT.map((mapel) => {
    const rows = items.filter((item) => item.mapel === mapel);
    return {
      mapel,
      sesi: rows.length,
      soal: rows.reduce((sum, item) => sum + item.jumlahSoal, 0),
    };
  });
