export type WeeklyQuotaStorage = {
  length: number;
  key(index: number): string | null;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

const MAPEL_ALIASES: Record<string, string> = {
  bing: 'bing', 'b. inggris': 'bing', 'b inggris': 'bing', 'bahasa inggris': 'bing',
  bindo: 'bindo', 'b. indonesia': 'bindo', 'b indonesia': 'bindo', 'bahasa indonesia': 'bindo',
  ppkn: 'ppkn', pkn: 'ppkn', pjok: 'pjok', ipas: 'ipas', mtk: 'mtk',
  matematika: 'mtk', pabd: 'pabd', 'pabd kristen': 'pabd', potek: 'potek',
  sbdp: 'sbdp', literasi: 'literasi', 'pem. literasi': 'literasi', 'pem literasi': 'literasi'
};

export const weeklyQuotaWeekKeyWIB = (date = new Date()): string => {
  const d = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
};

const mapelKey = (value: unknown): string => {
  const raw = String(value || '').toLowerCase().replace(/\s+/g, ' ').trim();
  return MAPEL_ALIASES[raw] || '';
};

const parse = (raw: string | null): any => {
  try { return raw ? JSON.parse(raw) : null; } catch { return null; }
};

const isInWeekWIB = (value: unknown, week: string): boolean => {
  if (!value) return false;
  const date = new Date(String(value));
  return Number.isFinite(date.getTime()) && weeklyQuotaWeekKeyWIB(date) === week;
};

const resultFromSession = (session: any, id: string, subject: string, timestamp: string) => {
  const result = session?.hasil && typeof session.hasil === 'object' ? session.hasil : {};
  return {
    mapel: subject,
    mapid: id,
    n: Number(session?.jumlah_soal ?? result?.jumlahSoal ?? result?.count) || 0,
    nilai: Number(result?.nilai) || 0,
    bintang: Number(result?.bintang) || 0,
    hint: Number(result?.hint) || 0,
    hadiah: Number(session?.hadiah_menit ?? result?.hadiah ?? 0) || 0,
    waktuDetik: Number(result?.waktuDetik) || 0,
    log: Array.isArray(result?.log) ? result.log : [],
    rondePerbaikan: Number(result?.rondePerbaikan ?? result?.totalRondePerbaikan ?? 0) || 0,
    lulus: Boolean(result?.lulus),
    tanggal: timestamp
  };
};

/**
 * Rebuilds weekly subject-session totals from committed Mode 2 session IDs.
 * Aggregate riwayatMapelMingguIni values are deliberately not treated as IDs:
 * that legacy object contains counts only and cannot safely identify/deduplicate sessions.
 */
export const repairWeeklyQuotaProgress = (storage: WeeklyQuotaStorage, now = new Date()) => {
  const week = weeklyQuotaWeekKeyWIB(now);
  const progressKey = 'progress-minggu-' + week;
  const keyed = parse(storage.getItem(progressKey));
  const legacy = parse(storage.getItem('bbm_weekly_progress_v1'));
  const weekly = keyed?.week === week ? keyed : legacy?.week === week ? legacy : {
    week, mapel: {}, bonusMapel: {}, totalHadiah: 0, feedback: [], results: []
  };
  weekly.mapel = weekly.mapel && typeof weekly.mapel === 'object' ? weekly.mapel : {};
  weekly.results = Array.isArray(weekly.results) ? weekly.results : [];

  const metadataById = new Map<string, { id: string; subject: string; session: any; timestamp: string }>();
  const mode1Ids = new Set<string>();
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index) || '';
    if (!key.startsWith('bbm_confirmed_session_')) continue;
    const session = parse(storage.getItem(key));
    if (!session || session.status !== 'TERKONFIRMASI') continue;
    const id = String(session.sesi_id || session.id || key.slice('bbm_confirmed_session_'.length));
    if (Number(session.mode) === 1) { if (id) mode1Ids.add(id); continue; }
    if (Number(session.mode) !== 2) continue;
    const timestamp = String(session.waktu_konfirmasi || session.tanggal || session.createdAt || session.dibuat_pada || '');
    if (!id || !isInWeekWIB(timestamp, week)) continue;
    const subject = mapelKey(session.mapel_kode || session.mapel || session.mapelNama);
    if (!subject) continue;
    metadataById.set(id, { id, subject, session, timestamp });
  }

  const countedIdsRaw = parse(storage.getItem('bbm_sesi_terhitung_v1'));
  const countedIds = new Set(Array.isArray(countedIdsRaw) ? countedIdsRaw.map((id: unknown) => String(id)) : []);
  const idsByMapel: Record<string, Set<string>> = {};
  const add = (id: string, subject: string) => {
    if (!idsByMapel[subject]) idsByMapel[subject] = new Set<string>();
    idsByMapel[subject].add(id);
  };

  // Union committed confirmation IDs with the existing counted-ID list.
  // The counted-ID list is Mode 2-only (Mode 1 never calls potongKuota); its
  // subject/week metadata is recovered from the existing weekly.results rows.
  metadataById.forEach((entry, id) => add(id, entry.subject));
  countedIds.forEach(id => {
    if (metadataById.has(id) || mode1Ids.has(id)) return;
    const row = weekly.results.find((item: any) => String(item?.mapid || '') === id);
    if (!row || Number(row?.mode) === 1) return;
    const subject = mapelKey(row?.mapel);
    if (subject && isInWeekWIB(row?.tanggal || row?.timestamp, week)) add(id, subject);
  });

  // Preserve existing result rows and add a missing row for each confirmed Mode 2 ID.
  metadataById.forEach((entry, id) => {
    if (weekly.results.some((row: any) => String(row?.mapid || '') === id)) return;
    weekly.results.push(resultFromSession(entry.session, id, entry.subject, entry.timestamp));
  });

  const subjects = ['bing', 'bindo', 'ppkn', 'pjok', 'ipas', 'mtk', 'pabd', 'potek', 'sbdp', 'literasi'];
  subjects.forEach(subject => {
    const count = idsByMapel[subject]?.size || 0;
    const previous = weekly.mapel[subject];
    // Do not create empty subject records merely by opening the app.
    if (!previous && count === 0) return;
    const base = previous || { sesi: 0, kuota: 3, lulus: false, lastPair: [] };
    weekly.mapel[subject] = { ...base, sesi: count, kuota: 3 };
  });

  const serialized = JSON.stringify({ ...weekly, week });
  const changed = storage.getItem(progressKey) !== serialized || storage.getItem('bbm_weekly_progress_v1') !== serialized;
  if (changed) {
    storage.setItem(progressKey, serialized);
    storage.setItem('bbm_weekly_progress_v1', serialized);
  }
  return { week, changed, counts: Object.fromEntries(subjects.map(subject => [subject, idsByMapel[subject]?.size || 0])) };
};
