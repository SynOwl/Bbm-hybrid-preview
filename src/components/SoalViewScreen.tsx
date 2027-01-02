import React, { useState, useRef, useEffect } from 'react';
import { flushSync } from 'react-dom';
import { useApp } from '../context/AppContext';
import { ensureDailyLedgerUnified, getDailyQuotaState, readDailyLedger, writeDailyLedgerDay, recordDailyClaim, markDailyIbadahQuota } from '../utils/dailyLedger';
import { getDailyQuotaConfig } from '../utils/holidayBonus.js';
import { appendBbmResultDiagnostic, buildBbmResultDiagnostic } from '../utils/bbmResultDiagnostics';
import { suaraKlik } from '../utils/audio';
import { buildMode1BonusRequestLines, readMode1BonusRequest } from '../utils/mode1BonusRequest';
import { getMode2FirstSessionBonusMinutes, isMode1ClaimForCurrentWibDay } from '../utils/bonusRules';
import { appendWeeklyWaLog, formatWeeklyWaLog } from '../utils/weeklyCommunicationLog';
import { repairWeeklyQuotaProgress } from '../utils/weeklyQuotaRepair';
import { getWeeklyMode2Gate } from '../utils/weeklyMode2Gate';

interface SoalViewScreenProps {
  htmlContent: string;
}


const WEEKLY_PROGRESS_KEY = 'bbm_weekly_progress_v1';
const WEEKLY_ARCHIVE_KEY = 'bbm_weekly_archive_v1';
const WEEKLY_FEEDBACK_PROMPTED_KEY = 'bbm_weekly_feedback_prompted_week_v1';
const WEEKLY_FEEDBACK_REMINDER_KEY = 'bbm_weekly_feedback_reminder_week_v1';
const WEEKLY_MAPELS: Record<string, string> = {
  bing: 'B. Inggris', bindo: 'B. Indonesia', ppkn: 'PPKn', pabd: 'PABD Kristen',
  potek: 'POTEK', ipas: 'IPAS', mtk: 'Matematika', literasi: 'Pem. Literasi',
  pjok: 'PJOK', sbdp: 'SBdP',
};
const getWeekKeyWIB = () => {
  const d = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const day = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - day);
  return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
};
const getWeeklyProgressStorageKey = (week = getWeekKeyWIB()) => 'progress-minggu-' + week;
const normalizeWeeklyProgress = (progress: any) => {
  if (!progress || typeof progress !== 'object') return progress;
  const { bonus, ...rest } = progress;
  return { ...rest, bonusMapel: progress.bonusMapel || bonus || {} };
};
const readWeeklyProgressFromStorage = () => {
  const week = getWeekKeyWIB();
  try {
    const keyed = JSON.parse(localStorage.getItem(getWeeklyProgressStorageKey(week)) || 'null');
    if (keyed && keyed.week === week) return normalizeWeeklyProgress(keyed);
    const legacy = JSON.parse(localStorage.getItem(WEEKLY_PROGRESS_KEY) || 'null');
    if (legacy && legacy.week === week) {
      const normalized = normalizeWeeklyProgress(legacy);
      localStorage.setItem(getWeeklyProgressStorageKey(week), JSON.stringify(normalized));
      return normalized;
    }
  } catch {}
  return null;
};
const getWeeklyProgress = () => {
  const week = getWeekKeyWIB();
  const saved = readWeeklyProgressFromStorage();
  if (saved) return saved;
  try {
    const legacy = JSON.parse(localStorage.getItem(WEEKLY_PROGRESS_KEY) || 'null');
    if (legacy?.week) {
      const archive = JSON.parse(localStorage.getItem(WEEKLY_ARCHIVE_KEY) || '[]');
      const safeArchive = Array.isArray(archive) ? archive.filter((x: any) => x?.week !== legacy.week) : [];
      safeArchive.unshift(legacy);
      localStorage.setItem(WEEKLY_ARCHIVE_KEY, JSON.stringify(safeArchive.slice(0, 4)));
    }
  } catch {}
  const fresh = { week, mapel: {}, bonusMapel: {}, totalHadiah: 0, feedback: [], results: [] };
  saveWeeklyProgress(fresh);
  return fresh;
};
const saveWeeklyProgress = (progress: any) => {
  try {
    const week = progress?.week || getWeekKeyWIB();
    const normalized = normalizeWeeklyProgress(progress);
    const serialized = JSON.stringify({ ...normalized, week });
    localStorage.setItem(getWeeklyProgressStorageKey(week), serialized);
    localStorage.setItem(WEEKLY_PROGRESS_KEY, serialized);
  } catch {}
};
const generateWeeklyReport = (progress = readWeeklyProgressFromStorage()) => {
  const sessions = Array.isArray(progress?.results) ? progress.results : [];
  const byMapel: Record<string, any[]> = {};
  sessions.forEach((session: any) => {
    const key = String(session?.mapel || '');
    if (!key || !WEEKLY_MAPELS[key]) return;
    if (!byMapel[key]) byMapel[key] = [];
    byMapel[key].push(session);
  });
  const feedbackRows = Array.isArray(progress?.feedback) ? progress.feedback : [];
  const entries = Object.keys(WEEKLY_MAPELS).filter(key => byMapel[key]?.length).map(key => {
    const rows = byMapel[key];
    const values = rows.map((row: any) => Number(row?.nilai)).filter((n: number) => Number.isFinite(n));
    const stars = rows.map((row: any) => Number(row?.bintang ?? row?.rating)).filter((n: number) => Number.isFinite(n) && n > 0);
    const averageScore = values.length ? values.reduce((a: number, b: number) => a + b, 0) / values.length : 0;
    const averageStars = stars.length ? stars.reduce((a: number, b: number) => a + b, 0) / stars.length : 0;
    const hints = rows.reduce((sum: number, row: any) => sum + Math.max(0, Number(row?.hint ?? row?.petunjuk ?? 0) || 0), 0);
    const repairs = rows.reduce((sum: number, row: any) => {
      const logs = Array.isArray(row?.log) ? row.log : [];
      const fromLog = logs.filter((item: any) => Number(item?.round || 1) > 1).length;
      return sum + Math.max(0, Number(row?.rondePerbaikan ?? row?.totalRondePerbaikan ?? row?.perbaikan ?? fromLog) || 0);
    }, 0);
    const wrong = rows.reduce((sum: number, row: any) => {
      const logs = Array.isArray(row?.log) ? row.log : [];
      if (!logs.length) return sum;
      const first = new Map<string, any>();
      logs.forEach((item: any, index: number) => {
        const no = String(item?.id || item?.questionId || ((item?.q || item?.topik) ? String(item?.type || '') + '|' + String(item?.q || item?.topik) : item?.no || index + 1));
        if (!first.has(no) || Number(item?.round || 1) < Number(first.get(no)?.round || 1)) first.set(no, item);
      });
      return sum + [...first.values()].filter((item: any) => Number(item?.ok) !== 1).length;
    }, 0);
    const pass = rows.reduce((sum: number, row: any) => {
      const logs = Array.isArray(row?.log) ? row.log : [];
      const first = new Map<string, any>();
      logs.forEach((item: any, index: number) => {
        const no = String(item?.id || item?.questionId || ((item?.q || item?.topik) ? String(item?.type || '') + '|' + String(item?.q || item?.topik) : item?.no || index + 1));
        if (!first.has(no) || Number(item?.round || 1) < Number(first.get(no)?.round || 1)) first.set(no, item);
      });
      const supplied = Number(row?.passBaru ?? row?.passNew);
      return sum + (Number.isFinite(supplied) ? Math.max(0, supplied) : [...first.values()].filter((item: any) => Number(item?.ok) === 1).length);
    }, 0);
    const wajibUlang = rows.reduce((sum: number, row: any) => {
      const supplied = Number(row?.wajibUlang);
      if (Number.isFinite(supplied)) return sum + Math.max(0, supplied);
      return sum + (Array.isArray(row?.log) ? (() => {
        const first = new Map<number, any>();
        row.log.forEach((item: any, index: number) => {
          const no = Number(item?.no || index + 1);
          if (!first.has(no) || Number(item?.round || 1) < Number(first.get(no)?.round || 1)) first.set(no, item);
        });
        return [...first.values()].filter((item: any) => Number(item?.ok) !== 1).length;
      })() : 0);
    }, 0);
    const moods = feedbackRows.filter((item: any) => item?.mapel === key)
      .sort((a: any, b: any) => String(b?.waktu || '').localeCompare(String(a?.waktu || '')));
    const lastMood = moods[0]?.mood || '';
    const needsPractice = (stars.length > 0 && averageStars <= 2.5) ||
      (values.length > 0 && averageScore < 60) ||
      hints >= Math.max(3, rows.length * 3) || wrong >= 3;
    return {
      key, name: WEEKLY_MAPELS[key], sessions: rows.length, averageScore, averageStars,
      hints, repairs, wrong, pass, wajibUlang, mood: lastMood, studySeconds: rows.reduce((sum: number, row: any) => sum + Math.max(0, Number(row?.waktuDetik || 0)), 0),
      rewardMinutes: rows.reduce((sum: number, row: any) => sum + Math.max(0, Number(row?.hadiah || 0)), 0),
      needsPractice
    };
  });
  const allStars = sessions.map((row: any) => Number(row?.bintang ?? row?.rating)).filter((n: number) => Number.isFinite(n) && n > 0);
  const averageStars = allStars.length ? allStars.reduce((a: number, b: number) => a + b, 0) / allStars.length : 0;
  const allScores = sessions.map((row: any) => Number(row?.nilai)).filter((n: number) => Number.isFinite(n));
  const averageScore = allScores.length ? allScores.reduce((a: number, b: number) => a + b, 0) / allScores.length : 0;
  const bonusLeft = Object.values(progress?.bonusMapel || progress?.bonus || {}).reduce((sum: number, value: any) => sum + Math.max(0, Number(value) || 0), 0);
  const totalStudySeconds = sessions.reduce((sum: number, row: any) => sum + Math.max(0, Number(row?.waktuDetik || 0)), 0);
  const totalHadiah = sessions.reduce((sum: number, row: any) => sum + Math.max(0, Number(row?.hadiah || 0)), 0);
  const unfinished = Object.keys(WEEKLY_MAPELS).filter(key => !byMapel[key]?.length).map(key => ({ key, name: WEEKLY_MAPELS[key] }));
  return {
    week: progress?.week || getWeekKeyWIB(), entries, averageStars, averageScore,
    totalHadiah: totalHadiah || Math.max(0, Number(progress?.totalHadiah || 0)),
    totalStudySeconds, bonusLeft, unfinished,
    needsPractice: entries.filter(entry => entry.needsPractice),
    maintain: entries.filter(entry => !entry.needsPractice && entry.averageScore >= 80 && entry.averageStars >= 4),
    progress
  };
};
const generateWhatsAppMessage = (baseMessage: string, progress = readWeeklyProgressFromStorage()) => {
  const report = generateWeeklyReport(progress);
  const feedback = progress?.weeklyFeedback;
  const totalMinutes = Math.round(report.totalStudySeconds / 60);
  const timeLabel = (value: number) => Math.floor(value / 60) + ' jam ' + (value % 60) + ' menit';
  const recap = [
    '',
    '---',
    '📊 RAPOR MINI MINGGUAN GRACE',
    '• Minggu mulai: ' + report.week,
    '• Mapel selesai: ' + report.entries.length + '/10',
    '• Mapel belum dikerjakan: ' + (report.unfinished.map((x: any) => x.name).join(', ') || 'Tidak ada'),
    '• Rata-rata bintang: ' + report.averageStars.toFixed(1) + '/5',
    '• Rata-rata nilai seluruh sesi: ' + report.averageScore.toFixed(1) + '%',
    '• Total waktu belajar: ' + timeLabel(totalMinutes),
    '• Total hadiah cair: ' + formatMinutesForWhatsApp(report.totalHadiah),
    '• Bonus tersisa: ' + report.bonusLeft + ' menit (hangus Senin 00.00 WIB)',
    '• Riwayat pengiriman WA:', formatWeeklyWaLog(),
    '',
    '📚 DETAIL PER MAPEL',
    ...(report.entries.length ? report.entries.map((entry: any) =>
      '• ' + entry.name + ': nilai ' + entry.averageScore.toFixed(1) + '%, ' + entry.sessions + ' sesi, ' +
      entry.averageStars.toFixed(1) + '/5 bintang, pass ' + entry.pass + ', wajib ulang ' + entry.wajibUlang +
      ', waktu ' + formatStudyDuration(entry.studySeconds) + ', petunjuk ' + entry.hints + ', ronde perbaikan ' + entry.repairs +
      ', salah ' + entry.wrong + ', mood terakhir ' + (entry.mood || '—') +
      (entry.needsPractice ? ' ⚠ PERLU LATIHAN LAGI' : '')
    ) : ['Belum ada sesi tercatat.']),
    '',
    '⚠️ PERLU LATIHAN: ' + (report.needsPractice.map((x: any) => x.name).join(', ') || 'Tidak ada tanda kesulitan menonjol'),
    '🌟 PERTAHANKAN: ' + (report.maintain.map((x: any) => x.name).join(', ') || 'Terus tingkatkan mapel yang lain'),
    ...(feedback ? [
      '',
      '💬 FEEDBACK PENGALAMAN MINGGU INI',
      '• Rating keseluruhan: ' + Number(feedback.rating || 0) + '/5',
      '• Mood: ' + (feedback.mood || '—'),
      '• Tampilan & kenyamanan app: ' + Number(feedback.comfortRating || 0) + '/5 ' + (feedback.comfortMood || ''),
      '• Mapel favorit: ' + (WEEKLY_MAPELS[feedback.favoriteSubject] || feedback.favoriteSubject || '—'),
      '• Bagian paling sulit: ' + (feedback.difficultPart || '—'),
      '• Kesulitan soal: ' + (feedback.difficultyRating || '—'),
      '• Hint: ' + (feedback.hintHelpfulness || '—'),
      '• Feedback jenis soal: ' + (feedback.questionType || '—') + ' · ' + (feedback.questionTypeComment || '—'),
      '• Komentar: ' + (feedback.comment || 'Tidak ada komentar')
    ] : ['', '💬 FEEDBACK PENGALAMAN MINGGU INI: belum diisi (muncul hari Minggu)']),
    '---'
  ].join('\n');
  return baseMessage + recap;
};

const DAILY_REWARD_KEY = 'bbm_daily_reward_ledger_v1';
const formatStudyMinutes = (minutes: number) => {
  const total = Math.max(0, Math.ceil(Number(minutes) || 0)), hours = Math.floor(total / 60), rest = total % 60;
  return hours ? hours + ' jam' + (rest ? ' ' + rest + ' menit' : '') : rest + ' menit';
};
const formatStudyDuration = (seconds: number) => {
  const total = Math.max(0, Math.floor(Number(seconds) || 0)), hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60), rest = total % 60;
  return hours ? hours + ' jam ' + minutes + ' menit ' + rest + ' detik'
    : minutes ? minutes + ' menit ' + rest + ' detik' : rest + ' detik';
};
// Waktu pengerjaan is the actual duration of this session only.
const patchSessionTimeInReport = (report: string, seconds: number) =>
  String(report || '').replace(
    /^([•-]\s*Waktu(?: pengerjaan)?:\s*).*$/mi,
    '$1' + formatStudyDuration(seconds)
  );

