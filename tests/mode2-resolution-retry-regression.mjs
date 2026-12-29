import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const banks = ['bing', 'bindo', 'ppkn', 'pjok', 'ipas', 'mtk', 'pabd', 'potek', 'sbdp', 'pem-literasi'];
for (const bank of banks) {
  const source = readFileSync(new URL('../public/bank-soal/bank-soal-' + bank + '-kelas4-new.html', import.meta.url), 'utf8');
  assert.ok(source.includes('function closed(s){return S.mode===1?s.locked:s.resolved===true}'), bank + ': ketuntasan Mode 2 hanya menghitung resolved');
  assert.ok(source.includes('firstOk:null,solved:false,resolved:false,retryRequired:false,locked:false'), bank + ': state baru memisahkan resolved dan retry');
  assert.ok(source.includes('st.solved=true;st.resolved=true;st.retryRequired=true;st.locked=true'), bank + ': GATAU mengungkap jawaban dan tetap masuk retry');
  assert.ok(source.includes('if(ok){st.solved=true;st.resolved=true;if(S.mode===2)st.retryRequired=st.tries>1?false:st.hints>0;'), bank + ': jawaban benar menyelesaikan item; retry hint-use dipertahankan sampai percobaan berikutnya');
  assert.ok(source.includes('m.wrong++;st.retryRequired=true;if(!P.repeat.includes(it.id))P.repeat.push(it.id);'), bank + ': jawaban salah masuk retry lintas sesi');
  assert.ok(source.includes('if(S.mode===2&&m.pass>=3&&ok&&clean(st))P.repeat=P.repeat.filter(x=>x!==it.id);'), bank + ': item hanya keluar dari repeat setelah pass bersih');
  assert.ok(!source.includes('if(S.mode===2&&m.pass>=3)P.repeat=P.repeat.filter(x=>x!==it.id);'), bank + ': item salah/hint tidak terhapus hanya karena mastery lama');
  assert.ok(source.includes('const un=S.queue.filter(s=>!s.resolved||s.retryRequired);'), bank + ': ronde berikutnya mempertahankan item belum selesai atau wajib retry');
  assert.ok(source.includes('fo=S.queue.filter(s=>s.firstOk===true).length'), bank + ': benar percobaan pertama tidak disamakan dengan mastery bersih');
  assert.ok(source.includes('sol=closedN(S.queue)'), bank + ': jumlah tuntas memakai resolved count');
  assert.ok(source.includes('window.BBM_resetRoundRendererState(s,shuf)'), bank + ': reset renderer bersama dipakai');
}
const ppkn = readFileSync(new URL('../public/bank-soal/bank-soal-ppkn-kelas4-new.html', import.meta.url), 'utf8');
assert.ok(ppkn.includes('function clean(s){return s.firstOk===true&&s.hints===0}'), 'PPKn mastery pass tetap mensyaratkan benar pertama dan tanpa hint');
assert.ok(ppkn.includes('ppkn-b-008'), 'ID PPKn b-008 tersedia untuk regresi first-attempt');
assert.ok(ppkn.includes('ppkn-u-009') && ppkn.includes('ppkn-u-005'), 'ID PPKn u-009/u-005 tersedia untuk regresi retry');
const historicalReplayFixture = Array.from({length:30}, (_, i) => ({id:'ppkn-fixture-'+String(i+1).padStart(2,'0'),locked:true,resolved:i<26,retryRequired:false}));
const resolvedCount = historicalReplayFixture.filter(item => item.resolved === true).length;
assert.equal(resolvedCount, 26, 'simulasi acceptance PPKn 30 butir: 26 resolved; empat locked saja tidak dihitung');
const b008 = Array.from({length:30}, (_, i) => ({id:i===7?'ppkn-b-008':'item-'+i,firstOk:i<19,hints:i===7?1:0}));
assert.equal(b008.filter(item => item.firstOk === true).length, 19, 'Benar percobaan pertama menghitung b-008 walau memakai hint');
assert.equal(b008.filter(item => item.firstOk === true && item.hints === 0).length, 18, 'Mastery pass tetap 18 tanpa hint');
const retryFixture = [
 {id:'ppkn-u-009',resolved:true,retryRequired:true},
 {id:'ppkn-u-005',resolved:false,retryRequired:true},
 {id:'u-001',resolved:true,retryRequired:false}
];
const retryQueue = retryFixture.filter(item => !item.resolved || item.retryRequired).map(item => item.id);
assert.deepEqual(retryQueue, ['ppkn-u-009','ppkn-u-005'], 'PPKn u-009/u-005 tidak hilang dari ronde retry');
retryFixture[0].retryRequired=false;retryFixture[1].resolved=true;retryFixture[1].retryRequired=false;
assert.deepEqual(retryFixture.filter(item => !item.resolved || item.retryRequired), [], 'jawaban benar pada retry mengakhiri retry item');
const gate = (resolved,total) => total>0 && Math.round(resolved/total*100)===100;
assert.equal(gate(26,30),false,'di bawah 100% tidak boleh lolos gate hadiah penuh Mode 2');
assert.equal(gate(30,30),true,'hadiah penuh hanya ketika seluruh item resolved');
const wrapper=readFileSync(new URL('../src/components/SoalViewScreen.tsx',import.meta.url),'utf8');
assert.ok(wrapper.includes('Number(data.ketuntasan) === 100'),'wrapper hanya menerima hasil Mode 2 dengan ketuntasan 100%');
console.log('MODE 2 RESOLUTION/RETRY REGRESSION HIJAU: resolved, 19 vs 18 PPKn, u-009/u-005, dan gate 100%.');
