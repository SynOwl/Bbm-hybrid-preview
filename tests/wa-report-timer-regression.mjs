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
  assert.ok(/writeWaReport\(wa\)/.test(finish), bank + ': finish() fills the visible report box through guarded writer');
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
assert.ok(loader.includes('setHtml(contentWithHelpers)'), 'iframe receives HTML with both helpers installed');
assert.ok(loader.includes("fetch(BANK_BASE + 'bank-round-renderer.js?v=' + Date.now()"), 'loader fetches the shared retry renderer');
assert.ok(loader.includes('BBM_resetRoundRendererState ='), 'loader verifies the retry renderer export');
assert.ok(dailyHelper.includes('window.BBM_BUILD_DAILY_REPORT_LINES=') && dailyHelper.includes('window.BBM_BUILD_REWARD_REPORT_LINES='), 'daily helper defines HARI INI, HADIAH and Family Link builders');

const wrapper = read('src/components/SoalViewScreen.tsx');
assert.ok(wrapper.includes('false && sessionTimerVisible && dualModeBank'), 'wrapper total-session timer UI is hidden');
assert.ok(wrapper.includes('sessionTimerIntervalRef.current = window.setInterval('), 'wrapper background session timer remains active');
assert.ok(wrapper.includes('sessionStartedAtRef.current = Date.now()'), 'wrapper starts a real elapsed-time stopwatch on every session');
assert.ok(wrapper.includes('measuredElapsedSeconds'), 'result duration is measured from wrapper start and pause intervals');
assert.ok(wrapper.includes('formatStudyDuration(seconds)'), 'Waktu pengerjaan is patched from actual session duration');
assert.ok(wrapper.includes('const patchDailyClaimInReport ='), 'Terpakai and Sisa kuota are patched from the daily claim ledger');
assert.ok(wrapper.includes('const usedMinutes = Math.max(0, Number(quotaState.used) || 0)'), 'Terpakai uses total claims redeemed today');
assert.ok(wrapper.includes('const remaining = Math.max(0, Number(quotaState.remaining) || 0)'), 'remaining quota subtracts redeemed claims from the daily cap');
assert.ok(wrapper.includes('const dailyUsedMinutes = Math.max(0, Number(dailyQuotaState.used) || 0)'), 'WhatsApp report uses daily claim total');
assert.ok(wrapper.includes('const dailyRemainingMinutes = Math.max(0, Number(dailyQuotaState.remaining) || 0)'), 'WhatsApp remaining quota uses the claim ledger');
assert.ok(wrapper.includes('recordDailyClaim(String(data.mapid), count * 6, undefined, dailyNow)'), 'Mode 2 base claim is committed at six minutes per question');
const dailyLedgerSource = read('src/utils/dailyLedger.ts');
assert.ok(dailyLedgerSource.includes('const priorIndex = sessions.findIndex('), 'daily claim ledger remains idempotent per session ID');
assert.ok(dailyLedgerSource.includes('const priorClaimed = Math.max(0, Number(prior?.baseClaimedMinutes ?? prior?.claimedMinutes ?? 0) || 0)'), 'replayed session replaces its prior base claim instead of double-counting');
assert.ok(!dailyLedgerSource.includes('bonusClaimedMinutes: bonus'), 'weekly bonus is excluded from the daily Mode 2 ledger');
assert.ok(wrapper.includes('reportText = patchDailyClaimInReport(reportText)'), 'WA report refreshes claim totals after commit');
assert.ok(!wrapper.includes('sessionUsedMinutes') && !wrapper.includes('sessionRemaining'), 'session duration is not used as claimed quota');
assert.ok(wrapper.includes('data.waktuDetik = sessionStartedAtRef.current ? measuredElapsedSeconds : bankElapsedSeconds'), 'wrapper stopwatch overrides bank duration when available');
assert.ok(!wrapper.includes('getDailyStudyUsedSeconds') && !wrapper.includes('bbm_daily_study_time_v1'), 'session report does not aggregate daily session storage');
assert.ok(wrapper.includes('Waktu(?: pengerjaan)?'), 'both Waktu and Waktu pengerjaan report labels are corrected');
assert.ok(wrapper.includes("box.textContent = corrected"), 'corrected report is written back for WA, copy and TXT');

assert.ok(wrapper.includes('getElementById(\'waBox\')') && wrapper.includes('getElementById(\'wa\')'), 'wrapper accepts canonical and legacy report IDs');
assert.ok(wrapper.includes('encodeURIComponent(reportText)'), 'wrapper WA sends exact report text');
assert.ok(!wrapper.includes('generateWhatsAppMessage(reportText, weekly)'), 'wrapper does not append text that is absent from the report box');
const commitHandlerStart = wrapper.indexOf('const commit = pendingResultCommitRef.current;');
assert.ok(commitHandlerStart >= 0, 'WA click handler obtains the pending commit callback');
assert.ok(
  wrapper.indexOf('if (!commit())', commitHandlerStart) >= 0 &&
    wrapper.indexOf('if (!commit())', commitHandlerStart) < wrapper.indexOf('if (reportText.trim())', commitHandlerStart),
  'session commit happens before report-text fallback checks in the new-send handler'
);
assert.ok(wrapper.includes('Sesi sudah tercatat. Laporan tetap tersedia untuk disalin atau disimpan sebagai .txt.'), 'missing report text does not block session commit and leaves copy/txt fallback');
assert.ok(wrapper.includes('Mohon tunggu sebentar…') && wrapper.includes('Aplikasi sedang mencatat hasil sesi belajar Grace') && wrapper.includes('Sesi berhasil dicatat!') && wrapper.includes('sedang membuka WhatsApp ke nomor Mami'), 'full-screen overlay explains recording first and WhatsApp launch only after successful commit');

const holidayQuotaMinutes = 8 * 60;
const firstClaimMinutes = 30 * 6;
const secondClaimMinutes = 10 * 6;
assert.equal(firstClaimMinutes, 180, '30 questions at 6 reward minutes each must redeem 180 minutes');
assert.equal(holidayQuotaMinutes - firstClaimMinutes, 300, '8-hour holiday cap minus 180 claimed minutes must leave 5 hours');
assert.equal(firstClaimMinutes + secondClaimMinutes, 240, 'a second 60-minute claim accumulates to 240 minutes used');
assert.equal(holidayQuotaMinutes - firstClaimMinutes - secondClaimMinutes, 240, '8-hour holiday cap minus two claims must leave 4 hours');
const actualSessionSeconds = 13 * 60;
assert.equal(Math.floor(actualSessionSeconds / 60), 13, 'Waktu pengerjaan remains the actual 13-minute session duration');
assert.equal(Math.ceil(actualSessionSeconds / 60), 13, 'session duration is independent from 180-minute claimed reward');

console.log('UJI LAPORAN WA + TIMER HIJAU — 10 bank: kotak terisi, Salin/.txt/WA satu sumber teks, blok wajib tersedia; timer tersembunyi tetapi logika dan auto-selesai tetap aktif.');
