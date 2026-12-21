import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const banks = ['bing', 'bindo', 'ppkn', 'pjok', 'ipas', 'mtk', 'pabd', 'potek', 'sbdp', 'pem-literasi'];
const expectedTypes = { PG: 40, BS: 30, IS: 20, MM: 15, UU: 15 };
const expectedLevels = { mudah: 36, sedang: 60, menantang: 24 };

function readArray(source, name, bank) {
  const matchIndex = source.indexOf('const ' + name + '=[' );
  const match = matchIndex >= 0 ? { index: matchIndex } : null;
  assert.ok(match, bank + ': array ' + name + ' ditemukan');
  const start = source.indexOf('[', match.index);
  let depth = 0, quote = '', escaped = false, end = -1;
  for (let i = start; i < source.length; i += 1) {
    const char = source[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === quote) quote = '';
      continue;
    }
    if (char === '"' || char === "'" || char === String.fromCharCode(96)) { quote = char; continue; }
    if (char === '[') depth += 1;
    else if (char === ']') { depth -= 1; if (depth === 0) { end = i; break; } }
  }
  assert.ok(end > start, bank + ': array ' + name + ' tertutup dengan benar');
  return Function('"use strict"; return (' + source.slice(start, end + 1) + ');')();
}

for (const bank of banks) {
  const source = readFileSync(new URL('../public/bank-soal/bank-soal-' + bank + '-kelas4-new.html', import.meta.url), 'utf8');
  const arrays = Object.fromEntries(Object.keys(expectedTypes).map((name) => [name, readArray(source, name, bank)]));
  assert.ok(source.includes('it.pairs.every(p=>st.pairs[p[0]]===p[1])'), bank + ': validasi menjodohkan membaca kunci dari data soal');
  assert.ok(!source.includes('st.pairs.every('), bank + ': state pasangan tidak diperlakukan sebagai array');
  const counts = Object.fromEntries(Object.entries(arrays).map(([name, values]) => [name, values.length]));
  assert.deepEqual(counts, expectedTypes, bank + ': komposisi lima tipe soal');
  const rows = Object.entries(arrays).flatMap(([type, values]) => values.map((row) => ({ type, row })));
  assert.equal(rows.length, 120, bank + ': total harus tepat 120');

  const levels = { mudah: 0, sedang: 0, menantang: 0 };
  const ids = new Set();
  const questionTexts = new Set();
  for (const entry of rows) {
    const type = entry.type, row = entry.row;
    const id = row[0], level = row[1], question = row[3], answerData = row[4], answerKey = row[5];
    assert.ok(id && question && question.trim(), bank + '/' + id + ': ID dan pertanyaan tidak kosong');
    assert.ok(Object.hasOwn(levels, level), bank + '/' + id + ': tingkat kesulitan valid');
    levels[level] += 1;
    assert.ok(!ids.has(id), bank + '/' + id + ': ID tidak boleh berulang');
    ids.add(id);
    const textKey = type + '|' + question.trim().toLocaleLowerCase('id-ID');
    assert.ok(!questionTexts.has(textKey), bank + '/' + id + ': teks soal duplikat dalam tipe ' + type);
    questionTexts.add(textKey);

    if (type === 'PG' || type === 'IS') {
      assert.ok(Array.isArray(answerData) && answerData.length === 4, bank + '/' + id + ': harus punya 4 opsi');
      assert.equal(new Set(answerData).size, 4, bank + '/' + id + ': opsi harus unik');
      assert.ok(Number.isInteger(answerKey) && answerKey >= 0 && answerKey < 4, bank + '/' + id + ': indeks kunci valid');
      assert.ok(answerData[answerKey], bank + '/' + id + ': kunci jawaban tersedia');
    } else if (type === 'BS') {
      assert.equal(typeof answerData, 'boolean', bank + '/' + id + ': kunci benar/salah boolean');
    } else if (type === 'MM') {
      assert.ok(Array.isArray(answerData) && answerData.length === 4, bank + '/' + id + ': tepat 4 pasangan');
      assert.equal(new Set(answerData.map((pair) => pair[0])).size, 4, bank + '/' + id + ': sisi kiri pasangan unik');
      assert.equal(new Set(answerData.map((pair) => pair[1])).size, 4, bank + '/' + id + ': sisi kanan pasangan unik');
    } else if (type === 'UU') {
      assert.ok(Array.isArray(answerData) && answerData.length >= 3, bank + '/' + id + ': minimal 3 langkah urutan');
      assert.ok(answerData.every((token) => typeof token === 'string' && token.trim()), bank + '/' + id + ': setiap token urutan terisi');
    }
  }
  assert.deepEqual(levels, expectedLevels, bank + ': komposisi kesulitan 36/60/24');
  assert.equal(ids.size, 120, bank + ': 120 ID unik');
  console.log('AUDIT BANK LULUS: ' + bank + ' — 120 soal, 5 tipe, level 36/60/24, tanpa ID/pertanyaan duplikat.');
}