// Terpakai and Sisa kuota are based on today's redeemed claims in the daily reward ledger.
const patchDailyClaimInReport = (report: string, now: Date = new Date()) => {
  const quotaState = getDailyQuotaState(undefined, now);
  const usedMinutes = Math.max(0, Number(quotaState.used) || 0);
  const remaining = Math.max(0, Number(quotaState.remaining) || 0);
  return String(report || '')
    .replace(/^([•-]\s*Terpakai:\s*).*$/mi, '$1' + formatStudyMinutes(usedMinutes) + ' (' + usedMinutes + ' menit)')
    .replace(/^([•-]\s*Sisa kuota(?: hari ini)?:\s*).*$/mi, '$1' + formatStudyMinutes(remaining) + ' (' + remaining + ' menit)');
};
const getTodayKeyWIB = (now: Date = new Date()) => {
  const d = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
};
const openWhatsAppUrl = (url: string) => {
  let intentUrl = url;
  let fallbackUrl = url;
  try {
    const parsed = new URL(url, window.location.href);
    const text = parsed.searchParams.get('text') || '';
    const phone = parsed.searchParams.get('phone') || '6285778843327';
    fallbackUrl = 'https://wa.me/' + encodeURIComponent(phone) + '?text=' + encodeURIComponent(text);
    intentUrl = 'intent://send?phone=' + encodeURIComponent(phone) + '&text=' + encodeURIComponent(text) +
      '#Intent;scheme=whatsapp;package=com.whatsapp;S.browser_fallback_url=' + encodeURIComponent(fallbackUrl) + ';end';
  } catch {}

  // The click handler has already preserved the user's gesture. Navigate the
  // top-level WebView/browser directly: window.open(..., 'noopener') returns
  // null by design in several browsers and cannot confirm that WhatsApp opened.
  // Android handles the intent; its browser_fallback_url opens wa.me if the app
  // is unavailable. If a WebView rejects intent:// without leaving this page,
  // retry the HTTPS deep link after a short delay.
  try {
    window.location.assign(intentUrl);
    window.setTimeout(() => {
      if (document.visibilityState === 'visible' && !document.hidden) {
        try { window.location.assign(fallbackUrl); } catch {}
      }
    }, 1200);
    return true;
  } catch {
    try { window.location.assign(fallbackUrl); return true; } catch { return false; }
  }
};
const formatTodayWIB = () => new Date(Date.now() + 7 * 60 * 60 * 1000).toLocaleDateString('id-ID', {
  timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'short', year: 'numeric'
});
const formatMinutesForWhatsApp = (value: number) => {
  const total = Math.max(0, Math.round(Number(value) || 0));
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  const readable = hours ? (hours + ' jam' + (minutes ? ' ' + minutes + ' menit' : '')) : (minutes + ' menit');
  return readable + ' (' + total + ' menit)';
};
const getDailyActivityNote = () => {
  const today = getTodayKeyWIB();
  try {
    const all = JSON.parse(localStorage.getItem('bbm_daily_activity_notes_v1') || '{}');
    if (all && all[today]) return all[today];
    const saved = JSON.parse(localStorage.getItem('bbm_daily_activity_note_v1') || 'null');
    if (saved && saved.date === today) return saved;
  } catch {}
  return { date: today, status: '', reason: '', ibadah: '', ibadahTime: '', kegiatan: '' };
};
const buildWeeklyWhatsAppUrl = (data: any, mapelNama: string, count: number, rewardMinutes: number, dailyRemaining: number, dayNote: any, isHoliday: boolean, weeklyProgress: any) => {
  const logs = Array.isArray(data.log) ? data.log : [];
  const firstAttempts = new Map<number, any>();
  logs.forEach((entry: any, index: number) => {
    const no = Number(entry?.no || index + 1);
    if (!firstAttempts.has(no) || Number(entry?.round || 1) < Number(firstAttempts.get(no)?.round || 1)) firstAttempts.set(no, entry);
  });
  const correct = [...firstAttempts.values()].filter((entry: any) => Number(entry?.ok) === 1).length;
  const score = Number(data.nilai);
  const percent = Number.isFinite(score) ? score : Math.round((correct / Math.max(1, count)) * 100);
  const starCount = Math.max(0, Math.min(5, Math.round(Number(data.bintang) || 0)));
  const stars = starCount ? '⭐'.repeat(starCount) : '☆';
  const hintCount = Math.max(0, Number(data.hint ?? data.petunjuk) || 0);
  const repairRounds = Math.max(0, Number(data.rondePerbaikan ?? data.totalRondePerbaikan ?? data.perbaikan ?? data.ronde) ||
    logs.filter((entry: any) => Number(entry?.round || 1) > 1).length);
  const seconds = Math.max(0, Math.floor(Number(data.waktuDetik) || 0));
  const duration = seconds >= 3600
    ? Math.floor(seconds / 3600) + ' jam ' + Math.floor((seconds % 3600) / 60) + ' menit ' + (seconds % 60) + ' detik'
    : seconds >= 60 ? Math.floor(seconds / 60) + ' menit ' + (seconds % 60) + ' detik' : seconds + ' detik';
  const detail = logs.length ? logs.map((entry: any, index: number) => [
    (Number(entry?.no) || index + 1) + '. ' + String(entry?.topik || entry?.q || 'Soal').slice(0, 180),
    '   Ronde: ' + (Number(entry?.round) || 1),
    '   Jawaban: ' + String(entry?.jawab ?? '-').slice(0, 180),
    '   Kunci: ' + String(entry?.kunci ?? '-').slice(0, 180),
    '   ' + (Number(entry?.ok) === 1 ? '✅ Benar' : '❌ Belum tepat')
  ].join('\n')).join('\n') : 'Log jawaban tidak tersedia dari data sesi ini.';
  const currentDayNote = getDailyActivityNote();
  const reportDayNote = currentDayNote?.date === dayNote?.date
    ? { ...(dayNote || {}), ...(currentDayNote || {}) }
    : (dayNote || currentDayNote || {});
  const noteDate = String(reportDayNote?.date || getTodayKeyWIB()).slice(0, 10);
  ensureDailyLedgerUnified();
  const dailyQuotaState = getDailyQuotaState();
  const dailyUsedMinutes = Math.max(0, Number(dailyQuotaState.used) || 0);
  const dailyRemainingMinutes = Math.max(0, Number(dailyQuotaState.remaining) || 0);
  const resultMode = Number(data.mode) === 1 ? 1 : 2;
  const awardedMinutes = Math.max(0, Number(rewardMinutes) || 0);
  const formulaMinutes = resultMode === 1 ? Math.max(0, Number(count) || 0) * 5 : awardedMinutes;
  const mode1Correct = [...firstAttempts.values()].filter((entry: any) => Number(entry?.ok) === 1).length;
  const mode1Wrong = Math.max(0, Number(count) - mode1Correct);
  const mode1Net = (mode1Correct - mode1Wrong) * 5;
  const formatSignedMinutes = (value: number) => {
    const total = Math.abs(Math.round(Number(value) || 0));
    const hours = Math.floor(total / 60);
    const minutes = total % 60;
    const label = hours ? hours + ' jam' + (minutes ? ' ' + minutes + ' menit' : '') : minutes + ' menit';
    return (value < 0 ? '−' : value > 0 ? '+' : '') + label + ' (' + (value < 0 ? '−' : '') + total + ' menit)';
  };
  const familyLinkMinutes = resultMode === 1 ? mode1Net : awardedMinutes;
  const statusLine = getDailyQuotaConfig().isHolidayBonus ? '🎁 Hari Libur'
    : reportDayNote?.status === 'Hari Sekolah' ? '🏫 Hari Sekolah'
    : reportDayNote?.status === 'Hari Libur' ? '🎈 Hari Libur'
    : reportDayNote?.status === 'Libur Sekolah' ? '📚 Libur Sekolah: ' + (reportDayNote?.reason || '—')
    : '—';
  const activityLines = [
    '📅 HARI INI:',
    '• Status: ' + statusLine,
    '• Ibadah: ' + (reportDayNote?.ibadah ? '✅ Ada — "' + reportDayNote.ibadah + '"' : '—'),
    '• Kegiatan Gereja: ' + (reportDayNote?.kegiatan ? '✅ Ada — "' + reportDayNote.kegiatan + '"' : '—'),
    '• Terpakai: ' + formatMinutesForWhatsApp(dailyUsedMinutes),
    '• Sisa kuota: ' + formatMinutesForWhatsApp(dailyRemainingMinutes),
  ];
  const bonusRecommendationLines = resultMode === 1 ? buildMode1BonusRequestLines(readMode1BonusRequest()) : [];
  const rewardLines = [
    '',
    '💰 HADIAH:',
    '• Perolehan: ' + (resultMode === 1 ? count + ' × 5 menit = ' : 'bonus Mode 2 sesi pertama pada progres 1/3 = ') + formatMinutesForWhatsApp(formulaMinutes),
    ...(resultMode === 1 ? ['• Rekomendasi bonus time bersih: ' + formatSignedMinutes(mode1Net)] : ['• Diterima: ' + formatMinutesForWhatsApp(awardedMinutes)]),
    '• Sisa kuota hari ini: ' + formatMinutesForWhatsApp(dailyRemainingMinutes),
    '👉 MOHON BUKA FAMILY LINK ' + (resultMode === 1 ? formatSignedMinutes(familyLinkMinutes) : formatMinutesForWhatsApp(familyLinkMinutes)) + ' YA MI.',
  ];
  const message = [
    '🎉 LAPORAN BELAJAR GRACE 🎉',
    'Mapel: ' + mapelNama,
    'Tanggal: ' + (data.tanggal || formatTodayWIB()),
    '',
    ...activityLines,
    ...rewardLines,
    ...bonusRecommendationLines,
    '',
    '📊 NILAI:',
    '• Benar: ' + correct + '/' + count + ' (' + percent + '%)',
    '• Nilai belajar: ' + percent + '%',
    '• Bintang: ' + stars + ' (' + starCount + '/5)',
    '• Petunjuk: ' + hintCount,
    '• Ronde perbaikan: ' + repairRounds,
    '• Waktu: ' + duration,
    '',
    '--- LOG JAWABAN ---',
    detail
  ].join('\n');
  // Base report from the current bbm-result is always first; weekly recap is appended only afterwards.
  return 'https://wa.me/6285778843327?text=' + encodeURIComponent(generateWhatsAppMessage(message, weeklyProgress));
};

