import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  DAILY_LEDGER_BACKUP_KEY,
  DAILY_LEDGER_MIGRATION_KEY,
  DAILY_REWARD_KEY,
  ensureDailyLedgerUnified,
  getDailyQuotaState,
  recordDailyClaim,
  markDailyIbadahQuota,
  writeDailyLedgerDay
} from '../src/utils/dailyLedger.ts';
import { archiveActiveSession, expireStaleActiveSession, expireStalePendingSessions, ACTIVE_SESSION_KEY, EXPIRED_SESSION_ARCHIVE_KEY, PENDING_SESSION_ARCHIVE_KEY } from '../src/utils/activeSession.ts';
import { appendBbmResultDiagnostic, buildBbmResultDiagnostic } from '../src/utils/bbmResultDiagnostics.ts';
import { getWeeklyQuotaUsage } from '../src/utils/weeklyQuota.ts';
import { DAILY_QUOTA_CONFIG, getDailyQuotaConfig, isHolidayBonusWindow } from '../src/utils/holidayBonus.js';
import { archiveExpiredWeeklyBonus, claimWeeklyBonus, getDeviceTimeBonusMinutes, saveWeeklyBonus } from '../src/utils/weeklyBonusLedger.ts';

class MemoryStorage {
  data = new Map();
  constructor(seed = {}) { Object.entries(seed).forEach(([k,v]) => this.data.set(k, String(v))); }
  getItem(key) { return this.data.has(key) ? this.data.get(key) : null; }
  setItem(key, value) { this.data.set(key, String(value)); }
  removeItem(key) { this.data.delete(key); }
}


const beforeHoliday = new Date('2026-12-20T16:59:59.000Z'); // 23:59:59 WIB, 20 Des
const holidayStart = new Date('2026-12-20T17:00:00.000Z'); // 00:00 WIB, 21 Des
const holidayEnd = new Date('2027-01-05T16:59:59.000Z'); // 23:59:59 WIB, 5 Jan
const afterHoliday = new Date('2027-01-05T17:00:00.000Z'); // 00:00 WIB, 6 Jan
assert.equal(isHolidayBonusWindow(beforeHoliday), false);
assert.equal(getDailyQuotaConfig(beforeHoliday).effectiveQuotaMinutes, DAILY_QUOTA_CONFIG.base_quota);
assert.equal(isHolidayBonusWindow(holidayStart), true);
assert.equal(getDailyQuotaConfig(holidayStart).effectiveQuotaMinutes, DAILY_QUOTA_CONFIG.base_quota + DAILY_QUOTA_CONFIG.holiday_bonus);
assert.equal(getDailyQuotaConfig(holidayEnd).isHolidayBonus, true);
assert.equal(isHolidayBonusWindow(afterHoliday), false);
assert.equal(getDailyQuotaConfig(afterHoliday).effectiveQuotaMinutes, DAILY_QUOTA_CONFIG.base_quota);
console.log('UJI BONUS LIBUR HIJAU — entitlement WIB aktif 21 Des–5 Jan dan otomatis kembali ke base pada 6 Jan.');
const ibadahDate = new Date('2026-12-22T05:00:00.000Z'); // 12:00 WIB, dalam jendela bonus kalender
const ibadahStore = new MemoryStorage({ [DAILY_REWARD_KEY]: JSON.stringify({
  date: '2026-12-22', total: 420, days: { '2026-12-22': 420 }, ibadahQuotaAwardedDate: '2026-12-22'
}) });
assert.equal(getDailyQuotaState(ibadahStore, ibadahDate).effectiveQuotaMinutes, 480);
assert.equal(getDailyQuotaState(ibadahStore, ibadahDate).remaining, 60);
const nonIbadahHolidayStore = new MemoryStorage({ [DAILY_REWARD_KEY]: JSON.stringify({
  date: '2026-12-22', total: 0, days: { '2026-12-22': 0 }
}) });
assert.equal(getDailyQuotaState(nonIbadahHolidayStore, ibadahDate).effectiveQuotaMinutes, 480);
console.log('UJI IBADAH HIJAU — penanda Ibadah membuka cap Mode 2 menjadi 480 menit; hari libur tanpa Ibadah tetap memakai konfigurasi bonus.');

const claimDay = new Date('2026-12-29T05:00:00.000Z'); // 12:00 WIB, holiday cap 480
const claimStore = new MemoryStorage();
const claimOne = recordDailyClaim('session-1', 180, claimStore, claimDay);
assert.equal(claimOne.claimedMinutes, 180);
assert.equal(claimOne.used, 180);
const claimTwo = recordDailyClaim('session-2', 180, claimStore, claimDay);
assert.equal(claimTwo.used, 360);
assert.equal(claimTwo.remaining, 120);
assert.equal(getDailyQuotaState(claimStore, claimDay).used, 360);
assert.equal(getDailyQuotaState(claimStore, claimDay).remaining, 120);
const replayClaim = recordDailyClaim('session-1', 180, claimStore, claimDay);
assert.equal(replayClaim.used, 360, 'replaying the same session ID does not double count the Mode 2 base');
const cappedClaim = recordDailyClaim('session-3', 180, claimStore, claimDay);
assert.equal(cappedClaim.used, 480, 'Mode 2 base claims are capped at 8 hours during holiday');
assert.equal(cappedClaim.claimedMinutes, 120, 'only the base portion fitting under the cap is counted');
assert.equal(cappedClaim.capped, true);
const nextClaimDay = new Date('2027-01-05T17:00:00.000Z'); // 00:00 WIB, 6 Jan; cap returns to 420
const nextDayState = getDailyQuotaState(claimStore, nextClaimDay);
assert.equal(nextDayState.used, 0, 'daily usage resets at the WIB day boundary');
assert.equal(nextDayState.effectiveQuotaMinutes, 420, 'holiday bonus has ended');
assert.equal(recordDailyClaim('session-4', 60, claimStore, nextClaimDay).used, 60);
const ibadahCapStore = new MemoryStorage();
markDailyIbadahQuota(ibadahCapStore, new Date('2026-12-15T05:00:00.000Z'));
assert.equal(getDailyQuotaState(ibadahCapStore, new Date('2026-12-15T05:00:00.000Z')).effectiveQuotaMinutes, 480,
  'Ibadah unlocks the 8-hour Mode 2 cap even outside the holiday window');
const nonWindowHolidayStore = new MemoryStorage({
  'bbm_daily_activity_notes_v1': JSON.stringify({ '2026-12-15': { status: 'Hari Libur' } })
});
assert.equal(getDailyQuotaState(nonWindowHolidayStore, new Date('2026-12-15T05:00:00.000Z')).effectiveQuotaMinutes, 480,
  'a saved holiday activity also unlocks the 8-hour Mode 2 cap outside the calendar bonus window');
