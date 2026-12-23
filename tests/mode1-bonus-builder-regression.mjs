import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BUILDER_MAPEL_NUMBER } from '../src/data/constants.ts';
import {
  MODE1_BONUS_REQUEST_KEY,
  buildMode1BonusRequest,
  buildMode1BonusRequestLines,
  formatBonusMinutes,
  readMode1BonusRequest,
  saveMode1BonusRequest,
} from '../src/utils/mode1BonusRequest.ts';

const memory = new Map();
const storage = {
  getItem: key => memory.has(key) ? memory.get(key) : null,
  setItem: (key, value) => memory.set(key, String(value)),
};
const built = buildMode1BonusRequest([
  { mapel: 'B. Inggris', jam: 1, menit: 15 },
  { mapel: 'Matematika', jam: 0, menit: 45 },
  { mapel: 'IPAS', jam: 0, menit: 0 },
]);
assert.deepEqual(built.items.map(item => [item.mapel, item.totalMenit]), [
  ['B. Inggris', 75],
  ['Matematika', 45],
]);
assert.equal(built.totalMenit, 120);
assert.equal(formatBonusMinutes(120), '2 jam');
assert.deepEqual(Object.values(BUILDER_MAPEL_NUMBER), [1,2,3,4,5,6,7,8,9,10]);
assert.equal(BUILDER_MAPEL_NUMBER.PJOK, 7, 'PJOK keeps permanent Builder number 7');
assert.equal(BUILDER_MAPEL_NUMBER['B. Inggris'], 2, 'B. Inggris keeps permanent Builder number 2');
assert.equal(buildMode1BonusRequest([]).totalMenit, 0);
assert.equal(buildMode1BonusRequest([{ mapel: 'PPKn', jam: 0, menit: 60 }]).totalMenit, 59);

const request = saveMode1BonusRequest([
  { mapel: 'B. Inggris', jam: 1, menit: 15 },
  { mapel: 'Matematika', jam: 0, menit: 45 },
], storage, new Date('2026-12-23T07:00:00.000Z'));
assert.ok(request);
assert.equal(request.status, 'REKOMENDASI_MENUNGGU_PERSETUJUAN');
assert.equal(request.totalMenit, 120);
assert.equal(readMode1BonusRequest(storage).totalMenit, 120);
assert.deepEqual([...memory.keys()], [MODE1_BONUS_REQUEST_KEY], 'recommendation storage must not touch daily or reward ledgers');

const lines = buildMode1BonusRequestLines(request).join('\n');
assert.match(lines, /Pilihan Builder #2 — B\. Inggris — 1 jam 15 menit/);
assert.match(lines, /Pilihan Builder #4 — Matematika — 45 menit/);
assert.match(lines, /TOTAL DIMINTA: 2 jam \(120 menit\)/);
assert.match(lines, /tidak diterapkan otomatis ke Family Link atau ledger/i);

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const app = read('src/App.tsx');
assert.match(app, /getDailyQuotaState\(\)/, 'quota notice reads the existing daily quota state');
assert.match(app, /Number\(quota\.remaining\) > 0/, 'notice is triggered only when remaining quota reaches zero');
assert.match(app, /aria-modal="true"/, 'quota notice is a full-screen modal');
assert.match(app, /Buka Mode 1/);
assert.match(app, /Nanti saja/);
assert.match(app, /MODE1_QUOTA_NOTICE_SEEN_KEY/, 'dismissal is date-scoped and separate from quota/reward ledger');

const bonus = read('src/components/BonusScreen.tsx');
assert.match(bonus, /MAPEL\.map/, 'builder exposes the full subject list');
assert.match(bonus, /Pilihan Builder #\\{BUILDER_MAPEL_NUMBER\\[item\\.nama\\]\\}/, 'builder choices show stable numbers and names');
assert.match(bonus, /type="checkbox"/, 'multiple subjects can be selected');
assert.match(bonus, /Bonus jam/);
assert.match(bonus, /Bonus menit/);
assert.match(bonus, /saveMode1BonusRequest/, 'builder persists only a recommendation record');
assert.match(bonus, /MENUNGGU PERSETUJUAN MAMI/);
assert.match(bonus, /ID bonus mingguan #/ , 'weekly ledger entries are labelled as weekly IDs');
assert.match(bonus, /Pilihan Builder #\\\{BUILDER_MAPEL_NUMBER/, 'builder labels use the permanent Builder mapping');
assert.match(bonus, /Mulai Latihan Mode 1/);

const modeMenu = read('src/components/ModeScreen.tsx');
assert.match(modeMenu, /Ajukan Bonus Time Mode 1/, 'builder is accessible from the Mode 1 menu');

const wrapper = read('src/components/SoalViewScreen.tsx');
assert.match(wrapper, /buildMode1BonusRequestLines\(readMode1BonusRequest\(\)\)/, 'Mode 1 report reads the saved itemized recommendation');
assert.match(wrapper, /Number\(active\?\.mode\) === 1/, 'recommendation is appended only for Mode 1 results');
assert.match(wrapper, /REKOMENDASI BONUS TIME MODE 1/, 'WA/result report identifies the request as recommendation only');

console.log('UJI MODE 1 BONUS MULTI-MAPEL + NOMOR BUILDER PERMANEN HIJAU — nomor stabil, label pilihan dan WA, trigger kuota, tanpa auto-apply.');
