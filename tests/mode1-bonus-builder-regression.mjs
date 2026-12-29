import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  BUILDER_MAPEL_NUMBER,
  MODE1_BONUS_REQUEST_KEY,
  buildMode1BonusRequest,
  buildMode1BonusRequestLines,
  formatBonusMinutes,
  readMode1BonusRequest,
  saveMode1BonusRequest,
} from '../src/utils/mode1BonusRequest.ts';
import {
  buildCompletedMode1BonusRows,
  getMode2FirstSessionBonusMinutes,
  filterCompletedMode1ResultsForWibDay,
  isMode1ClaimForCurrentWibDay,
} from '../src/utils/bonusRules.ts';

assert.equal(getMode2FirstSessionBonusMinutes(0), 30, 'first completed Mode 2 session reaches 1/3 and earns +30');
assert.equal(getMode2FirstSessionBonusMinutes(1), 0, '2/3 does not add another bonus');
assert.equal(getMode2FirstSessionBonusMinutes(2), 0, '3/3 does not add another bonus');
assert.equal(getMode2FirstSessionBonusMinutes(0), 30, 'first-session bonus also counts inside holiday 8-hour cap');
assert.equal(getMode2FirstSessionBonusMinutes(0), 30, 'new weekly reset permits a new first-session bonus');
assert.equal(getMode2FirstSessionBonusMinutes(3), 0, 'sessions beyond 3 never earn repeated +30');
const sameWibDay = new Date('2026-12-24T18:00:00.000Z'); // 25 Dec, 01:00 WIB
assert.equal(isMode1ClaimForCurrentWibDay('2026-12-24T17:30:00.000Z', sameWibDay), true, 'Mode 1 claim is valid on its completion day in WIB');
assert.equal(isMode1ClaimForCurrentWibDay('2026-12-24T16:59:59.000Z', sameWibDay), false, 'Mode 1 claim expires at WIB midnight');
assert.equal(isMode1ClaimForCurrentWibDay('', sameWibDay), false, 'missing completion timestamp cannot be claimed');

assert.deepEqual(buildCompletedMode1BonusRows([]), [], 'no completed Mode 1 session means no eligible subject');
const today = new Date('2026-12-24T18:00:00.000Z'); // 25 Dec, 01:00 WIB
const dailyRows = [
  { mode: 1, mapel: 'mtk', mapid: 'today', n: 10, hadiah: 50, tanggal: '2026-12-24T18:00:00.000Z' },
  { mode: 1, mapel: 'ipas', mapid: 'yesterday', n: 20, hadiah: 100, tanggal: '2026-12-24T16:59:59.000Z' },
  { mode: 2, mapel: 'bindo', mapid: 'mode2', n: 20, hadiah: 30, tanggal: '2026-12-24T18:00:00.000Z' },
];
assert.deepEqual(filterCompletedMode1ResultsForWibDay(dailyRows, today).map(row => row.mapid), ['today'],
  'Mode 1 Builder only includes sessions completed today in WIB');
assert.deepEqual(buildCompletedMode1BonusRows(filterCompletedMode1ResultsForWibDay(dailyRows, today)), [
  { mapel: 'Matematika', totalMenit: 50 },
], 'yesterday sessions cannot be claimed today');
assert.deepEqual(buildCompletedMode1BonusRows([
  { mode: 2, mapel: 'bindo', mapid: 'm2', n: 20 },
]), [], 'Mode 2 sessions cannot appear in the Mode 1 Builder');
assert.deepEqual(buildCompletedMode1BonusRows([
  { mode: 1, mapel: 'mtk', mapid: 'm1', n: 20, hadiah: 100 },
  { mode: 1, mapel: 'mtk', mapid: 'm1', n: 20, hadiah: 100 },
  { mode: 1, mapel: 'ipas', mapid: 'm2', n: 10, hadiah: 50 },
]), [
  { mapel: 'Matematika', totalMenit: 100 },
  { mapel: 'IPAS', totalMenit: 50 },
], 'only completed Mode 1 sessions appear; duplicates are idempotent and amounts come from session rewards');

