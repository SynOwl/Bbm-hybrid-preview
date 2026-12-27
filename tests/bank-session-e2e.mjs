import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const banks = ['bing', 'bindo', 'ppkn', 'pjok', 'ipas', 'mtk', 'pabd', 'potek', 'sbdp', 'pem-literasi'];
const types = ['PG', 'BS', 'IS', 'MM', 'UU'];

function readArray(source, name) {
  const marker = 'const ' + name + '=[';
  const markerIndex = source.indexOf(marker);
  assert.ok(markerIndex >= 0, 'Array ' + name + ' tersedia');
  const start = source.indexOf('[', markerIndex);
  let depth = 0, quote = '', escaped = false, end = -1;
  for (let i = start; i < source.length; i += 1) {
    const char = source[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === quote) quote = '';
      continue;
    }
    if (char === '"' || char === "'" || char === String.fromCharCode(96)) { quote = char; continue; }
    if (char === '[') depth += 1;
    else if (char === ']') { depth -= 1; if (depth === 0) { end = i; break; } }
  }
  return Function('"use strict"; return (' + source.slice(start, end + 1) + ');')();
}

function loadQuestions(bank) {
  const html = readFileSync(new URL('../public/bank-soal/bank-soal-' + bank + '-kelas4-new.html', import.meta.url), 'utf8');
  const questions = new Map();
  for (const type of types) {
    for (const row of readArray(html, type)) questions.set(row[0], { type, row });
  }
  return questions;
}

const harness = '<!doctype html><html><head><meta charset="utf-8"><title>BBM bank E2E</title></head><body>' +
  '<iframe id="bank" title="Bank soal" style="width:100%;height:100vh;border:0"></iframe>' +
  '<script>window.__bbmMessages=[];var f=document.getElementById("bank");' +
  'window.addEventListener("message",function(e){if(e.source===f.contentWindow&&e.data&&typeof e.data==="object")window.__bbmMessages.push(e.data)});' +
  'var slug=new URLSearchParams(location.search).get("bank");f.src="/bank-soal/bank-soal-"+slug+"-kelas4-new.html";</script>' +
  '</body></html>';

