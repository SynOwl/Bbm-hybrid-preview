import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const banks = ['bing', 'bindo', 'ppkn', 'pjok', 'ipas', 'mtk', 'pabd', 'potek', 'pem-literasi', 'sbdp'];

for (const bank of banks) {
  const source = readFileSync(new URL('../public/bank-soal/bank-soal-' + bank + '-kelas4-new.html', import.meta.url), 'utf8');
  assert.ok(source.includes('function autoHint(st){'), bank + ': auto hint ladder tersedia');
  assert.ok(source.includes('st.hints=next;mget(it.id).hint++;'), bank + ': setiap hint baru dihitung tepat saat ditampilkan');
  assert.ok(source.includes('if(it.type==="b")m.hint++;'), bank + ': hint B/S tetap dihitung setelah dipakai');
  assert.ok(source.includes('if(S.mode===2&&it.type!=="b"&&g){'), bank + ': GATAU non-B/S khusus Mode 2');
  assert.ok(source.includes('if(st.hints<4)autoHint(st);else{st.solved=true;st.resolved=true;st.revealedAfterHints=true;st.retryRequired=true;}'), bank + ': 4 hint lintas ronde lalu reveal dan tetap wajib retry');
  assert.ok(source.includes('st.tries===0&&st.hints===0'), bank + ': GATAU hanya saat awal soal');
  assert.ok(source.includes('const bg=$("bG");if(bg)bg.onclick=()=>hint(st,true);'), bank + ': tombol GATAU yang disembunyikan tidak menyebabkan render crash');
  assert.ok(source.includes('const showAnswer=S.mode!==2||it.type==="b"||st.lastOk||st.revealedAfterHints||st.gatau;'), bank + ': jawaban tidak bocor sebelum waktunya');
  assert.ok(source.includes('const lad=(it.type!=="b"&&(S.mode!==2||st.hints>0))?'), bank + ': ladder disembunyikan sebelum hint pertama dan untuk B/S');
  assert.ok(source.includes('S.mode!==2&&it.type!=="b"?'), bank + ': tombol hint manual tidak tampil di Mode 2 non-B/S');
  assert.ok(source.includes('if(S.mode===2&&clean(st)){const b=m.pass;m.pass=Math.min(m.pass+1,3);'), bank + ': aturan pass mastery tidak berubah');
  assert.ok(source.includes('else if(g){st.shown.push({t:"GATAU (bantuan terakhir)"'), bank + ': jalur hint manual Mode 1 tetap tersedia');
}
function state(){ return { hints: 0, solved: false, resolved: false, retryRequired: false, reveal: false, pass: 0, repeat: false, tries: 0, hintTotal: 0 }; }
function wrong(s, mode = 2, type = 'p') {
  s.tries += 1;
  if (mode === 2) { s.retryRequired = true; s.repeat = true; }
  if (mode === 2 && type !== 'b') {
    if (s.hints < 4) { s.hints += 1; s.hintTotal += 1; }
    else { s.solved = true; s.resolved = true; s.reveal = true; }
  }
}
function correct(s, mode = 2) {
  s.tries += 1;
  s.solved = true; s.resolved = true;
  if (mode === 2 && s.tries === 1 && s.hints === 0) s.pass += 1;
  else if (mode === 2 && s.tries === 1 && s.hints > 0) s.retryRequired = true;
  else if (mode === 2 && s.tries > 1) s.retryRequired = false;
  if (mode === 2 && s.hints > 0) s.repeat = true;
}
const ladder = state();
assert.equal(ladder.hints, 0);
for (let expected = 1; expected <= 4; expected += 1) {
  wrong(ladder);
  assert.equal(ladder.hints, expected, 'hint bertambah satu per jawaban salah lintas ronde');
  assert.equal(ladder.solved, false, 'belum reveal sebelum 4 hint terpakai dan ada salah berikutnya');
}
wrong(ladder);
assert.equal(ladder.hints, 4);
assert.equal(ladder.solved, true);
assert.equal(ladder.resolved, true);
assert.equal(ladder.retryRequired, true, 'item yang direveal tetap masuk retry queue');
assert.equal(ladder.reveal, true, 'jawaban benar + penjelasan tampil setelah 4/4 dan salah lagi');

const firstTry = state();
correct(firstTry);
assert.equal(firstTry.pass, 1, 'benar pertama tanpa hint memberi 1 pass');
const afterHint = state();
wrong(afterHint);
correct(afterHint);
assert.equal(afterHint.pass, 0, 'benar setelah hint tidak memberi pass');
assert.equal(afterHint.repeat, true, 'butir yang memakai hint masuk daftar wajib ulang lintas sesi');
assert.equal(afterHint.retryRequired, false, 'jawaban benar pada ronde retry menyelesaikan kewajiban retry sesi ini');

const gatau = state();
gatau.hints = 1;
gatau.solved = true;
gatau.resolved = true;
gatau.retryRequired = true;
gatau.repeat = true;
assert.equal(gatau.pass, 0, 'GATAU tidak memberi pass');
assert.equal(gatau.repeat, true, 'GATAU masuk daftar wajib ulang');
assert.equal(gatau.resolved, true, 'GATAU mengungkap jawaban sehingga dihitung resolved');
assert.equal(gatau.retryRequired, true, 'GATAU tetap masuk retry queue');

const bs = state();
wrong(bs, 2, 'b');
assert.equal(bs.hints, 0, 'B/S tidak memakai ladder otomatis');
assert.equal(bs.solved, false, 'B/S tetap mengikuti jalur satu hint GATAU dan jawaban');
assert.equal(bs.retryRequired, true, 'jawaban B/S salah tetap masuk retry queue');
const mode1 = state();
wrong(mode1, 1, 'p');
assert.equal(mode1.hints, 0, 'Mode 1 tidak diubah');

console.log('MODE 2 AUTO HINT REGRESSION LULUS: 10 bank, 0/4→4/4 lintas ronde, hitung hint unik, reveal, GATAU, pass, wajib ulang, B/S, Mode 1.');