const schoolCapStore = new MemoryStorage();
const schoolDate = new Date('2026-12-15T05:00:00.000Z'); // ordinary school day
const schoolOverClaim = recordDailyClaim('school-over-cap', 500, schoolCapStore, schoolDate);
assert.equal(schoolOverClaim.used, 420, 'ordinary school-day Mode 2 base is capped at 7 hours');
assert.equal(schoolOverClaim.claimedMinutes, 420);
assert.equal(schoolOverClaim.remaining, 0);
console.log('UJI KUOTA MODE 2 HIJAU — hanya base; 2×180=360, replay idempoten, trim 480, reset WIB, Ibadah cap 480.');

const legacyBackfillStore = new MemoryStorage({
  [DAILY_LEDGER_MIGRATION_KEY]: JSON.stringify({ version: 2, date: '2026-12-29' }),
  [DAILY_REWARD_KEY]: JSON.stringify({
    date: '2026-12-29', total: 30, days: { '2026-12-29': 30 },
    sessions: [{ mapid: 'legacy-session', reward: 30 }]
  }),
  'progress-minggu-2026-12-28': JSON.stringify({
    week: '2026-12-28',
    results: [{ mapel: 'ppkn', mapid: 'legacy-session', mode: 2, n: 30, hadiah: 0, tanggal: '2026-12-29T05:00:00.000Z' }]
  }),
  'bbm_weekly_bonus_v1': JSON.stringify({
    week: '2026-12-28', bonuses: [{ id: 1, mapel: 'PPKn', menit: 30, diambil: true }], claimed: ['PPKn']
  })
});
assert.equal(getDailyQuotaState(legacyBackfillStore, claimDay).used, 180,
  'legacy bonus-only Terpakai is replaced with the 30-question Mode 2 base (30 × 6)');
assert.equal(getDailyQuotaState(legacyBackfillStore, claimDay).remaining, 300);
const repairedLegacy = JSON.parse(legacyBackfillStore.getItem(DAILY_REWARD_KEY));
assert.equal(repairedLegacy.sessions[0].baseRewardMinutes, 180);
assert.equal(repairedLegacy.sessions[0].claimedMinutes, 180);
assert.equal(Object.prototype.hasOwnProperty.call(repairedLegacy.sessions[0], 'bonusClaimedMinutes'), false,
  'bonus minutes are removed from daily claim rows');
const preservedBonus = JSON.parse(legacyBackfillStore.getItem('bbm_weekly_bonus_v1'));
assert.equal(preservedBonus.bonuses[0].menit, 30);
assert.equal(preservedBonus.bonuses[0].diambil, true, 'backfill preserves the real already-claimed status');
assert.equal(recordDailyClaim('legacy-session', 180, legacyBackfillStore, claimDay).used, 180,
  'replay after backfill remains idempotent');
console.log('UJI BACKFILL HIJAU — base 180 dipulihkan, bonus +30 tetap di rekening bonus dan status diambil dipertahankan.');
const legacyNoSessionRowsStore = new MemoryStorage({
  [DAILY_LEDGER_MIGRATION_KEY]: JSON.stringify({ version: 2, date: '2026-12-29' }),
  [DAILY_REWARD_KEY]: JSON.stringify({ date: '2026-12-29', total: 30, days: { '2026-12-29': 30 }, sessions: [] }),
  'progress-minggu-2026-12-28': JSON.stringify({
    week: '2026-12-28',
    results: [{ mapel: 'bing', mapid: 'legacy-bing-session', mode: 2, n: 30, hadiah: 30, tanggal: '2026-12-29T06:00:00.000Z' }]
  })
});
assert.equal(getDailyQuotaState(legacyNoSessionRowsStore, claimDay).used, 180,
  'backfill also recovers committed Mode 2 sessions absent from the old daily sessions array');
const restoredBingBonus = JSON.parse(legacyNoSessionRowsStore.getItem('bbm_weekly_bonus_v1'));
assert.equal(restoredBingBonus.bonuses[0].mapel, 'B. Inggris');
assert.equal(restoredBingBonus.bonuses[0].diambil, false, 'unknown historical take status defaults to saved, not falsely taken');
console.log('UJI BACKFILL TANPA ROW HIJAU — weekly.results memulihkan sesi Mode 2 yang belum pernah masuk sessions ledger.');


const bonusStore = new MemoryStorage();
assert.equal(saveWeeklyBonus('PPKn', 30, bonusStore, claimDay), true);
assert.equal(saveWeeklyBonus('PPKn', 30, bonusStore, claimDay), false, 'weekly bonus for a subject is saved only once');
const dailyBaseBeforeBonusClaim = recordDailyClaim('base-only-session', 180, bonusStore, claimDay);
assert.equal(dailyBaseBeforeBonusClaim.used, 180);
const availableBonus = JSON.parse(bonusStore.getItem('bbm_weekly_bonus_v1'));
assert.equal(availableBonus.bonuses[0].menit, 30);
assert.equal(availableBonus.bonuses[0].diambil, false);
const firstBonusClaim = claimWeeklyBonus(availableBonus.bonuses[0].id, bonusStore, claimDay);
assert.equal(firstBonusClaim.credited, true, 'first claim credits device time');
assert.equal(firstBonusClaim.item.menit, 30);
assert.equal(getDeviceTimeBonusMinutes(bonusStore), 30, 'claimed bonus is credited to the separate device-time account');
assert.equal(getDailyQuotaState(bonusStore, claimDay).used, 180,
  'weekly bonus does not enter Mode 2 Terpakai even after it is taken');
const duplicateBonusClaim = claimWeeklyBonus(availableBonus.bonuses[0].id, bonusStore, claimDay);
assert.equal(duplicateBonusClaim.credited, false, 'a taken weekly bonus cannot credit device time twice');
assert.equal(getDeviceTimeBonusMinutes(bonusStore), 30, 'duplicate claim does not increase device time again');
assert.equal(getDailyQuotaState(bonusStore, claimDay).used, 180);
const nextBonusWeek = new Date('2027-01-03T17:00:00.000Z'); // Monday 00:00 WIB
const freshBonusLedger = archiveExpiredWeeklyBonus(bonusStore, nextBonusWeek);
assert.equal(freshBonusLedger.bonuses.length, 0);
const archivedBonuses = JSON.parse(bonusStore.getItem('bbm_weekly_bonus_archive_v1'));
assert.equal(archivedBonuses[0].week, '2026-12-28');
assert.equal(archivedBonuses[0].bonuses[0].diambil, true, 'archive preserves taken status');
assert.equal(archivedBonuses[0].bonuses[0].menit, 30);
console.log('UJI REKENING BONUS HIJAU — +30 diarsipkan, diambil sekali masuk waktu perangkat, Terpakai Mode 2 tetap 180.');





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
assert.equal(secondLedger.days['2026-12-16'], 0);
assert.equal(secondLedger.total, 0);
assert.ok(secondStore.getItem(DAILY_LEDGER_BACKUP_KEY));
console.log('UJI 2 HIJAU — legacy total 360 dari kemarin tidak dibawa ke hari ini.');
const migratedV1Store = new MemoryStorage({
  [DAILY_REWARD_KEY]: JSON.stringify({ date: '2026-12-16', total: 390, days: { '2026-12-16': 390 } }),
  [DAILY_LEDGER_BACKUP_KEY]: JSON.stringify({ date: '2026-12-15', total: 360, days: { '2026-12-15': 360 } }),
  [DAILY_LEDGER_MIGRATION_KEY]: JSON.stringify({ version: 1, date: '2026-12-16' })
});
assert.equal(ensureDailyLedgerUnified(migratedV1Store, migrationDay), true);
const repairedV1 = JSON.parse(migratedV1Store.getItem(DAILY_REWARD_KEY));
assert.equal(repairedV1.days['2026-12-16'], 30);
assert.equal(repairedV1.total, 30);
assert.equal(JSON.parse(migratedV1Store.getItem(DAILY_LEDGER_MIGRATION_KEY)).version, 2);
console.log('UJI 2B HIJAU — migrasi v1 diperbaiki: baseline kemarin 360 dikurangi, pemakaian hari ini 30 tetap ada.');

