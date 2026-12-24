import assert from 'node:assert/strict';
import { repairWeeklyQuotaProgress } from '../src/utils/weeklyQuotaRepair.ts';

class MemoryStorage {
  data = new Map();
  get length() { return this.data.size; }
  key(index) { return [...this.data.keys()][index] ?? null; }
  getItem(key) { return this.data.has(key) ? this.data.get(key) : null; }
  setItem(key, value) { this.data.set(key, String(value)); }
}
const now = new Date('2026-12-23T10:00:00.000Z');
const week = '2026-12-21';
const key = 'progress-minggu-' + week;
const session = (id, mapel, mode = 2) => ({
  sesi_id: id, status: 'TERKONFIRMASI', mode, mapel, mapel_kode: mapel.toLowerCase(),
  waktu_konfirmasi: '2026-12-23T09:00:00.000Z',
  jumlah_soal: 10, hasil: { nilai: 90, bintang: 5, hint: 0, waktuDetik: 600, log: [] }
});
const make = () => {
  const s = new MemoryStorage();
  s.setItem(key, JSON.stringify({ week, mapel: { pabd: { sesi: 0, kuota: 3 } }, bonusMapel: {}, totalHadiah: 0, feedback: [], results: [] }));
  s.setItem('bbm_weekly_progress_v1', s.getItem(key));
  return s;
};

// (a) Two committed PABD IDs repair 0 -> 2, never 4.
{
  const s = make();
  s.setItem('bbm_confirmed_session_pabd-1', JSON.stringify(session('pabd-1', 'PABD')));
  s.setItem('bbm_confirmed_session_pabd-2', JSON.stringify(session('pabd-2', 'PABD')));
  s.setItem('bbm_sesi_terhitung_v1', JSON.stringify(['pabd-1', 'pabd-2']));
  const first = repairWeeklyQuotaProgress(s, now);
  assert.equal(first.counts.pabd, 2);
  assert.equal(JSON.parse(s.getItem(key)).mapel.pabd.sesi, 2);
  assert.equal(JSON.parse(s.getItem(key)).results.length, 2);
  const second = repairWeeklyQuotaProgress(s, now);
  assert.equal(second.counts.pabd, 2);
  assert.equal(JSON.parse(s.getItem(key)).mapel.pabd.sesi, 2);
  assert.equal(JSON.parse(s.getItem(key)).results.length, 2);
}

// (b) Already-correct totals and result rows remain unchanged.
{
  const s = make();
  const progress = JSON.parse(s.getItem(key));
  progress.mapel.pabd = { sesi: 1, kuota: 3, lulus: false, lastPair: [] };
  progress.results.push({ mapel: 'pabd', mapid: 'pabd-1', tanggal: '2026-12-23T09:00:00.000Z' });
  s.setItem(key, JSON.stringify(progress));
  s.setItem('bbm_weekly_progress_v1', JSON.stringify(progress));
  s.setItem('bbm_confirmed_session_pabd-1', JSON.stringify(session('pabd-1', 'PABD')));
  s.setItem('bbm_sesi_terhitung_v1', JSON.stringify(['pabd-1']));
  const before = s.getItem(key);
  const second = repairWeeklyQuotaProgress(s, now);
  assert.equal(second.changed, false);
  assert.equal(s.getItem(key), before);
  assert.equal(JSON.parse(s.getItem(key)).mapel.pabd.sesi, 1);
  assert.equal(second.counts.pabd, 1);
  assert.equal(JSON.parse(s.getItem(key)).results.length, 1);
}

// (c) Re-running after duplicate commit ID cannot increase the set.
{
  const s = make();
  s.setItem('bbm_confirmed_session_pabd-1', JSON.stringify(session('pabd-1', 'PABD')));
  s.setItem('bbm_sesi_terhitung_v1', JSON.stringify(['pabd-1', 'pabd-1']));
  repairWeeklyQuotaProgress(s, now);
  repairWeeklyQuotaProgress(s, now);
  assert.equal(JSON.parse(s.getItem(key)).mapel.pabd.sesi, 1);
}

// Counted-ID entries without a confirmed-session key can be recovered from the existing weekly results.
{
  const s = make();
  const progress = JSON.parse(s.getItem(key));
  progress.results.push({ mapel: 'pabd', mapid: 'counted-only', tanggal: '2026-12-23T09:00:00.000Z' });
  s.setItem(key, JSON.stringify(progress));
  s.setItem('bbm_weekly_progress_v1', JSON.stringify(progress));
  s.setItem('bbm_sesi_terhitung_v1', JSON.stringify(['counted-only']));
  const result = repairWeeklyQuotaProgress(s, now);
  assert.equal(result.counts.pabd, 1);
  assert.equal(JSON.parse(s.getItem(key)).mapel.pabd.sesi, 1);
}

// (d) Mode 1 confirmation is ignored.
{
  const s = make();
  const progress = JSON.parse(s.getItem(key));
  progress.mapel.pabd = { sesi: 1, kuota: 3, lulus: false, lastPair: [] };
  progress.results.push({ mapel: 'pabd', mapid: 'mode1', mode: 1, tanggal: '2026-12-23T09:00:00.000Z' });
  s.setItem(key, JSON.stringify(progress));
  s.setItem('bbm_weekly_progress_v1', JSON.stringify(progress));
  s.setItem('bbm_confirmed_session_mode1', JSON.stringify(session('mode1', 'PABD', 1)));
  s.setItem('bbm_sesi_terhitung_v1', JSON.stringify([]));
  const result = repairWeeklyQuotaProgress(s, now);
  assert.equal(result.counts.pabd || 0, 0);
  assert.equal(JSON.parse(s.getItem(key)).mapel.pabd.sesi, 0);
  assert.equal(JSON.parse(s.getItem(key)).results.length, 1);
}
console.log('weekly quota repair regression: PASS (a-d)');
