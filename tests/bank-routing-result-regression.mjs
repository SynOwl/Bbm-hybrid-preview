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
assert.ok(wrapper.includes("window.open(waUrl, '_blank')"), 'WA click attempts a new window from the user gesture');
assert.ok(wrapper.includes('window.location.assign(waUrl)'), 'WA click falls back to same-window navigation when popup is blocked');
assert.ok(!wrapper.includes("window.open(waUrl, '_blank', 'noopener,noreferrer')"), 'WA popup return value remains available for fallback detection');

const wrapper = read('src/components/SoalViewScreen.tsx');
assert.ok(wrapper.includes('const openWhatsAppUrl = (url: string) =>'), 'all report buttons share one WhatsApp opener');
assert.ok(wrapper.includes("const popup = window.open(url, '_blank')"), 'WhatsApp opener attempts a new window');
assert.ok(wrapper.includes('else window.location.assign(url)'), 'WhatsApp opener falls back when popup is blocked');
assert.ok(wrapper.includes('openWhatsAppUrl(savedUrl)'), 'weekly report button uses the shared WhatsApp opener');
assert.ok(wrapper.includes('openWhatsAppUrl(resultWaUrl)'), 'session report button uses the shared WhatsApp opener');
assert.ok(wrapper.includes('openWhatsAppUrl(waUrl)'), 'bank iframe report button uses the shared WhatsApp opener');

const pjok = read('public/bank-soal/bank-soal-pjok-kelas4-new.html');
assert.ok(pjok.includes('window.BBM_PJOK_SESSION_ID=sessionId;'), 'PJOK shares the wrapper session ID with its report');
assert.ok(pjok.includes('window.BBM_PJOK_SESSION_ID||'), 'PJOK report uses the same session ID as bbm-start');
assert.ok(pjok.includes('const log=S.log.map(') && pjok.includes(',log}'), 'PJOK bridge forwards its question log');
assert.ok(pjok.includes('waktuDetik'), 'PJOK bridge forwards elapsed seconds');
assert.ok(pjok.includes('bintang'), 'PJOK bridge forwards stars');

console.log('UJI ROUTING + PAYLOAD HASIL HIJAU — 10 bank: identitas mapel terbaca, bbm-result membawa log, waktu, dan bintang.');
