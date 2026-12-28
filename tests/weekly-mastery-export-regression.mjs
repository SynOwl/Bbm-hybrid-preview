import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../src/components/RekapScreen.tsx', import.meta.url), 'utf8');
assert.ok(source.includes('handleExportMasteryLedger'), 'Rekap screen exposes the ledger export handler');
assert.ok(source.includes("localStorage.getItem('progress-minggu-' + week)"), 'export reads the current WIB weekly snapshot');
assert.ok(source.includes("localStorage.getItem('bbm_weekly_progress_v1')"), 'export supports the legacy weekly snapshot fallback');
assert.ok(source.includes('progress: { mapel:'), 'JSON includes progress.mapel');
assert.ok(source.includes('weekly: { results:'), 'JSON includes weekly.results');
assert.ok(source.includes("type: 'application/json;charset=utf-8'"), 'export is a JSON download');
assert.ok(source.includes("link.download = 'bbm-ledger-grace-' + week + '.json'"), 'download filename is recognizable');
const handlerStart = source.indexOf('const handleExportMasteryLedger');
const handlerEnd = source.indexOf('const handleKirimRekapWA', handlerStart);
const handler = source.slice(handlerStart, handlerEnd);
assert.ok(!handler.includes('localStorage.setItem'), 'export never writes or mutates local ledger storage');
assert.ok(source.includes('Export Ledger JSON (untuk audit Mami)'), 'Mami-facing export button is visible in weekly recap');
console.log('LEDGER JSON EXPORT REGRESSION HIJAU: progress.mapel + weekly.results diekspor; local ledger read-only.');
