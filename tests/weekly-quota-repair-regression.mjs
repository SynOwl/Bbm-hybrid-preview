import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { repairWeeklyQuotaProgress } from '../src/utils/weeklyQuotaRepair.ts';

class MemoryStorage {
  data = new Map();
  get length() { return this.data.size; }
  key(index) { return [...this.data.keys()][index] ?? null; }
  getItem(key) { return this.data.has(key) ? this.data.get(key) : null; }
  setItem(key, value) { this.data.set(key, String(value)); }
}

const now = new Date('2026-12-27T07:22:00.000Z');
const week = '2026-12-21';
const key = 'progress-minggu-' + week;
const session = (id, mapel, date = '2026-12-23T09:00:00.000Z', mode = 2) => ({
  sesi_id: id, status: 'TERKONFIRMASI', mode, mapel, mapel_kode: mapel.toLowerCase(),
  waktu_konfirmasi: date, jumlah_soal: 10,
  hasil: { nilai: 90, bintang: 5, hint: 0, waktuDetik: 600, log: [] }
});
const make = () => {
  const storage = new MemoryStorage();
  const weekly = { week, mapel: {}, bonusMapel: {}, totalHadiah: 0, feedback: [], results: [] };
  storage.setItem(key, JSON.stringify(weekly));
  storage.setItem('bbm_weekly_progress_v1', JSON.stringify(weekly));
  storage.setItem('bbm_sesi_terhitung_v1', '[]');
  return storage;
};
const readWeekly = storage => JSON.parse(storage.getItem(key));

// Mode 2 commit: first unique session advances 0/3 -> 1/3; duplicate ID never advances twice.
{
  const storage = make();
  const initial = readWeekly(storage);
  initial.bonusMapel.pabd = 30;
  initial.totalHadiah = 45;
  storage.setItem(key, JSON.stringify(initial));
  storage.setItem('bbm_weekly_progress_v1', JSON.stringify(initial));
  const committed = session('pabd-20261223-a', 'PABD');
  storage.setItem('bbm_confirmed_session_' + committed.sesi_id, JSON.stringify(committed));
  storage.setItem('bbm_sesi_terhitung_v1', JSON.stringify([committed.sesi_id]));
  const first = repairWeeklyQuotaProgress(storage, now);
  assert.equal(first.counts.pabd, 1);
  assert.equal(readWeekly(storage).mapel.pabd.sesi, 1);
  assert.equal(readWeekly(storage).mapel.pabd.kuota, 3);
  assert.equal(readWeekly(storage).bonusMapel.pabd, 30);
  assert.equal(readWeekly(storage).totalHadiah, 45);
  assert.equal(readWeekly(storage).results.filter(row => row.mapid === committed.sesi_id).length, 1);

  storage.setItem('bbm_sesi_terhitung_v1', JSON.stringify([committed.sesi_id, committed.sesi_id]));
  repairWeeklyQuotaProgress(storage, now);
  const repeated = repairWeeklyQuotaProgress(storage, now);
  assert.equal(repeated.counts.pabd, 1);
  assert.equal(readWeekly(storage).mapel.pabd.sesi, 1);
  assert.equal(readWeekly(storage).results.filter(row => row.mapid === committed.sesi_id).length, 1);
}

// Union: confirmed records, counted IDs + weekly.results metadata, and weekly.results alone.
{
  const storage = make();
  const confirmed = session('confirmed-only', 'B. Inggris', '2026-12-22T08:00:00.000Z');
  storage.setItem('bbm_confirmed_session_' + confirmed.sesi_id, JSON.stringify(confirmed));
  storage.setItem('bbm_sesi_terhitung_v1', JSON.stringify(['confirmed-only', 'counted-and-result']));
  const weekly = readWeekly(storage);
  weekly.results.push(
    { mapel: 'bing', mode: 2, mapid: 'counted-and-result', tanggal: '2026-12-25T08:00:00.000Z' },
    { mapel: 'B. Inggris', mode: 2, mapid: 'result-only', tanggal: '2026-12-26T08:00:00.000Z' }
  );
  storage.setItem(key, JSON.stringify(weekly));
  storage.setItem('bbm_weekly_progress_v1', JSON.stringify(weekly));
  const result = repairWeeklyQuotaProgress(storage, now);
  assert.equal(result.counts.bing, 3);
  assert.equal(readWeekly(storage).mapel.bing.sesi, 3);
}

// Historical backfill fixture: PABD 23/27 Dec and B. Inggris 22/25/26 Dec.
// IDs are deliberately unique and duplicated across source sets to prove set semantics.
{
  const storage = make();
  const historical = [
    session('pabd-23', 'PABD', '2026-12-23T09:00:00.000Z'),
    session('pabd-27', 'PABD', '2026-12-27T09:00:00.000Z'),
    session('bing-22', 'B. Inggris', '2026-12-22T09:00:00.000Z'),
    session('bing-25', 'B. Inggris', '2026-12-25T09:00:00.000Z'),
    session('bing-26', 'B. Inggris', '2026-12-26T09:00:00.000Z')
  ];
  historical.forEach(item => storage.setItem('bbm_confirmed_session_' + item.sesi_id, JSON.stringify(item)));
  storage.setItem('bbm_sesi_terhitung_v1', JSON.stringify(historical.map(item => item.sesi_id)));
  const weekly = readWeekly(storage);
  weekly.results = historical.map(item => ({
    mapel: item.mapel_kode, mode: 2, mapid: item.sesi_id, tanggal: item.waktu_konfirmasi
  }));
  storage.setItem(key, JSON.stringify(weekly));
  storage.setItem('bbm_weekly_progress_v1', JSON.stringify(weekly));
  const result = repairWeeklyQuotaProgress(storage, now);
  assert.equal(result.counts.pabd, 2);
  assert.equal(result.counts.bing, 3);
  assert.equal(readWeekly(storage).mapel.pabd.sesi, 2);
  assert.equal(readWeekly(storage).mapel.bing.sesi, 3);
}