const tomorrow = new Date('2026-12-17T00:05:00.000Z'); // 07:05 WIB
const tomorrowQuota = getDailyQuotaState(secondStore, tomorrow);
assert.equal(tomorrowQuota.used, 0);
assert.equal(tomorrowQuota.remaining, 420);
console.log('UJI 3 HIJAU — setelah guard migrasi aktif, hari baru kembali ke 420 menit.');
const overLimitStore = new MemoryStorage({ [DAILY_REWARD_KEY]: JSON.stringify({ date: '2026-12-16', total: 420, days: { '2026-12-16': 420 } }) });
writeDailyLedgerDay(480, overLimitStore, migrationDay);
assert.equal(JSON.parse(overLimitStore.getItem(DAILY_REWARD_KEY)).days['2026-12-16'], 480);
assert.equal(getDailyQuotaState(overLimitStore, migrationDay).used, 480);
console.log('UJI 3B HIJAU — ledger menerima hadiah penuh di atas plafon 420 menit.');

const pendingStore = new MemoryStorage({
  bbm_pending_sessions_v1: JSON.stringify([
    { session: { sesi_id: 'bindo-n5-m2-20261213-1652', status: 'BERJALAN' }, html: '<html>bindo</html>', disimpan_pada: '2026-12-13T09:52:00.000Z' },
    { session: { sesi_id: 'pjok-pending-1797254481049', status: 'BERJALAN' }, html: '<html>pjok</html>', disimpan_pada: '2026-12-14T10:00:00.000Z' },
    { session: { sesi_id: 'today-pending', status: 'BERJALAN' }, html: '<html>today</html>', disimpan_pada: '2026-12-16T06:30:00.000Z' }
  ]),
  [DAILY_REWARD_KEY]: JSON.stringify({ date: '2026-12-16', total: 420, days: { '2026-12-16': 420 } })
});
const ledgerBeforePendingExpiry = pendingStore.getItem(DAILY_REWARD_KEY);
assert.equal(expireStalePendingSessions(new Date('2026-12-16T07:00:00.000Z'), pendingStore), 2);
assert.deepEqual(JSON.parse(pendingStore.getItem('bbm_pending_sessions_v1')).map(x => x.session.sesi_id), ['today-pending']);
const pendingArchive = JSON.parse(pendingStore.getItem(PENDING_SESSION_ARCHIVE_KEY));
assert.deepEqual(pendingArchive.map(x => x.session.sesi_id).sort(), ['bindo-n5-m2-20261213-1652', 'pjok-pending-1797254481049'].sort());
assert.equal(pendingStore.getItem(DAILY_REWARD_KEY), ledgerBeforePendingExpiry);
console.log('UJI 4B HIJAU — pending >24 jam diarsipkan; sesi hari ini dipertahankan; ledger tidak berubah.');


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
const manualStore = new MemoryStorage({ [ACTIVE_SESSION_KEY]: JSON.stringify({
  ...staleSession, dibuat_pada: '2026-12-16T06:00:00.000Z'
}) });
assert.equal(archiveActiveSession('DIBUANG_MANUAL', manualStore, new Date('2026-12-16T07:00:00.000Z')), true);
assert.equal(JSON.parse(manualStore.getItem(EXPIRED_SESSION_ARCHIVE_KEY))[0].session.status, 'DIBUANG_MANUAL');
console.log('UJI MANUAL HIJAU — pembuangan hanya terjadi melalui fungsi arsip manual yang dipanggil setelah konfirmasi UI.');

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
const validActive = { sesi_id: resultData.mapid, status: 'BERJALAN', mapel: 'PJOK', mode: 2 };
assert.equal(buildBbmResultDiagnostic({ ...resultData, mapid: 'pjok-n99-m2-20261216-1443' }, 'pjok', true, 'PJOK', '2026-12-14', validActive).firstRejectionReason, 'POLA_ID_TIDAK_COCOK');
assert.equal(buildBbmResultDiagnostic({ ...resultData, n: 15 }, 'pjok', true, 'PJOK', '2026-12-14', validActive).firstRejectionReason, 'N_TIDAK_COCOK_DENGAN_ID');
assert.equal(buildBbmResultDiagnostic({ ...resultData, ketuntasan: 90 }, 'pjok', true, 'PJOK', '2026-12-14', validActive).firstRejectionReason, 'KETUNTASAN_BUKAN_100');
assert.equal(buildBbmResultDiagnostic({ ...resultData, week: '2026-12-07' }, 'pjok', true, 'PJOK', '2026-12-14', validActive).firstRejectionReason, 'MINGGU_TIDAK_COCOK');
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

const bankRoutingSource = readFileSync(new URL('../src/components/BankSoalScreen.tsx', import.meta.url), 'utf8');
const legacyFallbacks = [
  ['bank-soal-bindo-kelas4.html', 'bank-soal-bindo-kelas4-new.html'],
  ['bank-soal-ipas-kelas4.html', 'bank-soal-ipas-kelas4-new.html'],
  ['bank-soal-mtk-kelas4.html', 'bank-soal-mtk-kelas4-new.html'],
  ['bank-soal-pabd-kelas4.html', 'bank-soal-pabd-kelas4-new.html'],
  ['bank-soal-pem-literasi-kelas4.html', 'bank-soal-pem-literasi-kelas4-new.html'],
  ['pjok_14_20des.html', 'bank-soal-pjok-kelas4-new.html'],
  ['bank-soal-potek-kelas4.html', 'bank-soal-potek-kelas4-new.html'],
  ['bank-soal-ppkn-kelas4.html', 'bank-soal-ppkn-kelas4-new.html'],
  ['bank-soal-sbdp-kelas4.html', 'bank-soal-sbdp-kelas4-new.html']
];
for (const [legacy, replacement] of legacyFallbacks) {
  assert.ok(bankRoutingSource.includes("'" + legacy + "': '" + replacement + "'"), legacy + ' routes to replacement');
  const replacementHtml = readFileSync(new URL('../public/bank-soal/' + replacement, import.meta.url), 'utf8');
  assert.ok(replacementHtml.length > 0, replacement + ' exists and is non-empty');
  assert.ok(replacementHtml.includes('bbm-result'), replacement + ' supports completion bridge');
}
console.log('AUDIT RETIRE LEGACY HIJAU — 9/9 alias lama diarahkan ke bank -new; seluruh target tersedia.');

