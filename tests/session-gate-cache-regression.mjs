import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

const app = read('src/App.tsx');
const soal = read('src/components/SoalViewScreen.tsx');
const loader = read('src/components/BankSoalScreen.tsx');
const daily = read('public/bank-soal/bank-wa-daily.js');
const main = read('src/main.tsx');
const vite = read('vite.config.ts');
const html = read('index.html');
const dailyPolicy = read('src/utils/holidayBonus.js');
const readme = read('README.md');

assert.match(dailyPolicy, /base_quota:\s*7\s*\*\s*60/, 'daily base remains fixed at 420 minutes');
assert.match(dailyPolicy, /holiday_bonus:\s*60/, 'holiday period is a separate 60-minute bonus');
assert.match(dailyPolicy, /holiday_start_wib:\s*'2026-12-21'/, 'holiday bonus starts on 21 December 2026 WIB');
assert.match(dailyPolicy, /holiday_end_wib:\s*'2027-01-05'/, 'holiday bonus ends on 5 January 2027 WIB');
assert.match(dailyPolicy, /Object\.freeze\(/, 'daily quota policy config is immutable at runtime');
assert.match(dailyPolicy, /manual by\s*\n?\s*\* Mami in Family Link/i, 'Family Link changes require Mami manual approval');
assert.match(readme, /base harian tetap 7 jam \(420 menit\)/i, 'README records the final 7-hour base');
assert.match(readme, /bukan base baru/i, 'README distinguishes holiday bonus from base');
assert.match(readme, /manual oleh Mami/i, 'README documents manual Family Link approval');

assert.ok(app.includes("bbm_pending_commit_sessions_v1"), 'persistent pending queue key exists');
assert.ok(app.includes("status === 'PENDING'"), 'overlay reads only pending sessions');
assert.ok(app.includes('Sesi tersisa: {queue.length}'), 'multiple pending sessions are processed sequentially');
assert.ok(app.includes('KONFIRMASI_PENDING'), 'Yes path persists confirmation source');
assert.ok(app.includes('BELUM TERKIRIM'), 'No path is persisted as not sent');
assert.ok(app.includes('potongKuota(session.mapel, id, true)'), 'Mode 2 uses session ID for idempotent subject quota');
assert.ok(app.includes('bbm_mode1_progress_recorded_'), 'Mode 1 has a session-ID idempotency guard');
assert.ok(app.includes('mode: 1'), 'Mode 1 remains archived with an explicit mode marker');
assert.ok(!/prior\.mapel\[code\]\s*=/.test(app), 'Mode 1 pending confirmation never increments Mode 2 weekly quota');
assert.ok(app.includes('repairWeeklyQuotaProgress(localStorage)'), 'Mode 2 pending confirmation repairs weekly quota after commit');
assert.ok(app.includes('aria-modal="true"') && app.includes('role="dialog"'), 'blocking full-screen confirmation dialog is accessible');

assert.ok(soal.includes("closest?.('#btnCopy, #btnTxt')"), 'Copy and TXT clicks are intercepted');
assert.ok(soal.includes("status: 'PENDING'"), 'Copy/TXT stores pending state only');
assert.ok(soal.includes('bbm_pending_commit_sessions_v1'), 'Copy/TXT writes persistent queue');
assert.ok(soal.includes("active?.status !== 'BELUM TERKIRIM'"), 'declined sessions do not block a later new session');
assert.ok(soal.includes('intent://send?phone='), 'WhatsApp uses Android intent URL');
assert.ok(soal.includes('package=com.whatsapp'), 'intent targets WhatsApp package');
assert.ok(soal.includes('S.browser_fallback_url='), 'intent includes browser fallback');
assert.ok(soal.includes('window.location.assign(intentUrl)'), 'WhatsApp intent is navigated at top level from the user click');
assert.ok(soal.includes('window.location.assign(fallbackUrl)'), 'HTTPS wa.me fallback is navigated if intent is not handled');
assert.ok(soal.includes('if (!commit())'), 'WA click commits before attempting external navigation');
assert.ok(!soal.includes('attempts++ < 150'), 'WA click no longer waits through a 12-second commit gate');
assert.ok(daily.includes('⚠️ SESI BELUM TERKIRIM:'), 'daily report shows sessions declined for commit');
assert.ok(daily.includes('belum tercommit'), 'daily report labels declined sessions as not committed');

assert.ok(loader.includes("fetch(BANK_BASE + 'bank-wa-daily.js?v=' + Date.now(), { cache: 'no-store' })"), 'daily report helper bypasses cache');
assert.ok(loader.includes("fetch(rawFetchUrl, { cache: 'no-store' })"), 'bank HTML bypasses cache');
assert.ok(main.includes("fetch('./version.json?probe=' + Date.now(), { cache: 'no-store' })"), 'app probes deployed version without cache');
assert.ok(main.includes("window.location.reload()"), 'stale app reloads once');
assert.ok(vite.includes("dist/version.json"), 'build emits version manifest');
assert.ok(html.includes('no-cache, no-store, must-revalidate'), 'index document requests revalidation');

console.log('DAILY BASE POLICY + SESSION GATE + CACHE + WA INTENT regression checks passed.');