// All ten supported subject codes/names normalize to the matching weekly.mapel key.
{
  const storage = make();
  const subjects = [
    ['bing', 'B. Inggris'], ['bindo', 'B. Indonesia'], ['ppkn', 'PPKn'], ['pjok', 'PJOK'],
    ['ipas', 'IPAS'], ['mtk', 'Matematika'], ['pabd', 'PABD Kristen'], ['potek', 'POTEK'],
    ['sbdp', 'SBdP'], ['literasi', 'Pem. Literasi']
  ];
  subjects.forEach(([id, name]) => {
    const item = session('all-' + id, name, '2026-12-24T09:00:00.000Z');
    item.mapel_kode = id;
    storage.setItem('bbm_confirmed_session_' + item.sesi_id, JSON.stringify(item));
  });
  const result = repairWeeklyQuotaProgress(storage, now);
  subjects.forEach(([id]) => {
    assert.equal(result.counts[id], 1, id + ': committed session is counted for its subject');
    assert.equal(readWeekly(storage).mapel[id].sesi, 1, id + ': displayed weekly counter matches unique committed ID');
  });
}

// Mode 1 is excluded even if an old counter was contaminated and its ID appears in counted storage.
{
  const storage = make();
  const mode1 = session('mode1-only', 'PABD', '2026-12-23T09:00:00.000Z', 1);
  storage.setItem('bbm_confirmed_session_' + mode1.sesi_id, JSON.stringify(mode1));
  storage.setItem('bbm_sesi_terhitung_v1', JSON.stringify([mode1.sesi_id]));
  const weekly = readWeekly(storage);
  weekly.mapel.pabd = { sesi: 1, kuota: 3, lulus: false, lastPair: [] };
  weekly.results.push({ mapel: 'pabd', mode: 1, mapid: mode1.sesi_id, tanggal: mode1.waktu_konfirmasi });
  storage.setItem(key, JSON.stringify(weekly));
  storage.setItem('bbm_weekly_progress_v1', JSON.stringify(weekly));
  const result = repairWeeklyQuotaProgress(storage, now);
  assert.equal(result.counts.pabd, 0);
  assert.equal(readWeekly(storage).mapel.pabd.sesi, 0);
  assert.equal(readWeekly(storage).results.filter(row => row.mapid === mode1.sesi_id).length, 1);
}

// WIB week boundary: Sunday 23:59 WIB is this week; Monday 00:01 WIB is next week.
{
  const storage = make();
  const sunday = session('sunday-last-minute', 'PJOK', '2026-12-27T16:59:00.000Z');
  const monday = session('monday-new-week', 'PJOK', '2026-12-27T17:01:00.000Z');
  storage.setItem('bbm_confirmed_session_' + sunday.sesi_id, JSON.stringify(sunday));
  storage.setItem('bbm_confirmed_session_' + monday.sesi_id, JSON.stringify(monday));
  const result = repairWeeklyQuotaProgress(storage, now);
  assert.equal(result.counts.pjok, 1);
}

// App integration: repair before child render and after every confirmed Mode 2 commit path.
{
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
  const context = readFileSync(new URL('../src/context/AppContext.tsx', import.meta.url), 'utf8');
  const wrapper = readFileSync(new URL('../src/components/SoalViewScreen.tsx', import.meta.url), 'utf8');
  assert.ok(context.indexOf('repairWeeklyQuotaProgress(localStorage)') < context.indexOf("const [screen, setScreen]"), 'repair runs synchronously before child screens are rendered');
  assert.ok(app.includes('potongKuota(session.mapel, id, true)'), 'pending Mode 2 confirmation keeps its idempotent commit gate');
  assert.ok(app.includes('repairWeeklyQuotaProgress(localStorage)'), 'pending commit repairs weekly quota after confirmed record is written');
  assert.ok(!/prior\.mapel\[code\]\s*=\s*\{[^}]*sesi:\s*Number\(prev\.sesi/.test(app), 'Mode 1 pending confirmation does not increment weekly subject quota');
  assert.ok(wrapper.includes('potongKuota(mapelNama, data.mapid, true)'), 'Mode 2 result keeps the existing idempotent session commit gate');
  assert.ok(wrapper.includes('repairWeeklyQuotaProgress(localStorage)'), 'WA and bbm-result commit paths trigger repair after confirmation');
}
console.log('weekly quota repair regression: PASS (commit gate, idempotence, union, backfill, Mode 1 exclusion, WIB boundary, app integration)');
