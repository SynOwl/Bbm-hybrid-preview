import assert from 'node:assert/strict';
import {
  DAILY_LEDGER_BACKUP_KEY,
  DAILY_LEDGER_MIGRATION_KEY,
  DAILY_REWARD_KEY,
  ensureDailyLedgerUnified,
  getDailyQuotaState
} from '../src/utils/dailyLedger.ts';
import { expireStaleActiveSession, ACTIVE_SESSION_KEY, EXPIRED_SESSION_ARCHIVE_KEY } from '../src/utils/activeSession.ts';
import { appendBbmResultDiagnostic, buildBbmResultDiagnostic } from '../src/utils/bbmResultDiagnostics.ts';
import { getWeeklyQuotaUsage } from '../src/utils/weeklyQuota.ts';

class MemoryStorage {
  data = new Map();
  constructor(seed = {}) { Object.entries(seed).forEach(([k,v]) => this.data.set(k, String(v))); }
  getItem(key) { return this.data.has(key) ? this.data.get(key) : null; }
  setItem(key, value) { this.data.set(key, String(value)); }
  removeItem(key) { this.data.delete(key); }
}

const migrationDay = new Date('2026-12-16T06:00:00.000Z'); // 13:00 WIB
const firstRaw = JSON.stringify({
  date: '2026-12-16', total: 360,
  days: { '2026-12-14': 420, '2026-12-15': 360, '2026-12-16': 240 }
});
const firstStore = new MemoryStorage({ [DAILY_REWARD_KEY]: firstRaw });
assert.equal(ensureDailyLedgerUnified(firstStore, migrationDay), true);
let firstLedger = JSON.parse(firstStore.getItem(DAILY_REWARD_KEY));
assert.equal(firstLedger.days['2026-12-16'], 240);
assert.equal(firstLedger.total, 240);
assert.equal(firstStore.getItem(DAILY_LEDGER_BACKUP_KEY), firstRaw);
const firstAfter = firstStore.getItem(DAILY_REWARD_KEY);
assert.equal(ensureDailyLedgerUnified(firstStore, migrationDay), true);
assert.equal(firstStore.getItem(DAILY_REWARD_KEY), firstAfter);
assert.ok(firstStore.getItem(DAILY_LEDGER_MIGRATION_KEY));
console.log('UJI 1 HIJAU — days[today]=240 menang; total 360 tidak digandakan; backup + guard idempoten.');

const secondStore = new MemoryStorage({
  [DAILY_REWARD_KEY]: JSON.stringify({
    date: '2026-12-15', total: 360,
    days: { '2026-12-14': 420, '2026-12-15': 360 }
  })
});
assert.equal(ensureDailyLedgerUnified(secondStore, migrationDay), true);
const secondLedger = JSON.parse(secondStore.getItem(DAILY_REWARD_KEY));
assert.equal(secondLedger.days['2026-12-16'], 360);
assert.equal(secondLedger.total, 360);
assert.ok(secondStore.getItem(DAILY_LEDGER_BACKUP_KEY));
console.log('UJI 2 HIJAU — legacy total 360 dari tanggal kemarin disalin sekali ke days[today].');

const tomorrow = new Date('2026-12-17T00:05:00.000Z'); // 07:05 WIB
const tomorrowQuota = getDailyQuotaState(secondStore, tomorrow);
assert.equal(tomorrowQuota.used, 0);
assert.equal(tomorrowQuota.remaining, 420);
console.log('UJI 3 HIJAU — setelah guard migrasi aktif, hari baru kembali ke 420 menit.');

const staleSession = {
  sesi_id: 'pjok-n10-m2-20261214-2027',
  status: 'BERJALAN',
  dibuat_pada: '2026-12-14T06:27:00.000Z',
  mode: 2,
  mapel: 'PJOK'
};
const sessionStore = new MemoryStorage({ [ACTIVE_SESSION_KEY]: JSON.stringify(staleSession) });
assert.equal(expireStaleActiveSession(new Date('2026-12-16T07:00:00.000Z'), sessionStore), true);
assert.equal(sessionStore.getItem(ACTIVE_SESSION_KEY), null);
const archive = JSON.parse(sessionStore.getItem(EXPIRED_SESSION_ARCHIVE_KEY));
assert.equal(archive.length, 1);
assert.equal(archive[0].session.status, 'KEDALUWARSA');
const freshStore = new MemoryStorage({ [ACTIVE_SESSION_KEY]: JSON.stringify({
  ...staleSession, dibuat_pada: '2026-12-15T08:00:00.000Z'
}) });
assert.equal(expireStaleActiveSession(new Date('2026-12-16T07:00:00.000Z'), freshStore), false);
console.log('UJI 4 HIJAU — sesi >24 jam diarsipkan dan active key dibersihkan; sesi yang belum 24 jam tetap aktif.');

const resultData = {
  mapel: 'pjok', mapid: 'pjok-n10-m2-20261216-1443',
  n: 10, ketuntasan: 100, week: '2026-12-14'
};
const diagnostic = buildBbmResultDiagnostic(
  resultData, 'pjok', true, 'PJOK', '2026-12-14',
  { sesi_id: 'pjok-n10-m2-20261214-2027', status: 'BERJALAN', mapel: 'PJOK', mode: 2 },
  new Date('2026-12-16T07:00:00.000Z')
);
assert.equal(diagnostic.gates.idPattern.pass, true);
assert.equal(diagnostic.gates.countMatches.pass, true);
assert.equal(diagnostic.gates.completion.pass, true);
assert.equal(diagnostic.gates.week.pass, true);
assert.equal(diagnostic.gates.activeSession.pass, false);
assert.equal(diagnostic.firstRejectionReason, 'ACTIVE_SESSION_TIDAK_COCOK');
const diagnosticStore = new MemoryStorage({ [ACTIVE_SESSION_KEY]: JSON.stringify(staleSession) });
appendBbmResultDiagnostic(diagnostic, diagnosticStore);
assert.equal(JSON.parse(diagnosticStore.getItem('bbm_result_diagnostics_v1')).length, 1);
assert.equal(diagnosticStore.getItem(ACTIVE_SESSION_KEY), JSON.stringify(staleSession));
console.log('UJI 5 HIJAU — result ditolak tercatat dengan alasan active-session; key operasional tidak berubah.');

const history = { bing: 2, bindo: 3, potek: 1, pjok: 2 };
assert.deepEqual(getWeeklyQuotaUsage(history, 'bing'), { used: 2, limit: 3, remaining: 1 });
assert.deepEqual(getWeeklyQuotaUsage(history, 'bindo'), { used: 3, limit: 3, remaining: 0 });
assert.deepEqual(getWeeklyQuotaUsage(history, 'potek'), { used: 1, limit: 3, remaining: 2 });
assert.deepEqual(getWeeklyQuotaUsage(history, 'pjok'), { used: 2, limit: 3, remaining: 1 });
assert.deepEqual(getWeeklyQuotaUsage(history, 'ipas'), { used: 0, limit: 3, remaining: 3 });
console.log('UJI 6 HIJAU — pemakaian mingguan mengikuti riwayat, bukan inisialisasi kapasitas kuota.');