const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  if (url.pathname === '/harness') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(harness);
    return;
  }
  if (url.pathname === '/bank-soal/bank-round-renderer.js') {
    const helper = readFileSync(new URL('../public/bank-soal/bank-round-renderer.js', import.meta.url), 'utf8');
    res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' });
    res.end(helper);
    return;
  }
  const match = url.pathname.match(/^\/bank-soal\/(bank-soal-(?:bing|bindo|ppkn|pjok|ipas|mtk|pabd|potek|sbdp|pem-literasi)-kelas4-new\.html)$/);
  if (!match) { res.writeHead(404); res.end('Not found'); return; }
  try {
    const html = readFileSync(new URL('../public/bank-soal/' + match[1], import.meta.url), 'utf8');
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(html);
  } catch {
    res.writeHead(404); res.end('Not found');
  }
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const address = server.address();
const baseUrl = 'http://127.0.0.1:' + address.port;
let browser;
try {
  browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addInitScript(() => {
    window.BBM_BUILD_DAILY_REPORT_LINES = () => ['HARI INI: E2E TEST', 'PERMINTAAN FAMILY LINK: laporan belajar'];
    window.BBM_BUILD_REWARD_REPORT_LINES = () => ['HADIAH: E2E TEST'];
    window.confirm = () => true;
    window.scrollTo = () => {};
    if (Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = function () {};
  });
  await context.route('https://wa.me/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: 'WhatsApp navigation test intercepted' }));

  async function openBank(bank) {
    const page = await context.newPage();
    page.on('pageerror', (error) => console.error('BANK PAGE ERROR ' + bank + ': ' + error.stack));
    await page.goto(baseUrl + '/harness?bank=' + bank);
    const frame = page.frameLocator('#bank');
    await frame.locator('#scSetup').waitFor({ state: 'visible' });
    await frame.locator('[data-mode="1"]').click();
    await frame.locator('[data-n="60"]').click();
    await frame.locator('#btnStart').click();
    await frame.locator('#scQuiz').waitFor({ state: 'visible' });
    return { page, frame };
  }

  async function answer(frame, questions, forceWrong, expectedHint = 1) {
    await frame.locator('#bL').waitFor({ state: 'visible', timeout: 10000 });
    const id = (await frame.locator('#qc .badge.id').first().textContent()).trim();
    const entry = questions.get(id);
    assert.ok(entry, 'ID soal aktif ditemukan di bank: ' + id);
    const row = entry.row;
    const type = entry.type;

    if (type === 'PG' || type === 'IS') {
      const options = await frame.locator('#qc [data-o]').evaluateAll((els) => els.map((el) => el.getAttribute('data-o')));
      const correct = row[4][row[5]];
      let index = options.indexOf(correct);
      assert.ok(index >= 0, id + ': opsi kunci tampil');
      if (forceWrong) index = (index + 1) % options.length;
      await frame.locator('#qc [data-o]').nth(index).click();
    } else if (type === 'BS') {
      const value = forceWrong ? !row[4] : row[4];
      await frame.locator('#qc [data-b="' + String(value) + '"]').click();
    } else if (type === 'MM') {
      const pairs = row[4];
      for (let i = 0; i < pairs.length; i += 1) {
        const left = pairs[i][0];
        let right = pairs[i][1];
        if (forceWrong) right = pairs[(i + 1) % pairs.length][1];
        const leftValues = await frame.locator('#qc [data-l]').evaluateAll((els) => els.map((el) => el.getAttribute('data-l')));
        const leftIndex = leftValues.indexOf(left);
        assert.ok(leftIndex >= 0, id + ': pasangan kiri tampil');
        await frame.locator('#qc [data-l]').nth(leftIndex).click();
        const rightValues = await frame.locator('#qc [data-r]').evaluateAll((els) => els.map((el) => el.getAttribute('data-r')));
        const rightIndex = rightValues.indexOf(right);
        assert.ok(rightIndex >= 0, id + ': pasangan kanan tampil');
        await frame.locator('#qc [data-r]').nth(rightIndex).click();
      }
    } else if (type === 'UU') {
      const order = row[4].slice();
      if (forceWrong) {
        const other = order.findIndex((token, index) => index > 0 && token !== order[0]);
        if (other > 0) [order[0], order[other]] = [order[other], order[0]];
      }
      for (const token of order) {
        const choices = await frame.locator('#qc [data-u]').evaluateAll((els) => els.map((el) => ({ text: el.textContent.trim(), disabled: el.disabled })));
        const index = choices.findIndex((choice) => choice.text === token && !choice.disabled);
        assert.ok(index >= 0, id + ': kemunculan token urutan yang belum dipilih tampil');
        await frame.locator('#qc [data-u]').nth(index).click();
      }
    }

    await frame.locator('#bL').waitFor({ state: 'visible' });
    assert.equal(await frame.locator('#bL').isEnabled(), true, id + ': jawaban dapat dikunci');
    await frame.locator('#bL').click();
    await frame.locator('#bN').waitFor({ state: 'visible' });
    if (forceWrong) {
      const progress = await frame.locator('#strip').textContent();
      assert.match(progress, /Tuntas/, 'Mode 2 jawaban salah tetap belum tuntas dan harus masuk ronde perbaikan');
      const counter = await frame.locator('#qc .hc').textContent();
      if (type === 'BS') {
        assert.match(counter, /0\/1/, 'B/S tidak memakai ladder otomatis');
      } else {
        assert.match(counter, new RegExp(expectedHint + '\\/4'), 'hint ladder tetap berlanjut sesuai ronde');
        assert.equal(await frame.locator('#qc .fb .key').count(), 0, 'kunci tidak bocor sebelum 4/4');
      }
    }
    await frame.locator('#bN').click();
    await Promise.race([
      frame.locator('#bL').waitFor({ state: 'visible', timeout: 10000 }),
      frame.locator('#scRes').waitFor({ state: 'visible', timeout: 10000 })
    ]);
    return type;
  }

  for (const bank of banks) {
    const questions = loadQuestions(bank);
    const { page, frame } = await openBank(bank);
    const seenTypes = new Set();
    for (let i = 0; i < 60; i += 1) seenTypes.add(await answer(frame, questions, false));
    await frame.locator('#scRes').waitFor({ state: 'visible', timeout: 15000 });
    assert.deepEqual([...seenTypes].sort(), ['BS', 'IS', 'MM', 'PG', 'UU'], bank + ': sesi 60 soal menjalankan kelima tipe');
    const report = await frame.locator('#waBox').textContent();
    assert.ok(report.includes('HARI INI: E2E TEST'), bank + ': laporan memuat ringkasan hari ini');
    assert.ok(report.includes('PERMINTAAN FAMILY LINK'), bank + ': laporan memuat Family Link');
    assert.ok(report.includes('HADIAH: E2E TEST'), bank + ': laporan memuat hadiah');
    assert.ok(report.includes('— LOG —'), bank + ': laporan memuat log soal');
    assert.ok((report.match(/\n\d+\. \[/g) || []).length >= 60, bank + ': laporan memuat log minimal 60 percobaan');
    const waHref = await frame.locator('#btnWa').getAttribute('href');
    assert.ok(waHref && waHref.startsWith('https://wa.me/'), bank + ': tombol WA memiliki tautan laporan');
    await page.waitForFunction(() => window.__bbmMessages.some((m) => m.type === 'bbm-result'), null, { timeout: 10000 }).catch(() => {});
    const messages = await page.evaluate(() => window.__bbmMessages);
    assert.ok(messages.some((m) => m.type === 'bbm-start'), bank + ': bridge menerima bbm-start');
    const result = messages.find((m) => m.type === 'bbm-result');
    assert.ok(result, bank + ': bridge menerima bbm-result; pesan diterima=' + JSON.stringify(messages));
    assert.equal(result.n, 60, bank + ': payload hasil berisi jumlah soal');
    assert.ok(Array.isArray(result.log) && result.log.length === 60, bank + ': payload hasil membawa log per soal');
    const waRequest = context.waitForEvent('request', (request) => request.url().startsWith('https://wa.me/'), { timeout: 8000 });
    await frame.locator('#btnWa').click({ noWaitAfter: true });
    await waRequest;
    console.log('E2E MODE 1 LULUS: ' + bank + ' — 60 soal, 5 tipe, hasil/log, laporan lengkap, tombol WA.');
    await page.close();

    const retryPage = await context.newPage();
    retryPage.on('pageerror', (error) => console.error('BANK PAGE ERROR ' + bank + ': ' + error.stack));
    await retryPage.goto(baseUrl + '/harness?bank=' + bank);
    const retryFrame = retryPage.frameLocator('#bank');
    await retryFrame.locator('#scSetup').waitFor({ state: 'visible' });
    await retryFrame.locator('[data-mode="2"]').click();
    assert.equal((await retryFrame.locator('#hdrMode').textContent()).trim(), 'Mode 2', bank + ': Mode 2 benar-benar terpilih sebelum sesi');
    await retryFrame.locator('[data-n="5"]').click();
    await retryFrame.locator('#btnStart').click();
    await retryFrame.locator('#scQuiz').waitFor({ state: 'visible' });
    assert.equal((await retryFrame.locator('#hdrMode').textContent()).trim(), 'Mode 2', bank + ': sesi dimulai dalam Mode 2');
    const retryTypes = new Set();
    for (let i = 0; i < 6; i += 1) {
      if (await retryFrame.locator('#scRes').isVisible()) break;
      retryTypes.add(await answer(retryFrame, questions, i === 0));
    }
    await retryFrame.locator('#scRes').waitFor({ state: 'visible', timeout: 15000 });
    await retryPage.waitForFunction(() => window.__bbmMessages.some((m) => m.type === 'bbm-result'), null, { timeout: 10000 }).catch(() => {});
    const retryMessages = await retryPage.evaluate(() => window.__bbmMessages);
    const retryResult = retryMessages.find((m) => m.type === 'bbm-result');
    assert.ok(retryResult, bank + ': Mode 2 mengirim hasil; pesan diterima=' + JSON.stringify(retryMessages));
    assert.ok(Array.isArray(retryResult.log) && retryResult.log.length === 6, bank + ': Mode 2 mengulang satu soal yang salah');
    const retryReport = await retryFrame.locator('#waBox').textContent();
    assert.ok(retryReport.includes('— LOG —'), bank + ': laporan Mode 2 tetap memiliki log');
    console.log('E2E MODE 2 LULUS: ' + bank + ' — satu jawaban salah masuk ronde perbaikan dan tercatat ulang.');
    await retryPage.close();
  }

  // Round-reset E2E for every active subject bank.
  for (const bank of banks) {
    const questions = loadQuestions(bank);
    const page = await context.newPage();
    page.on('pageerror', (error) => console.error('BANK PAGE ERROR ' + bank + ' round-reset: ' + error.stack));
    await page.goto(baseUrl + '/harness?bank=' + bank);
    const frame = page.frameLocator('#bank');
    await frame.locator('#scSetup').waitFor({ state: 'visible' });
    await frame.locator('[data-mode="2"]').click();
    await frame.locator('[data-n="60"]').click();
    await frame.locator('#btnStart').click();
    await frame.locator('#scQuiz').waitFor({ state: 'visible' });

    const wrongTypes = new Set();
    for (let i = 0; i < 60; i += 1) {
      const id = (await frame.locator('#qc .badge.id').first().textContent()).trim();
      const type = questions.get(id)?.type;
      const forceWrong = ['PG', 'IS', 'MM', 'UU'].includes(type) && !wrongTypes.has(type);
      await answer(frame, questions, forceWrong);
      if (forceWrong) wrongTypes.add(type);
    }
    assert.deepEqual([...wrongTypes].sort(), ['IS', 'MM', 'PG', 'UU'], bank + ': ronde 1 salah pada setiap renderer interaktif');

    const retryTypes = [
      { type: 'PG', selector: '[data-o]' },
      { type: 'IS', selector: '[data-o]' },
      { type: 'MM', selector: '[data-l]' },
      { type: 'UU', selector: '[data-u]' }
    ];
    for (const expected of retryTypes) {
      const id = (await frame.locator('#qc .badge.id').first().textContent()).trim();
      assert.equal(questions.get(id)?.type, expected.type, bank + ': ronde 2 renderer ' + expected.type);
      assert.match(await frame.locator('#qc .hc').textContent(), /1\/4/, bank + ' ' + expected.type + ': hint ladder dipertahankan');
      assert.equal(await frame.locator('#qc .fb .key').count(), 0, bank + ' ' + expected.type + ': kunci belum terbuka sebelum 4/4');
      const controls = frame.locator('#qc ' + expected.selector);
      assert.ok(await controls.count() > 0, bank + ' ' + expected.type + ': kontrol tersedia');
      assert.equal(await controls.evaluateAll((els) => els.every((el) => !el.disabled)), true, bank + ' ' + expected.type + ': kontrol aktif kembali');
      if (expected.type === 'PG' || expected.type === 'IS') {
        assert.equal(await frame.locator('#qc [data-o].sel').count(), 0, bank + ' ' + expected.type + ': pilihan lama kosong');
      } else if (expected.type === 'MM') {
        assert.equal(await frame.locator('#qc .pairs .pair').count(), 0, bank + ': pasangan lama kosong');
        assert.equal(await frame.locator('#qc [data-r]').evaluateAll((els) => els.every((el) => !el.disabled)), true, bank + ': opsi pasangan kanan aktif');
      } else {
        assert.equal(await frame.locator('#qc [data-ri]').count(), 0, bank + ': susunan lama kosong');
        assert.equal(await frame.locator('#bL').isDisabled(), true, bank + ': kunci menunggu susunan lengkap');
        await controls.first().click();
        assert.equal(await frame.locator('#bL').isDisabled(), true, bank + ': kunci tetap nonaktif untuk susunan parsial');
        await frame.locator('#qc [data-ri]').first().click();
      }
      await answer(frame, questions, false);
    }
    await frame.locator('#scRes').waitFor({ state: 'visible', timeout: 15000 });
    console.log('E2E ROUND RESET LULUS: ' + bank + ' — PG/IS/MM/UU aktif ronde 2, state bersih, hint terjaga, sesi selesai.');
    await page.close();
  }

  await context.close();
  console.log('SEMUA UJI BROWSER LULUS — 10 mapel, Mode 1 dan Mode 2, seluruh alur pengerjaan.');
} finally {
  if (browser) await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