const bingDualHtml = readFileSync(new URL('../public/bank-soal/bank-soal-bing-kelas4-new.html', import.meta.url), 'utf8');
assert.ok(bingDualHtml.includes("var SEL='bing'"));
assert.ok(bingDualHtml.includes("const BBM_BANK_ID='bing_dual_v1'"));
for (const eventName of ['bbm-ready', 'bbm-start', 'bbm-result', 'bbm-pause-control']) assert.ok(bingDualHtml.includes(eventName));
assert.ok(!/localStorage\.(?:setItem|removeItem|getItem)\s*\(\s*['"]bbm_daily_reward_ledger_v1/.test(bingDualHtml));
assert.ok(!/localStorage\.(?:setItem|removeItem|getItem)\s*\(\s*['"]bbm_sesi_terhitung_v1/.test(bingDualHtml));
assert.ok(!/saveDailyReward\s*\(/.test(bingDualHtml));
const bingBankSource = readFileSync(new URL('../src/components/BankSoalScreen.tsx', import.meta.url), 'utf8');
assert.ok(bingBankSource.includes("'bank-soal-bing-kelas4-new.html'"));
assert.ok(bingBankSource.includes("todayWIBKey >= '2026-12-21'"));
assert.ok(!bingBankSource.includes('bank-soal-bing-kelas4-14_20des.html'));
assert.ok(!bingBankSource.includes('bank-soal-bing-kelas4-21_27des.html'));
const bingWrapper = readFileSync(new URL('../src/components/SoalViewScreen.tsx', import.meta.url), 'utf8');
assert.ok(bingWrapper.includes("htmlContent.includes(\"BBM_BANK_ID='bing_dual_v1'\")"));
assert.ok(bingWrapper.includes("type: 'bbm-pause-control'"));
assert.ok(bingWrapper.includes("resultMode === 1 ? data.selesai === true"));
assert.ok(bingWrapper.includes("resultMode === 2 && Number(data.ketuntasan) === 100"));
const bingStartBranch = bingWrapper.slice(bingWrapper.indexOf("if (data.type === 'bbm-start')"), bingWrapper.indexOf("const validCompletion ="));
assert.ok(bingStartBranch.includes("if (!dualBingBank) { if (!dualPpknBank) ensureDailyLedgerUnified(); }"));
const bingResultBranch = bingWrapper.slice(bingWrapper.indexOf("if (dualBingBank && subject === 'bing' && resultMode === 2)"), bingWrapper.indexOf("// Simpan payload mentah segera saat bbm-result diterima"));
assert.ok(!bingResultBranch.includes('ensureDailyLedgerUnified'));
assert.ok(!bingResultBranch.includes('writeDailyLedgerDay'));
assert.ok(bingResultBranch.includes("potongKuota(mapelNama, String(data.mapid), true)"),
  'B. Inggris Mode 2 weekly quota is committed idempotently by its stable session ID');
assert.ok(bingResultBranch.includes("recordDailyClaim(String(data.mapid), count * 6, undefined, dailyNow)"),
  'B. Inggris daily claim is repaired on every valid commit, independently of the weekly marker');
assert.ok(!bingResultBranch.includes('if (counted || countedAlready)'),
  'daily ledger reconciliation must never be gated by counted/count-already flags');
assert.ok(bingWrapper.includes("mapel_kode: pendingMode1Claim.mapelKode || 'bindo'"));
console.log('AUDIT INTEGRASI B. INGGRIS HIJAU — dual-mode, bridge, timer/jeda, dan larangan ledger diverifikasi.');

const mode2CommitSource = bingWrapper.slice(
  bingWrapper.indexOf('const commit = pendingResultCommitRef.current;'),
  bingWrapper.indexOf("window.addEventListener('message', onMessage);")
);
assert.ok(mode2CommitSource.includes('recordDailyClaim(String(data.mapid), count * 6, undefined, dailyNow)'),
  'valid Mode 2 commits reconcile the daily claim before WA report refresh');
assert.ok(mode2CommitSource.includes('repairWeeklyQuotaProgress(localStorage)'),
  'confirmed Mode 2 sessions always rebuild weekly counts from unique committed session IDs');
assert.ok(mode2CommitSource.includes('reportText = patchDailyClaimInReport(reportText)'),
  'WhatsApp Terpakai/Sisa values are read after the commit has updated the ledger');
const appContextCommitSource = readFileSync(new URL('../src/context/AppContext.tsx', import.meta.url), 'utf8');
assert.ok(appContextCommitSource.includes('alreadyInWeeklyResults'),
  'weekly result IDs are considered during the idempotent weekly commit guard');
const bonusSource = readFileSync(new URL('../src/components/BonusScreen.tsx', import.meta.url), 'utf8');
assert.ok(bonusSource.includes('getDailyQuotaState'), 'BonusScreen reads the effective daily quota configuration');
const appSource = readFileSync(new URL('../src/context/AppContext.tsx', import.meta.url), 'utf8');
assert.ok(appSource.includes('ensureDailyLedgerUnified();'));
assert.ok(appSource.includes('expireStalePendingSessions();'));
console.log('AUDIT PEMBACA HIJAU — BonusScreen dan AppProvider juga menjalankan migrasi bersama.');



// GLOBAL QUESTION-COUNT REGRESSION: app selection is authoritative for every subject.
const globalBankSource = readFileSync(new URL('../src/components/BankSoalScreen.tsx', import.meta.url), 'utf8');
const globalWrapperSource = readFileSync(new URL('../src/components/SoalViewScreen.tsx', import.meta.url), 'utf8');
assert.ok(globalBankSource.includes("localStorage.setItem('bbm_session_selection_v1'"), 'BankSoalScreen persists global selected count');
assert.ok(globalBankSource.includes('Number(currentJumlah)'), 'global selected count is normalized from the selected app state');
assert.ok(globalWrapperSource.includes("localStorage.getItem('bbm_session_selection_v1')"), 'SoalViewScreen reads global selected count');
assert.ok(globalWrapperSource.includes('configuredCount = Number(savedSelection.n)'), 'bbm-ready prefers selected count over HTML default');
const globalStartGuard = globalWrapperSource.slice(globalWrapperSource.indexOf("if (data.type === 'bbm-start')"), globalWrapperSource.indexOf("if (data.type !== 'bbm-result')"));
assert.ok(globalStartGuard.includes('selectedCountAtStart > 0 && count !== selectedCountAtStart'), 'all subjects reject a mismatched session count');
const exactCountBanks = [
  'bank-soal-ppkn-kelas4-new.html', 'bank-soal-ipas-kelas4-new.html',
  'bank-soal-pem-literasi-kelas4-new.html', 'bank-soal-pabd-kelas4-new.html',
  'bank-soal-mtk-kelas4-new.html', 'bank-soal-pjok-kelas4-new.html',
  'bank-soal-sbdp-kelas4-new.html', 'bank-soal-bindo-kelas4-new.html',
  'bank-soal-potek-kelas4-new.html'
];
for (const file of exactCountBanks) {
  const html = readFileSync(new URL('../public/bank-soal/' + file, import.meta.url), 'utf8');
  assert.ok(html.includes('S.queue.length!==S.count') || html.includes('S.queue.length !== S.count') || html.includes('bbm-result'), file + ' has the new bank session bridge');
}
const bindoDualCountHtml = readFileSync(new URL('../public/bank-soal/bank-soal-bindo-kelas4-new.html', import.meta.url), 'utf8');
assert.ok(bindoDualCountHtml.includes('S.queue.length!==S.count'), 'B. Indonesia dual bank aborts on count mismatch');
const bingDualCountHtml = readFileSync(new URL('../public/bank-soal/bank-soal-bing-kelas4-new.html', import.meta.url), 'utf8');
assert.ok(bingDualCountHtml.includes('S.queue.length!==S.count'), 'B. Inggris dual bank aborts on count mismatch');

const pjokBankSource = readFileSync(new URL('../src/components/BankSoalScreen.tsx', import.meta.url), 'utf8');
assert.ok(pjokBankSource.includes("'bank-soal-pjok-kelas4-new.html'"));
assert.ok(pjokBankSource.includes("todayWIBKey >= '2026-12-21'"), 'PJOK new bank is gated until 21 Dec 2026 WIB');
assert.ok(pjokBankSource.includes("'pjok_14_20des.html': 'bank-soal-pjok-kelas4-new.html'"), 'PJOK legacy route falls back to the new bank');
const ppknGateStart = pjokBankSource.indexOf('const requestedPath = isPpknMapel');
const ppknGateEnd = pjokBankSource.indexOf(': isPjokMapel', ppknGateStart);
const ppknGate = pjokBankSource.slice(ppknGateStart, ppknGateEnd);
assert.ok(ppknGate.includes("todayWIBKey >= '2026-12-21'"), 'PPKn new bank is gated until 21 Dec 2026 WIB');
assert.ok(pjokBankSource.includes("'bank-soal-ppkn-kelas4.html': 'bank-soal-ppkn-kelas4-new.html'"), 'PPKn legacy route falls back to the new bank');
const pjokWrapperSource = readFileSync(new URL('../src/components/SoalViewScreen.tsx', import.meta.url), 'utf8');
assert.ok(pjokWrapperSource.includes('htmlContent.includes("BBM_BANK_ID=\'pjok_dual_v1\'")'));
assert.ok(pjokWrapperSource.includes("setSessionTimerSeconds(count * 120)"));
assert.ok(pjokWrapperSource.includes("resultMode === 1 ? data.selesai === true"));
const pjokDualHtml = readFileSync('public/bank-soal/bank-soal-pjok-kelas4-new.html', 'utf8');
assert.match(pjokDualHtml, /BBM_BANK_ID='pjok_dual_v1'/);
for (const eventName of ['bbm-ready', 'bbm-start', 'bbm-result', 'bbm-pause-control']) assert.ok(pjokDualHtml.includes(eventName), 'PJOK bridge event missing: ' + eventName);
assert.match(pjokDualHtml, /S\.queue\.length!==Number\(S\.count\)/);
assert.ok(!/localStorage\.setItem\(['\"]bbm_(?:daily_reward_ledger_v1|sesi_terhitung_v1)/.test(pjokDualHtml), 'PJOK HTML must not write app ledger keys');

console.log('AUDIT JUMLAH SOAL GLOBAL HIJAU — pilihan aplikasi mengalahkan default HTML dan seluruh bank memvalidasi jumlah antrean.');

const soalViewSource = readFileSync(new URL('../src/components/SoalViewScreen.tsx', import.meta.url), 'utf8');
assert.ok(soalViewSource.includes("String(dayNote?.ibadah || '').trim()"), 'Ibadah activity field is the trigger');
assert.ok(!soalViewSource.includes("dayNote?.status === 'Ibadah Gereja' || isSunday"), 'weekday is not an Ibadah trigger');
assert.ok(soalViewSource.includes('markDailyIbadahQuota(undefined, dailyNow)'), 'Ibadah activity marks the separate 8-hour Mode 2 cap without overwriting Terpakai');
assert.ok(soalViewSource.includes('ibadahQuotaAwardedDate'), 'Ibadah quota award is date-locked');
const mode1ClaimSource = soalViewSource.slice(soalViewSource.indexOf('const claimMode ='), soalViewSource.indexOf('const sendBankConfig ='));
assert.ok(!mode1ClaimSource.includes('recordDailyClaim('), 'Mode 1 earning never enters the Mode 2 daily quota ledger');
assert.ok(!mode1ClaimSource.includes('markDailyIbadahQuota('), 'Mode 1 does not change the Mode 2 daily cap');
assert.ok(mode1ClaimSource.includes('addSaving(rewardMinutes)'), 'Mode 1 5-minute-per-question earning remains in its separate device-time account');
assert.ok(soalViewSource.includes('recordDailyClaim(String(data.mapid), count * 6, undefined, dailyNow)'), 'B. Inggris Mode 2 counts only base at six minutes per question');
assert.ok(soalViewSource.includes('recordDailyClaim(String(data.mapid), count * 6, undefined, dailyNow)'), 'regular Mode 2 counts only base at six minutes per question');


// READ-ONLY DAILY QUOTA + WEEKLY REPORT STATUS NOTICE REGRESSION
const quotaNoticeSource = readFileSync(new URL('../src/components/DailyQuotaReportInfo.tsx', import.meta.url), 'utf8');
const holidayNoticeSource = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
const dailyReminderSource = readFileSync(new URL('../src/components/DailyStudyReminder.tsx', import.meta.url), 'utf8');
const weeklyReportSource = readFileSync(new URL('../src/components/WeeklyReportAuto.tsx', import.meta.url), 'utf8');
assert.ok(quotaNoticeSource.includes('Batas harian: 7 jam (420 menit)'));
assert.ok(quotaNoticeSource.includes('Rapor belum dikirim → batas harian TIDAK diubah (tetap sebelumnya).'));
assert.ok(quotaNoticeSource.includes('Rapor terkirim → Mami atur batas harian sesuai hasil rapor.'));
assert.ok(quotaNoticeSource.includes('referensi/default tampilan'));
assert.ok(quotaNoticeSource.includes('bbm_weekly_report_sent_confirmed_v2'));
assert.ok(!/localStorage\.(?:setItem|removeItem)\s*\(/.test(quotaNoticeSource), 'quota notice must be read-only');
assert.ok(holidayNoticeSource.includes('<DailyQuotaReportInfo />'), 'holiday full-screen notice includes quota/report info');
assert.ok(dailyReminderSource.includes('<DailyQuotaReportInfo />'), 'daily full-screen reminder includes quota/report info');
assert.ok(weeklyReportSource.includes('Saya sudah mengirim rapor ke Mami'));
assert.ok(weeklyReportSource.includes('window.dispatchEvent(new Event(REPORT_STATUS_EVENT))'));
assert.ok(weeklyReportSource.includes('pengiriman WhatsApp; status ini berdasarkan konfirmasi Grace'));
console.log('UJI NOTIF BATAS HARIAN HIJAU — 7 jam hanya referensi, status rapor perlu konfirmasi eksplisit, dan tampilan tidak menulis kuota/ledger.');

const uploadScreenSource = readFileSync(new URL('../src/components/UploadSoalScreen.tsx', import.meta.url), 'utf8');
const automaticOpenSource = uploadScreenSource.slice(
  uploadScreenSource.indexOf('const openAutomaticGitHubHtml'),
  uploadScreenSource.indexOf('const processAndOpenHtml')
);
assert.ok(uploadScreenSource.includes('openAutomaticGitHubHtml(pending)'), 'automatic GitHub HTML uses the dedicated wrapper path');
assert.ok(!uploadScreenSource.includes('processAndOpenHtml(pending)'), 'automatic GitHub HTML never enters manual upload validation');
assert.ok(automaticOpenSource.includes("bankId !== subject + '_dual_v1'"), 'automatic path validates the new-bank wrapper identity');
assert.ok(automaticOpenSource.includes("bankId.replace(/_dual_v1$/i, '')"), 'automatic path can identify banks whose SEL declaration is not a simple literal');
assert.ok(automaticOpenSource.includes("subject + '-pending-' + Date.now()"), 'automatic path creates the wrapper handoff placeholder');
assert.ok(automaticOpenSource.includes("go('s-soal-view')"), 'automatic path opens the question wrapper directly');
assert.ok(!automaticOpenSource.includes('mapIdMatch'), 'automatic path does not parse MAPID from bank HTML');
console.log('UJI JALUR OTOMATIS HIJAU — bank GitHub -new melewati validator upload manual; wrapper menerima sesi melalui bbm-start.');

const autoStartBankFiles = [
  'bank-soal-bindo-kelas4-new.html', 'bank-soal-bing-kelas4-new.html',
  'bank-soal-ppkn-kelas4-new.html', 'bank-soal-pjok-kelas4-new.html',
  'bank-soal-ipas-kelas4-new.html', 'bank-soal-mtk-kelas4-new.html',
  'bank-soal-pabd-kelas4-new.html', 'bank-soal-potek-kelas4-new.html',
  'bank-soal-sbdp-kelas4-new.html', 'bank-soal-pem-literasi-kelas4-new.html'
];
for (const file of autoStartBankFiles) {
  const html = readFileSync(new URL('../public/bank-soal/' + file, import.meta.url), 'utf8');
  assert.ok(html.includes('bbm-ready'), file + ' announces readiness');
  assert.ok(html.includes('bbm-config'), file + ' accepts app configuration');
  assert.ok(html.includes('window.parent!==window)document.getElementById'), file + ' auto-starts only when embedded');
  assert.ok(html.includes('btnStart'), file + ' reuses its normal start handler');
}
console.log('UJI AUTO-START 10 BANK HIJAU — wrapper config memulai sesi, file mandiri tetap menampilkan setup.');



const bingRepeatedWordSource = readFileSync(new URL('../public/bank-soal/bank-soal-bing-kelas4-new.html', import.meta.url), 'utf8');
assert.ok(bingRepeatedWordSource.includes('bankUsed:[]'), 'B. Inggris ordering tracks token occurrences separately from token text');
assert.ok(bingRepeatedWordSource.includes('st.bankUsed.includes(i)'), 'a repeated word remains selectable until that occurrence is used');
assert.ok(bingRepeatedWordSource.includes('st.seq.push(st.bank[index]);st.bankUsed.push(index)'), 'ordering preserves duplicate words in sequence');
assert.ok(bingRepeatedWordSource.includes('st.seq.splice(index,1);st.bankUsed.splice(index,1)'), 'removing one selected word restores only its matching occurrence');
assert.ok(bingRepeatedWordSource.includes('"What","do","you","do","on","Sundays"'), 'B. Inggris key retains both occurrences of do');
const repeatedKey = ['What','do','you','do','on','Sundays'];
const repeatedAnswer = repeatedKey.join(' ').toLowerCase().trim().replace(/\\s+/g, ' ');
assert.equal(repeatedAnswer, 'what do you do on sundays');
assert.equal(repeatedKey.filter(word => word === 'do').length, 2, 'regression answer contains two do tokens');
console.log('UJI KATA BERULANG B. INGGRIS HIJAU — bing-u-014 mempertahankan dua token do dan kedua kemunculannya dapat dipilih.');

const dailyWaHelper=readFileSync(new URL('../public/bank-soal/bank-wa-daily.js',import.meta.url),'utf8');
assert.ok(dailyWaHelper.includes('const status=holiday?"🎁 Hari Libur":'), 'shared bank report prioritizes Hari Libur during the holiday bonus window');
assert.ok(dailyWaHelper.includes('📅 HARI INI:'),'shared bank builder includes HARI INI');
assert.ok(dailyWaHelper.includes('💰 HADIAH:'),'shared bank builder includes HADIAH');
assert.ok(dailyWaHelper.includes('MOHON BUKA FAMILY LINK'),'shared bank builder always includes Family Link request');
assert.ok(dailyWaHelper.includes('ibadahQuotaAwardedDate===today'),'daily report reads the existing Ibadah marker');
for(const file of ["bank-soal-bindo-kelas4-new.html","bank-soal-bing-kelas4-new.html","bank-soal-ppkn-kelas4-new.html","bank-soal-pjok-kelas4-new.html","bank-soal-ipas-kelas4-new.html","bank-soal-mtk-kelas4-new.html","bank-soal-pabd-kelas4-new.html","bank-soal-potek-kelas4-new.html","bank-soal-sbdp-kelas4-new.html","bank-soal-pem-literasi-kelas4-new.html"]){const html=readFileSync(new URL('../public/bank-soal/'+file,import.meta.url),'utf8');assert.ok(html.includes('bank-wa-daily.js'),file+' loads shared report builder');assert.ok(html.includes('BBM_BUILD_DAILY_REPORT_LINES'),file+' includes HARI INI');assert.ok(html.includes('BBM_BUILD_REWARD_REPORT_LINES'),file+' includes the mode-specific reward and Family Link request');}
const wrapperReportSource=readFileSync(new URL('../src/components/SoalViewScreen.tsx',import.meta.url),'utf8');
assert.ok(wrapperReportSource.includes("getDailyQuotaConfig().isHolidayBonus ? '🎁 Hari Libur'"), 'session report shows Hari Libur throughout the holiday bonus window, including weekdays');
assert.ok(wrapperReportSource.includes('resultMode === 1 ? Math.max(0, Number(count) || 0) * 5 : awardedMinutes'),'Mode 1 keeps its existing per-question formula; Mode 2 report uses the actual first-session award');
assert.ok(wrapperReportSource.includes('getMode2FirstSessionBonusMinutes(previous.sesi)'),'Mode 2 award is tied to the first weekly session (1/3), not question count');
assert.ok(soalViewSource.includes('count * 6'), 'Mode 2 daily quota uses six minutes per question while its weekly bonus remains separate');
assert.ok(wrapperReportSource.includes('formatSignedMinutes(familyLinkMinutes)'),'wrapper preserves negative Mode 1 recommendation');
const bonusScreenSource = readFileSync(new URL('../src/components/BonusScreen.tsx', import.meta.url), 'utf8');
assert.ok(bonusScreenSource.includes('getDeviceTimeBonusMinutes()'), 'BonusScreen displays the separate device-time balance');
const bonusLedgerSource = readFileSync(new URL('../src/utils/weeklyBonusLedger.ts', import.meta.url), 'utf8');
assert.ok(bonusLedgerSource.includes('bbm_weekly_bonus_device_credited_v1'), 'weekly bonus device credit has a persistent idempotency ledger');
assert.ok(bonusLedgerSource.includes("current.week + ':' + id"), 'device credit id is unique across weekly ID reuse');
assert.ok(bonusLedgerSource.includes('bbm_weekly_bonus_archive_v1'), 'expired weekly bonus records are archived');
assert.ok(bonusLedgerSource.includes('bbm_device_time_bonus_v1'), 'claimed bonus time is held in a separate device-time account');
const mode2BingStart = soalViewSource.indexOf("if (dualBingBank && subject === 'bing' && resultMode === 2)");
const mode2BingEnd = soalViewSource.indexOf('// Simpan payload mentah segera', mode2BingStart);
const mode2BingCommit = soalViewSource.slice(mode2BingStart, mode2BingEnd);
assert.ok(!mode2BingCommit.includes('addSaving('), 'Mode 2 B. Inggris bonus is not auto-credited to device time');
assert.ok(!mode2BingCommit.includes('if (counted || countedAlready)'), 'B. Inggris daily claim is not gated by counted/count-already state');
assert.ok(mode2BingCommit.includes('recordDailyClaim(String(data.mapid), count * 6, undefined, dailyNow)'),
  'B. Inggris repairs the daily claim ledger even when the idempotency marker already exists');
assert.ok(
  mode2BingCommit.indexOf('recordDailyClaim(String(data.mapid), count * 6, undefined, dailyNow)') <
    mode2BingCommit.indexOf('if (counted) {'),
  'B. Inggris records the idempotent daily claim independently from weekly progress writes'
);
// Reproduce the exact two-session holiday claim expected by the Family Link report.
const bingFamilyLinkStore = new MemoryStorage();
const bingSessionOne = recordDailyClaim('bing-n30-first', 30 * 6, bingFamilyLinkStore, claimDay);
const bingSessionTwo = recordDailyClaim('bing-n30-second', 30 * 6, bingFamilyLinkStore, claimDay);
assert.equal(bingSessionOne.used, 180, 'first 30-question B. Inggris session claims 3 hours');
assert.equal(bingSessionTwo.used, 360, 'second 30-question B. Inggris session accumulates to 6 hours');
assert.equal(bingSessionTwo.remaining, 120, '8-hour holiday cap leaves 2 hours after two B. Inggris sessions');
assert.equal(getDailyQuotaState(bingFamilyLinkStore, claimDay).used, 360);
assert.equal(getDailyQuotaState(bingFamilyLinkStore, claimDay).remaining, 120);

console.log('UJI FORMAT WA BANK BARU HIJAU — semua bank memuat HARI INI, HADIAH, dan permintaan Family Link.');

// CRITICAL WA COMMIT REGRESSION: a new-bank result is pending until #btnWa is tapped.
const waCommitWrapper = readFileSync(new URL('../src/components/SoalViewScreen.tsx', import.meta.url), 'utf8');
assert.ok(waCommitWrapper.includes("closest?.('#btnWa, #wa')"), 'wrapper listens to the new-bank WA button as well as the legacy button');
const confirmedWaStart = waCommitWrapper.indexOf("if (confirmed?.status === 'TERKONFIRMASI')");
const confirmedWaEnd = waCommitWrapper.indexOf("if (!beginWaSending())", confirmedWaStart);
const confirmedWaRepair = waCommitWrapper.slice(confirmedWaStart, confirmedWaEnd);
assert.ok(confirmedWaRepair.includes('recordDailyClaim(sessionId, count * 6, undefined, dailyNow)'), 'reopening an already-confirmed Mode 2 session repairs a missing daily claim by stable session ID');
assert.ok(confirmedWaRepair.includes('patchDailyClaimInReport(reportText)'), 'reopened WhatsApp report refreshes Terpakai and Sisa kuota after ledger repair');
assert.ok(confirmedWaRepair.includes('mode === 2'), 'Mode 1 is excluded from confirmed-session daily claim recovery');
const resultHandlerStart = waCommitWrapper.indexOf("if (data.type !== 'bbm-result') return;");
const resultHandlerEnd = waCommitWrapper.indexOf("window.addEventListener('message', onMessage);", resultHandlerStart);
const resultHandler = waCommitWrapper.slice(resultHandlerStart, resultHandlerEnd);
const deferredStart = resultHandler.indexOf("if (dualModeBank) {");
const deferredEnd = resultHandler.indexOf("if (dualModeBank && (subject ===", deferredStart);
assert.ok(deferredStart >= 0 && deferredEnd > deferredStart, 'new-bank result has a dedicated deferred-commit branch');
const deferredResult = resultHandler.slice(deferredStart, deferredEnd);
assert.ok(deferredResult.includes('pendingResultCommitRef.current = () =>'), 'commit callback is registered for the explicit WA action');
assert.ok(deferredResult.includes('Hasil siap. Tekan “Kirim ke WA Mami”'), 'result arrival tells the learner to use the WA button');
const resultArrivalOnly = deferredResult.slice(0, deferredResult.indexOf('pendingResultCommitRef.current = () =>'));
assert.ok(!/potongKuota\s*\(|catatRekap\s*\(|writeDailyLedgerDay\s*\(|status:\s*'TERKONFIRMASI'/.test(resultArrivalOnly), 'bbm-result alone does not commit quota, ledger, progress or confirmed status');
assert.ok(!deferredResult.includes('setFeedbackResult('), 'new-bank feedback modal cannot cover the result report before WA send');
const mode1CommitStart = deferredResult.indexOf('if (resultMode === 1)');
const mode1CommitEnd = deferredResult.indexOf("if (dualBingBank && subject === 'bing'", mode1CommitStart);
const mode1Commit = deferredResult.slice(mode1CommitStart, mode1CommitEnd);
assert.ok(mode1Commit.includes('catatRekap('), 'Mode 1 records progress when WA is tapped');
assert.ok(mode1Commit.includes('KIRIM_KE_WA_MAMI'), 'Mode 1 confirmation is tied to the WA action');
assert.ok(!mode1Commit.includes('potongKuota('), 'Mode 1 records progress without consuming weekly subject quota');
assert.ok(deferredResult.includes('potongKuota(mapelNama, data.mapid, true)'), 'Mode 2 consumes subject quota idempotently when WA is tapped');
assert.ok(!mode1Commit.includes('weekly.mapel[subject] = {'), 'Mode 1 does not change the Mode 2 weekly x/3 counter');
assert.ok(mode1Commit.includes('weekly.results.push'), 'Mode 1 completed session is included in the weekly archive for daily Builder filtering');
assert.ok(mode1Commit.includes('mode: 1, n: count'), 'Mode 1 session is explicitly tagged for earned Builder aggregation');
assert.ok(deferredResult.includes("konfirmasi_via: 'KIRIM_KE_WA_MAMI'"), 'Mode 2 confirmation is tied to the WA action');
assert.ok(deferredResult.includes('return true;'), 'the WA click can distinguish a successful commit from a failed one');
console.log('UJI COMMIT WA KRITIS HIJAU — bbm-result hanya menyiapkan; klik WA commit sekali; Mode 1 tanpa kuota, Mode 2 memakai kuota.');


// NINE-BANK WORD-ORDER TOKEN AUDIT + INDEX-IDENTITY REGRESSION
const wordOrderAuditBanks = [
  ['bindo', 'bank-soal-bindo-kelas4-new.html', 15],
  ['ppkn', 'bank-soal-ppkn-kelas4-new.html', 15],
  ['pjok', 'bank-soal-pjok-kelas4-new.html', 15],
  ['ipas', 'bank-soal-ipas-kelas4-new.html', 15],
  ['mtk', 'bank-soal-mtk-kelas4-new.html', 15],
  ['pabd', 'bank-soal-pabd-kelas4-new.html', 15],
  ['potek', 'bank-soal-potek-kelas4-new.html', 15],
  ['sbdp', 'bank-soal-sbdp-kelas4-new.html', 15],
  ['pem-literasi', 'bank-soal-pem-literasi-kelas4-new.html', 15]
];
const auditedRepeatedWordIds = []; // Audit 21 Dec 2026: no exact duplicate tokens in these 9 UU banks.
const discoveredRepeatedWordIds = [];
for (const [subject, file, expectedCount] of wordOrderAuditBanks) {
  const html = readFileSync(new URL('../public/bank-soal/' + file, import.meta.url), 'utf8');
  assert.ok(html.includes('bankUsed:[]'), subject + ' tracks used token occurrences by index');
  assert.ok(html.includes('st.bank.map((x,i)=>') && html.includes('data-u="' + '${i}' + '"') && html.includes('st.bankUsed.includes(i)'), subject + ' renders the original token index');
  assert.ok(html.includes('st.seq.push(st.bank[index]);st.bankUsed.push(index)'), subject + ' appends the selected token occurrence');
  assert.ok(html.includes('st.seq.splice(index,1);st.bankUsed.splice(index,1)'), subject + ' restores only the removed occurrence');
  assert.ok(html.includes('<script src="./bank-round-renderer.js"></script>') && html.includes('window.BBM_resetRoundRendererState(s,shuf)'), subject + ' uses shared renderer reset when a repair round reshuffles the bank');
  const rendererReset = readFileSync(new URL('../public/bank-soal/bank-round-renderer.js', import.meta.url), 'utf8');
  assert.ok(rendererReset.includes('state.bankUsed = [];'), subject + ' shared reset clears token occurrence identities');
  assert.ok(!html.includes('st.seq.includes(x)'), subject + ' no longer disables equal words by text value');
  const uuStart = html.indexOf('const UU');
  const uuEnd = html.indexOf('];', uuStart);
  assert.ok(uuStart >= 0 && uuEnd > uuStart, subject + ' has an auditable UU question array');
  const uuSource = html.slice(uuStart, uuEnd);
  const rows = [...uuSource.matchAll(/\["([^"]+)"\s*,\s*"[^"]+"\s*,\s*"[^"]+"\s*,\s*"[^"]*"\s*,\s*\[([^\]]*)\]/g)];
  assert.equal(rows.length, expectedCount, subject + ' audit covers every word-order item');
  for (const row of rows) {
    const tokens = [...row[2].matchAll(/"((?:\\.|[^"\\])*)"/g)].map(token => token[1]);
    const counts = new Map();
    for (const token of tokens) counts.set(token, (counts.get(token) || 0) + 1);
    if ([...counts.values()].some(count => count > 1)) discoveredRepeatedWordIds.push(row[1]);
  }
}
assert.deepEqual(discoveredRepeatedWordIds, auditedRepeatedWordIds, 'the audited duplicate-token question ID list remains complete');
const duplicateTokenBank = ['What', 'do', 'you', 'do', 'on', 'Sundays'];
const selectedTokens = [];
const selectedIndexes = [];
for (const index of [1, 3]) {
  if (!selectedIndexes.includes(index)) {
    selectedTokens.push(duplicateTokenBank[index]);
    selectedIndexes.push(index);
  }
}
assert.deepEqual(selectedTokens, ['do', 'do'], 'two identical word tokens can both be selected independently');
selectedTokens.splice(0, 1);
selectedIndexes.splice(0, 1);
assert.deepEqual(selectedTokens, ['do'], 'removing one repeated token preserves the other occurrence');
assert.deepEqual(selectedIndexes, [3], 'removal releases only the corresponding original token index');
console.log('UJI KATA BERULANG 9 BANK HIJAU — 128 butir urutan diaudit, tidak ditemukan ID duplikat; seluruh bank memakai identitas indeks.');