export const SoalViewScreen: React.FC<SoalViewScreenProps> = ({ htmlContent }) => {
  const { go, showToast, potongKuota, catatRekap, addSaving, addTodayReward } = useApp();
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [sessionTimerSeconds, setSessionTimerSeconds] = useState<number>(0);
  const [sessionTimerPaused, setSessionTimerPaused] = useState<boolean>(false);
  const [sessionTimerVisible, setSessionTimerVisible] = useState<boolean>(false);
  const [sessionTimerActive, setSessionTimerActive] = useState<boolean>(false);
  const [pendingMode1Claim, setPendingMode1Claim] = useState<any>(() => {
    try { return JSON.parse(localStorage.getItem('bbm_mode1_pending_claim_v1') || 'null'); } catch { return null; }
  });
  const mode1ClaimInProgressRef = useRef<boolean>(false);
  const sessionTimerIntervalRef = useRef<number | null>(null);
  const sessionStartedAtRef = useRef<number>(0);
  const sessionPausedAtRef = useRef<number>(0);
  const sessionPausedTotalMsRef = useRef<number>(0);
  const sessionTimerIdRef = useRef<string>('');
  const dualBindoBank = htmlContent.includes("BBM_BANK_ID='bindo_dual_v1'");
  const dualBingBank = htmlContent.includes("BBM_BANK_ID='bing_dual_v1'");
  const dualPjokBank = htmlContent.includes("BBM_BANK_ID='pjok_dual_v1'");
  const dualPpknBank = htmlContent.includes("BBM_BANK_ID='ppkn_dual_v1'");
  const dualIpasBank = htmlContent.includes("BBM_BANK_ID='ipas_dual_v1'");
  const dualPabdBank = htmlContent.includes("BBM_BANK_ID='pabd_dual_v1'");
  const dualPotekBank = htmlContent.includes('BBM_BANK_ID = "potek_dual_v1"');
  const dualLiterasiBank = htmlContent.includes("BBM_BANK_ID='literasi_dual_v1'");
  const dualSbdpBank = htmlContent.includes("BBM_BANK_ID='sbdp_dual_v1'");
  const dualMtkBank = htmlContent.includes("BBM_BANK_ID='mtk_dual_v1'");
  const dualModeBank = dualBindoBank || dualBingBank || dualPjokBank || dualPpknBank || dualIpasBank || dualPabdBank || dualPotekBank || dualLiterasiBank || dualSbdpBank || dualMtkBank;
  const [resultWaUrl, setResultWaUrl] = useState<string>('');
  const [isSendingWa, setIsSendingWa] = useState<boolean>(false);
  const [waSendingStage, setWaSendingStage] = useState<'recording' | 'opening'>('recording');
  const [hasOpenedWhatsApp, setHasOpenedWhatsApp] = useState<boolean>(false);
  const [feedbackResult, setFeedbackResult] = useState<any>(null);
  const [showWeeklyFeedback, setShowWeeklyFeedback] = useState<boolean>(false);
  const [pendingWhatsAppReport, setPendingWhatsAppReport] = useState<any>(null);
  const [miniReportProgress, setMiniReportProgress] = useState<any>(null);
  const pendingResultCommitRef = useRef<(() => boolean) | null>(null);
  const [feedbackRating, setFeedbackRating] = useState<number>(5);
  const [feedbackMood, setFeedbackMood] = useState<string>('😊');
  const [feedbackComfortRating, setFeedbackComfortRating] = useState<number>(5);
  const [feedbackComfortMood, setFeedbackComfortMood] = useState<string>('😊');
  const [feedbackFavoriteSubject, setFeedbackFavoriteSubject] = useState<string>('');
  const [feedbackDifficultSubject, setFeedbackDifficultSubject] = useState<string>('');
  const [feedbackDifficultCustom, setFeedbackDifficultCustom] = useState<string>('');
  const [feedbackComment, setFeedbackComment] = useState<string>('');
  const [feedbackDifficulty, setFeedbackDifficulty] = useState<string>('sedang');
  const [feedbackHintHelpfulness, setFeedbackHintHelpfulness] = useState<string>('membantu');
  const [feedbackQuestionType, setFeedbackQuestionType] = useState<string>('');
  const [feedbackQuestionTypeComment, setFeedbackQuestionTypeComment] = useState<string>('');
  const waSendingRef = useRef<boolean>(false);
  const waResetTimerRef = useRef<number | null>(null);

  const finishWaSending = () => {
    waSendingRef.current = false;
    setIsSendingWa(false);
    if (waResetTimerRef.current !== null) {
      window.clearTimeout(waResetTimerRef.current);
      waResetTimerRef.current = null;
    }
  };

  const beginWaSending = () => {
    if (waSendingRef.current) return false;
    waSendingRef.current = true;
    setWaSendingStage('recording');
    flushSync(() => setIsSendingWa(true));
    waResetTimerRef.current = window.setTimeout(finishWaSending, 20000);
    return true;
  };

  useEffect(() => {
    const resume = () => {
      if (document.visibilityState !== 'visible' || !waSendingRef.current) return;
      if (waResetTimerRef.current !== null) window.clearTimeout(waResetTimerRef.current);
      waResetTimerRef.current = window.setTimeout(finishWaSending, 900);
    };
    window.addEventListener('focus', resume);
    document.addEventListener('visibilitychange', resume);
    return () => {
      window.removeEventListener('focus', resume);
      document.removeEventListener('visibilitychange', resume);
      if (waResetTimerRef.current !== null) window.clearTimeout(waResetTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    setResultWaUrl('');
    let attachedDocument: Document | null = null;

    const onFrameClick = (event: Event) => {
      const target = event.target as Element | null;
      const copyOrTxt = target?.closest?.('#btnCopy, #btnTxt') as HTMLElement | null;
      if (dualModeBank && copyOrTxt) {
        appendWeeklyWaLog('rapor_sesi', 'fallback_salin');
        try {
          const active = JSON.parse(localStorage.getItem('bbm_active_session_v1') || 'null');
          const saved = JSON.parse(localStorage.getItem('last-session-result') || 'null');
          const data = saved?.data;
          if (active?.sesi_id && data?.mapid === active.sesi_id && active.status !== 'TERKONFIRMASI' && active.status !== 'BELUM TERKIRIM') {
            const rows = JSON.parse(localStorage.getItem('bbm_pending_commit_sessions_v1') || '[]');
            const queue = Array.isArray(rows) ? rows : [];
            if (!queue.some((item: any) => item?.session?.sesi_id === active.sesi_id)) {
              queue.push({ status: 'PENDING', createdAt: new Date().toISOString(), source: copyOrTxt.id === 'btnTxt' ? 'TXT' : 'SALIN',
                session: { ...active, hasil: data } });
              localStorage.setItem('bbm_pending_commit_sessions_v1', JSON.stringify(queue));
              showToast('📨 Laporan disiapkan. Konfirmasi akan muncul saat aplikasi dibuka kembali.');
            }
          }
        } catch { showToast('⚠️ Status PENDING belum dapat disimpan.'); }
        return;
      }
      const anchor = target?.closest?.('#btnWa, #wa') as HTMLAnchorElement | null;
      if (!anchor?.href) return;
      if (dualModeBank) {
        let active: any = null;
        let confirmed: any = null;
        try {
          active = JSON.parse(localStorage.getItem('bbm_active_session_v1') || 'null');
          confirmed = active?.sesi_id
            ? JSON.parse(localStorage.getItem('bbm_confirmed_session_' + active.sesi_id) || 'null')
            : null;
        } catch {}
        if (confirmed?.status === 'TERKONFIRMASI') {
          event.preventDefault();
          event.stopImmediatePropagation();
          let savedUrl = localStorage.getItem('last-session-wa-url') || anchor.href;
          // Older builds could leave a confirmed B. Inggris session marker without
          // its daily-claim row. Reconcile the claim idempotently before reopening WA.
          try {
            const result = confirmed?.hasil || {};
            const sessionId = String(result?.mapid || active?.sesi_id || '');
            const idCount = Number(sessionId.match(/-n(\d+)-/)?.[1] || 0);
            const count = Math.max(0, Number(result?.n ?? result?.count ?? idCount) || 0);
            const mode = Number(result?.mode ?? active?.mode);
            if (mode === 2 && sessionId && count > 0) {
              const dailyNow = new Date();
              if (String(getDailyActivityNote()?.ibadah || '').trim()) markDailyIbadahQuota(undefined, dailyNow);
              recordDailyClaim(sessionId, count * 6, undefined, dailyNow);
            }
            const reportCandidate = iframe.contentDocument?.getElementById('waBox') ||
              iframe.contentDocument?.getElementById('wa');
            const reportBox = reportCandidate?.tagName === 'A' ? null : reportCandidate as HTMLElement | null;
            let reportText = String(reportBox?.dataset.raw || reportBox?.textContent || '');
            if (!reportText.trim()) {
              try { reportText = new URL(savedUrl, window.location.href).searchParams.get('text') || ''; } catch {}
            }
            if (reportText.trim()) {
              reportText = patchDailyClaimInReport(reportText);
              if (reportBox) {
                reportBox.dataset.raw = reportText;
                reportBox.textContent = reportText;
              }
              savedUrl = 'https://wa.me/6285778843327?text=' + encodeURIComponent(reportText);
              localStorage.setItem('last-session-wa-url', savedUrl);
            }
          } catch {}
          const opened = openWhatsAppUrl(savedUrl);
          appendWeeklyWaLog('rapor_sesi', opened ? 'dibuka_menunggu_konfirmasi' : 'gagal');
          return;
        }
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!beginWaSending()) return;

        // Explicit WA click is the commit gate. Finish/result generation only prepares this callback.
        // Commit synchronously before attempting to open any external application.
        const commit = pendingResultCommitRef.current;
        if (!commit) {
          finishWaSending();
          showToast('⚠️ Data hasil sesi belum siap. Belum ada sesi yang dicatat; coba lagi.');
          return;
        }
        let reportText = '';
        try {
          const reportCandidate = iframe.contentDocument?.getElementById('waBox') ||
            iframe.contentDocument?.getElementById('wa');
          const reportBox = reportCandidate?.tagName === 'A' ? null : reportCandidate as HTMLElement | null;
          reportText = String(reportBox?.dataset.raw || reportBox?.textContent || '');
          if (!reportText.trim()) {
            try { reportText = new URL(anchor.href).searchParams.get('text') || ''; } catch {}
          }
        } catch {}

        if (!commit()) {
          finishWaSending();
          return;
        }
        pendingResultCommitRef.current = null;
        // All session/claim/quota writes above are synchronous local commits.
        // Update the full-screen status only after the commit callback succeeds.
        setWaSendingStage('opening');
        // Commit first, then refresh the report from the ledger. The claim ID is already idempotent.
        try {
          if (reportText.trim()) reportText = patchDailyClaimInReport(reportText);
          if (Number(active?.mode) === 1 && reportText.trim()) {
            const recommendationLines = buildMode1BonusRequestLines(readMode1BonusRequest());
            if (recommendationLines.length && !/REKOMENDASI BONUS TIME MODE 1/i.test(reportText)) {
              reportText += '\\n' + recommendationLines.join('\\n');
            }
          }
          const reportCandidate = iframe.contentDocument?.getElementById('waBox') ||
            iframe.contentDocument?.getElementById('wa');
          const reportBox = reportCandidate?.tagName === 'A' ? null : reportCandidate as HTMLElement | null;
          if (reportBox && reportText.trim()) {
            reportBox.dataset.raw = reportText;
            reportBox.textContent = reportText;
            const wa = iframe.contentDocument?.getElementById('btnWa') as HTMLAnchorElement | null;
            if (wa?.href) {
              const url = new URL(wa.href);
              if (url.searchParams.has('text')) { url.searchParams.set('text', reportText); wa.href = url.toString(); }
            }
          }
        } catch {}
        if (reportText.trim()) {
          const waUrl = 'https://wa.me/6285778843327?text=' + encodeURIComponent(reportText);
          try { localStorage.setItem('last-session-wa-url', waUrl); } catch {}
          const opened = openWhatsAppUrl(waUrl);
          appendWeeklyWaLog('rapor_sesi', opened ? 'dibuka_menunggu_konfirmasi' : 'gagal');
          showToast(opened
            ? '✅ Sesi sudah tercatat. Mencoba membuka WhatsApp… Jika tidak terbuka, salin atau simpan laporan .txt.'
            : '✅ Sesi sudah tercatat. WhatsApp tidak terbuka; laporan tetap bisa disalin atau disimpan sebagai .txt.');
        } else {
          showToast('✅ Sesi sudah tercatat. Laporan tetap tersedia untuk disalin atau disimpan sebagai .txt.');
        }
        finishWaSending();
        return;
      }
      if (!anchor?.href) return;
      if (!anchor?.href) return;

      try {
        const url = new URL(anchor.href);
        const laporan = url.searchParams.get('text') || '';
        if (!/LAPORAN BELAJAR GRACE/i.test(laporan)) return;
        const sesi = JSON.parse(localStorage.getItem('bbm_active_session_v1') || 'null');
        // Bank mingguan memakai tautan laporan yang dihitung Wrapper, bukan tautan bawaan HTML.
        if (/^(?:bindo|bing|ppkn|potek|ipas|literasi|pabd|mtk|pjok|sbdp)-n(?:5|10|15|20|25|30|35|40)-m2-\d{8}-\d{4}$|^potek-n(?:5|10|15|20|25|30|35|40|45|50|55|60)-m[12]-\d{14}$/.test(String(sesi?.sesi_id || ''))) {
          event.preventDefault();
          event.stopImmediatePropagation();
          return;
        }
        if (!beginWaSending()) {
          event.preventDefault();
          event.stopImmediatePropagation();
          return;
        }
        if (!sesi?.sesi_id || !sesi?.mapel) {
          showToast('⚠️ ID sesi tidak ditemukan. Laporan WhatsApp tetap bisa dikirim.');
          return;
        }

        const isMode1 = Number(sesi.mode) === 1;
        if (!isMode1) {
          let alreadyCommitted = false;
          try {
            const countedIds = JSON.parse(localStorage.getItem('bbm_sesi_terhitung_v1') || '[]');
            const existingConfirmed = JSON.parse(localStorage.getItem('bbm_confirmed_session_' + String(sesi.sesi_id)) || 'null');
            alreadyCommitted = (Array.isArray(countedIds) && countedIds.includes(String(sesi.sesi_id))) ||
              localStorage.getItem('bbm_bing_quota_counted_' + String(sesi.sesi_id)) === '1' ||
              existingConfirmed?.status === 'TERKONFIRMASI';
          } catch {}
          if (!alreadyCommitted) {
            const weeklyGate = getWeeklyMode2Gate(localStorage, sesi.mapel);
            if (!weeklyGate.allowed) {
              event.preventDefault();
              event.stopImmediatePropagation();
              const rejected = { ...sesi, status: 'BELUM TERKIRIM', waktu_keputusan: new Date().toISOString(),
                alasan_penolakan: 'CAP_MINGGUAN_MODE_2_3_DARI_3' };
              localStorage.setItem('bbm_uncommitted_session_' + String(sesi.sesi_id), JSON.stringify(rejected));
              localStorage.setItem('bbm_active_session_v1', JSON.stringify(rejected));
              localStorage.removeItem('bbm_session_ready_confirmation_v1');
              finishWaSending();
              showToast('⛔ Sesi Mode 2 ditolak: ' + sesi.mapel + ' sudah 3/3 minggu ini. Tidak ada kuota atau hadiah yang dicatat. Gunakan Mode 1.');
              return;
            }
          }
        }

        const skorMatch = laporan.match(/Nilai belajar \(percobaan pertama\):\s*([\d.,]+)/i);
        const skor = skorMatch ? Number(skorMatch[1].replace(',', '.')) : undefined;
        const jamMenit = laporan.match(/TOTAL WAKTU:\s*(?:(\d+)\s*jam\s*)?(\d+)\s*menit/i);
        const detikSaja = laporan.match(/TOTAL WAKTU:\s*(\d+)\s*detik/i);
        const menit = jamMenit ? Number(jamMenit[1] || 0) * 60 + Number(jamMenit[2] || 0) : detikSaja ? 0 : undefined;
        const completedAt = new Date().toISOString();
        const counted = isMode1 ? false : potongKuota(sesi.mapel, sesi.sesi_id);
        if (!isMode1) {
          const dailyNow = new Date();
          if (String(getDailyActivityNote()?.ibadah || '').trim()) markDailyIbadahQuota(undefined, dailyNow);
          recordDailyClaim(String(sesi.sesi_id), Math.max(0, Number(sesi.jumlah_soal) || 0) * 6, undefined, dailyNow);
        }
        const hasil = {
          ...(sesi.hasil || {}),
          laporan_wa: laporan,
          skor_percobaan_pertama: skor,
          waktu_pengerjaan_menit: menit,
          fin: true,
        };

        if (counted || isMode1) {
          catatRekap({
            id: sesi.sesi_id,
            jenis: 'Belajar',
            mapel: sesi.mapel,
            jumlahSoal: sesi.jumlah_soal || 0,
            ...(skor !== undefined ? { skor } : {}),
            ...(menit !== undefined ? { menit } : {}),
            waktu: completedAt,
          });
        }

        const confirmed = {
          ...sesi,
          hasil,
          status: 'TERKONFIRMASI',
          waktu_konfirmasi: completedAt,
          konfirmasi_via: 'KIRIM_KE_WA_MAMI',
        };
        localStorage.setItem('bbm_confirmed_session_' + sesi.sesi_id, JSON.stringify(confirmed));
        try { repairWeeklyQuotaProgress(localStorage); } catch {}
        try {
          const pending = JSON.parse(localStorage.getItem('bbm_pending_sessions_v1') || '[]');
          if (Array.isArray(pending)) localStorage.setItem('bbm_pending_sessions_v1', JSON.stringify(pending.filter((item: any) => item?.session?.sesi_id !== sesi.sesi_id)));
        } catch {}
        localStorage.setItem('bbm_active_session_v1', JSON.stringify(confirmed));
        localStorage.removeItem('bbm_session_ready_confirmation_v1');
        showToast(isMode1 ? '✅ Laporan Mode 1 tersimpan. Tidak ada kuota mingguan yang dipotong.' : counted ? '✅ Sesi selesai. Rekap tersimpan dan kuota dihitung satu kali.' : '✅ Sesi sudah tercatat selesai. Tidak ada pemotongan kuota ganda.');
        // Jangan pindahkan layar setelah tautan WA ditekan; biarkan halaman hasil tetap terbuka.
      } catch {
        showToast('⚠️ Laporan WhatsApp terbuka, tetapi penyelesaian sesi belum dapat dicatat.');
      }
    };

    const attach = () => {
      try {
        const doc = iframe.contentDocument;
        if (!doc || doc === attachedDocument) return;
        if (attachedDocument) attachedDocument.removeEventListener('click', onFrameClick, true);
        attachedDocument = doc;
        doc.addEventListener('click', onFrameClick, true);
      } catch {
        showToast('⚠️ Tombol laporan tidak dapat dihubungkan ke aplikasi.');
      }
    };

    iframe.addEventListener('load', attach);
    attach();
    return () => {
      iframe.removeEventListener('load', attach);
      if (attachedDocument) attachedDocument.removeEventListener('click', onFrameClick, true);
    };
  }, [htmlContent, potongKuota, catatRekap, showToast]);

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    const allowed = Object.keys(WEEKLY_MAPELS);
    const onMessage = (event: MessageEvent) => {
      if (event.source !== iframe.contentWindow) return;
      const data = event.data;
      if (!data || typeof data !== 'object') return;
      if (data.type === 'bbm-exit') { go('s-dash'); return; }
      const subject = String(data.mapel || '').toLowerCase();
      const mapelAllowed = allowed.includes(subject);
      const mapelNama = WEEKLY_MAPELS[subject];
      const escapedSubject = subject.replace(/[.*+?^\${}()|[\]\\]/g, '\\$&');
      const idPattern = dualMtkBank
        ? /^mtk-n(?:5|10|15|20|25|30|35|40|45|50|55|60)-m[12]-\d{14}$/
        : dualSbdpBank
        ? /^sbdp-n(?:5|10|15|20|25|30|35|40|45|50|55|60)-m[12]-\d{14}$/
        : dualLiterasiBank
        ? /^literasi-n(?:5|10|15|20|25|30|35|40|45|50|55|60)-m[12]-\d{14}$/
        : dualPotekBank
        ? /^potek-n(?:5|10|15|20|25|30|35|40|45|50|55|60)-m[12]-\d{14}$/
        : dualIpasBank
        ? /^ipas-n(?:5|10|15|20|25|30|35|40|45|50|55|60)-m[12]-\d{14}$/
        : dualPabdBank
          ? /^pabd-n(?:5|10|15|20|25|30|35|40|45|50|55|60)-m[12]-\d{14}$/
          : dualPpknBank
        ? /^ppkn-n(?:5|10|15|20|25|30|35|40)-m2-\d{8}-\d{6}$|^ppkn-n(?:5|10|15|20|25|30|35|40|45|50|55|60)-m1-\d{8}-\d{6}$/
        : dualPjokBank
        ? /^pjok-n(?:5|10|15|20|25|30|35|40)-m2-\d{8}-\d{4}$|^pjok-n(?:5|10|15|20|25|30|35|40|45|50|55|60)-m1-\d{8}-\d{4}$/
        : dualBindoBank
        ? /^(?:bindo-n(?:5|10|15|20|25|30|35|40)-m2|bindo-n(?:5|10|15|20|25|30|35|40|45|50|55|60)-m1)-\d{8}-\d{9}$/
        : dualBingBank
          ? /^(?:bing-n(?:5|10|15|20|25|30|35|40)-m2|bing-n(?:5|10|15|20|25|30|35|40|45|50|55|60)-m1)-\d{8}-\d{13}$/
          : new RegExp('^' + escapedSubject + '-n(?:5|10|15|20|25|30|35|40)-m2-\d{8}-\d{4}$');
      const countPattern = new RegExp('^' + escapedSubject + '-n(\\d+)-');

      if (data.type === 'bbm-result') {
        let activeForDiagnostic: any = null;
        try { activeForDiagnostic = JSON.parse(localStorage.getItem('bbm_active_session_v1') || 'null'); } catch {}
        appendBbmResultDiagnostic(buildBbmResultDiagnostic(
          data, subject, mapelAllowed, mapelNama, getWeekKeyWIB(), activeForDiagnostic
        ));
      }
      if (!mapelAllowed) return;

      if (data.type === 'bbm-ready') {
        const readyCount = Number(data.n);
        const validReadyCounts = dualModeBank
          ? (Number(data.mode) === 1 ? [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60] : [5, 10, 15, 20, 25, 30, 35, 40])
          : [5, 10, 15, 20, 25, 30, 35, 40];
        if (!validReadyCounts.includes(readyCount)) return;
        let configuredCount = readyCount;
        let configuredMode = 2;
        let savedSelection: any = null;
        let selectionKey = '';
        try {
          savedSelection = JSON.parse(localStorage.getItem('bbm_session_selection_v1') || 'null');
        } catch {}
        // Pilihan dari aplikasi selalu mengalahkan default bank HTML (sering kali 30).
        if (savedSelection?.mapel === subject && validReadyCounts.includes(Number(savedSelection.n))) {
          configuredCount = Number(savedSelection.n);
          if ([1, 2].includes(Number(savedSelection.mode))) configuredMode = Number(savedSelection.mode);
        } else {
          // Kompatibilitas dengan sesi lama yang belum menyimpan selection global.
          selectionKey = subject === 'pjok' ? 'bbm_pjok_selection_v1'
            : subject === 'bing' ? 'bbm_bing_selection_v1'
            : subject === 'bindo' ? 'bbm_bindo_selection_v1'
            : subject === 'ppkn' ? 'bbm_ppkn_selection_v1'
            : subject === 'pabd' ? 'bbm_pabd_selection_v1'
            : subject === 'potek' ? 'bbm_potek_selection_v1'
            : subject === 'ipas' ? 'bbm_ipas_selection_v1'
            : subject === 'literasi' ? 'bbm_literasi_selection_v1'
            : subject === 'mtk' ? 'bbm_mtk_selection_v1'
            : subject === 'sbdp' ? 'bbm_sbdp_selection_v1' : '';
          try {
            const legacySelection = selectionKey ? JSON.parse(localStorage.getItem(selectionKey) || 'null') : null;
            if (legacySelection?.mapel === subject && validReadyCounts.includes(Number(legacySelection.n))) {
              configuredCount = Number(legacySelection.n);
              if ([1, 2].includes(Number(legacySelection.mode))) configuredMode = Number(legacySelection.mode);
            }
          } catch {}
        }
        console.log('[BBM][' + subject.toUpperCase() + '][bbm-ready] konfigurasi dikirim:', {
          readyCount, configuredCount, configuredMode, selectionKey
        });
        iframe.contentWindow?.postMessage({
          type: 'bbm-config', mapel: subject, n: configuredCount, mode: configuredMode
        }, '*');
        return;
      }

      if (data.type === 'bbm-start') {
        pendingResultCommitRef.current = null;
        sessionStartedAtRef.current = Date.now();
        sessionPausedAtRef.current = 0;
        sessionPausedTotalMsRef.current = 0;
        const sessionMode = Number(data.mode);
        if ((dualModeBank ? ![1, 2].includes(sessionMode) : sessionMode !== 2) || !idPattern.test(String(data.mapid || ''))) return;
        const count = Number(String(data.mapid).match(countPattern)?.[1] || 0);
        let selectedCountAtStart = 0;
        try {
          const selected = JSON.parse(localStorage.getItem('bbm_session_selection_v1') || 'null');
          if (selected?.mapel === subject) selectedCountAtStart = Number(selected.n);
        } catch {}
        console.log('[BBM][' + subject.toUpperCase() + '][bbm-start] validasi jumlah global:', {
          selectedCountAtStart, mapIdCount: count, messageCount: Number(data.n), mode: sessionMode
        });
        if (count !== Number(data.n) || (selectedCountAtStart > 0 && count !== selectedCountAtStart)) {
          console.error('[BBM][' + subject.toUpperCase() + '] jumlah sesi berbeda dari pilihan pengguna; sesi dibatalkan.');
          showToast('⚠️ Jumlah soal yang dibuka tidak sesuai pilihan (' + selectedCountAtStart + '). Sesi dibatalkan, silakan ulangi.');
          return;
        }
        if (!dualBingBank) { if (!dualPpknBank) ensureDailyLedgerUnified(); }
        if (sessionMode === 2) {
          const weeklyGate = getWeeklyMode2Gate(localStorage, mapelNama);
          if (!weeklyGate.allowed) {
            showToast('⛔ Kuota Mode 2 ' + mapelNama + ' sudah ' + weeklyGate.used + '/3 minggu ini. Pilih Mode 1 untuk tetap belajar (5 menit per soal).');
            return;
          }
        }
        const active = JSON.parse(localStorage.getItem('bbm_active_session_v1') || 'null');
        const pendingPrefix = subject + '-pending-';
        if (active?.status !== 'TERKONFIRMASI' && active?.status !== 'BELUM TERKIRIM' && active?.sesi_id &&
          !String(active.sesi_id).startsWith(pendingPrefix) && active.sesi_id !== data.mapid) {
          showToast('⏳ Ada sesi lain yang belum selesai. Sesi baru tidak menggantikannya.');
          return;
        }
        localStorage.setItem('bbm_active_session_v1', JSON.stringify({
          sesi_id: data.mapid, mapel: mapelNama, mapel_kode: subject,
          jumlah_soal: count, status: 'BERJALAN', mode: sessionMode,
          dibuat_pada: new Date().toISOString()
        }));
        if (dualModeBank && (subject === 'bindo' || subject === 'bing' || subject === 'pjok' || subject === 'ppkn' || subject === 'ipas' || subject === 'pabd' || subject === 'potek' || subject === 'literasi' || subject === 'sbdp' || subject === 'mtk')) {
          sessionTimerIdRef.current = String(data.mapid);
          setSessionTimerSeconds(count * 120);
          setSessionTimerPaused(false);
          setSessionTimerVisible(true);
          setSessionTimerActive(true);
        }
        return;
      }

      if (data.type !== 'bbm-result') return;
      if (!idPattern.test(String(data.mapid || ''))) return;
      const count = Number(String(data.mapid).match(countPattern)?.[1] || 0);
      const resultMode = Number(data.mode);
      const validCompletion = dualPpknBank
        ? (resultMode === 1 ? data.selesai === true : resultMode === 2 && Number(data.ketuntasan) === 100)
        : dualModeBank && (subject === 'bindo' || subject === 'bing' || subject === 'pjok' || subject === 'ipas' || subject === 'pabd' || subject === 'potek' || subject === 'literasi' || subject === 'sbdp' || subject === 'mtk')
          ? (resultMode === 1 ? data.selesai === true : resultMode === 2 && Number(data.ketuntasan) === 100)
          : resultMode === 2 && Number(data.ketuntasan) === 100;
      if (count !== Number(data.n) || !validCompletion || data.week !== getWeekKeyWIB()) return;
      const active = JSON.parse(localStorage.getItem('bbm_active_session_v1') || 'null');
      if (!active || active.mode !== resultMode || active.sesi_id !== data.mapid || active.mapel !== mapelNama) return;
      if (resultMode === 2) {
        let alreadyCommitted = false;
        try {
          const countedIds = JSON.parse(localStorage.getItem('bbm_sesi_terhitung_v1') || '[]');
          const confirmed = JSON.parse(localStorage.getItem('bbm_confirmed_session_' + String(data.mapid)) || 'null');
          const week = getWeekKeyWIB();
          const keyed = JSON.parse(localStorage.getItem('progress-minggu-' + week) || 'null');
          const legacy = JSON.parse(localStorage.getItem('bbm_weekly_progress_v1') || 'null');
          const progress = keyed?.week === week ? keyed : legacy?.week === week ? legacy : null;
          const inWeeklyResults = Array.isArray(progress?.results) && progress.results.some((row: any) =>
            String(row?.mapid || '') === String(data.mapid) && Number(row?.mode ?? 2) !== 1
          );
          alreadyCommitted = (Array.isArray(countedIds) && countedIds.includes(String(data.mapid))) ||
            localStorage.getItem('bbm_bing_quota_counted_' + String(data.mapid)) === '1' ||
            confirmed?.status === 'TERKONFIRMASI' || inWeeklyResults;
        } catch {}
        if (!alreadyCommitted) {
          const weeklyGate = getWeeklyMode2Gate(localStorage, mapelNama);
          if (!weeklyGate.allowed) {
            const rejected = { ...active, status: 'BELUM TERKIRIM', hasil: data,
              waktu_keputusan: new Date().toISOString(), alasan_penolakan: 'CAP_MINGGUAN_MODE_2_3_DARI_3' };
            localStorage.setItem('bbm_uncommitted_session_' + String(data.mapid), JSON.stringify(rejected));
            localStorage.setItem('bbm_active_session_v1', JSON.stringify(rejected));
            localStorage.removeItem('bbm_session_ready_confirmation_v1');
            showToast('⛔ Sesi Mode 2 ditolak: ' + mapelNama + ' sudah 3/3 minggu ini. Tidak ada kuota atau hadiah yang dicatat. Gunakan Mode 1 (5 menit per soal).');
            return;
          }
        }
      }
      const resultNow = Date.now();
      const measuredElapsedSeconds = sessionStartedAtRef.current
        ? Math.max(0, Math.floor((resultNow - sessionStartedAtRef.current - sessionPausedTotalMsRef.current -
          (sessionPausedAtRef.current ? resultNow - sessionPausedAtRef.current : 0)) / 1000)) : 0;
      const bankElapsedSeconds = Math.max(0, Math.floor(Number(data.waktuDetik) || 0));
      // The wrapper stopwatch is authoritative whenever this session was observed from start to finish.
      data.waktuDetik = sessionStartedAtRef.current ? measuredElapsedSeconds : bankElapsedSeconds;
      sessionStartedAtRef.current = 0;
      sessionPausedAtRef.current = 0;
      sessionPausedTotalMsRef.current = 0;
      // Refresh the existing bank report so WA, copy and TXT share the corrected values.
      try {
        const doc = iframe.contentDocument;
        const box = doc?.getElementById('waBox') || doc?.getElementById('wa');
        if (box && box.tagName !== 'A') {
          const raw = String((box as HTMLElement).dataset.raw || box.textContent || '');
          const corrected = patchSessionTimeInReport(raw, data.waktuDetik);
          (box as HTMLElement).dataset.raw = corrected;
          box.textContent = corrected;
          const wa = doc?.getElementById('btnWa') as HTMLAnchorElement | null;
          if (wa?.href) {
            const url = new URL(wa.href);
            if (url.searchParams.has('text')) { url.searchParams.set('text', corrected); wa.href = url.toString(); }
          }
        }
      } catch {}
      if (dualModeBank && sessionTimerIdRef.current === String(data.mapid)) {
        setSessionTimerActive(false);
        setSessionTimerPaused(false);
        setSessionTimerVisible(false);
        sessionTimerIdRef.current = '';
      }
      if (dualModeBank) {
        try {
          localStorage.setItem('last-session-result', JSON.stringify({
            data, mapelNama, count, rewardMinutes: 0, dailyRemaining: 0,
            dayNote: getDailyActivityNote(), isHoliday: false
          }));
          localStorage.removeItem('last-session-wa-url');
        } catch {}
        let committed = false;
        pendingResultCommitRef.current = () => {
          if (committed) return true;
          if (resultMode === 2) {
            let alreadyCommitted = false;
            try {
              const countedIds = JSON.parse(localStorage.getItem('bbm_sesi_terhitung_v1') || '[]');
              const confirmed = JSON.parse(localStorage.getItem('bbm_confirmed_session_' + String(data.mapid)) || 'null');
              const week = getWeekKeyWIB();
              const keyed = JSON.parse(localStorage.getItem('progress-minggu-' + week) || 'null');
              const legacy = JSON.parse(localStorage.getItem('bbm_weekly_progress_v1') || 'null');
              const progress = keyed?.week === week ? keyed : legacy?.week === week ? legacy : null;
              const inWeeklyResults = Array.isArray(progress?.results) && progress.results.some((row: any) =>
                String(row?.mapid || '') === String(data.mapid) && Number(row?.mode ?? 2) !== 1
              );
              alreadyCommitted = (Array.isArray(countedIds) && countedIds.includes(String(data.mapid))) ||
                localStorage.getItem('bbm_bing_quota_counted_' + String(data.mapid)) === '1' ||
                confirmed?.status === 'TERKONFIRMASI' || inWeeklyResults;
            } catch {}
            if (!alreadyCommitted) {
              const weeklyGate = getWeeklyMode2Gate(localStorage, mapelNama);
              if (!weeklyGate.allowed) {
                const rejected = { ...active, status: 'BELUM TERKIRIM', hasil: data,
                  waktu_keputusan: new Date().toISOString(), alasan_penolakan: 'CAP_MINGGUAN_MODE_2_3_DARI_3' };
                localStorage.setItem('bbm_uncommitted_session_' + String(data.mapid), JSON.stringify(rejected));
                localStorage.setItem('bbm_active_session_v1', JSON.stringify(rejected));
                localStorage.removeItem('bbm_session_ready_confirmation_v1');
                pendingResultCommitRef.current = null;
                showToast('⛔ Sesi Mode 2 ditolak: ' + mapelNama + ' sudah 3/3 minggu ini. Tidak ada kuota atau hadiah yang dicatat. Gunakan Mode 1.');
                return false;
              }
            }
          }
          try {
            const ok = (() => {
                    if (resultMode === 1) {
                      const completedAt = new Date().toISOString();
                      const progressKey = 'bbm_mode1_progress_recorded_' + String(data.mapid);
                      if (localStorage.getItem(progressKey) !== '1') {
                        // Mode 1 records learning progress but never consumes weekly subject quota.
                        catatRekap({
                          id: String(data.mapid), jenis: 'Belajar', mapel: mapelNama, jumlahSoal: count,
                          skor: Number(data.nilai) || 0, waktu: completedAt,
                          menit: Math.round((Number(data.waktuDetik) || 0) / 60)
                        });
                        const weekly = getWeeklyProgress();
                        // Mode 1 is outside the Mode 2 weekly x/3 quota; keep its result only.
                        weekly.results = Array.isArray(weekly.results) ? weekly.results : [];
                        if (!weekly.results.some((row: any) => String(row?.mapid || '') === String(data.mapid))) {
                          weekly.results.push({
                            mapel: subject, mapid: data.mapid, mode: 1, n: count, nilai: Number(data.nilai) || 0,
                            bintang: Number(data.bintang) || 0, hint: Number(data.hint) || 0, hadiah: count * 5,
                            waktuDetik: Number(data.waktuDetik) || 0, log: Array.isArray(data.log) ? data.log : [],
                            rondePerbaikan: Number(data.rondePerbaikan) || 0, lulus: Boolean(data.lulus),
                            tanggal: data.tanggal || completedAt
                          });
                        }
                        saveWeeklyProgress(weekly);
                        localStorage.setItem(progressKey, '1');
                      }
                      try { localStorage.setItem('bbm_study_done_' + getTodayKeyWIB() , '1'); } catch {}
                      const confirmed = {
                        ...active, status: 'TERKONFIRMASI', waktu_konfirmasi: completedAt,
                        konfirmasi_via: 'KIRIM_KE_WA_MAMI', hasil: data
                      };
                      localStorage.setItem('bbm_confirmed_session_' + data.mapid, JSON.stringify(confirmed));
        try { repairWeeklyQuotaProgress(localStorage); } catch {}
                      try {
                        const pending = JSON.parse(localStorage.getItem('bbm_pending_sessions_v1') || '[]');
                        if (Array.isArray(pending)) localStorage.setItem('bbm_pending_sessions_v1', JSON.stringify(pending.filter((item: any) => item?.session?.sesi_id !== data.mapid)));
                      } catch {}
                      localStorage.setItem('bbm_active_session_v1', JSON.stringify(confirmed));
                      localStorage.removeItem('bbm_session_ready_confirmation_v1');
                      const claimKey = 'bbm_mode1_claimed_' + String(data.mapid);
                      if (localStorage.getItem(claimKey) !== '1') {
                        const pendingClaim = { data, mapelNama, mapelKode: subject, count, mapid: String(data.mapid), completedAt };
                        localStorage.setItem('bbm_mode1_pending_claim_v1', JSON.stringify(pendingClaim));
                        setPendingMode1Claim(pendingClaim);
                      }
                      showToast('✅ Mode 1 selesai. Progres tercatat tanpa memotong kuota mingguan.');
                      return true;
                    }
                    if (dualBingBank && subject === 'bing' && resultMode === 2) {
                      const completedAt = new Date().toISOString();
                      const bingQuotaKey = 'bbm_bing_quota_counted_' + String(data.mapid);
                      const countedIds = (() => {
                        try {
                          const ids = JSON.parse(localStorage.getItem('bbm_sesi_terhitung_v1') || '[]');
                          return Array.isArray(ids) ? ids.map((id: unknown) => String(id)) : [];
                        } catch { return []; }
                      })();
                      try { repairWeeklyQuotaProgress(localStorage); } catch {}
                      const weeklyBefore = getWeeklyProgress();
                      const alreadyInWeeklyResults = (Array.isArray(weeklyBefore.results) ? weeklyBefore.results : [])
                        .some((row: any) => String(row?.mapid || '') === String(data.mapid));
                      const existingConfirmed = (() => {
                        try { return JSON.parse(localStorage.getItem('bbm_confirmed_session_' + String(data.mapid)) || 'null'); }
                        catch { return null; }
                      })();
                      const countedAlready = localStorage.getItem(bingQuotaKey) === '1' ||
                        countedIds.includes(String(data.mapid)) || alreadyInWeeklyResults ||
                        existingConfirmed?.status === 'TERKONFIRMASI';
                      const counted = !countedAlready && potongKuota(mapelNama, String(data.mapid), true);
                      if (counted) localStorage.setItem(bingQuotaKey, '1');
                      // Daily claim is always reconciled on a valid commit. recordDailyClaim
                      // replaces the same sessionId row, so this repairs missing rows without
                      // duplicating daily usage on retries or replayed WA taps.
                      const dailyNow = new Date();
                      if (String(getDailyActivityNote()?.ibadah || '').trim()) markDailyIbadahQuota(undefined, dailyNow);
                      recordDailyClaim(String(data.mapid), count * 6, undefined, dailyNow);
                      const weekly = getWeeklyProgress();
                      weekly.mapel = weekly.mapel || {};
                      const previous = weekly.mapel.bing || { sesi: 0, kuota: 3, lulus: false, lastPair: [] };
                      const firstSession = Number(previous.sesi || 0) === 0;
                      const rewardMinutes = getMode2FirstSessionBonusMinutes(previous.sesi);
                      if (counted) {
                        catatRekap({ id: String(data.mapid), jenis: 'Belajar', mapel: mapelNama, jumlahSoal: count,
                          skor: Number(data.nilai) || 0, waktu: completedAt, menit: Math.round((Number(data.waktuDetik) || 0) / 60) });
                        weekly.mapel.bing = { ...previous, sesi: Number(previous.sesi || 0) + 1, kuota: 3, lulus: true,
                          nilai: Number(data.nilai) || 0, bintang: Number(data.bintang) || 0, hint: Number(data.hint) || 0,
                          mapid: data.mapid, tanggal: completedAt };
                        weekly.bonusMapel = weekly.bonusMapel || {};
                        if (firstSession) weekly.bonusMapel.bing = Number(weekly.bonusMapel.bing || 0) + 30;
                        weekly.totalHadiah = Number(weekly.totalHadiah || 0) + rewardMinutes;
                        weekly.results = Array.isArray(weekly.results) ? weekly.results : [];
                        if (!weekly.results.some((row: any) => String(row?.mapid || '') === String(data.mapid))) {
                          weekly.results.push({ mapel: 'bing', mode: 2, mapid: data.mapid, n: count, nilai: Number(data.nilai) || 0,
                            bintang: Number(data.bintang) || 0, hint: Number(data.hint) || 0, hadiah: rewardMinutes,
                            waktuDetik: Number(data.waktuDetik) || 0, log: Array.isArray(data.log) ? data.log : [],
                            rondePerbaikan: Number(data.rondePerbaikan) || 0, lulus: true, tanggal: completedAt });
                        }
                        saveWeeklyProgress(weekly);
                      }
                      const confirmed = { ...active, status: 'TERKONFIRMASI', waktu_konfirmasi: completedAt,
                        konfirmasi_via: 'KIRIM_KE_WA_MAMI', hasil: data, hadiah_menit: counted ? rewardMinutes : 0 };
                      localStorage.setItem('bbm_confirmed_session_' + data.mapid, JSON.stringify(confirmed));
        try { repairWeeklyQuotaProgress(localStorage); } catch {}
                      localStorage.setItem('bbm_active_session_v1', JSON.stringify(confirmed));
                      localStorage.removeItem('bbm_session_ready_confirmation_v1');
                      showToast(counted ? '✅ B. Inggris Mode 2 tuntas 100%. Kuota dan reward diproses aplikasi.' : '✅ Hasil B. Inggris sudah pernah tercatat; tidak dihitung ulang.');
                      return true;
                    }
                    // Simpan payload mentah segera saat bbm-result diterima; metadata hadiah dilengkapi di bawah.
                    try {
                      localStorage.setItem('last-session-result', JSON.stringify({
                        data, mapelNama, count, rewardMinutes: 0, dailyRemaining: 0,
                        dayNote: getDailyActivityNote(), isHoliday: false
                      }));
                      localStorage.removeItem('last-session-wa-url');
                    } catch {}
              
                    const completedAt = new Date().toISOString();
                    const todayLocal = new Date();
                    const todayStudyKey = todayLocal.getFullYear() + '-' + String(todayLocal.getMonth() + 1).padStart(2, '0') + '-' + String(todayLocal.getDate()).padStart(2, '0');
                    try { localStorage.setItem('bbm_study_done_' + todayStudyKey, '1'); } catch {}
                    const counted = potongKuota(mapelNama, data.mapid, true);
                    let rewardWasCapped = false;
                    const dayNote = getDailyActivityNote();
                    // Daily quota trigger is the saved activity choice, never the weekday.
                    const isWorshipDay = Boolean(String(dayNote?.ibadah || '').trim());
                    const isHoliday = dayNote?.status === 'Hari Libur' || dayNote?.status === 'Libur Sekolah';
                    const dailyNow = new Date();
                    const dailyKey = getTodayKeyWIB(dailyNow);
                    ensureDailyLedgerUnified();
                    const storedLedger = readDailyLedger(undefined, dailyNow);
                    if (isWorshipDay || storedLedger?.ibadahQuotaAwardedDate === dailyKey) {
                      markDailyIbadahQuota(undefined, dailyNow);
                    }
                    // Every valid Mode 2 commit reconciles its base claim, even when
                    // the weekly marker already exists. The stable ID prevents replay duplicates.
                    const claimResult = recordDailyClaim(String(data.mapid), count * 6, undefined, dailyNow);
                    rewardWasCapped = claimResult.capped;
                    const dailyRemaining = getDailyQuotaState(undefined, dailyNow).remaining;
                    if (counted) {
                      const weekly = getWeeklyProgress();
                      const previous = weekly.mapel[subject] || { sesi: 0, kuota: 3, lulus: false, lastPair: [] };
                      const firstSession = Number(previous.sesi || 0) === 0;
                      const rewardMinutes = getMode2FirstSessionBonusMinutes(previous.sesi);
                      const sessionReportPayload = { data, mapelNama, count, rewardMinutes, dailyRemaining, dayNote, isHoliday };
                      try { localStorage.setItem('last-session-result', JSON.stringify(sessionReportPayload)); } catch {}
                      // Hadiah latihan dicatat pada rekap mingguan; tabunganGame hanya berasal dari GAME.
                      catatRekap({
                        id: data.mapid, jenis: 'Belajar', mapel: mapelNama, jumlahSoal: count,
                        skor: Number(data.nilai) || 0, waktu: completedAt,
                        menit: Math.round((Number(data.waktuDetik) || 0) / 60)
                      });
              
                      weekly.mapel[subject] = {
                        ...previous,
                        sesi: Number(previous.sesi || 0) + 1,
                        kuota: 3,
                        lulus: Boolean(data.lulus),
                        lastPair: Array.isArray(data.nextPair) ? data.nextPair : (previous.lastPair || []),
                        nilai: Number(data.nilai) || 0,
                        bintang: Number(data.bintang) || 0,
                        hint: Number(data.hint) || 0,
                        mapid: data.mapid,
                        tanggal: data.tanggal || completedAt
                      };
                      weekly.bonusMapel = weekly.bonusMapel || {};
                      if (firstSession) weekly.bonusMapel[subject] = Number(weekly.bonusMapel[subject] || 0) + 30;
                      weekly.totalHadiah = Number(weekly.totalHadiah || 0) + rewardMinutes;
                      weekly.results = Array.isArray(weekly.results) ? weekly.results : [];
                      if (!weekly.results.some((row: any) => String(row?.mapid || '') === String(data.mapid))) {
                        weekly.results.push({
                          mapel: subject, mode: 2, mapid: data.mapid, n: count, nilai: Number(data.nilai) || 0,
                          bintang: Number(data.bintang) || 0, hint: Number(data.hint) || 0,
                          hadiah: rewardMinutes, waktuDetik: Number(data.waktuDetik) || 0,
                          log: Array.isArray(data.log) ? data.log : [],
                          rondePerbaikan: Number(data.rondePerbaikan ?? data.totalRondePerbaikan ?? data.perbaikan) || (Array.isArray(data.log) ? data.log.filter((item: any) => Number(item?.round || 1) > 1).length : 0),
                          lulus: Boolean(data.lulus), nextPair: Array.isArray(data.nextPair) ? data.nextPair : [],
                          tanggal: data.tanggal || completedAt
                        });
                      }
                      saveWeeklyProgress(weekly);
                      setPendingWhatsAppReport({ data, mapelNama, count, rewardMinutes, dailyRemaining, dayNote, isHoliday });
                      setResultWaUrl('');
                      setMiniReportProgress(null);
                      setHasOpenedWhatsApp(false);
                      setFeedbackRating(5);
                      setFeedbackMood('😊');
                      setFeedbackComfortRating(5);
                      setFeedbackComfortMood('😊');
                      setFeedbackFavoriteSubject(subject);
                      setFeedbackDifficultSubject('');
                      setFeedbackDifficultCustom('');
                      setFeedbackComment('');
                    }
              
                    const confirmed = {
                      ...active, status: 'TERKONFIRMASI', waktu_konfirmasi: completedAt,
                      konfirmasi_via: 'KIRIM_KE_WA_MAMI', hasil: data
                    };
                    localStorage.setItem('bbm_confirmed_session_' + data.mapid, JSON.stringify(confirmed));
        try { repairWeeklyQuotaProgress(localStorage); } catch {}
                    try {
                      const pending = JSON.parse(localStorage.getItem('bbm_pending_sessions_v1') || '[]');
                      if (Array.isArray(pending)) localStorage.setItem('bbm_pending_sessions_v1', JSON.stringify(pending.filter((item: any) => item?.session?.sesi_id !== data.mapid)));
                    } catch {}
                    localStorage.setItem('bbm_active_session_v1', JSON.stringify(confirmed));
                    localStorage.removeItem('bbm_session_ready_confirmation_v1');
                    showToast(counted
                      ? (rewardWasCapped
                        ? '🎁 Hadiah dibatasi sesuai sisa kuota harian. ' + mapelNama + ' tetap tercatat selesai.'
                        : '✅ ' + mapelNama + ' tuntas. Hadiah sesi dicatat penuh dan bonus +30 menit tersimpan terpisah untuk diatur Mami di Family Link.')
                      : '✅ Hasil ' + mapelNama + ' sudah pernah tercatat; tidak dihitung ulang.');
              
            })();
            if (ok !== true) return false;
            committed = true;
            return true;
          } catch {
            showToast('⚠️ Sesi belum berhasil dicatat. Laporan tetap tersedia untuk dicoba kembali.');
            return false;
          }
        };
        showToast('📨 Hasil siap. Tekan “Kirim ke WA Mami” untuk menyelesaikan sesi dan mencatat kuota.');
        return;
      }
      if (dualModeBank && (subject === 'bindo' || subject === 'bing' || subject === 'pjok' || subject === 'ppkn' || subject === 'ipas' || subject === 'pabd' || subject === 'potek' || subject === 'literasi' || subject === 'sbdp' || subject === 'mtk') && resultMode === 1) {
        const claimKey = 'bbm_mode1_claimed_' + String(data.mapid);
        if (localStorage.getItem(claimKey) === '1') return;
        const completedAt = new Date().toISOString();
        const pending = { data, mapelNama, mapelKode: subject, count, mapid: String(data.mapid), completedAt };
        localStorage.setItem('bbm_mode1_pending_claim_v1', JSON.stringify(pending));
        localStorage.setItem('bbm_active_session_v1', JSON.stringify({
          ...active, status: 'BERJALAN', hasil: data, selesai_pada: completedAt, menunggu_klaim: true
        }));
        setPendingMode1Claim(pending);
        showToast('✅ Sesi Mode 1 selesai. Tekan SIMPAN/KLAIM untuk menyimpan waktu tambahan.');
        return;
      }
      if (dualBingBank && subject === 'bing' && resultMode === 2) {
        const completedAt = new Date().toISOString();
        const bingQuotaKey = 'bbm_bing_quota_counted_' + String(data.mapid);
        const countedIds = (() => {
          try {
            const ids = JSON.parse(localStorage.getItem('bbm_sesi_terhitung_v1') || '[]');
            return Array.isArray(ids) ? ids.map((id: unknown) => String(id)) : [];
          } catch { return []; }
        })();
        try { repairWeeklyQuotaProgress(localStorage); } catch {}
        const weeklyBefore = getWeeklyProgress();
        const alreadyInWeeklyResults = (Array.isArray(weeklyBefore.results) ? weeklyBefore.results : [])
          .some((row: any) => String(row?.mapid || '') === String(data.mapid));
        const existingConfirmed = (() => {
          try { return JSON.parse(localStorage.getItem('bbm_confirmed_session_' + String(data.mapid)) || 'null'); }
          catch { return null; }
        })();
        const countedAlready = localStorage.getItem(bingQuotaKey) === '1' ||
          countedIds.includes(String(data.mapid)) || alreadyInWeeklyResults ||
          existingConfirmed?.status === 'TERKONFIRMASI';
        if (!countedAlready) {
          const weeklyGate = getWeeklyMode2Gate(localStorage, mapelNama);
          if (!weeklyGate.allowed) {
            const rejected = { ...active, status: 'BELUM TERKIRIM', hasil: data,
              waktu_keputusan: completedAt, alasan_penolakan: 'CAP_MINGGUAN_MODE_2_3_DARI_3' };
            localStorage.setItem('bbm_uncommitted_session_' + String(data.mapid), JSON.stringify(rejected));
            localStorage.setItem('bbm_active_session_v1', JSON.stringify(rejected));
            localStorage.removeItem('bbm_session_ready_confirmation_v1');
            showToast('⛔ Sesi Mode 2 ditolak: ' + mapelNama + ' sudah 3/3 minggu ini. Tidak ada kuota atau hadiah yang dicatat. Gunakan Mode 1.');
            return;
          }
        }
        const counted = !countedAlready && potongKuota(mapelNama, String(data.mapid), true);
        if (counted) localStorage.setItem(bingQuotaKey, '1');
        // Repair the daily Mode 2 claim even when the session's idempotency marker
        // already exists. The marker prevents a second weekly-quota increment;
        // recordDailyClaim is independently idempotent by mapid and restores a
        // missing daily-ledger row so Terpakai/Sisa kuota stay accurate.
        const dailyNow = new Date();
        if (String(getDailyActivityNote()?.ibadah || '').trim()) markDailyIbadahQuota(undefined, dailyNow);
        recordDailyClaim(String(data.mapid), count * 6, undefined, dailyNow);
        const weekly = getWeeklyProgress();
        weekly.mapel = weekly.mapel || {};
        const previous = weekly.mapel.bing || { sesi: 0, kuota: 3, lulus: false, lastPair: [] };
        const firstSession = Number(previous.sesi || 0) === 0;
        const rewardMinutes = getMode2FirstSessionBonusMinutes(previous.sesi);
        if (counted) {
          catatRekap({ id: String(data.mapid), jenis: 'Belajar', mapel: mapelNama, jumlahSoal: count,
            skor: Number(data.nilai) || 0, waktu: completedAt, menit: Math.round((Number(data.waktuDetik) || 0) / 60) });
          weekly.mapel.bing = { ...previous, sesi: Number(previous.sesi || 0) + 1, kuota: 3, lulus: true,
            nilai: Number(data.nilai) || 0, bintang: Number(data.bintang) || 0, hint: Number(data.hint) || 0,
            mapid: data.mapid, tanggal: completedAt };
          weekly.bonusMapel = weekly.bonusMapel || {};
          if (firstSession) weekly.bonusMapel.bing = Number(weekly.bonusMapel.bing || 0) + 30;
          weekly.totalHadiah = Number(weekly.totalHadiah || 0) + rewardMinutes;
          weekly.results = Array.isArray(weekly.results) ? weekly.results : [];
          if (!weekly.results.some((row: any) => String(row?.mapid || '') === String(data.mapid))) {
            weekly.results.push({ mapel: 'bing', mode: 2, mapid: data.mapid, n: count, nilai: Number(data.nilai) || 0,
              bintang: Number(data.bintang) || 0, hint: Number(data.hint) || 0, hadiah: rewardMinutes,
              waktuDetik: Number(data.waktuDetik) || 0, log: Array.isArray(data.log) ? data.log : [],
              rondePerbaikan: Number(data.rondePerbaikan) || 0, lulus: true, tanggal: completedAt });
          }
          saveWeeklyProgress(weekly);
        }
        const confirmed = { ...active, status: 'TERKONFIRMASI', waktu_konfirmasi: completedAt,
          konfirmasi_via: 'BBM_RESULT', hasil: data, hadiah_menit: counted ? rewardMinutes : 0 };
        localStorage.setItem('bbm_confirmed_session_' + data.mapid, JSON.stringify(confirmed));
        try { repairWeeklyQuotaProgress(localStorage); } catch {}
        localStorage.setItem('bbm_active_session_v1', JSON.stringify(confirmed));
        localStorage.removeItem('bbm_session_ready_confirmation_v1');
        showToast(counted ? '✅ B. Inggris Mode 2 tuntas 100%. Kuota dan reward diproses aplikasi.' : '✅ Hasil B. Inggris sudah pernah tercatat; tidak dihitung ulang.');
        return;
      }
      // Simpan payload mentah segera saat bbm-result diterima; metadata hadiah dilengkapi di bawah.
      try {
        localStorage.setItem('last-session-result', JSON.stringify({
          data, mapelNama, count, rewardMinutes: 0, dailyRemaining: 0,
          dayNote: getDailyActivityNote(), isHoliday: false
        }));
        localStorage.removeItem('last-session-wa-url');
      } catch {}

      const completedAt = new Date().toISOString();
      const todayLocal = new Date();
      const todayStudyKey = todayLocal.getFullYear() + '-' + String(todayLocal.getMonth() + 1).padStart(2, '0') + '-' + String(todayLocal.getDate()).padStart(2, '0');
      try { localStorage.setItem('bbm_study_done_' + todayStudyKey, '1'); } catch {}
      const counted = potongKuota(mapelNama, data.mapid, true);
      let rewardWasCapped = false;
      const dayNote = getDailyActivityNote();
      // Daily quota trigger is the saved activity choice, never the weekday.
      const isWorshipDay = Boolean(String(dayNote?.ibadah || '').trim());
      const isHoliday = dayNote?.status === 'Hari Libur' || dayNote?.status === 'Libur Sekolah';
      const dailyNow = new Date();
      const dailyKey = getTodayKeyWIB(dailyNow);
      ensureDailyLedgerUnified();
      const storedLedger = readDailyLedger(undefined, dailyNow);
      if (isWorshipDay || storedLedger?.ibadahQuotaAwardedDate === dailyKey) {
        markDailyIbadahQuota(undefined, dailyNow);
      }
      // Every valid Mode 2 commit reconciles its base claim, even if the weekly
      // session marker was already persisted by an earlier partial commit.
      const claimResult = recordDailyClaim(String(data.mapid), count * 6, undefined, dailyNow);
      rewardWasCapped = claimResult.capped;
      const dailyRemaining = getDailyQuotaState(undefined, dailyNow).remaining;
      if (counted) {
        const weekly = getWeeklyProgress();
        const previous = weekly.mapel[subject] || { sesi: 0, kuota: 3, lulus: false, lastPair: [] };
        const firstSession = Number(previous.sesi || 0) === 0;
        const rewardMinutes = getMode2FirstSessionBonusMinutes(previous.sesi);
        const sessionReportPayload = { data, mapelNama, count, rewardMinutes, dailyRemaining, dayNote, isHoliday };
        try { localStorage.setItem('last-session-result', JSON.stringify(sessionReportPayload)); } catch {}
        // Hadiah latihan dicatat pada rekap mingguan; tabunganGame hanya berasal dari GAME.
        catatRekap({
          id: data.mapid, jenis: 'Belajar', mapel: mapelNama, jumlahSoal: count,
          skor: Number(data.nilai) || 0, waktu: completedAt,
          menit: Math.round((Number(data.waktuDetik) || 0) / 60)
        });

        weekly.mapel[subject] = {
          ...previous,
          sesi: Number(previous.sesi || 0) + 1,
          kuota: 3,
          lulus: Boolean(data.lulus),
          lastPair: Array.isArray(data.nextPair) ? data.nextPair : (previous.lastPair || []),
          nilai: Number(data.nilai) || 0,
          bintang: Number(data.bintang) || 0,
          hint: Number(data.hint) || 0,
          mapid: data.mapid,
          tanggal: data.tanggal || completedAt
        };
        weekly.bonusMapel = weekly.bonusMapel || {};
        if (firstSession) weekly.bonusMapel[subject] = Number(weekly.bonusMapel[subject] || 0) + 30;
        weekly.totalHadiah = Number(weekly.totalHadiah || 0) + rewardMinutes;
        weekly.results = Array.isArray(weekly.results) ? weekly.results : [];
        if (!weekly.results.some((row: any) => String(row?.mapid || '') === String(data.mapid))) {
          weekly.results.push({
            mapel: subject, mode: 2, mapid: data.mapid, n: count, nilai: Number(data.nilai) || 0,
            bintang: Number(data.bintang) || 0, hint: Number(data.hint) || 0,
            hadiah: rewardMinutes, waktuDetik: Number(data.waktuDetik) || 0,
            log: Array.isArray(data.log) ? data.log : [],
            rondePerbaikan: Number(data.rondePerbaikan ?? data.totalRondePerbaikan ?? data.perbaikan) || (Array.isArray(data.log) ? data.log.filter((item: any) => Number(item?.round || 1) > 1).length : 0),
            lulus: Boolean(data.lulus), nextPair: Array.isArray(data.nextPair) ? data.nextPair : [],
            tanggal: data.tanggal || completedAt
          });
        }
        saveWeeklyProgress(weekly);
        setPendingWhatsAppReport({ data, mapelNama, count, rewardMinutes, dailyRemaining, dayNote, isHoliday });
        setResultWaUrl('');
        setMiniReportProgress(null);
        setHasOpenedWhatsApp(false);
        setFeedbackRating(5);
        setFeedbackMood('😊');
        setFeedbackComfortRating(5);
        setFeedbackComfortMood('😊');
        setFeedbackFavoriteSubject(subject);
        setFeedbackDifficultSubject('');
        setFeedbackDifficultCustom('');
        setFeedbackComment('');
        setFeedbackResult({ mapel: subject, mapelNama, mapid: data.mapid });
      }

      const confirmed = {
        ...active, status: 'TERKONFIRMASI', waktu_konfirmasi: completedAt,
        konfirmasi_via: 'BBM_RESULT', hasil: data
      };
      localStorage.setItem('bbm_confirmed_session_' + data.mapid, JSON.stringify(confirmed));
        try { repairWeeklyQuotaProgress(localStorage); } catch {}
      try {
        const pending = JSON.parse(localStorage.getItem('bbm_pending_sessions_v1') || '[]');
        if (Array.isArray(pending)) localStorage.setItem('bbm_pending_sessions_v1', JSON.stringify(pending.filter((item: any) => item?.session?.sesi_id !== data.mapid)));
      } catch {}
      localStorage.setItem('bbm_active_session_v1', JSON.stringify(confirmed));
      localStorage.removeItem('bbm_session_ready_confirmation_v1');
      showToast(counted
        ? (rewardWasCapped
          ? '🎁 Hadiah dibatasi sesuai sisa kuota harian. ' + mapelNama + ' tetap tercatat selesai.'
          : '✅ ' + mapelNama + ' tuntas. Hadiah sesi dicatat penuh dan bonus +30 menit tersimpan terpisah untuk diatur Mami di Family Link.')
        : '✅ Hasil ' + mapelNama + ' sudah pernah tercatat; tidak dihitung ulang.');
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [htmlContent, potongKuota, catatRekap, showToast, go]);

  const copyWeeklyReportFallback = async (url: string, kind: string) => {
    try {
      const text = new URL(url, window.location.href).searchParams.get('text') || '';
      if (!text) throw new Error('Teks laporan kosong');
      await navigator.clipboard.writeText(text);
      appendWeeklyWaLog(kind, 'fallback_salin');
      showToast('Laporan berhasil disalin sebagai fallback.');
    } catch {
      appendWeeklyWaLog(kind, 'gagal');
      showToast('Gagal membuka WhatsApp dan menyalin laporan.');
    }
  };
  const siapkanWhatsAppSesi = (weekly: any) => {
    let savedSessionReport: any = null;
    try { savedSessionReport = JSON.parse(localStorage.getItem('last-session-result') || 'null'); } catch {}
    const sessionReport = savedSessionReport || pendingWhatsAppReport;
    const waUrl = sessionReport?.data
      ? buildWeeklyWhatsAppUrl(sessionReport.data, sessionReport.mapelNama, sessionReport.count, sessionReport.rewardMinutes, sessionReport.dailyRemaining, sessionReport.dayNote, sessionReport.isHoliday, weekly)
      : 'https://wa.me/6285778843327?text=' + encodeURIComponent(generateWhatsAppMessage('', weekly));
    try { localStorage.setItem('last-session-wa-url', waUrl); } catch {}
    setPendingWhatsAppReport(null);
    setResultWaUrl(waUrl);
    setMiniReportProgress(null);
    setHasOpenedWhatsApp(false);
  };

  const simpanFeedbackMapel = () => {
    if (!feedbackResult) return;
    const weekly = getWeeklyProgress();
    const item = { mapel: feedbackResult.mapel, mapid: feedbackResult.mapid, rating: feedbackRating, mood: feedbackMood, komen: feedbackComment.trim(), waktu: new Date().toISOString() };
    weekly.feedback = Array.isArray(weekly.feedback) ? weekly.feedback.filter((x: any) => x.mapid !== item.mapid) : [];
    weekly.feedback.push(item);
    if (weekly.mapel?.[item.mapel]) { weekly.mapel[item.mapel].rating = item.rating; weekly.mapel[item.mapel].mood = item.mood; weekly.mapel[item.mapel].komen = item.komen; }
    saveWeeklyProgress(weekly);
    setFeedbackResult(null);
    const currentWeekKey = getWeekKeyWIB();
    const weekKey = String(weekly.week || currentWeekKey);
    const hasWeeklyFeedback = Boolean(weekly.weeklyFeedback?.waktu);
    const parts = getTodayKeyWIB().split('-').map(Number);
    const isSunday = parts.length === 3 && new Date(Date.UTC(parts[0], parts[1] - 1, parts[2])).getUTCDay() === 0;
    const completedSubjects = new Set((Array.isArray(weekly.results) ? weekly.results : []).map((row: any) => String(row?.mapel || '')).filter((key: string) => Boolean(WEEKLY_MAPELS[key]))).size;
    let promptedWeek = '';
    let reminderWeek = '';
    try {
      promptedWeek = localStorage.getItem(WEEKLY_FEEDBACK_PROMPTED_KEY) || '';
      reminderWeek = localStorage.getItem(WEEKLY_FEEDBACK_REMINDER_KEY) || '';
    } catch {}
    // The weekly prompt is Sunday-only and appears after the first completed
    // subject session on that WIB Sunday. The 10-subject reminder stays independent:
    // skipping the Sunday prompt must not consume its separate reminder guard.
    const sundayPromptDue = !hasWeeklyFeedback && isSunday && promptedWeek !== weekKey;
    const tenSubjectReminderDue = !hasWeeklyFeedback && reminderWeek !== weekKey && completedSubjects >= 10;
    if (sundayPromptDue || tenSubjectReminderDue) {
      try {
        if (sundayPromptDue) localStorage.setItem(WEEKLY_FEEDBACK_PROMPTED_KEY, weekKey);
        if (tenSubjectReminderDue && !sundayPromptDue) localStorage.setItem(WEEKLY_FEEDBACK_REMINDER_KEY, weekKey);
      } catch {}
      setFeedbackRating(5); setFeedbackMood('😊'); setFeedbackComfortRating(5); setFeedbackComfortMood('😊');
      setFeedbackFavoriteSubject(item.mapel); setFeedbackDifficultSubject(''); setFeedbackDifficultCustom(''); setFeedbackComment('');
      setShowWeeklyFeedback(true);
    } else {
      siapkanWhatsAppSesi(weekly);
      showToast('Feedback mapel tersimpan. Laporan sesi dan rekap mingguan siap dikirim ke WA Mami.');
    }
  };

  const simpanFeedbackMingguan = () => {
    const weekly = getWeeklyProgress();
    weekly.weeklyFeedback = { rating: feedbackRating, mood: feedbackMood, comfortRating: feedbackComfortRating, comfortMood: feedbackComfortMood, favoriteSubject: feedbackFavoriteSubject, difficultPart: feedbackDifficultCustom.trim() || feedbackDifficultSubject, difficultyRating: feedbackDifficulty, hintHelpfulness: feedbackHintHelpfulness, questionType: feedbackQuestionType, questionTypeComment: feedbackQuestionTypeComment.trim(), comment: feedbackComment.trim(), waktu: new Date().toISOString() };
    saveWeeklyProgress(weekly);
    setShowWeeklyFeedback(false);
    const savedProgress = readWeeklyProgressFromStorage() || weekly;
    siapkanWhatsAppSesi(savedProgress);
    setMiniReportProgress(savedProgress);
  };

  const lewatiFeedbackMingguan = () => {
    const weekly = readWeeklyProgressFromStorage() || getWeeklyProgress();
    setShowWeeklyFeedback(false);
    siapkanWhatsAppSesi(weekly);
    showToast('Feedback mingguan dilewati. Laporan sesi tetap siap dikirim ke WA Mami.');
  };
  useEffect(() => {
    if (!sessionTimerActive || sessionTimerPaused || sessionTimerSeconds <= 0) return;
    sessionTimerIntervalRef.current = window.setInterval(() => {
      setSessionTimerSeconds(value => Math.max(0, value - 1));
    }, 1000);
    return () => {
      if (sessionTimerIntervalRef.current !== null) {
        window.clearInterval(sessionTimerIntervalRef.current);
        sessionTimerIntervalRef.current = null;
      }
    };
  }, [sessionTimerActive, sessionTimerPaused, sessionTimerSeconds > 0]);

  useEffect(() => {
    if (sessionTimerActive && sessionTimerSeconds === 0) setSessionTimerActive(false);
  }, [sessionTimerActive, sessionTimerSeconds]);

  const toggleSessionPause = () => {
    if (!sessionTimerActive) return;
    const nextPaused = !sessionTimerPaused;
    const now = Date.now();
    if (nextPaused) sessionPausedAtRef.current = now;
    else if (sessionPausedAtRef.current) {
      sessionPausedTotalMsRef.current += Math.max(0, now - sessionPausedAtRef.current);
      sessionPausedAtRef.current = 0;
    }
    iframeRef.current?.contentWindow?.postMessage({ type: 'bbm-pause-control', paused: nextPaused }, '*');
    setSessionTimerPaused(nextPaused);
  };

  const formatSessionTimer = (seconds: number) => {
    const mm = Math.floor(seconds / 60);
    const ss = seconds % 60;
    return String(mm).padStart(2, '0') + ':' + String(ss).padStart(2, '0');
  };

  const claimMode = () => {
    if (!pendingMode1Claim || mode1ClaimInProgressRef.current) return;
    if (!isMode1ClaimForCurrentWibDay(String(pendingMode1Claim.completedAt || ''))) {
      localStorage.removeItem('bbm_mode1_pending_claim_v1');
      setPendingMode1Claim(null);
      showToast('Klaim Mode 1 sudah kedaluwarsa setelah pergantian hari WIB. Sesi kemarin tidak bisa diklaim hari ini.');
      return;
    }
    const mapid = String(pendingMode1Claim.mapid || pendingMode1Claim.data?.mapid || '');
    if (!mapid) return;
    const claimKey = 'bbm_mode1_claimed_' + mapid;
    try {
      if (localStorage.getItem(claimKey) === '1') {
        localStorage.removeItem('bbm_mode1_pending_claim_v1');
        setPendingMode1Claim(null);
        showToast('Sesi ini sudah pernah diklaim.');
        return;
      }
      mode1ClaimInProgressRef.current = true;
      localStorage.setItem(claimKey, '1');
      const count = Math.max(0, Number(pendingMode1Claim.count) || 0);
      const rewardMinutes = count * 5;
      const completedAt = new Date().toISOString();
      addSaving(rewardMinutes);
      addTodayReward('belajar', rewardMinutes);
      const active = JSON.parse(localStorage.getItem('bbm_active_session_v1') || 'null');
      const confirmed = {
        ...(active || {}),
        sesi_id: mapid,
        mapel: pendingMode1Claim.mapelNama || (pendingMode1Claim.mapelKode === 'bing' ? 'B. Inggris' : 'B. Indonesia'),
        mapel_kode: pendingMode1Claim.mapelKode || 'bindo',
        jumlah_soal: count,
        mode: 1,
        status: 'TERKONFIRMASI',
        waktu_konfirmasi: completedAt,
        konfirmasi_via: 'CLAIM_MODE',
        hasil: pendingMode1Claim.data,
        hadiah_menit: rewardMinutes
      };
      localStorage.setItem('bbm_confirmed_session_' + mapid, JSON.stringify(confirmed));
      localStorage.setItem('bbm_active_session_v1', JSON.stringify(confirmed));
      localStorage.removeItem('bbm_mode1_pending_claim_v1');
      setPendingMode1Claim(null);
      showToast('🎁 ' + rewardMinutes + ' menit waktu tambahan berhasil disimpan.');
    } catch {
      showToast('⚠️ Klaim belum berhasil disimpan. Silakan coba lagi.');
    } finally {
      mode1ClaimInProgressRef.current = false;
    }
  };

  useEffect(() => {
    if (!pendingMode1Claim) return;
    const completedAt = String(pendingMode1Claim.completedAt || '');
    const expireIfNeeded = () => {
      if (isMode1ClaimForCurrentWibDay(completedAt)) return;
      localStorage.removeItem('bbm_mode1_pending_claim_v1');
      setPendingMode1Claim(null);
      showToast('Klaim Mode 1 sudah kedaluwarsa setelah pergantian hari WIB. Sesi kemarin tidak bisa diklaim hari ini.');
    };
    expireIfNeeded();
    const now = Date.now();
    const wib = new Date(now + 7 * 60 * 60 * 1000);
    const nextWibMidnight = Date.UTC(wib.getUTCFullYear(), wib.getUTCMonth(), wib.getUTCDate() + 1) - 7 * 60 * 60 * 1000;
    const timer = window.setTimeout(expireIfNeeded, Math.max(1, nextWibMidnight - now));
    const onVisible = () => { if (!document.hidden) expireIfNeeded(); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [pendingMode1Claim]);

  const sendBankConfig = () => {
    try {
      const frame = iframeRef.current?.contentWindow as any;
      const subject = String(frame?.SEL || '').toLowerCase();
      const frameCount = Number(frame?.CNT || 0);
      if (!WEEKLY_MAPELS[subject]) return;
      const validCounts = dualModeBank
        ? [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60]
        : [5, 10, 15, 20, 25, 30, 35, 40];
      let mode = 2;
      let configuredCount = validCounts.includes(frameCount) ? frameCount : 0;
      let selectedCount = 0;
      try {
        const selection = JSON.parse(localStorage.getItem('bbm_session_selection_v1') || 'null');
        if (selection?.mapel === subject && validCounts.includes(Number(selection.n))) {
          selectedCount = Number(selection.n);
          configuredCount = selectedCount;
          if ([1, 2].includes(Number(selection.mode))) mode = Number(selection.mode);
        }
      } catch {}
      if (!validCounts.includes(configuredCount)) return;
      console.log('[BBM][' + subject.toUpperCase() + '][iframe-onLoad] konfigurasi global:', {
        iframeDefaultCount: frameCount, selectedCount, configuredCount, mode
      });
      frame.postMessage({ type: 'bbm-config', mapel: subject, n: configuredCount, mode }, '*');
    } catch {}
  };

  const toggleFullscreen = () => {
    suaraKlik();
    if (!isFullscreen) {
      const el = document.documentElement;
      if (el.requestFullscreen) {
        el.requestFullscreen().catch(() => {});
        setIsFullscreen(true);
      }
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
        setIsFullscreen(false);
      }
    }
  };

  const handleClose = () => {
    suaraKlik();
    const sesi = JSON.parse(localStorage.getItem('bbm_active_session_v1') || 'null');
    if (sesi?.status !== 'TERKONFIRMASI') {
      showToast('Latihan belum ditandai selesai. Selesaikan soal lalu klik “Kirim Hasil ke Mami”. Progres tetap tersimpan.');
    }
    if (isFullscreen && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
    go('s-upload');
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 500,
        background: '#FFF',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {false && sessionTimerVisible && dualModeBank && (
        <div style={{ position: 'fixed', top: 8, left: 8, right: 8, zIndex: 10000, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '9px 12px', borderRadius: 14, background: 'rgba(12,20,52,.96)', color: '#fff', boxShadow: '0 4px 18px rgba(0,0,0,.28)' }}>
          <strong>⏱ Total sesi {formatSessionTimer(sessionTimerSeconds)}</strong>
          <button type="button" onClick={toggleSessionPause} disabled={!sessionTimerActive} style={{ border: 0, borderRadius: 10, padding: '8px 14px', fontWeight: 800, background: sessionTimerPaused ? '#2fd08a' : '#ffcf3d', color: '#10172f', opacity: sessionTimerActive ? 1 : .6 }}>
            {sessionTimerPaused ? '▶ Lanjutkan' : '⏸ Jeda'}
          </button>
        </div>
      )}
      {pendingMode1Claim && dualModeBank && (
        <div role="dialog" aria-modal="true" aria-label="Klaim waktu tambahan Mode 1" style={{ position: 'fixed', inset: 0, zIndex: 12000, background: 'rgba(5,10,28,.82)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 18 }}>
          <div style={{ width: '100%', maxWidth: 420, borderRadius: 20, padding: 22, background: '#fff', color: '#17213e', boxShadow: '0 18px 50px rgba(0,0,0,.32)', textAlign: 'center' }}>
            <div style={{ fontSize: 32 }}>🎉</div>
            <h2 style={{ margin: '8px 0' }}>Sesi Mode 1 selesai</h2>
            <p>{pendingMode1Claim.count} soal sudah dijawab. Waktu tambahan yang dapat disimpan: <b>{pendingMode1Claim.count * 5} menit</b>.</p>
            <p style={{ fontSize: 13, opacity: .72 }}>Hadiah baru dicatat setelah tombol SIMPAN/KLAIM ditekan.</p>
            <button type="button" onClick={claimMode} style={{ width: '100%', border: 0, borderRadius: 12, padding: 14, background: '#2fd08a', color: '#071a25', fontWeight: 900 }}>SIMPAN / KLAIM</button>
          </div>
        </div>
      )}
      <iframe
        ref={iframeRef}
        title="Soal Grace"
        srcDoc={htmlContent}
        className="soal-frame"
        sandbox="allow-scripts allow-same-origin allow-modals allow-popups allow-forms"
        onLoad={sendBankConfig}
        style={{ flex: 1, width: '100%', height: '100%', border: 'none' }}
      />
      {feedbackResult && (
        <div role="dialog" aria-modal="true" aria-label="Feedback per mapel" style={{ position: 'fixed', inset: 0, zIndex: 30000, background: 'rgba(6,11,30,.88)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 18 }}>
          <div style={{ width: '100%', maxWidth: 420, background: '#fff', color: '#24304d', borderRadius: 22, padding: 22, boxShadow: '0 18px 50px rgba(0,0,0,.3)' }}>
            <div style={{ textAlign: 'center', fontSize: 34 }}>💬</div>
            <h2 style={{ textAlign: 'center', margin: '6px 0 4px' }}>Bagaimana sesi {feedbackResult.mapelNama} tadi?</h2>
            <p style={{ textAlign: 'center', fontSize: 13, opacity: .7, marginTop: 0 }}>Feedback ini khusus untuk soal pada sesi yang baru selesai.</p>
            <div style={{ fontWeight: 800, margin: '16px 0 8px' }}>Beri bintang untuk sesi ini</div>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 8 }}>
              {[1,2,3,4,5].map((n) => <button key={n} type="button" onClick={() => setFeedbackRating(n)} aria-label={n + ' bintang'} style={{ border: 0, background: 'transparent', fontSize: 30, color: n <= feedbackRating ? '#f4b400' : '#cbd0da', cursor: 'pointer' }}>★</button>)}
            </div>
            <div style={{ fontWeight: 800, margin: '16px 0 8px' }}>Mood setelah mengerjakan soal</div>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              {['😊','😐','😤','🤔'].map((m) => <button key={m} type="button" onClick={() => setFeedbackMood(m)} style={{ flex: 1, padding: 10, borderRadius: 12, border: feedbackMood === m ? '2px solid #6559d7' : '1px solid #ddd', background: feedbackMood === m ? '#f0edff' : '#fff', fontSize: 25 }}>{m}</button>)}
            </div>
            <label style={{ display: 'block', fontWeight: 800, margin: '18px 0 6px' }}>Komentar tentang soal (opsional)</label>
            <textarea value={feedbackComment} onChange={(e) => setFeedbackComment(e.target.value)} rows={3} maxLength={500} placeholder="Apa yang Grace rasakan tentang soal sesi ini?" style={{ width: '100%', boxSizing: 'border-box', border: '1px solid #d8dce7', borderRadius: 12, padding: 12, font: 'inherit', resize: 'vertical' }} />
            <button type="button" onClick={simpanFeedbackMapel} style={{ width: '100%', marginTop: 14, border: 0, borderRadius: 14, padding: 14, background: 'linear-gradient(120deg,#6559d7,#9275ed)', color: '#fff', fontWeight: 900, fontSize: 15 }}>Simpan Feedback Sesi 💙</button>
          </div>
        </div>
      )}
      {showWeeklyFeedback && (
        <div role="dialog" aria-modal="true" aria-label="Feedback pengalaman mingguan" style={{ position: 'fixed', inset: 0, zIndex: 30000, background: 'rgba(6,11,30,.88)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 18 }}>
          <div style={{ width: '100%', maxWidth: 420, maxHeight: '90vh', overflowY: 'auto', background: '#fff', color: '#24304d', borderRadius: 22, padding: 22, boxShadow: '0 18px 50px rgba(0,0,0,.3)' }}>
            <div style={{ textAlign: 'center', fontSize: 34 }}>💬</div>
            <h2 style={{ textAlign: 'center', margin: '6px 0 4px' }}>Bagaimana pengalaman Grace minggu ini?</h2>
            <p style={{ textAlign: 'center', fontSize: 13, opacity: .7, marginTop: 0 }}>Nilai keseluruhan aplikasi dan semua mapel yang Grace kerjakan, bukan hanya latihan terakhir.</p>
            <div style={{ fontWeight: 800, margin: '16px 0 8px' }}>a. Rating keseluruhan minggu ini</div>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 8 }}>
              {[1,2,3,4,5].map((n) => <button key={n} type="button" onClick={() => setFeedbackRating(n)} aria-label={n + ' bintang'} style={{ border: 0, background: 'transparent', fontSize: 30, color: n <= feedbackRating ? '#f4b400' : '#cbd0da', cursor: 'pointer' }}>★</button>)}
            </div>
            <div style={{ fontWeight: 800, margin: '16px 0 8px' }}>b. Mood Grace minggu ini</div>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              {['😊','😐','😤','🤔'].map((m) => <button key={m} type="button" onClick={() => setFeedbackMood(m)} style={{ flex: 1, padding: 10, borderRadius: 12, border: feedbackMood === m ? '2px solid #6559d7' : '1px solid #ddd', background: feedbackMood === m ? '#f0edff' : '#fff', fontSize: 25 }}>{m}</button>)}
            </div>
            <div style={{ fontWeight: 800, margin: '18px 0 8px' }}>c. Bagaimana tampilan & kenyamanan app?</div>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 8 }}>
              {[1,2,3,4,5].map((n) => <button key={n} type="button" onClick={() => setFeedbackComfortRating(n)} aria-label={'Kenyamanan ' + n + ' bintang'} style={{ border: 0, background: 'transparent', fontSize: 28, color: n <= feedbackComfortRating ? '#f4b400' : '#cbd0da', cursor: 'pointer' }}>★</button>)}
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginTop: 6 }}>
              {['😍','😊','😐','😕'].map((m) => <button key={m} type="button" onClick={() => setFeedbackComfortMood(m)} style={{ flex: 1, padding: 8, borderRadius: 12, border: feedbackComfortMood === m ? '2px solid #6559d7' : '1px solid #ddd', background: feedbackComfortMood === m ? '#f0edff' : '#fff', fontSize: 23 }}>{m}</button>)}
            </div>
            <label style={{ display: 'block', fontWeight: 800, margin: '18px 0 6px' }}>d. Mapel favorit minggu ini?</label>
            <select value={feedbackFavoriteSubject} onChange={(e) => setFeedbackFavoriteSubject(e.target.value)} style={{ width: '100%', padding: 12, border: '1px solid #d8dce7', borderRadius: 12, font: 'inherit', background: '#fff' }}>
              <option value="">Pilih mapel yang sudah dikerjakan</option>
              {Object.keys(WEEKLY_MAPELS).filter((key) => Number(readWeeklyProgressFromStorage()?.mapel?.[key]?.sesi || 0) > 0).map((key) => <option key={key} value={key}>{WEEKLY_MAPELS[key]}</option>)}
            </select>
            <label style={{ display: 'block', fontWeight: 800, margin: '18px 0 6px' }}>e. Bagian paling sulit? (pilih mapel atau ketik)</label>
            <select value={feedbackDifficultSubject} onChange={(e) => setFeedbackDifficultSubject(e.target.value)} style={{ width: '100%', padding: 12, border: '1px solid #d8dce7', borderRadius: 12, font: 'inherit', background: '#fff', marginBottom: 8 }}>
              <option value="">Pilih bagian / mapel</option>
              {Object.keys(WEEKLY_MAPELS).filter((key) => Number(readWeeklyProgressFromStorage()?.mapel?.[key]?.sesi || 0) > 0).map((key) => <option key={key} value={WEEKLY_MAPELS[key]}>{WEEKLY_MAPELS[key]}</option>)}
              <option value="Lainnya">Lainnya</option>
            </select>
            <input value={feedbackDifficultCustom} onChange={(e) => setFeedbackDifficultCustom(e.target.value)} maxLength={160} placeholder="Atau ketik bagian yang terasa sulit..." style={{ width: '100%', boxSizing: 'border-box', padding: 12, border: '1px solid #d8dce7', borderRadius: 12, font: 'inherit' }} />
            <label style={{ display: 'block', fontWeight: 800, margin: '18px 0 6px' }}>f. Tingkat kesulitan soal minggu ini</label>
            <select value={feedbackDifficulty} onChange={(e) => setFeedbackDifficulty(e.target.value)} style={{ width: '100%', padding: 12, border: '1px solid #d8dce7', borderRadius: 12, font: 'inherit', background: '#fff' }}>
              <option value="mudah">Mudah</option><option value="sedang">Sedang</option><option value="sulit">Sulit</option>
            </select>
            <label style={{ display: 'block', fontWeight: 800, margin: '14px 0 6px' }}>g. Apakah hint membantu?</label>
            <select value={feedbackHintHelpfulness} onChange={(e) => setFeedbackHintHelpfulness(e.target.value)} style={{ width: '100%', padding: 12, border: '1px solid #d8dce7', borderRadius: 12, font: 'inherit', background: '#fff' }}>
              <option value="membantu">Membantu</option><option value="tidak">Tidak membantu</option>
            </select>
            <label style={{ display: 'block', fontWeight: 800, margin: '14px 0 6px' }}>h. Feedback jenis soal (opsional)</label>
            <select value={feedbackQuestionType} onChange={(e) => setFeedbackQuestionType(e.target.value)} style={{ width: '100%', padding: 12, border: '1px solid #d8dce7', borderRadius: 12, font: 'inherit', background: '#fff' }}>
              <option value="">Tidak memilih jenis soal</option><option value="Pilihan Ganda">Pilihan Ganda</option><option value="Benar / Salah">Benar / Salah</option><option value="Isian / Melengkapi">Isian / Melengkapi</option><option value="Menjodohkan">Menjodohkan</option><option value="Mengurutkan">Mengurutkan</option>
            </select>
            <input value={feedbackQuestionTypeComment} onChange={(e) => setFeedbackQuestionTypeComment(e.target.value)} maxLength={240} placeholder="Komentar untuk jenis soal tersebut (opsional)" style={{ width: '100%', boxSizing: 'border-box', padding: 12, border: '1px solid #d8dce7', borderRadius: 12, font: 'inherit', marginTop: 8 }} />
            <label style={{ display: 'block', fontWeight: 800, margin: '18px 0 6px' }}>i. Komentar bebas (opsional)</label>
            <textarea value={feedbackComment} onChange={(e) => setFeedbackComment(e.target.value)} rows={3} maxLength={500} placeholder="Ceritakan pengalaman Grace memakai app dan belajar semua mapel minggu ini..." style={{ width: '100%', boxSizing: 'border-box', border: '1px solid #d8dce7', borderRadius: 12, padding: 12, font: 'inherit', resize: 'vertical' }} />
            <button type="button" onClick={simpanFeedbackMingguan} style={{ width: '100%', marginTop: 14, border: 0, borderRadius: 14, padding: 14, background: 'linear-gradient(120deg,#6559d7,#9275ed)', color: '#fff', fontWeight: 900, fontSize: 15 }}>Simpan Feedback 💙</button>
            <button type="button" onClick={lewatiFeedbackMingguan} style={{ width: '100%', marginTop: 8, border: '1px solid #d8dce7', borderRadius: 12, padding: 12, background: '#fff', color: '#526079', fontWeight: 800 }}>Lewati dulu — pengingat mingguan bisa muncul lagi</button>
          </div>
        </div>
      )}
      {miniReportProgress && (
        <div role="dialog" aria-modal="true" aria-label="Rapor Mini Mingguan" style={{ position: 'fixed', inset: 0, zIndex: 31000, background: 'rgba(6,11,30,.92)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ width: '100%', maxWidth: 460, maxHeight: '90vh', overflowY: 'auto', background: '#fff', color: '#26314b', borderRadius: 22, padding: 20, boxShadow: '0 18px 50px rgba(0,0,0,.35)' }}>
            <div style={{ textAlign: 'center', fontSize: 34 }}>📊</div>
            <h2 style={{ textAlign: 'center', margin: '4px 0 6px' }}>Rapor Mini Mingguan</h2>
            <p style={{ textAlign: 'center', fontSize: 12, opacity: .7, marginTop: 0 }}>Minggu mulai {miniReportProgress.week} · progres tersimpan di perangkat ini</p>
            {(() => {
              const report = generateWeeklyReport(miniReportProgress);
              const entries = report.entries;
              const average = report.averageStars ? report.averageStars.toFixed(1) : '—';
              const paid = report.totalHadiah;
              const hours = Math.floor(paid / 60), minutes = paid % 60;
              const studyMinutes = Math.round(report.totalStudySeconds / 60);
              const studyHours = Math.floor(studyMinutes / 60), studyRemainder = studyMinutes % 60;
              const feedback = miniReportProgress.weeklyFeedback;
              const feedbackText = feedback?.difficultPart || 'Belum diisi';
              return <>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: 8, margin: '14px 0' }}>
                  <div style={{ background: '#f0f3fb', borderRadius: 12, padding: 11 }}><b style={{ fontSize: 20 }}>{entries.length}/10</b><div style={{ fontSize: 11 }}>Mapel selesai</div></div>
                  <div style={{ background: '#f0f3fb', borderRadius: 12, padding: 11 }}><b style={{ fontSize: 20 }}>{average}/5</b><div style={{ fontSize: 11 }}>Rata-rata bintang</div></div>
                  <div style={{ background: '#f0f3fb', borderRadius: 12, padding: 11 }}><b style={{ fontSize: 18 }}>{studyHours} jam {studyRemainder} menit</b><div style={{ fontSize: 11 }}>Total waktu belajar</div></div>
                  <div style={{ background: '#f0f3fb', borderRadius: 12, padding: 11 }}><b style={{ fontSize: 18 }}>{hours} jam {minutes} menit</b><div style={{ fontSize: 11 }}>Total hadiah cair</div></div>
                  <div style={{ background: '#f0f3fb', borderRadius: 12, padding: 11, gridColumn: '1 / -1' }}><b style={{ fontSize: 18 }}>{report.bonusLeft} menit</b><div style={{ fontSize: 11 }}>Bonus tersisa · hangus Senin 00.00 WIB</div></div>
                </div>
                <details open style={{ background: '#f5f6fa', borderRadius: 12, padding: 12, margin: '12px 0' }}>
                  <summary style={{ fontWeight: 900, cursor: 'pointer' }}>📈 Detail lengkap per mapel ({entries.length})</summary>
                  <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
                    {entries.length ? entries.map((entry: any) => {
                      const rating = Math.max(0, Math.min(5, Math.round(entry.averageStars)));
                      return <div key={entry.key} style={{ background: '#fff', border: '1px solid #e5e9f2', borderRadius: 10, padding: 11, fontSize: 12 }}>
                        <b style={{ fontSize: 14 }}>{entry.name}</b>
                        {entry.needsPractice && <div style={{ color: '#b45309', fontWeight: 900, marginTop: 4 }}>⚠ Perlu latihan lagi</div>}
                        <div>Nilai rata-rata: <b>{entry.averageScore.toFixed(1)}%</b></div>
                        <div>Jumlah sesi: <b>{entry.sessions}</b> · Rata-rata bintang: <b>{entry.averageStars.toFixed(1)}/5</b> {'⭐'.repeat(rating)}</div>
                        <div>Petunjuk terpakai: <b>{entry.hints}</b> · Ronde perbaikan: <b>{entry.repairs}</b></div>
                        <div>Jawaban salah (percobaan pertama, jika log tersedia): <b>{entry.wrong}</b></div>
                        <div>Mood terakhir: <b>{entry.mood || 'Belum ada feedback sesi'}</b></div>
                      </div>;
                    }) : <div style={{ fontSize: 12 }}>Belum ada sesi belajar minggu ini.</div>}
                  </div>
                </details>
                <details open style={{ background: '#fff7ed', borderRadius: 12, padding: 12, margin: '12px 0' }}>
                  <summary style={{ fontWeight: 900, cursor: 'pointer' }}>⚠️ Kekurangan & perlu latihan</summary>
                  {report.needsPractice.length ? report.needsPractice.map((entry: any) => <div key={entry.key} style={{ marginTop: 7, fontSize: 12 }}><b>{entry.name}</b> — nilai {entry.averageScore.toFixed(1)}%, bintang {entry.averageStars.toFixed(1)}/5, petunjuk {entry.hints}, salah {entry.wrong}. <b>Perlu latihan lagi.</b></div>) : <div style={{ fontSize: 12, marginTop: 7 }}>Belum ada tanda kesulitan yang menonjol dari data minggu ini.</div>}
                  <div style={{ borderTop: '1px solid #f1d5bd', marginTop: 10, paddingTop: 9, fontSize: 12 }}><b>Bagian paling sulit menurut feedback:</b> {feedbackText}</div>
                </details>
                <details style={{ background: '#f0fdf4', borderRadius: 12, padding: 12, margin: '12px 0' }}>
                  <summary style={{ fontWeight: 900, cursor: 'pointer' }}>🌟 Rekomendasi minggu depan</summary>
                  <div style={{ marginTop: 8, fontSize: 12 }}><b>Ulangi / latih lagi:</b> {report.needsPractice.length ? report.needsPractice.map(x => x.name).join(', ') : 'Tidak ada rekomendasi khusus dari ambang nilai saat ini.'}</div>
                  <div style={{ marginTop: 6, fontSize: 12 }}><b>Pertahankan:</b> {report.maintain.length ? report.maintain.map(x => x.name).join(', ') : 'Terus tingkatkan mapel yang belum mencapai nilai 80% dan 4 bintang.'}</div>
                </details>
                <details style={{ background: '#f5f6fa', borderRadius: 12, padding: 12, margin: '12px 0' }}>
                  <summary style={{ fontWeight: 900, cursor: 'pointer' }}>📚 Mapel belum dikerjakan ({report.unfinished.length})</summary>
                  <div style={{ fontSize: 12, marginTop: 8 }}>{report.unfinished.length ? report.unfinished.map(x => x.name).join(' · ') : 'Semua 10 mapel sudah memiliki sesi minggu ini.'}</div>
                </details>
                <details open style={{ background: '#f0edff', borderRadius: 12, padding: 12, margin: '12px 0' }}>
                  <summary style={{ fontWeight: 900, cursor: 'pointer' }}>💬 Feedback pengalaman minggu ini</summary>
                  {feedback ? <div style={{ fontSize: 12, marginTop: 8, lineHeight: 1.7 }}>
                    <div>Rating keseluruhan: <b>{Number(feedback.rating || 0)}/5</b></div>
                    <div>Mood: <b>{feedback.mood || '—'}</b></div>
                    <div>Tampilan & kenyamanan app: <b>{Number(feedback.comfortRating || 0)}/5 · {feedback.comfortMood || '—'}</b></div>
                    <div>Mapel favorit: <b>{WEEKLY_MAPELS[feedback.favoriteSubject] || feedback.favoriteSubject || '—'}</b></div>
                    <div>Bagian paling sulit: <b>{feedbackText}</b></div>
                    <div>Kesulitan soal: <b>{feedback.difficultyRating || '—'}</b></div>
                    <div>Hint: <b>{feedback.hintHelpfulness || '—'}</b></div>
                    <div>Feedback jenis soal: <b>{feedback.questionType || '—'} · {feedback.questionTypeComment || '—'}</b></div>
                    <div>Komentar: <b>{feedback.comment || 'Tidak ada komentar'}</b></div>
                  </div> : <div style={{ fontSize: 12, marginTop: 8 }}>Feedback mingguan belum diisi.</div>}
                </details>
              </>;
            })()}
            <a href="#" target="_blank" rel="noopener noreferrer" onClick={(event) => {
              event.preventDefault();
              if (!beginWaSending()) return;
              let savedUrl = '';
              try { savedUrl = localStorage.getItem('last-session-wa-url') || ''; } catch {}
              if (!savedUrl) {
                const latestProgress = readWeeklyProgressFromStorage() || miniReportProgress;
                savedUrl = 'https://wa.me/6285778843327?text=' + encodeURIComponent(generateWhatsAppMessage('', latestProgress));
              }
              const opened = openWhatsAppUrl(savedUrl);
              appendWeeklyWaLog(miniReportProgress?.weeklyFeedback ? 'rapor_dan_feedback' : 'rapor_mini', opened ? 'dibuka_menunggu_konfirmasi' : 'gagal');
              setHasOpenedWhatsApp(opened);
            }} style={{ display: 'block', marginTop: 16, padding: 16, borderRadius: 14, background: '#16A34A', color: '#fff', textAlign: 'center', textDecoration: 'none', fontWeight: 900, fontSize: 16 }}>📨 Kirim Laporan + Rekap ke WA Mami</a>
            <button type="button" onClick={() => { void copyWeeklyReportFallback(localStorage.getItem('last-session-wa-url') || '', 'rapor_dan_feedback'); }} style={{ width: '100%', marginTop: 7, padding: 11, border: 0, borderRadius: 12, background: '#e9edf7', color: '#26314b', fontWeight: 800 }}>Gagal? Salin laporan</button>
            <button type="button" disabled={!hasOpenedWhatsApp} onClick={() => { appendWeeklyWaLog('rapor_dan_feedback', 'berhasil_dikonfirmasi'); setMiniReportProgress(null); go('s-dash'); }} style={{ width: '100%', marginTop: 9, padding: 13, border: 0, borderRadius: 12, background: hasOpenedWhatsApp ? '#3157b7' : '#9aa6bf', color: '#fff', fontWeight: 900, opacity: hasOpenedWhatsApp ? 1 : .65, cursor: hasOpenedWhatsApp ? 'pointer' : 'not-allowed' }}>Sudah terkirim — kembali ke Beranda</button>
          </div>
        </div>
      )}
      {resultWaUrl && !miniReportProgress && (
        <a href={resultWaUrl} onClick={(event) => {
          event.preventDefault();
          if (!beginWaSending()) return;
          const opened = openWhatsAppUrl(resultWaUrl);
          appendWeeklyWaLog('rapor_sesi', opened ? 'dibuka_menunggu_konfirmasi' : 'gagal');
          setHasOpenedWhatsApp(opened);
        }} style={{
          position: 'fixed', bottom: '18px', left: '14px', right: '14px', zIndex: 10000,
          display: 'block', padding: '15px 18px', borderRadius: '14px',
          background: '#16A34A', color: '#FFFFFF', textAlign: 'center',
          fontWeight: 800, fontSize: '16px', textDecoration: 'none',
          boxShadow: '0 4px 18px rgba(0,0,0,.28)',
        }}>📤 Kirim Laporan &amp; Minta Buka Kunci ke WA Mami</a>
      )}
      {resultWaUrl && !miniReportProgress && (
        <button type="button" onClick={() => { void copyWeeklyReportFallback(resultWaUrl, 'rapor_sesi'); }} style={{ position: 'fixed', bottom: hasOpenedWhatsApp ? '70px' : '18px', left: '14px', right: '14px', zIndex: 10001, padding: '11px 14px', border: 0, borderRadius: 12, background: '#e9edf7', color: '#26314b', fontWeight: 800 }}>Gagal membuka WA? Salin laporan</button>
      )}
      {resultWaUrl && !miniReportProgress && hasOpenedWhatsApp && (
        <button type="button" onClick={() => { appendWeeklyWaLog('rapor_sesi', 'berhasil_dikonfirmasi'); go('s-dash'); }} style={{ position: 'fixed', bottom: '18px', left: '14px', right: '14px', zIndex: 10001, padding: '15px 18px', border: 0, borderRadius: 14, background: '#3157b7', color: '#fff', fontWeight: 900, fontSize: 16 }}>Sudah terkirim — kembali ke Beranda</button>
      )}
      {isSendingWa && (
        <div role="status" aria-live="polite" style={{
          position: 'fixed', inset: 0, zIndex: 32000,
          display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
          padding: '28px', background: 'rgba(6, 11, 30, 0.97)', color: '#FFFFFF',
          textAlign: 'center',
        }}>
          <style>{'@keyframes bbm-wa-spin { to { transform: rotate(360deg); } }'}</style>
          <div style={{
            width: '58px', height: '58px', borderRadius: '50%',
            border: '5px solid rgba(255,255,255,.22)', borderTopColor: '#2FD08A',
            animation: 'bbm-wa-spin .85s linear infinite', marginBottom: '24px',
          }} />
          <div style={{ fontSize: '25px', fontWeight: 900, marginBottom: '12px' }}>
            {waSendingStage === 'recording' ? 'Mohon tunggu sebentar…' : 'Sesi berhasil dicatat!'}
          </div>
          <div style={{ maxWidth: '310px', fontSize: '16px', lineHeight: 1.6, color: '#DCE6FF' }}>
            {waSendingStage === 'recording'
              ? 'Aplikasi sedang mencatat hasil sesi belajar Grace, hadiah, dan kuota. Jangan tutup aplikasi atau menekan tombol kembali dulu, ya.'
              : 'Sekarang aplikasi sedang membuka WhatsApp ke nomor Mami dengan laporan sesi yang sudah disiapkan. Jangan tekan tombol kirim berulang kali.'}
          </div>
        </div>
      )}
      <div
        style={{
          position: 'fixed',
          top: '12px',
          right: '12px',
          zIndex: 9999,
          display: 'flex',
          gap: '6px',
        }}
      >
        <button className="btn-melayang" onClick={toggleFullscreen}>
          {isFullscreen ? '⤦ Keluar FS' : '⛶ Fullscreen'}
        </button>
        <button className="btn-melayang" onClick={handleClose}>
          ← Tutup
        </button>
      </div>
    </div>
  );
};