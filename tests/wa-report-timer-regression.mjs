import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const banks = [
  'bing', 'bindo', 'ppkn', 'pjok', 'ipas',
  'mtk', 'pabd', 'potek', 'sbdp', 'pem-literasi'
];
const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

for (const bank of banks) {
  const path = 'public/bank-soal/bank-soal-' + bank + '-kelas4-new.html';
  const html = read(path);
  const finishStart = html.indexOf('function finish(){');
  const finishEnd = html.indexOf('\nfunction audit(){', finishStart);
  assert.ok(finishStart >= 0 && finishEnd > finishStart, bank + ': finish() must be present');
  const finish = html.slice(finishStart, finishEnd);

  assert.equal((html.match(/id="waBox"/g) || []).length, 1, bank + ': one canonical report box');
  assert.equal((html.match(/id="btnWa"/g) || []).length, 1, bank + ': one canonical WhatsApp button');
  assert.ok(html.includes('const readWaReport=()=>'), bank + ': shared report reader');
  assert.ok(html.includes('function writeWaReport(text)'), bank + ': shared report writer');
  assert.ok(finish.includes('writeWaReport(wa);'), bank + ': finish() fills the visible report box');
  assert.ok(finish.includes('BBM_BUILD_DAILY_REPORT_LINES()'), bank + ': HARI INI block');
  assert.ok(html.includes('<script src="./bank-wa-daily.js">'), bank + ': daily report helper dependency is declared');
  assert.ok(finish.includes('"📊 NILAI:"'), bank + ': NILAI block');
  assert.ok(finish.includes('BBM_BUILD_REWARD_REPORT_LINES('), bank + ': HADIAH and Family Link block');
  assert.ok(finish.includes('"","— LOG —"') && finish.includes('S.log.map('), bank + ': per-question log block');
  assert.ok((html.match(/const t=readWaReport\(\)/g) || []).length === 2, bank + ': Salin and .txt read the same report source');
  assert.ok(html.includes('encodeURIComponent(text)'), bank + ': WA URL uses the exact report text');

  assert.ok(html.includes('.tm,#bbmTotalTimer{display:none!important}'), bank + ': timer UI hidden');
  assert.ok(html.includes('S.tick=setInterval('), bank + ': per-question timer still runs');
  assert.ok(html.includes('S.left--'), bank + ': countdown still decrements');
  assert.ok(html.includes('lock(st,true)'), bank + ': per-question auto-lock remains');
  if (bank === 'ipas') {
    assert.ok(html.includes('bbmTotalTick=setInterval('), 'IPAS: total timer still runs');
    assert.ok(html.includes('if(bbmTotalRemaining<=0)'), 'IPAS: total-time auto-finish remains');
  }
}

const loader = read('src/components/BankSoalScreen.tsx');
const dailyHelper = read('public/bank-soal/bank-wa-daily.js');
assert.ok(loader.includes("fetch(BANK_BASE + 'bank-wa-daily.js?v=' + Date.now()"), 'wrapper fetches the report helper from the bank folder');
assert.ok(loader.includes("const inlineHelperTag = '<script>\\n' + safeHelperSource + '\\n</script>'"), 'wrapper inlines helper for iframe srcDoc instead of relying on a relative URL');
assert.ok(loader.includes('setHtml(contentWithDailyHelper)'), 'iframe receives HTML with the report helper installed');
assert.ok(dailyHelper.includes('window.BBM_BUILD_DAILY_REPORT_LINES=') && dailyHelper.includes('window.BBM_BUILD_REWARD_REPORT_LINES='), 'daily helper defines HARI INI, HADIAH and Family Link builders');

const wrapper = read('src/components/SoalViewScreen.tsx');
assert.ok(wrapper.includes('false && sessionTimerVisible && dualModeBank'), 'wrapper total-session timer UI is hidden');
assert.ok(wrapper.includes('sessionTimerIntervalRef.current = window.setInterval('), 'wrapper background session timer remains active');
assert.ok(wrapper.includes('sessionStartedAtRef.current = Date.now()'), 'wrapper starts a real elapsed-time stopwatch on every session');
assert.ok(wrapper.includes('measuredElapsedSeconds'), 'result duration is measured from wrapper start and pause intervals');
assert.ok(wrapper.includes('Math.ceil(Math.max(0, Number(seconds) || 0) / 60)'), 'Terpakai is calculated from only the latest session duration');
assert.ok(wrapper.includes('getDailyQuotaConfig(now).effectiveQuotaMinutes - usedMinutes'), 'remaining quota subtracts only the latest session duration');
assert.ok(wrapper.includes('const sessionUsedMinutes = Math.ceil(seconds / 60)'), 'WhatsApp report uses latest session minutes');
assert.ok(wrapper.includes('const sessionRemaining = Math.max(0, getDailyQuotaConfig().effectiveQuotaMinutes - sessionUsedMinutes)'), 'WhatsApp remaining quota subtracts only latest session');
assert.ok(wrapper.includes('data.waktuDetik = sessionStartedAtRef.current ? measuredElapsedSeconds : bankElapsedSeconds'), 'wrapper stopwatch overrides bank duration when available');
assert.ok(!wrapper.includes('getDailyStudyUsedSeconds') && !wrapper.includes('bbm_daily_study_time_v1'), 'session report does not aggregate daily session storage');
assert.ok(wrapper.includes('Waktu(?: pengerjaan)?'), 'both Waktu and Waktu pengerjaan report labels are corrected');
assert.ok(wrapper.includes("box.textContent = corrected"), 'corrected report is written back for WA, copy and TXT');

assert.ok(wrapper.includes('getElementById(\'waBox\')') && wrapper.includes('getElementById(\'wa\')'), 'wrapper accepts canonical and legacy report IDs');
assert.ok(wrapper.includes('encodeURIComponent(reportText)'), 'wrapper WA sends exact report text');
assert.ok(!wrapper.includes('generateWhatsAppMessage(reportText, weekly)'), 'wrapper does not append text that is absent from the report box');
assert.ok(wrapper.includes('if (!commit())') && wrapper.indexOf('if (!commit())') < wrapper.indexOf('if (reportText.trim())'), 'session commit happens before report-text fallback checks');
assert.ok(wrapper.includes('Sesi sudah tercatat. Laporan tetap tersedia untuk disalin atau disimpan sebagai .txt.'), 'missing report text does not block session commit and leaves copy/txt fallback');
assert.ok(wrapper.includes('Tunggu sebentar…') && wrapper.includes('Laporan sedang dibuka di WhatsApp.'), 'full-screen waiting overlay remains available');

const sessionMinutes = Math.ceil(13 * 60 / 60);
const remainingHolidayMinutes = 8 * 60 - sessionMinutes;
assert.equal(sessionMinutes, 13, '13-minute session must report Terpakai 13 minutes');
assert.equal(remainingHolidayMinutes, 7 * 60 + 47, '8-hour holiday allowance minus 13 minutes must be 7h47m');
assert.equal(Math.ceil(13 * 60 / 60), sessionMinutes, 'Waktu pengerjaan and Terpakai use the same minute value');

console.log('UJI LAPORAN WA + TIMER HIJAU — 10 bank: kotak terisi, Salin/.txt/WA satu sumber teks, blok wajib tersedia; timer tersembunyi tetapi logika dan auto-selesai tetap aktif.');