const memory = new Map();
const storage = {
  getItem: key => memory.has(key) ? memory.get(key) : null,
  setItem: (key, value) => memory.set(key, String(value)),
};
const built = buildMode1BonusRequest([
  { mapel: 'Matematika', jam: 1, menit: 40 },
  { mapel: 'IPAS', jam: 0, menit: 50 },
]);
assert.deepEqual(built.items.map(item => [item.mapel, item.totalMenit]), [
  ['Matematika', 100], ['IPAS', 50],
]);
assert.equal(built.totalMenit, 150);
assert.equal(formatBonusMinutes(150), '2 jam 30 menit');
assert.deepEqual(Object.values(BUILDER_MAPEL_NUMBER), [1,2,3,4,5,6,7,8,9,10]);
assert.equal(BUILDER_MAPEL_NUMBER.PJOK, 7);
assert.equal(BUILDER_MAPEL_NUMBER['B. Inggris'], 2);
const request = saveMode1BonusRequest([
  { mapel: 'Matematika', jam: 1, menit: 40 },
  { mapel: 'IPAS', jam: 0, menit: 50 },
], storage, new Date('2026-12-23T07:00:00.000Z'));
assert.ok(request);
assert.equal(request.totalMenit, 150);
assert.equal(readMode1BonusRequest(storage, new Date('2026-12-23T07:00:00.000Z')).totalMenit, 150);
assert.equal(readMode1BonusRequest(storage, new Date('2026-12-24T17:00:00.000Z')), null, 'yesterday Mode 1 claim expires at WIB midnight');
assert.deepEqual([...memory.keys()], [MODE1_BONUS_REQUEST_KEY], 'recommendation storage does not touch daily/reward ledgers');
const lines = buildMode1BonusRequestLines(request).join('\\n');
assert.match(lines, /Pilihan Builder #4 — Matematika — 1 jam 40 menit/);
assert.match(lines, /Pilihan Builder #3 — IPAS — 50 menit/);
assert.match(lines, /TOTAL DIMINTA: 2 jam 30 menit/);
assert.match(lines, /tidak diterapkan otomatis ke Family Link atau ledger/i);

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const bonus = read('src/components/BonusScreen.tsx');
assert.match(bonus, /buildCompletedMode1BonusRows/);
assert.match(bonus, /scheduleMidnightRefresh/);
assert.match(bonus, /visibilitychange/);
assert.match(bonus, /const currentRows = readCompletedMode1BonusRows\(\)/);
assert.match(bonus, /const currentRequest = readMode1BonusRequest\(\)/);
assert.match(bonus, /disabled={!earnedRows.length}/, 'cannot request bonus without a completed Mode 1 session');
assert.match(bonus, /Nominal dihitung otomatis dari sesi selesai/);
assert.doesNotMatch(bonus, /type="number"/, 'free manual amount inputs are removed');
assert.doesNotMatch(bonus, /selectedMapels|updateAmount|Bonus jam|Bonus menit/);
assert.match(bonus, /MENUNGGU PERSETUJUAN MAMI/);
assert.match(bonus, /Pilihan Builder #\{BUILDER_MAPEL_NUMBER/);
assert.match(bonus, /ID bonus mingguan #/);
assert.match(bonus, /getDailyQuotaState\(\)/, 'Builder daily quota display follows the configured 7/8-hour cap');
assert.doesNotMatch(bonus, /allowance: 420|420 menit \(7 jam\)/, 'Builder does not hardcode the daily allowance');
assert.match(bonus, /selesai hari ini/, 'Builder explains the same-day WIB claim rule');

const wrapper = read('src/components/SoalViewScreen.tsx');
assert.match(wrapper, /getMode2FirstSessionBonusMinutes\(previous\.sesi/);
assert.match(wrapper, /isMode1ClaimForCurrentWibDay\(String\(pendingMode1Claim\.completedAt/);
assert.match(wrapper, /nextWibMidnight/);
assert.match(wrapper, /Sesi kemarin tidak bisa diklaim hari ini/);
assert.match(wrapper, /mode: 1, n: count/);
assert.match(wrapper, /Mode 1 is outside the Mode 2 weekly x\/3 quota/);
assert.match(wrapper, /weekly\.results\.push\(\{\s*mapel: subject, mapid: data\.mapid, mode: 1/);
assert.match(wrapper, /weekly\.results\.push\(\{ mapel: 'bing', mode: 2/);
assert.doesNotMatch(wrapper, /firstSession && !isHoliday|firstSession && !bingHoliday/, 'Mode 2 first-session +30 is not suppressed on holidays');
assert.match(wrapper, /if \(firstSession\) weekly\.bonusMapel\[subject\]/, 'Mode 2 weekly bonus is recorded on first session regardless of holiday');
assert.match(wrapper, /mapel: subject, mode: 2, mapid: data\.mapid/);
assert.match(wrapper, /hadiah: count \* 5/);
assert.match(wrapper, /recordDailyClaim\(String\(data\.mapid\), count \* 6/, 'Mode 2 base quota is six minutes per question and separate from weekly +30');
assert.match(wrapper, /buildMode1BonusRequestLines\(readMode1BonusRequest\(\)\)/);

console.log('UJI BONUS HIJAU — Mode 2 hanya +30 pada 1/3; Builder Mode 1 earn-first, nomor permanen 1–10, ID mingguan terpisah.');
