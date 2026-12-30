import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const banks = [
  ['bing', 'bing'],
  ['bindo', 'bindo'],
  ['ppkn', 'ppkn'],
  ['pjok', 'pjok'],
  ['ipas', 'ipas'],
  ['mtk', 'mtk'],
  ['pabd', 'pabd'],
  ['potek', 'potek'],
  ['sbdp', 'sbdp'],
  ['pem-literasi', 'literasi'],
];
const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const loader = read('src/components/BankSoalScreen.tsx');

assert.ok(
  loader.includes('const bankIdSubject = html.match(/\\bBBM_BANK_ID\\s*=\\s*[\'"]([a-z0-9_]+)_dual_v1[\'"]/i)'),
  'BankSoalScreen must fall back to BBM_BANK_ID when SEL is absent'
);
assert.ok(
  loader.includes('const selectedSubject = declaredSubject || bankIdSubject;'),
  'declared SEL should take precedence, with BBM_BANK_ID as fallback'
);

for (const [fileName, expectedSubject] of banks) {
  const path = 'public/bank-soal/bank-soal-' + fileName + '-kelas4-new.html';
  const html = read(path);
  const bankId = html.match(/\bBBM_BANK_ID\s*=\s*['"]([a-z0-9_]+)_dual_v1['"]/i)?.[1]?.toLowerCase();
  assert.equal(bankId, expectedSubject, fileName + ': BBM_BANK_ID maps to the expected subject');

  const declaredSubject = html.match(/\b(?:var|let|const)\s+SEL\s*=\s*['"]([a-z0-9_]+)['"]/i)?.[1]?.toLowerCase() || '';
  assert.equal(declaredSubject || bankId, expectedSubject, fileName + ': subject is resolvable with SEL or bank ID');

  const resultMarker = html.search(/type\s*:\s*['"]bbm-result['"]/);
  assert.ok(resultMarker >= 0, fileName + ': emits bbm-result');
  const resultBlock = html.slice(resultMarker, resultMarker + 2600);
  assert.match(resultBlock, /\blog\s*(?::|[,}])/, fileName + ': result payload includes per-question log');
  assert.match(resultBlock, /\bwaktuDetik\b/, fileName + ': result payload includes elapsed seconds');
  assert.match(resultBlock, /\bbintang\b/, fileName + ': result payload includes stars');
}

const wrapper = read('src/components/SoalViewScreen.tsx');
assert.ok(wrapper.includes('const openWhatsAppUrl = (url: string) =>'), 'all report buttons share one WhatsApp opener');
assert.ok(wrapper.includes('window.location.assign(intentUrl)'), 'WhatsApp intent is navigated at top level from the user click');
assert.ok(wrapper.includes('intent://send?phone='), 'WhatsApp opener uses Android intent URL');
const cassert = wrapper.includes('package=com.whatsapp') && wrapper.includes('S.browser_fallback_url=');
assert.ok(cassert, 'intent targets WhatsApp package and includes browser fallback');
assert.ok(wrapper.includes('window.location.assign(fallbackUrl)'), 'HTTPS wa.me fallback is navigated when the intent is not handled');
assert.ok(wrapper.includes('window.setTimeout(() => {') && wrapper.includes('document.visibilityState === \'visible\''), 'fallback runs only if the app/browser did not leave the page');
assert.ok(wrapper.includes('openWhatsAppUrl(savedUrl)'), 'weekly report button uses the shared WhatsApp opener');
assert.ok(wrapper.includes('openWhatsAppUrl(resultWaUrl)'), 'session report button uses the shared WhatsApp opener');
assert.ok(wrapper.includes('if (!commit())') && wrapper.indexOf('if (!commit())') < wrapper.indexOf('openWhatsAppUrl(waUrl)'), 'session commit happens before attempting to open WhatsApp');
assert.ok(wrapper.includes("import { flushSync } from 'react-dom';") && wrapper.includes('flushSync(() => setIsSendingWa(true))'), 'full-screen progress overlay is rendered synchronously before session commit');
assert.ok(wrapper.includes("setWaSendingStage('opening')") && wrapper.includes('Aplikasi sedang mencatat hasil sesi belajar Grace'), 'status changes from recording to WhatsApp opening only after commit succeeds');
assert.ok(wrapper.includes('const commit = pendingResultCommitRef.current;') && !wrapper.includes('window.setTimeout(finishWhenReady, 80)'), 'WA click commits synchronously from the prepared bbm-result callback without a delayed gate');
assert.ok(!wrapper.includes('waPopup'), 'session commit does not depend on a popup handle');
const mode1Commit = wrapper.slice(wrapper.indexOf('if (resultMode === 1) {'), wrapper.indexOf("if (dualBingBank && subject === 'bing' && resultMode === 2)", wrapper.indexOf('if (resultMode === 1) {')));
assert.ok(mode1Commit.includes('bbm_mode1_progress_recorded_'), 'Mode 1 uses an idempotent progress marker');
assert.ok(!mode1Commit.includes('potongKuota('), 'Mode 1 records progress without consuming weekly subject quota');
assert.ok(!mode1Commit.includes('weekly.mapel[subject] = {'), 'Mode 1 does not modify Mode 2 weekly x/3 progress');
assert.ok(mode1Commit.includes('weekly.results.push') && mode1Commit.includes('mode: 1, n: count'), 'Mode 1 completed sessions remain available for the daily Builder');
assert.ok(wrapper.includes('potongKuota(mapelNama, data.mapid, true)'), 'Mode 2 quota commit remains idempotent by session ID');

const pjok = read('public/bank-soal/bank-soal-pjok-kelas4-new.html');
assert.ok(pjok.includes('window.BBM_PJOK_SESSION_ID=sessionId;'), 'PJOK shares the wrapper session ID with its report');
assert.ok(pjok.includes('window.BBM_PJOK_SESSION_ID||'), 'PJOK report uses the same session ID as bbm-start');
assert.ok(pjok.includes('const log=S.log.map(') && pjok.includes(',log}'), 'PJOK bridge forwards its question log');
assert.ok(pjok.includes('waktuDetik'), 'PJOK bridge forwards elapsed seconds');
assert.ok(pjok.includes('bintang'), 'PJOK bridge forwards stars');

console.log('UJI ROUTING + PAYLOAD HASIL HIJAU — 10 bank: identitas mapel terbaca, bbm-result membawa log, waktu, dan bintang.');
