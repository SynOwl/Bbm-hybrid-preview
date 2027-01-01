import assert from 'node:assert/strict';
import { buildMonthlyUsageItems, getMonthlySubjectCounts } from '../src/utils/monthlyUsage.ts';

const rows = [
  ['2026-12-10','PABD',30,'pabdk9des26'],
  ['2026-12-10','PPKn',0,'pkn-n30-20261210'],
  ['2026-12-11','B. Indonesia',30,'bindo-n30-m2-20261211-1204'],
  ['2026-12-11','POTEK',30,'potek-n30-m2-20261211-1934'],
  ['2026-12-11','POTEK',5,'potek-n5-m2-20261211-2043'],
  ['2026-12-12','B. Inggris',15,'bing-n15-m2-20261212-1249'],
  ['2026-12-13','POTEK',15,'potek-n15-m2-20261213-1559'],
  ['2026-12-13','POTEK',10,'potek-n10-m2-20261213-1847'],
  ['2026-12-14','B. Inggris',30,'bing-n30-m2-20261214-1038'],
  ['2026-12-14','B. Indonesia',30,'bindo-n30-m2-20261214-1425'],
  ['2026-12-14','POTEK',10,'potek-n10-m2-20261214-2026'],
  ['2026-12-15','B. Inggris',30,'bing-n'],
  ['2026-12-15','B. Indonesia',30,'bindo-n30-m2-20261215-1453'],
  ['2026-12-15','PJOK',10,'pjok-n10-m2-20261215-1849'],
  ['2026-12-16','B. Indonesia',30,'bindo-n30-m2-20261216-1004'],
  ['2026-12-16','PJOK',10,'pjok-n10-m2-20261216-1443'],
  ['2026-12-16','PJOK',10,'pjok-n10-m2-20261216-1615'],
  ['2026-12-17','PPKn',30,'ppkn-n'],
  ['2026-12-17','PABD',30,'pabd-n'],
  ['2026-12-17','PPKn',10,'ppkn-n-1'],
  ['2026-12-18','B. Inggris',30,'bing-n-1'],
  ['2026-12-18','PABD',30,'pabd-n-1'],
  ['2026-12-18','PPKn',10,'ppkn-n-2'],
  ['2026-12-19','PABD',30,'pabd-n-2'],
  ['2026-12-19','IPAS',30,'ipas-pending-1797661916212'],
  ['2026-12-19','IPAS',10,'ipas-pending-1797674747244'],
  ['2026-12-20','IPAS',10,'ipas-pending-1797770818191'],
  ['2026-12-21','B. Indonesia',30,'bindo-n30-m2-20261221-114337073'],
  ['2026-12-21','B. Indonesia',30,'bindo-n30-m2-20261221-164836906'],
  ['2026-12-22','PJOK',30,'pjok-n30-m2-20261222-1018'],
  ['2026-12-22','PPKn',30,'ppkn-n30-m2-20261222-135052'],
  ['2026-12-23','PABD Kristen',30,'pabd-n30-m2-20261223032221'],
  ['2026-12-23','PABD Kristen',30,'pabd-n30-m2-20261223072452'],
  ['2026-12-23','B. Indonesia',10,'bindo-n10-m2-20261223-183556758'],
  ['2026-12-24','IPAS',10,'ipas-n10-m2-20261224132310'],
  ['2026-12-25','PABD Kristen',10,'pabd-n10-m2-20261225021727'],
  ['2026-12-27','POTEK',25,'potek-n25-m2-20261227182518'],
  ['2026-12-28','PABD Kristen',30,'pabd-n30-m2-20261228045722'],
  ['2026-12-28','PABD Kristen',30,'pabd-n30-m2-20261228092917'],
  ['2026-12-29','PPKn',30,'ppkn-n30-m2-20261229-101545'],
  ['2026-12-29','PABD Kristen',30,'pabd-n30-m2-20261229072544'],
].map(([day, mapel, jumlahSoal, id]) => ({
  id, mapel, jumlahSoal, waktu: day + 'T12:00:00+07:00', jenis: 'Belajar'
}));

const result = buildMonthlyUsageItems(rows, '2026-12');
const counts = getMonthlySubjectCounts(result);
assert.equal(rows.length, 41);
assert.equal(result.length, 37, 'zero-question and pending rows are excluded from completed sessions');
assert.equal(result.reduce((sum, row) => sum + row.jumlahSoal, 0), 850, 'completed question total is 850');
assert.equal(counts.length, 10, 'all ten subjects are always represented');
assert.deepEqual(counts.find((x) => x.mapel === 'PABD'), { mapel: 'PABD', sesi: 10, soal: 280 });
assert.deepEqual(counts.find((x) => x.mapel === 'B. Indonesia'), { mapel: 'B. Indonesia', sesi: 7, soal: 190 });
assert.deepEqual(counts.find((x) => x.mapel === 'IPAS'), { mapel: 'IPAS', sesi: 1, soal: 10 });
assert.deepEqual(counts.find((x) => x.mapel === 'PPKn'), { mapel: 'PPKn', sesi: 5, soal: 110 });
assert.deepEqual(counts.find((x) => x.mapel === 'Matematika'), { mapel: 'Matematika', sesi: 0, soal: 0 });
assert.deepEqual(counts.find((x) => x.mapel === 'Pem. Literasi'), { mapel: 'Pem. Literasi', sesi: 0, soal: 0 });
assert.deepEqual(counts.find((x) => x.mapel === 'SBdP'), { mapel: 'SBdP', sesi: 0, soal: 0 });

const withDuplicate = buildMonthlyUsageItems([...rows, { ...rows[2] }], '2026-12');
assert.equal(withDuplicate.length, 37, 'duplicate stable session IDs count only once');
assert.equal(result.find((x) => x.id === 'pabd-n')?.stableId, 'legacy:pabd:20261217:30');
assert.equal(result.find((x) => x.id === 'ppkn-n-1')?.stableId, 'legacy:ppkn:20261217:10');
assert.equal(buildMonthlyUsageItems([{ ...rows[2], status: 'PENDING', id: 'another-id' }], '2026-12').length, 0);
assert.equal(buildMonthlyUsageItems([{ ...rows[2], id: 'ipas-pending-session' }], '2026-12').length, 0);
assert.equal(buildMonthlyUsageItems([{ ...rows[2], jumlahSoal: 0 }], '2026-12').length, 0);
assert.equal(buildMonthlyUsageItems(rows, '2027-01').length, 0);

console.log('MONTHLY RECAP REGRESSION PASS — 37 completed sessions / 850 questions, all 10 subjects, PABD merged, legacy IDs stable, pending and zero-question rows excluded.');
