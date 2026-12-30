import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { getDailyQuotaConfig } from '../utils/holidayBonus.js';
import { bukaWA } from '../utils/whatsapp';
import { suaraKlik } from '../utils/audio';
import { getDailyQuotaState } from '../utils/dailyLedger';

const BANK_BASE = 'https://raw.githubusercontent.com/SynOwl/Bbm-hybrid-preview/main/public/bank-soal/';
const LEGACY_BANK_FALLBACK: Record<string, string> = {
  'bank-soal-bindo-kelas4.html': 'bank-soal-bindo-kelas4-new.html',
  'bank-soal-ipas-kelas4.html': 'bank-soal-ipas-kelas4-new.html',
  'bank-soal-mtk-kelas4.html': 'bank-soal-mtk-kelas4-new.html',
  'bank-soal-pabd-kelas4.html': 'bank-soal-pabd-kelas4-new.html',
  'bank-soal-pem-literasi-kelas4.html': 'bank-soal-pem-literasi-kelas4-new.html',
  'pjok_14_20des.html': 'bank-soal-pjok-kelas4-new.html',
  'bank-soal-potek-kelas4.html': 'bank-soal-potek-kelas4-new.html',
  'bank-soal-ppkn-kelas4.html': 'bank-soal-ppkn-kelas4-new.html',
  'bank-soal-sbdp-kelas4.html': 'bank-soal-sbdp-kelas4-new.html',
};
function getBankPath(mapel: string, jumlah: number): string | null {
  const nama = String(mapel || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  if (nama === 'ipas' && [5, 10, 15, 20, 25, 30, 35, 40].includes(jumlah)) return 'bank-soal-ipas-kelas4.html';
  if ((nama === 'pem literasi' || nama.includes('literasi')) && [5, 10, 15, 20, 25, 30, 35, 40].includes(jumlah)) return 'bank-soal-pem-literasi-kelas4.html';
  if (nama.startsWith('pabd') && [5, 10, 15, 20, 25, 30, 35, 40].includes(jumlah)) return 'bank-soal-pabd-kelas4.html';
  if (nama === 'b indonesia' || nama === 'bahasa indonesia' || nama.includes('bahasa indonesia')) return [5, 10, 15, 20, 25, 30, 35, 40].includes(jumlah) ? 'bank-soal-bindo-kelas4.html' : null;
  if (nama === 'b inggris' || nama === 'bahasa inggris' || nama.includes('bahasa inggris')) return null;
  if ((nama === 'pkn' || nama === 'ppkn' || nama.includes('kewarganegaraan')) && [5, 10, 15, 20, 25, 30, 35, 40].includes(jumlah)) return 'bank-soal-ppkn-kelas4.html';
  if ((nama === 'potek' || nama.includes('prakarya') || nama.includes('teknologi')) && [5, 10, 15, 20, 25, 30, 35, 40].includes(jumlah)) return 'bank-soal-potek-kelas4.html';
  if (nama === 'matematika' || nama === 'mtk') return [5, 10, 15, 20, 25, 30, 35, 40].includes(jumlah) ? 'bank-soal-mtk-kelas4.html' : null;
  if (nama === 'pjok' || nama.includes('pendidikan jasmani')) return [5, 10, 15, 20, 25, 30, 35, 40].includes(jumlah) ? 'bank-soal-pjok-kelas4-new.html' : null;
  if (nama === 'sbdp' || nama.includes('seni budaya') || nama.includes('prakarya seni')) return [5, 10, 15, 20, 25, 30, 35, 40].includes(jumlah) ? 'bank-soal-sbdp-kelas4.html' : null;
  return null;
}
const readConfirmationAudit = () => {
  const rows: any[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i) || '';
      if (!key.startsWith('bbm_confirmed_session_')) continue;
      const raw = localStorage.getItem(key);
      try {
        const item = JSON.parse(raw || 'null');
        if (!item || typeof item !== 'object' || Array.isArray(item)) {
          rows.push({ key, timestamp: 'tidak terbaca', source: 'TIDAK DIKETAHUI', raw });
          continue;
        }
        const automatic = item.konfirmasi_otomatis === true || item.konfirmasi_via === 'AUTO_CONFIRM';
        const manual = item.konfirmasi_via === 'KIRIM_KE_WA_MAMI' || item.konfirmasi_via === 'KONFIRMASI_PENDING';
        const source = automatic ? 'AUTO' : manual ? 'MANUAL' : item.konfirmasi_via === 'BBM_RESULT' ? 'BBM_RESULT / bukan bukti klik manual' : 'TIDAK DIKETAHUI';
        rows.push({
          sesi_id: item.sesi_id || item.id || key.replace('bbm_confirmed_session_', ''),
          mapel: item.mapel || '',
          timestamp: item.waktu_konfirmasi || item.completedAt || item.updatedAt || 'timestamp tidak tercatat',
          source,
          raw
        });
      } catch {
        rows.push({ key, timestamp: 'tidak terbaca', source: 'TIDAK DIKETAHUI', raw });
      }
    }
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i) || '';
      if (!key.startsWith('bbm_uncommitted_session_')) continue;
      try {
        const item = JSON.parse(localStorage.getItem(key) || 'null');
        rows.push({ sesi_id: item?.sesi_id || key.replace('bbm_uncommitted_session_', ''),
          mapel: item?.mapel || '', timestamp: item?.waktu_keputusan || 'timestamp tidak tercatat',
          source: 'BELUM TERKIRIM / TIDAK DIKOMIT', raw: JSON.stringify(item) });
      } catch {}
    }
  } catch {}
  return rows.sort((a, b) => String(a.timestamp).localeCompare(String(b.timestamp)));
};
const readRawAuditKeys = () => {
  const keys = [
    'bbm_sesi_terhitung_v1',
    'riwayatMapelMingguIni',
    'kuotaSekarang',
    'bbm_weekly_bonus_v1',
    'bbm_weekly_progress_v1',
    'bbm_session_ready_confirmation_v1',
    'bbm_pending_sessions_v1',
    'bbm_pending_commit_sessions_v1',
    'bbm_active_session_v1',
    'menungguSoal',
    'menungguMapel',
    'waktuBatasTunggu',
    'cobaKirimUlang'
  ];
  const result: Record<string, string> = {};
  keys.forEach(key => {
    try { result[key] = localStorage.getItem(key) ?? '(key tidak ada)'; }
    catch { result[key] = '(gagal dibaca)'; }
  });
  try {
    const week = (() => { const d = new Date(Date.now() + 7 * 60 * 60 * 1000); const day = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - day); return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0'); })();
    const key = 'progress-minggu-' + week;
    result[key] = localStorage.getItem(key) ?? '(key tidak ada)';
  } catch {}
  return result;
};
const DAILY_REWARD_KEY = 'bbm_daily_reward_ledger_v1';
const APP_BUILD_COMMIT = import.meta.env.VITE_BUILD_COMMIT || 'unknown';
const APP_BUILD_TIME = import.meta.env.VITE_BUILD_TIME || 'unknown';
const dailyQuotaState = () => getDailyQuotaState();
const formatQuota = (minutes: number) => {
  const hours = Math.floor(minutes / 60), rest = minutes % 60;
  return hours ? hours + ' jam' + (rest ? ' ' + rest + ' menit' : '') : minutes + ' menit';
};

export const BankSoalScreen: React.FC = () => {
  const { go, selectedDay, currentMode, currentMapel, currentJumlah, currentWaktu, currentMetode, showToast } = useApp();
  const [status, setStatus] = useState<'checking' | 'ready' | 'missing'>('checking');
  const [html, setHtml] = useState('');
  const [loadedBankDiag, setLoadedBankDiag] = useState('Belum ada bank HTML yang berhasil dimuat.');
  const mapel = currentMapel || 'B. Indonesia';
  const mapelLabelWA = mapel === 'PABD' ? 'PABD — Kristen' : mapel;
  const modeNama = currentMode === 1 ? 'Tambah Waktu' : 'Buka Kunci';
  const waktuPengerjaanMenit = Math.max(0, currentJumlah) * 2;
  const labelHadiahWaktu = currentMode === 2 ? '🎁 Hadiah Buka Kunci: ' : '🎁 Hadiah Tambah Waktu: ';
  const dailyQuota = dailyQuotaState();
  const mode2Unavailable = false;
  const exceedsDailyQuota = false;
  const diagnosticLedgerRaw = (() => { try { return localStorage.getItem(DAILY_REWARD_KEY) ?? '(key tidak ada)'; } catch { return '(localStorage tidak dapat dibaca)'; } })();
  const diagnosticLedger = (() => { try { return JSON.parse(diagnosticLedgerRaw); } catch { return null; } })();
  const diagnosticLedgerStatus = diagnosticLedgerRaw === '(key tidak ada)' ? 'KEY TIDAK ADA' : (diagnosticLedger && typeof diagnosticLedger === 'object' && !Array.isArray(diagnosticLedger) && Object.keys(diagnosticLedger).length > 0 ? 'TERBACA' : 'LEDGER RUSAK');
    const diagnosticConfirmationAudit = readConfirmationAudit();
  const diagnosticPendingAudit = readRawAuditKeys();
const diagnosticDate = (() => { const d = new Date(Date.now() + 7 * 60 * 60 * 1000); return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0'); })();
  const bingNotAvailableYet = String(mapel).toLowerCase().includes('inggris') && diagnosticDate < '2026-12-21';
  const diagnosticQuota = getDailyQuotaConfig();
  const diagnosticCountUsed = diagnosticLedger?.date === diagnosticDate ? Math.min(diagnosticQuota.effectiveQuotaMinutes, Math.max(0, Number(diagnosticLedger.total) || 0)) : 0;
  const diagnosticCountState = { date: diagnosticDate, used: diagnosticCountUsed, remaining: Math.max(0, diagnosticQuota.effectiveQuotaMinutes - diagnosticCountUsed), maxQuestions: Math.floor(Math.max(0, diagnosticQuota.effectiveQuotaMinutes - diagnosticCountUsed) / 6), effectiveQuotaMinutes: diagnosticQuota.effectiveQuotaMinutes };

  useEffect(() => {
    let aktif = true;
    const mapelNormalized = String(mapel || '').toLowerCase().normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
    const isBingMapel = mapelNormalized === 'b inggris' || mapelNormalized === 'bahasa inggris' || mapelNormalized.includes('bahasa inggris');
    const isMtkMapel = mapelNormalized === 'matematika' || mapelNormalized === 'mtk';
    const mtkAllowedCounts = currentMode === 1 ? [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60] : [5, 10, 15, 20, 25, 30, 35, 40];
    const isPjokMapel = mapelNormalized === 'pjok' || mapelNormalized.includes('pendidikan jasmani');
    const isWeekBankMapel = ['b indonesia', 'bahasa indonesia', 'ipas', 'ppkn', 'pkn', 'pem literasi', 'literasi'].includes(mapelNormalized) || mapelNormalized.startsWith('pabd');
    const nowWIB = new Date(Date.now() + 7 * 60 * 60 * 1000);
    const todayWIBKey = nowWIB.getUTCFullYear() + '-' + String(nowWIB.getUTCMonth() + 1).padStart(2, '0') + '-' + String(nowWIB.getUTCDate()).padStart(2, '0');
    const isBindoMapel = mapelNormalized === 'b indonesia' || mapelNormalized === 'bahasa indonesia' || mapelNormalized.includes('bahasa indonesia');
    const isIpasMapel = mapelNormalized === 'ipas' || mapelNormalized.includes('ilmu pengetahuan alam dan sosial');
    const isPabdMapel = mapelNormalized.startsWith('pabd');
    const isLiterasiMapel = mapelNormalized === 'pem literasi' || mapelNormalized.includes('literasi');
    const literasiAllowedCounts = currentMode === 1 ? [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60] : [5, 10, 15, 20, 25, 30, 35, 40];
    const isPotekMapel = mapelNormalized === 'potek' || mapelNormalized.includes('prakarya') || mapelNormalized.includes('teknologi');
    const isSbdpMapel = mapelNormalized === 'sbdp' || mapelNormalized.includes('seni budaya');
    const sbdpAllowedCounts = currentMode === 1 ? [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60] : [5, 10, 15, 20, 25, 30, 35, 40];
    const potekAllowedCounts = currentMode === 1 ? [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60] : [5, 10, 15, 20, 25, 30, 35, 40];
    const isPpknMapel = ['ppkn', 'pkn'].includes(mapelNormalized) || mapelNormalized.includes('kewarganegaraan');
    const ppknAllowedCounts = currentMode === 1 ? [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60] : [5, 10, 15, 20, 25, 30, 35, 40];
    const pabdAllowedCounts = currentMode === 1 ? [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60] : [5, 10, 15, 20, 25, 30, 35, 40];
    const bindoAllowedCounts = currentMode === 1 && todayWIBKey >= '2026-12-21'
      ? [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60]
      : [5, 10, 15, 20, 25, 30, 35, 40];
    const bingAllowedCounts = currentMode === 1
      ? [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60]
      : [5, 10, 15, 20, 25, 30, 35, 40];
    const pjokAllowedCounts = currentMode === 1 ? [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60] : [5, 10, 15, 20, 25, 30, 35, 40];
    const requestedPath = isPpknMapel
      ? (todayWIBKey >= '2026-12-21'
        ? (ppknAllowedCounts.includes(currentJumlah) ? 'bank-soal-ppkn-kelas4-new.html' : null)
        : (currentMode === 2 && [5, 10, 15, 20, 25, 30, 35, 40].includes(currentJumlah) ? 'bank-soal-ppkn-kelas4.html' : null))
      : isPjokMapel
      ? (todayWIBKey >= '2026-12-21'
        ? (pjokAllowedCounts.includes(currentJumlah) ? 'bank-soal-pjok-kelas4-new.html' : null)
        : (currentMode === 2 && [5, 10, 15, 20, 25, 30, 35, 40].includes(currentJumlah) ? 'pjok_14_20des.html' : null))
      : isLiterasiMapel
        ? (todayWIBKey >= '2026-12-21' ? (literasiAllowedCounts.includes(currentJumlah) ? 'bank-soal-pem-literasi-kelas4-new.html' : null) : (currentMode === 2 && [5, 10, 15, 20, 25, 30, 35, 40].includes(currentJumlah) ? 'bank-soal-pem-literasi-kelas4.html' : null))
      : isBingMapel
      ? (todayWIBKey >= '2026-12-21' && bingAllowedCounts.includes(currentJumlah) ? 'bank-soal-bing-kelas4-new.html' : null)
      : isBindoMapel
        ? (todayWIBKey >= '2026-12-21'
          ? (bindoAllowedCounts.includes(currentJumlah) ? 'bank-soal-bindo-kelas4-new.html' : null)
          : (currentMode === 2 && bindoAllowedCounts.includes(currentJumlah) ? 'bank-soal-bindo-kelas4.html' : null))
        : isIpasMapel
          ? (todayWIBKey >= '2026-12-21'
            ? ((currentMode === 1 ? [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60] : [5, 10, 15, 20, 25, 30, 35, 40]).includes(currentJumlah) ? 'bank-soal-ipas-kelas4-new.html' : null)
            : (currentMode === 2 && [5, 10, 15, 20, 25, 30, 35, 40].includes(currentJumlah) ? 'bank-soal-ipas-kelas4.html' : null))
        : isPabdMapel
          ? (todayWIBKey >= '2026-12-21' ? (pabdAllowedCounts.includes(currentJumlah) ? 'bank-soal-pabd-kelas4-new.html' : null) : (currentMode === 2 && [5, 10, 15, 20, 25, 30, 35, 40].includes(currentJumlah) ? 'bank-soal-pabd-kelas4.html' : null))
          : isPotekMapel
            ? (todayWIBKey >= '2026-12-21' ? (potekAllowedCounts.includes(currentJumlah) ? 'bank-soal-potek-kelas4-new.html' : null) : (currentMode === 2 && [5, 10, 15, 20, 25, 30, 35, 40].includes(currentJumlah) ? 'bank-soal-potek-kelas4.html' : null))
          : isSbdpMapel
            ? (todayWIBKey >= '2026-12-21' ? (sbdpAllowedCounts.includes(currentJumlah) ? 'bank-soal-sbdp-kelas4-new.html' : null) : (currentMode === 2 && [5, 10, 15, 20, 25, 30, 35, 40].includes(currentJumlah) ? 'bank-soal-sbdp-kelas4.html' : null))
          : isMtkMapel
            ? (todayWIBKey >= '2026-12-21' ? (mtkAllowedCounts.includes(currentJumlah) ? 'bank-soal-mtk-kelas4-new.html' : null) : (currentMode === 2 && todayWIBKey >= '2026-12-14' && todayWIBKey <= '2026-12-20' && [5, 10, 15, 20, 25, 30, 35, 40].includes(currentJumlah) ? 'bank-soal-mtk-kelas4.html' : null))
          : currentMode === 2
          ? (isWeekBankMapel
            ? (todayWIBKey >= '2026-12-14' && todayWIBKey <= '2026-12-20' ? getBankPath(mapel, currentJumlah) : null)
            : isMtkMapel
              ? (todayWIBKey >= '2026-12-14' && todayWIBKey <= '2026-12-20' ? 'bank-soal-mtk-kelas4.html' : null)
              : getBankPath(mapel, currentJumlah))
          : null;
    const path = requestedPath ? (LEGACY_BANK_FALLBACK[requestedPath] || requestedPath) : null;
    if (!path) { setStatus('missing'); return () => { aktif = false; }; }
    setStatus('checking');
    // Read-only diagnostics: record exact request/response identity; no storage writes here.
    const rawFetchUrl = BANK_BASE + path + '?v=' + Date.now();
    fetch(rawFetchUrl, { cache: 'no-store' })
      .then((response) => {
        const responseUrl = response.url;
        if (!response.ok) throw new Error('HTTP ' + response.status);
        return response.text().then((content) => ({ content, responseUrl }));
      })
      .then(({ content, responseUrl }) => Promise.all([
        fetch(BANK_BASE + 'bank-wa-daily.js?v=' + Date.now(), { cache: 'no-store' })
          .then((helperResponse) => {
            if (!helperResponse.ok) throw new Error('HTTP ' + helperResponse.status + ' saat memuat helper laporan harian');
            return helperResponse.text();
          }),
        fetch(BANK_BASE + 'bank-round-renderer.js?v=' + Date.now(), { cache: 'no-store' })
          .then((rendererResponse) => {
            if (!rendererResponse.ok) throw new Error('HTTP ' + rendererResponse.status + ' saat memuat helper renderer ronde');
            return rendererResponse.text();
          })
      ]).then(([helperSource, rendererSource]) => ({ content, responseUrl, helperSource, rendererSource })))
      .then(({ content, responseUrl, helperSource, rendererSource }) => {
        // srcDoc mewarisi URL aplikasi, bukan /public/bank-soal/. Inline kedua helper
        // agar laporan akhir dan ronde perbaikan tidak bergantung pada URL relatif iframe.
        const safeHelperSource = helperSource.replace(/<\\/script/gi, '<\\\\/script');
        const inlineHelperTag = '<script>\\n' + safeHelperSource + '\\n</script>';
        const safeRendererSource = rendererSource.replace(/<\\/script/gi, '<\\\\/script');
        const inlineRendererTag = '<script>\\n' + safeRendererSource + '\\n</script>';
        const withoutRelativeHelpers = content
          .replace(/<script\\s+src=["']\\.\\/bank-wa-daily\\.js["'][^>]*>\\s*<\\/script>/i, '')
          .replace(/<script\\s+src=["']\\.\\/bank-round-renderer\\.js["'][^>]*>\\s*<\\/script>/i, '');
        const contentWithHelpers = withoutRelativeHelpers.replace(/<\\/head>/i, inlineRendererTag + '\\n' + inlineHelperTag + '\\n</head>');
        if (!contentWithHelpers.includes('window.BBM_BUILD_DAILY_REPORT_LINES=') ||
            !contentWithHelpers.includes('window.BBM_BUILD_REWARD_REPORT_LINES=') ||
            !contentWithHelpers.includes('BBM_resetRoundRendererState =')) {
          throw new Error('Helper laporan atau renderer ronde tidak berhasil dipasang ke bank HTML');
        }
        let djb2 = 5381;
        for (let i = 0; i < content.length; i++) djb2 = ((djb2 * 33) ^ content.charCodeAt(i)) >>> 0;
        const writerStart = content.indexOf('function saveDailyReward');
        let writerLength = null;
        if (writerStart >= 0) {
          const openBrace = content.indexOf('{', writerStart);
          if (openBrace >= 0) {
            let depth = 0;
            for (let i = openBrace; i < content.length; i++) {
              if (content[i] === '{') depth++;
              else if (content[i] === '}' && --depth === 0) { writerLength = i - writerStart + 1; break; }
            }
          }
        }
        const writerVersion = content.match(/BBM_WRITER_VERSION:\s*([A-Za-z0-9._-]+)/i)?.[1] || 'marker tidak ada';
        const mapIdMatch = content.match(/\b(?:const|let|var)\s+MAPID\s*=\s*['"]([^'"]+)['"]/i)
          || content.match(/\bMAPID\s*[:=]\s*['"]([^'"]+)['"]/i)
          || content.match(/\bvar\s+MAPID\s*=\s*['"]pabdk-n['"]\s*\+\s*NN\s*\+\s*['"]-['"]\s*\+\s*DS8/i);
        const countMatch = content.match(/\bvar\s+NN\s*=\s*(\d+)/i);
const pabdBank = path === 'bank-soal-pabd-kelas4.html' && content.includes('bbm_active_pabd_20261214') && /\bSEL\s*=\s*['"]pabd['"]/i.test(content) && content.includes('bbm-ready') && content.includes('bbm-start') && content.includes('bbm-result') && content.includes('BBM_DAILY_KEY') && content.includes('BBM_DAILY_LIMIT=420');
const bindoBank = path === 'bank-soal-bindo-kelas4.html' && content.includes('bbm_active_bindo_20261214') && /\bSEL\s*=\s*['"]bindo['"]/i.test(content) && content.includes('bbm-ready') && content.includes('bbm-start') && content.includes('bbm-result') && content.includes('BBM_DAILY_KEY') && content.includes('BBM_DAILY_LIMIT=420');
        const bindoDualBank = path === 'bank-soal-bindo-kelas4-new.html' && content.includes("BBM_BANK_ID='bindo_dual_v1'") && content.includes('bbm-ready') && content.includes('bbm-start') && content.includes('bbm-result');
        const bingDualBank = path === 'bank-soal-bing-kelas4-new.html' && content.includes("BBM_BANK_ID='bing_dual_v1'") && ['bbm-ready', 'bbm-start', 'bbm-result', 'bbm-pause-control'].every(eventName => content.includes(eventName));
        const bingBank = path === 'bank-soal-bing-kelas4.html' && content.includes('bbm_active_bing_v3') && /\bSEL\s*=\s*['"]bing['"]/i.test(content);
const ppknBank = path === 'bank-soal-ppkn-kelas4.html' && content.includes('bbm_active_ppkn_20261214') && /\bSEL\s*=\s*['"]ppkn['"]/i.test(content) && content.includes('bbm-ready') && content.includes('bbm-start') && content.includes('bbm-result') && content.includes('BBM_DAILY_KEY') && content.includes('BBM_DAILY_LIMIT=420');
        const potekBank = path === 'bank-soal-potek-kelas4.html' && content.includes('bbm_active_potek_v2') && /\bSEL\s*=\s*['"]potek['"]/i.test(content);
const ipasBank = path === 'bank-soal-ipas-kelas4.html' && content.includes('bbm_active_ipas_20261214') && /\bSEL\s*=\s*['"]ipas['"]/i.test(content) && content.includes('bbm-ready') && content.includes('bbm-start') && content.includes('bbm-result') && content.includes('BBM_DAILY_KEY') && content.includes('BBM_DAILY_LIMIT=420');
const literasiBank = path === 'bank-soal-pem-literasi-kelas4.html' && content.includes('bbm_active_literasi_20261214') && /\bSEL\s*=\s*['"]literasi['"]/i.test(content) && content.includes('bbm-ready') && content.includes('bbm-start') && content.includes('bbm-result') && content.includes('BBM_DAILY_KEY') && content.includes('BBM_DAILY_LIMIT=420');
        const mtkBank = path === 'bank-soal-mtk-kelas4.html' && content.includes('bbm_active_mtk_20261214') && /\bSEL\s*=\s*['"]mtk['"]/i.test(content) && content.includes('bbm-ready') && content.includes('bbm-start') && content.includes('bbm-result') && content.includes('BBM_DAILY_KEY') && content.includes('BBM_DAILY_LIMIT=420');
        const pjokBank = path === 'pjok_14_20des.html' && /\bSEL\s*=\s*['"]pjok['"]/i.test(content) && content.includes('bbm-ready') && content.includes('bbm-start') && content.includes('bbm-result') && content.includes('BBM_DAILY_KEY');
        const pjokDualBank = path === 'bank-soal-pjok-kelas4-new.html' && content.includes("BBM_BANK_ID='pjok_dual_v1'") && ['bbm-ready', 'bbm-start', 'bbm-result', 'bbm-pause-control'].every(eventName => content.includes(eventName));
        const ppknDualBank = path === 'bank-soal-ppkn-kelas4-new.html' && content.includes("BBM_BANK_ID='ppkn_dual_v1'") && ['bbm-ready', 'bbm-start', 'bbm-result', 'bbm-pause-control'].every(eventName => content.includes(eventName));
        const ipasDualBank = path === 'bank-soal-ipas-kelas4-new.html' && content.includes("BBM_BANK_ID='ipas_dual_v1'") && ['bbm-ready', 'bbm-start', 'bbm-result', 'bbm-pause-control'].every(eventName => content.includes(eventName));
        const pabdDualBank = path === 'bank-soal-pabd-kelas4-new.html' && content.includes("BBM_BANK_ID='pabd_dual_v1'") && ['bbm-ready', 'bbm-start', 'bbm-result', 'bbm-pause-control'].every(eventName => content.includes(eventName));
        const potekDualBank = path === 'bank-soal-potek-kelas4-new.html' && content.includes('BBM_BANK_ID = "potek_dual_v1"') && /const SEL = "potek"/.test(content) && ['bbm-ready', 'bbm-start', 'bbm-result', 'bbm-pause-control'].every(eventName => content.includes(eventName));
        const literasiDualBank = path === 'bank-soal-pem-literasi-kelas4-new.html' && content.includes("BBM_BANK_ID='literasi_dual_v1'") && /var SEL='literasi'/.test(content) && ['bbm-ready', 'bbm-start', 'bbm-result', 'bbm-pause-control'].every(eventName => content.includes(eventName));
        const sbdpDualBank = path === 'bank-soal-sbdp-kelas4-new.html' && content.includes("BBM_BANK_ID='sbdp_dual_v1'") && /var SEL='sbdp'/.test(content) && ['bbm-ready', 'bbm-start', 'bbm-result', 'bbm-pause-control'].every(eventName => content.includes(eventName));
        const mtkDualBank = path === 'bank-soal-mtk-kelas4-new.html' && content.includes("BBM_BANK_ID='mtk_dual_v1'") && /const SEL = "mtk"/.test(content) && ['bbm-ready', 'bbm-start', 'bbm-result', 'bbm-pause-control'].every(eventName => content.includes(eventName));
        const sbdpBank = path === 'bank-soal-sbdp-kelas4.html' && /\bSEL\s*=\s*['"]sbdp['"]/i.test(content) && content.includes('bbm_active_sbdp_20261214') && content.includes('bbm-ready') && content.includes('bbm-start') && content.includes('bbm-result') && content.includes('BBM_DAILY_KEY') && content.includes('BBM_DAILY_LIMIT=420');
        if (mtkDualBank ? !(currentMode === 1 ? [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60].includes(currentJumlah) : [5, 10, 15, 20, 25, 30, 35, 40].includes(currentJumlah))
           : sbdpDualBank ? !(currentMode === 1 ? [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60].includes(currentJumlah) : [5, 10, 15, 20, 25, 30, 35, 40].includes(currentJumlah))
          : literasiDualBank ? !(currentMode === 1 ? [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60].includes(currentJumlah) : [5, 10, 15, 20, 25, 30, 35, 40].includes(currentJumlah))
          : potekDualBank ? !(currentMode === 1 ? [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60].includes(currentJumlah) : [5, 10, 15, 20, 25, 30, 35, 40].includes(currentJumlah))
          : pabdDualBank ? !(currentMode === 1 ? [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60].includes(currentJumlah) : [5, 10, 15, 20, 25, 30, 35, 40].includes(currentJumlah))
          : ipasDualBank ? !(currentMode === 1 ? [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60].includes(currentJumlah) : [5, 10, 15, 20, 25, 30, 35, 40].includes(currentJumlah))
          : ppknDualBank ? !(currentMode === 1 ? [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60].includes(currentJumlah) : [5, 10, 15, 20, 25, 30, 35, 40].includes(currentJumlah))
          : bindoDualBank ? !(currentMode === 1
            ? [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60].includes(currentJumlah)
            : [5, 10, 15, 20, 25, 30, 35, 40].includes(currentJumlah))
          : pabdBank ? ![5, 10, 15, 20, 25, 30, 35, 40].includes(currentJumlah)
          : bindoBank ? ![5, 10, 15, 20, 25, 30, 35, 40].includes(currentJumlah)
          : bingBank ? ![5, 10, 15, 20, 25, 30, 35, 40].includes(currentJumlah)
          : bingDualBank ? !(currentMode === 1 ? [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60].includes(currentJumlah) : [5, 10, 15, 20, 25, 30, 35, 40].includes(currentJumlah))
          : ppknBank ? ![5, 10, 15, 20, 25, 30, 35, 40].includes(currentJumlah)
          : potekBank ? ![5, 10, 15, 20, 25, 30, 35, 40].includes(currentJumlah)
          : ipasBank ? ![5, 10, 15, 20, 25, 30, 35, 40].includes(currentJumlah)
          : literasiBank ? ![5, 10, 15, 20, 25, 30, 35, 40].includes(currentJumlah)
          : pjokDualBank ? !(currentMode === 1 ? [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60].includes(currentJumlah) : [5, 10, 15, 20, 25, 30, 35, 40].includes(currentJumlah))
          : mtkDualBank ? false
           : mtkBank || pjokBank || sbdpBank ? ![5, 10, 15, 20, 25, 30, 35, 40].includes(currentJumlah)
          : (!mapIdMatch || !mapIdMatch[1].trim() || !countMatch || Number(countMatch[1]) !== currentJumlah)) {
          throw new Error('MAPID/jumlah tidak cocok');
        }
        if (aktif) {
          // Jangan hapus key pending/konfirmasi otomatis; status ini adalah bukti alur WA.
          const marker = content.match(/bbm_active_[a-z0-9_]+/i)?.[0] || 'marker tidak ditemukan';
          const countType = (type: 'A' | 'B') => {
            const start = content.indexOf('var ' + type + '=[');
            if (start < 0) return 'tidak terbaca';
            const end = content.indexOf('];', start);
            if (end < 0) return 'tidak terbaca';
            return (content.slice(start, end).match(/\{t\s*:/g) || []).length;
          };
          setLoadedBankDiag(JSON.stringify({
            path: path,
            marker: marker,
            PG: countType('A'),
            BS: countType('B'),
            rawFetchUrl: rawFetchUrl,
            responseUrl: responseUrl,
            responseLength: content.length,
            djb2XorUtf16: djb2.toString(16).padStart(8, '0'),
            saveDailyRewardSourceLength: writerLength,
            writerVersion: writerVersion
          }));
          setHtml(contentWithHelpers); setStatus('ready');
        }
      })
      .catch(() => { if (aktif) setStatus('missing'); });
    return () => { aktif = false; };
  }, [mapel, currentJumlah, currentMode]);

  const bukaBankTersedia = () => {
    const quotaNow = dailyQuotaState();
    suaraKlik();
    if (!html) { showToast('⚠️ Bank soal belum siap dibuka.'); return; }
    try {
      const declaredSubject = html.match(/\b(?:var|let|const)\s+SEL\s*=\s*['"]([a-z0-9_]+)['"]/i)?.[1]?.toLowerCase() || '';
      // Bindo dan PPKn dual bank tidak mendeklarasikan SEL; identitasnya ada di BBM_BANK_ID.
      const bankIdSubject = html.match(/\bBBM_BANK_ID\s*=\s*['"]([a-z0-9_]+)_dual_v1['"]/i)?.[1]?.toLowerCase() || '';
      const selectedSubject = declaredSubject || bankIdSubject;
      const isPpknDual = html.includes("BBM_BANK_ID='ppkn_dual_v1'");
      const isIpasDual = html.includes("BBM_BANK_ID='ipas_dual_v1'");
      const isPabdDual = html.includes("BBM_BANK_ID='pabd_dual_v1'");
      const isPotekDual = html.includes('BBM_BANK_ID = "potek_dual_v1"');
      const isLiterasiDual = html.includes("BBM_BANK_ID='literasi_dual_v1'");
      const isSbdpDual = html.includes("BBM_BANK_ID='sbdp_dual_v1'");
      const isMtkDual = html.includes("BBM_BANK_ID='mtk_dual_v1'");
      const validSelectedCounts = selectedSubject === 'bing' || selectedSubject === 'bindo' || selectedSubject === 'pjok' || ((selectedSubject === 'ppkn' && isPpknDual) || (selectedSubject === 'ipas' && isIpasDual) || (selectedSubject === 'pabd' && isPabdDual) || (selectedSubject === 'potek' && isPotekDual) || (selectedSubject === 'literasi' && isLiterasiDual) || (selectedSubject === 'sbdp' && isSbdpDual) || (selectedSubject === 'mtk' && isMtkDual))
        ? (currentMode === 1 ? [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60] : [5, 10, 15, 20, 25, 30, 35, 40])
        : [5, 10, 15, 20, 25, 30, 35, 40];
      if (!selectedSubject || !validSelectedCounts.includes(Number(currentJumlah))) {
        showToast('⚠️ Pilihan jumlah soal tidak valid. Silakan pilih ulang.');
        return;
      }
      const globalSelection = { mapel: selectedSubject, n: Number(currentJumlah), mode: Number(currentMode), savedAt: Date.now() };
      console.log('[BBM][BankSoalScreen] pilihan sesi dikunci:', globalSelection);
      localStorage.setItem('bbm_session_selection_v1', JSON.stringify(globalSelection));
      if (/bbm_active_pabd_v2/.test(html)) localStorage.setItem('bbm_pabd_selection_v1', JSON.stringify({ mapel: 'pabd', n: currentJumlah }));
      if (/bbm_active_bindo_v3/.test(html)) localStorage.setItem('bbm_bindo_selection_v1', JSON.stringify({ mapel: 'bindo', n: currentJumlah, mode: currentMode }));
      if (html.includes("BBM_BANK_ID='bindo_dual_v1'")) localStorage.setItem('bbm_bindo_selection_v1', JSON.stringify({ mapel: 'bindo', n: currentJumlah, mode: currentMode }));
      if (/bbm_active_bing_v3/.test(html)) localStorage.setItem('bbm_bing_selection_v1', JSON.stringify({ mapel: 'bing', n: currentJumlah }));
      if (/bbm_active_bing_20261214/.test(html)) localStorage.setItem('bbm_bing_selection_v1', JSON.stringify({ mapel: 'bing', n: currentJumlah }));
      if (html.includes("BBM_BANK_ID='pjok_dual_v1'")) localStorage.setItem('bbm_pjok_selection_v1', JSON.stringify({ mapel: 'pjok', n: currentJumlah, mode: currentMode }));
      if (isPpknDual) localStorage.setItem('bbm_ppkn_selection_v1', JSON.stringify({ mapel: 'ppkn', n: currentJumlah, mode: currentMode }));
      if (isIpasDual) localStorage.setItem('bbm_ipas_selection_v1', JSON.stringify({ mapel: 'ipas', n: currentJumlah, mode: currentMode }));
      if (isPabdDual) localStorage.setItem('bbm_pabd_selection_v1', JSON.stringify({ mapel: 'pabd', n: currentJumlah, mode: currentMode }));
      if (isPotekDual) localStorage.setItem('bbm_potek_selection_v1', JSON.stringify({ mapel: 'potek', n: currentJumlah, mode: currentMode }));
      if (isLiterasiDual) localStorage.setItem('bbm_literasi_selection_v1', JSON.stringify({ mapel: 'literasi', n: currentJumlah, mode: currentMode }));
      if (isSbdpDual) localStorage.setItem('bbm_sbdp_selection_v1', JSON.stringify({ mapel: 'sbdp', n: currentJumlah, mode: currentMode }));
      if (html.includes("BBM_BANK_ID='bing_dual_v1'")) {
        const bingSelection = { mapel: 'bing', n: currentJumlah, mode: currentMode };
        console.log('[BBM][BING][BankSoalScreen] menyimpan pilihan sesi:', bingSelection);
        localStorage.setItem('bbm_bing_selection_v1', JSON.stringify(bingSelection));
      }
      if (/bbm_active_ppkn_v3/.test(html)) localStorage.setItem('bbm_ppkn_selection_v1', JSON.stringify({ mapel: 'ppkn', n: currentJumlah }));
      if (/bbm_active_potek_v2/.test(html)) localStorage.setItem('bbm_potek_selection_v1', JSON.stringify({ mapel: 'potek', n: currentJumlah }));
      if (/bbm_active_ipas_v1/.test(html)) localStorage.setItem('bbm_ipas_selection_v1', JSON.stringify({ mapel: 'ipas', n: currentJumlah }));
      if (/bbm_active_literasi_v2/.test(html)) localStorage.setItem('bbm_literasi_selection_v1', JSON.stringify({ mapel: 'literasi', n: currentJumlah }));
      if (/\bSEL\s*=\s*['"]mtk['"]/i.test(html)) localStorage.setItem('bbm_mtk_selection_v1', JSON.stringify({ mapel: 'mtk', n: currentJumlah, mode: currentMode }));
      if (/\bSEL\s*=\s*['"]pjok['"]/i.test(html)) localStorage.setItem('bbm_pjok_selection_v1', JSON.stringify({ mapel: 'pjok', n: currentJumlah }));
      if (/\bSEL\s*=\s*['"]sbdp['"]/i.test(html)) localStorage.setItem('bbm_sbdp_selection_v1', JSON.stringify({ mapel: 'sbdp', n: currentJumlah }));
      localStorage.setItem('bbm_pending_github_html_v1', html);
    } catch { showToast('⚠️ Penyimpanan perangkat tidak cukup.'); return; }
    go('s-upload');
  };

  const mintaBankSoal = () => {
    const quotaNow = dailyQuotaState();
    suaraKlik();
    const now = new Date();
    const hari = now.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const jam = now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', hour12: false });
    const aturanMode = currentMode === 1
      ? ['📌 ATURAN MODE TAMBAH WAKTU', '• Selesaikan latihan sesuai jumlah soal dan waktu yang dipilih.', '• Setiap 20 menit belajar menghasilkan 15 menit tabungan waktu.', '• Waktu belajar mode ini tidak masuk hitungan batas HP harian 7 jam.']
      : ['📌 ATURAN MODE BUKA KUNCI', '• Kerjakan semua soal dengan teliti sampai selesai.', '• Nilai harus 100% benar untuk memenuhi syarat buka kunci.', '• Setiap soal mendapat waktu 2 menit.', '• Total waktu pengerjaan dihitung dari jumlah soal × 2 menit.'];
    const pesan = [
      '💖 BELAJAR BARENG MAMI 💖', '📅 Hari: ' + hari, '🕐 Jam: ' + jam + ' WIB', '',
      '🏫 Hari Belajar: ' + (selectedDay || '-'), '🎮 Mode: ' + modeNama, '📚 Mapel: ' + mapelLabelWA,
      '🔢 Soal: ' + (currentJumlah > 0 ? currentJumlah : '-'),
      labelHadiahWaktu + (currentWaktu || '-'),
      '⏱️ Waktu pengerjaan: ' + (currentJumlah > 0 ? waktuPengerjaanMenit + ' menit (' + currentJumlah + ' soal × 2 menit)' : '-'),
      '📍 Metode: ' + (currentMetode || 'HTML Aplikasi'), '', ...aturanMode, '',
      '🤖 TAMBAHAN UNTUK AI PEMBUAT BANK SOAL',
      '🏫 Sekolah: SDN Gelamjaya II',
      '🎓 Kelas: 4 SD',
      '📘 Kurikulum: Kurikulum Merdeka',
      '📅 Tahun Pelajaran: 2026/2027',
      '📖 Semester: Gasal',
      '📚 Buat soal khusus untuk mapel: ' + mapelLabelWA,
      '🔢 Jumlah soal yang dibuat: ' + (currentJumlah > 0 ? currentJumlah : '-'),
      '📄 Hasil berupa file HTML yang bisa digunakan di aplikasi Belajar Bareng Mami.',
      '• Tampilkan soal untuk dikerjakan Grace tanpa menampilkan kunci jawaban atau pembahasan.',
      '• Pastikan soal sesuai materi kelas 4 semester gasal, jelas, tidak ambigu, dan tidak berulang.', '',
      '📄 Mami, tolong kirim file HTML soal untuk Grace ya 💖',
      '⏳ Grace tunggu minimal 1 jam ya Mami...', '', '✍️ Dari Grace 💖',
    ].join('\n');
    bukaWA(pesan, showToast);
    localStorage.setItem('menungguSoal', 'true');
    localStorage.setItem('menungguMapel', mapel.toLowerCase());
    localStorage.setItem('waktuBatasTunggu', String(Date.now() + 60 * 60 * 1000));
    localStorage.setItem('cobaKirimUlang', '0');
    setTimeout(() => go('s-tunggu'), 600);
  };

  return (
    <div className="screen" style={{ maxWidth: 620, margin: '0 auto', padding: '18px 16px 32px' }}>
      <details hidden open style={{ background: '#fff8e8', border: '2px solid #d6a84b', borderRadius: 12, padding: 12, marginBottom: 14, color: '#303957' }}>
        <summary style={{ fontWeight: 900, cursor: 'pointer' }}>🛠️ Diagnostik kuota sementara · Mami</summary>
        <div style={{ fontSize: 12, marginTop: 8, lineHeight: 1.5 }}>
          <b>Build aplikasi:</b> {APP_BUILD_COMMIT.slice(0, 7)} · {APP_BUILD_TIME}<br />
          <b>Status ledger:</b> {diagnosticLedgerStatus}<br />
          <b>Waktu WIB / tanggal kunci:</b> {diagnosticDate}<br />
          <b>Identitas bank HTML yang berhasil dimuat:</b> {loadedBankDiag}<br />
          <b>SoalCountScreen.dailyQuotaState() (pembacaan total):</b> {JSON.stringify(diagnosticCountState)}<br />
          <b>BankSoalScreen.dailyQuotaState():</b> {JSON.stringify(dailyQuota)}<br />
          <b>ISI MENTAH localStorage · bbm_daily_reward_ledger_v1:</b>
          <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: 11, background: '#f2f2f2', padding: 9, borderRadius: 8 }}>{diagnosticLedgerRaw}</pre>
          <b>CATATAN KONFIRMASI SESI (read-only; sumber dari record tersimpan):</b>
          <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: 11, background: '#f2f2f2', padding: 9, borderRadius: 8 }}>{JSON.stringify(diagnosticConfirmationAudit, null, 2)}</pre>
          <b>ISI MENTAH KEY TERLINDUNGI, RIWAYAT MAPEL, BONUS MINGGUAN, KONFIRMASI & PENDING:</b>
          <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: 11, background: '#f2f2f2', padding: 9, borderRadius: 8 }}>{JSON.stringify(diagnosticPendingAudit, null, 2)}</pre>
        </div>
      </details>
      <div style={{ background: 'linear-gradient(135deg,#514fc2,#9275ed)', color: '#fff', borderRadius: 22, padding: 22, marginBottom: 16 }}>
        <div style={{ fontSize: 12, fontWeight: 900, letterSpacing: 1 }}>BANK SOAL GRACE</div>
        <h2 style={{ margin: '9px 0 6px', fontSize: 24 }}>Belajar Bareng Mami 💖</h2>
        <div style={{ fontSize: 14, lineHeight: 1.55, opacity: .94 }}>{mapel} · {currentJumlah > 0 ? currentJumlah + ' soal' : 'Jumlah soal belum dipilih'} · {modeNama}</div>
      </div>
      {currentMode === 2 && <div style={{ background: '#eef8ff', border: '1px solid #b8ddf4', color: '#303957', borderRadius: 14, padding: 13, marginBottom: 14, lineHeight: 1.5 }}><b>Hadiah sesi dihitung penuh: jumlah soal × 6 menit.</b><br />Plafon penggunaan HP diatur oleh Mami melalui Family Link.</div>}
      {mode2Unavailable && <button type="button" className="btn-s" onClick={() => go('s-dash')} style={{ width: '100%', marginBottom: 12 }}>🏠 Kembali ke Beranda</button>}
      <div style={{ background: '#fff', border: '1px solid #e9eaf4', borderRadius: 20, padding: 18, marginBottom: 14, color: '#303957' }}>
        <b>STATUS BANK GITHUB</b>
        <div style={{ marginTop: 8, fontSize: 14 }}>
          {bingNotAvailableYet ? 'ℹ️ Bank soal B. Inggris belum tersedia. Aktif mulai 21 Desember 2026.' : status === 'checking' ? '⏳ Memeriksa bank soal di GitHub…' : status === 'ready' ? '✅ Bank soal tersedia. Bisa langsung dibuka tanpa meminta lewat WhatsApp.' : 'ℹ️ Bank soal untuk pilihan ini belum ditemukan di GitHub. WhatsApp tersedia sebagai jalur cadangan.'}
        </div>
      </div>
      {status === 'ready' && <button type="button"  onClick={bukaBankTersedia} style={{ width: '100%', minHeight: 54, border: 0, borderRadius: 16, padding: 14, background: 'linear-gradient(115deg,#1f9d65,#2fd08a)', color: '#fff', fontWeight: 900, fontSize: 16, cursor: 'pointer' }}>📖 Buka Bank Soal {currentJumlah} Nomor</button>}
      {status === 'missing' && !bingNotAvailableYet && <button type="button"  onClick={mintaBankSoal} style={{ width: '100%', minHeight: 54, border: 0, borderRadius: 16, padding: 14, background: 'linear-gradient(115deg,#6559d7,#9275ed)', color: '#fff', fontWeight: 900, fontSize: 15, cursor: 'pointer' }}>📲 Minta Soal ke WhatsApp Mami</button>}
      <button type="button" className="btn-s back-button-floating" onClick={() => go('s-metode')} style={{ width: '100%', marginTop: 10 }}>← Kembali</button>
    </div>
  );
};
