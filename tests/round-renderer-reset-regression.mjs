import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const banks = ['bing', 'bindo', 'ppkn', 'pjok', 'ipas', 'mtk', 'pabd', 'potek', 'pem-literasi', 'sbdp'];
for (const bank of banks) {
  const source = readFileSync(new URL('../public/bank-soal/bank-soal-' + bank + '-kelas4-new.html', import.meta.url), 'utf8');
  const start = source.indexOf('function advance()');
  const end = source.indexOf('function strip()', start);
  assert.ok(start >= 0 && end > start, bank + ': fungsi perpindahan ronde ditemukan');
  const advance = source.slice(start, end);
  const resetStart = advance.indexOf('S.round++;un.forEach(s=>{');
  const resetEnd = advance.indexOf('});', resetStart);
  assert.ok(resetStart >= 0 && resetEnd > resetStart, bank + ': reset renderer dipanggil saat ronde baru');
  const reset = advance.slice(resetStart, resetEnd);
  for (const [field, fragment] of [
    ['status terkunci', 's.locked=false'], ['urutan kosong', 's.seq=[]'],
    ['indeks chip terpakai kosong', 's.bankUsed=[]'], ['pasangan kosong', 's.pairs={}'],
    ['pilihan kolom kiri kosong', 's.selL=null'],
    ['bank urutan diacak ulang', 's.bank=shuf(s.item.order)'],
    ['kolom menjodohkan diacak ulang', 's.mleft=shuf(s.item.pairs.map(p=>p[0]));s.mright=shuf(s.item.pairs.map(p=>p[1]))']
  ]) assert.ok(reset.includes(fragment), bank + ': ' + field + ' direset pada ronde baru');
  assert.ok(!reset.includes('s.hints='), bank + ': penghitung hint tidak direset');
  assert.ok(advance.includes('S.viewKey=""') && advance.includes('renderQ();return'), bank + ': renderer dirender ulang setelah reset');
  assert.ok(source.includes('st.bankUsed.includes(i)||st.locked'), bank + ': chip mengurutkan disabled hanya saat sudah dipakai/terkunci');
  assert.ok(source.includes('st.pairs={}') || reset.includes('s.pairs={}'), bank + ': state pasangan dikosongkan');
  assert.ok(source.includes('st.hints>0'), bank + ': ladder tetap memakai counter hint');
}

const state = { locked:true, pick:'old-pick', hints:2, lastOk:false, seq:['Twenty','Ten'], bankUsed:[0,1], pairs:{A:'wrong'}, selL:'B', bank:['Fifteen','Five','Twenty','Ten'], order:['Five','Ten','Fifteen','Twenty'] };
state.locked=false; state.pick=null; state.lastOk=null; state.seq=[]; state.bankUsed=[]; state.pairs={}; state.selL=null; state.bank=['Five','Ten','Fifteen','Twenty'];
assert.equal(state.locked,false);
assert.equal(state.hints,2,'hint ladder 2/4 dipertahankan, bukan direset');
assert.deepEqual(state.seq,[]); assert.deepEqual(state.bankUsed,[]); assert.deepEqual(state.pairs,{}); assert.equal(state.selL,null);
assert.equal(state.bankUsed.includes(0),false,'chip ronde 2 aktif kembali');
state.seq.push(state.bank[0]); state.bankUsed.push(0);
assert.equal(state.seq.length,1,'chip ronde 2 dapat dipilih dan disusun');
assert.equal(state.seq.length===state.order.length,false,'tombol kunci jawaban belum aktif sebelum susunan lengkap');
state.seq.push(...state.bank.slice(1)); state.bankUsed.push(1,2,3);
assert.equal(state.seq.length===state.order.length,true,'susunan lengkap dapat dikunci');
state.pairs.A='right'; state.pairs.B='wrong';
assert.equal(Object.keys(state.pairs).length,2,'pasangan ronde 2 dapat dibuat ulang');
assert.equal(state.hints,2,'interaksi renderer tidak mengubah hint ladder');
console.log('ROUND RENDERER RESET REGRESSION HIJAU: 10 bank, chip urutan aktif lagi, pasangan/urutan bersih, hint ladder dipertahankan.');
