import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const banks = ['bing', 'bindo', 'ppkn', 'pjok', 'ipas', 'mtk', 'pabd', 'potek', 'pem-literasi', 'sbdp'];
const helper = readFileSync(new URL('../public/bank-soal/bank-round-renderer.js', import.meta.url), 'utf8');
const sandbox = { window: {} };
vm.runInNewContext(helper, sandbox);
const reset = sandbox.window.BBM_resetRoundRendererState;
assert.equal(typeof reset, 'function');
const shuffle = (values) => values.slice().reverse();
for (const bank of banks) {
  const source = readFileSync(new URL('../public/bank-soal/bank-soal-' + bank + '-kelas4-new.html', import.meta.url), 'utf8');
  const a = source.indexOf('function advance(){');
  const z = source.indexOf('function strip(){', a);
  assert.ok(a >= 0 && z > a, bank + ': advance tersedia');
  const advance = source.slice(a, z);
  const helperTag = source.indexOf('<script src="./bank-round-renderer.js"></script>');
  assert.ok(helperTag >= 0 && helperTag < a, bank + ': helper dimuat sebelum engine');
  assert.ok(advance.includes('S.round++;un.forEach(s=>window.BBM_resetRoundRendererState(s,shuf));'), bank + ': advance memakai reset bersama');
  assert.ok(!advance.includes('s.bankUsed=[]'), bank + ': reset lokal lama dihapus');
  const p = { item: { type: 'p', opts: ['A','B','C'], correct: 'A' }, locked: true, pick: 'B', lastOk: false, seq: ['old'], bankUsed: [0], pairs: { old:'pair' }, selL: 'old', hints: 2, tries: 2, firstOk: false, gatau: false, elim: ['B','A'] };
  reset(p, shuffle);
  assert.equal(p.locked, false); assert.equal(p.pick, null); assert.deepEqual(p.order, ['C','B','A']);
  assert.equal(p.seq.length, 0); assert.equal(p.bankUsed.length, 0); assert.equal(Object.keys(p.pairs).length, 0); assert.equal(p.selL, null);
  assert.deepEqual(p.elim, ['B']); assert.equal(p.hints, 2); assert.equal(p.tries, 2); assert.equal(p.firstOk, false); assert.equal(p.gatau, false);
  const i = { item: { type: 'i', opts: ['one','two'], correct: 'one' }, locked: true, pick: 'two', hints: 1 };
  reset(i, shuffle); assert.equal(i.pick, null); assert.equal(i.locked, false); assert.deepEqual(i.order, ['two','one']); assert.equal(i.hints, 1);
  const m = { item: { type: 'm', pairs: [['L1','R1'],['L2','R2']] }, locked: true, pairs: { L1:'R2' }, selL:'L2', hints: 3 };
  reset(m, shuffle); assert.equal(m.locked, false); assert.equal(Object.keys(m.pairs).length, 0); assert.equal(m.selL, null);
  assert.deepEqual(m.mleft, ['L2','L1']); assert.deepEqual(m.mright, ['R2','R1']); assert.equal(m.hints, 3);
  const u = { item: { type: 'u', order: ['first','second','third'] }, locked: true, seq: ['first','third'], bankUsed: [0,2], hints: 2 };
  reset(u, shuffle); assert.equal(u.locked, false); assert.equal(u.seq.length, 0); assert.equal(u.bankUsed.length, 0);
  assert.deepEqual(u.bank, ['third','second','first']); assert.equal(u.hints, 2);
  const b = { item: { type: 'b', correct: true }, locked: true, pick: false, hints: 0 };
  reset(b, shuffle); assert.equal(b.locked, false); assert.equal(b.pick, null);
}

const loader = readFileSync(new URL('../src/components/BankSoalScreen.tsx', import.meta.url), 'utf8');
assert.ok(loader.includes("fetch(BANK_BASE + 'bank-round-renderer.js?v=' + Date.now()"), 'iframe loader fetches the shared round renderer');
assert.ok(loader.includes("const inlineRendererTag = '<script>\\\\n' + safeRendererSource + '\\\\n</script>'"), 'iframe loader inlines renderer before bank engine');
assert.ok(loader.includes('const withoutRelativeHelpers = content'), 'iframe loader removes relative helper script dependencies');
assert.ok(loader.includes('setHtml(contentWithHelpers)'), 'iframe receives both helpers in srcDoc');
assert.ok(loader.includes('BBM_resetRoundRendererState ='), 'iframe loader verifies the required retry helper is present');

console.log('ROUND RENDERER RESET REGRESSION HIJAU: 10 bank memakai satu helper; PG/IS, MM, UU, BS; state bersih dan hint ladder terjaga.');
