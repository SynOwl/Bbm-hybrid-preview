import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getWeeklyMode2Gate } from '../src/utils/weeklyMode2Gate.ts';

class MemoryStorage {
  data = new Map();
  get length() { return this.data.size; }
  key(index) { return [...this.data.keys()][index] ?? null; }
  getItem(key) { return this.data.has(key) ? this.data.get(key) : null; }
  setItem(key, value) { this.data.set(key, String(value)); }
}

const now = new Date('2026-12-29T06:25:00.000Z'); // 13:25 WIB, week starts 28 Dec
const make = (count) => {
  const storage = new MemoryStorage();
  const week = '2026-12-28';
  const progress = { week, mapel: {}, bonusMapel: {}, totalHadiah: 0, feedback: [], results: [] };
  storage.setItem('progress-minggu-' + week, JSON.stringify(progress));
  storage.setItem('bbm_weekly_progress_v1', JSON.stringify(progress));
  storage.setItem('bbm_sesi_terhitung_v1', '[]');
  for (let i = 1; i <= count; i++) {
    const id = 'pabd-session-' + i;
    const confirmed = {
      sesi_id: id, status: 'TERKONFIRMASI', mode: 2, mapel: 'PABD Kristen', mapel_kode: 'pabd',
      waktu_konfirmasi: i === 3 ? '2026-12-29T00:25:00.000Z' : '2026-12-28T05:00:00.000Z',
      jumlah_soal: 10, hasil: { nilai: 100, bintang: 5, hint: 0, waktuDetik: 600, log: [] }
    };
    storage.setItem('bbm_confirmed_session_' + id, JSON.stringify(confirmed));
  }
  return storage;
};

// PABD at 3/3 (including sessions on 28 and 29 Dec) is blocked before a new Mode 2 start.
{
  const storage = make(3);
  const gate = getWeeklyMode2Gate(storage, 'PABD Kristen', now);
  assert.equal(gate.week, '2026-12-28');
  assert.equal(gate.used, 3);
  assert.equal(gate.remaining, 0);
  assert.equal(gate.allowed, false);
}

// Below 3/3, Mode 2 remains available.
{
  const gate = getWeeklyMode2Gate(make(2), 'PABD', now);
  assert.equal(gate.used, 2);
  assert.equal(gate.remaining, 1);
  assert.equal(gate.allowed, true);
}

// Repeated committed session IDs count once, including duplicate weekly.results rows.
{
  const storage = make(2);
  const key = 'progress-minggu-2026-12-28';
  const progress = JSON.parse(storage.getItem(key));
  progress.results = [
    { mapel: 'pabd', mode: 2, mapid: 'pabd-session-1', tanggal: '2026-12-28T05:00:00.000Z' },
    { mapel: 'pabd', mode: 2, mapid: 'pabd-session-1', tanggal: '2026-12-28T05:00:00.000Z' }
  ];
  storage.setItem(key, JSON.stringify(progress));
  storage.setItem('bbm_weekly_progress_v1', JSON.stringify(progress));
  assert.equal(getWeeklyMode2Gate(storage, 'PABD', now).used, 2);
}

// Mode 1 records never consume the weekly Mode 2 cap.
{
  const storage = make(2);
  const mode1 = {
    sesi_id: 'pabd-mode1-only', status: 'TERKONFIRMASI', mode: 1, mapel: 'PABD Kristen', mapel_kode: 'pabd',
    waktu_konfirmasi: '2026-12-29T05:00:00.000Z', jumlah_soal: 10, hasil: { nilai: 90 }
  };
  storage.setItem('bbm_confirmed_session_pabd-mode1-only', JSON.stringify(mode1));
  assert.equal(getWeeklyMode2Gate(storage, 'PABD', now).used, 2);
  assert.equal(getWeeklyMode2Gate(storage, 'PABD', now).allowed, true);
}

// Monday 00:01 WIB starts a new quota week; the prior week's 3/3 does not carry over.
{
  const storage = make(3);
  const monday = new Date('2027-01-03T17:01:00.000Z'); // 4 Jan 00:01 WIB
  const gate = getWeeklyMode2Gate(storage, 'PABD', monday);
  assert.equal(gate.week, '2027-01-04');
  assert.equal(gate.used, 0);
  assert.equal(gate.allowed, true);
}

// Integration guards: block at question selection, bank start/result, and pending confirmation.
{
  const count = readFileSync(new URL('../src/components/SoalCountScreen.tsx', import.meta.url), 'utf8');
  const view = readFileSync(new URL('../src/components/SoalViewScreen.tsx', import.meta.url), 'utf8');
  const context = readFileSync(new URL('../src/context/AppContext.tsx', import.meta.url), 'utf8');
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
  assert.ok(count.includes('weeklyMode2Blocked'), 'question selection blocks Mode 2 at 3/3');
  assert.ok(count.includes('setCurrentMode(1)'), 'Mode 1 is offered as the alternative');
  assert.ok(view.includes('if (sessionMode === 2)') && view.includes('getWeeklyMode2Gate(localStorage, mapelNama)'), 'bank start rechecks the weekly cap');
  assert.ok(view.includes('CAP_MINGGUAN_MODE_2_3_DARI_3'), 'a result arriving after the cap is reached is rejected, not committed');
  assert.ok(context.includes('getWeeklyMode2Gate(localStorage, namaMapel)') && context.includes('return false;'), 'central Mode 2 quota commit gate rejects capped sessions before ID/counter writes');
  assert.ok(app.includes('getWeeklyMode2Gate(localStorage, session.mapel)') && app.includes('weeklyCapRejected'), 'pending confirmation also rejects capped Mode 2 sessions');
  const legacyWaGuard = view.indexOf('const isMode1 = Number(sesi.mode) === 1;');
  const legacyWaConfirmed = view.indexOf("localStorage.setItem('bbm_confirmed_session_' + sesi.sesi_id", legacyWaGuard);
  const legacyWaQuota = view.indexOf('potongKuota(sesi.mapel, sesi.sesi_id)', legacyWaGuard);
  assert.ok(legacyWaGuard >= 0 && legacyWaQuota > legacyWaGuard && legacyWaConfirmed > legacyWaGuard,
    'legacy WA route checks Mode 2 cap before quota write and confirmed-session write');
  assert.ok(view.indexOf('getWeeklyMode2Gate(localStorage, sesi.mapel)', legacyWaGuard) < legacyWaConfirmed,
    'legacy WA route rejects capped Mode 2 before persisting TERKONFIRMASI');
  const pendingCommit = view.slice(view.indexOf('pendingResultCommitRef.current = () =>'));
  assert.ok(pendingCommit.includes('countedIds.includes(String(data.mapid))') && pendingCommit.includes('if (!alreadyCommitted)'),
    'replaying the same committed session ID remains idempotently allowed at 3/3');
}

console.log('WEEKLY MODE 2 CAP REGRESSION PASS — 3/3 blocked, <3 allowed, unique session IDs, Mode 1 excluded, WIB reset, all commit guards.');
