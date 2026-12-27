export type WeeklyQuotaStorage = {
  length: number;
  key(index: number): string | null;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

const SUBJECT_ALIASES: Record<string, string> = {
  bing: 'bing', 'b. inggris': 'bing', 'b inggris': 'bing', 'bahasa inggris': 'bing',
  bindo: 'bindo', 'b. indonesia': 'bindo', 'b indonesia': 'bindo', 'bahasa indonesia': 'bindo',
  ppkn: 'ppkn', pkn: 'ppkn', pjok: 'pjok', ipas: 'ipas',
  mtk: 'mtk', matematika: 'mtk', pabd: 'pabd', 'pabd kristen': 'pabd',
  potek: 'potek', sbdp: 'sbdp', literasi: 'literasi',
  'pem. literasi': 'literasi', 'pem literasi': 'literasi'
};

const SUBJECTS = ['bing', 'bindo', 'ppkn', 'pjok', 'ipas', 'mtk', 'pabd', 'potek', 'sbdp', 'literasi'];

export const weeklyQuotaWeekKeyWIB = (date: Date = new Date()): string => {
  const wib = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  wib.setUTCDate(wib.getUTCDate() - ((wib.getUTCDay() + 6) % 7));
  return wib.getUTCFullYear() + '-' + String(wib.getUTCMonth() + 1).padStart(2, '0') + '-' + String(wib.getUTCDate()).padStart(2, '0');
};

const parse = (raw: string | null): any => {
  try { return raw ? JSON.parse(raw) : null; } catch { return null; }
};

const subjectKey = (value: unknown): string => {
  const normalized = String(value || '').toLowerCase().replace(/\s+/g, ' ').trim();
  return SUBJECT_ALIASES[normalized] || '';
};

const belongsToWeek = (value: unknown, week: string): boolean => {
  if (value === null || value === undefined || value === '') return false;
  const date = new Date(String(value));
  return Number.isFinite(date.getTime()) && weeklyQuotaWeekKeyWIB(date) === week;
};

const sessionResultRow = (session: any, id: string, subject: string, timestamp: string) => {
  const result = session?.hasil && typeof session.hasil === 'object' ? session.hasil : {};
  return {
    mapel: subject,
    mode: 2,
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
 * Recompute weekly.mapel[*].sesi from the union of committed Mode 2 session IDs.
 * No counters are incremented here: repeated commits and repeated repairs converge
 * to the same per-subject set size. Mode 1 rows/confirmations are always excluded.
 */
export const repairWeeklyQuotaProgress = (
  storage: WeeklyQuotaStorage,
  now: Date = new Date()
) => {
  const week = weeklyQuotaWeekKeyWIB(now);
  const progressKey = 'progress-minggu-' + week;
  const keyed = parse(storage.getItem(progressKey));
  const legacy = parse(storage.getItem('bbm_weekly_progress_v1'));
  const weekly = keyed?.week === week
    ? keyed
    : legacy?.week === week
      ? legacy
      : { week, mapel: {}, bonusMapel: {}, totalHadiah: 0, feedback: [], results: [] };

  weekly.mapel = weekly.mapel && typeof weekly.mapel === 'object' && !Array.isArray(weekly.mapel)
    ? weekly.mapel : {};
  weekly.results = Array.isArray(weekly.results) ? weekly.results : [];

  const countedRaw = parse(storage.getItem('bbm_sesi_terhitung_v1'));
  const countedIds = new Set<string>(Array.isArray(countedRaw) ? countedRaw.map((id: unknown) => String(id)) : []);
  const mode1Ids = new Set<string>();
  const confirmedById = new Map<string, { id: string; subject: string; session: any; timestamp: string }>();

  // Explicit Mode 1 progress markers protect legacy rows whose mode field is absent.
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index) || '';
    if (key.startsWith('bbm_mode1_progress_recorded_')) mode1Ids.add(key.slice('bbm_mode1_progress_recorded_'.length));
  }

  // Source 1: confirmed session records, filtered by Mode 2 and the current WIB week.
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index) || '';
    if (!key.startsWith('bbm_confirmed_session_')) continue;
    const session = parse(storage.getItem(key));
    if (!session || session.status !== 'TERKONFIRMASI') continue;
    const id = String(session.sesi_id || session.id || key.slice('bbm_confirmed_session_'.length));
    if (!id) continue;
    if (Number(session.mode) === 1) { mode1Ids.add(id); continue; }
    if (Number(session.mode) !== 2 && !(session.mode == null && countedIds.has(id))) continue;
    const timestamp = String(session.waktu_konfirmasi || session.tanggal || session.createdAt || session.dibuat_pada || '');
    const subject = subjectKey(session.mapel_kode || session.mapel || session.mapelNama);
    if (!subject || !belongsToWeek(timestamp, week)) continue;
    confirmedById.set(id, { id, subject, session, timestamp });
  }

  const idsBySubject: Record<string, Set<string>> = {};
  const add = (id: string, subject: string) => {
    if (!id || !subject || !SUBJECTS.includes(subject)) return;
    if (!idsBySubject[subject]) idsBySubject[subject] = new Set<string>();
    idsBySubject[subject].add(id);
  };

  // Confirmed records are authoritative metadata for their unique session IDs.
  confirmedById.forEach((entry, id) => add(id, entry.subject));

  // Source 2 + 3: counted IDs are resolved through existing weekly.results metadata.
  // weekly.results is also included independently, so a missing counted-ID entry
  // cannot hide a committed session already represented in the weekly archive.
  const resultById = new Map<string, any>();
  weekly.results.forEach((row: any) => {
    const id = String(row?.mapid || '');
    if (!id || Number(row?.mode) === 1 || mode1Ids.has(id)) return;
    const subject = subjectKey(row?.mapel);
    const timestamp = row?.tanggal || row?.timestamp || confirmedById.get(id)?.timestamp;
    if (!subject || !belongsToWeek(timestamp, week)) return;
    resultById.set(id, row);
    add(id, subject);
  });

  countedIds.forEach(id => {
    if (mode1Ids.has(id) || confirmedById.has(id)) return;
    const row = resultById.get(id);
    if (row) add(id, subjectKey(row.mapel));
  });

  // Keep the existing weekly.results archive complete for confirmed Mode 2 sessions.
  confirmedById.forEach((entry, id) => {
    if (weekly.results.some((row: any) => String(row?.mapid || '') === id)) return;
    weekly.results.push(sessionResultRow(entry.session, id, entry.subject, entry.timestamp));
  });

  SUBJECTS.forEach(subject => {
    const count = idsBySubject[subject]?.size || 0;
    const previous = weekly.mapel[subject];
    if (!previous && count === 0) return;
    weekly.mapel[subject] = { ...(previous || { lulus: false, lastPair: [] }), sesi: count, kuota: 3 };
  });

  const serialized = JSON.stringify({ ...weekly, week });
  const changed = storage.getItem(progressKey) !== serialized ||
    storage.getItem('bbm_weekly_progress_v1') !== serialized;
  if (changed) {
    storage.setItem(progressKey, serialized);
    storage.setItem('bbm_weekly_progress_v1', serialized);
  }

  return {
    week,
    changed,
    counts: Object.fromEntries(SUBJECTS.map(subject => [subject, idsBySubject[subject]?.size || 0]))
  };
};
