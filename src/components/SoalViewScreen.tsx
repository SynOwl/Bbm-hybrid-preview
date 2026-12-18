import React, { useState, useRef, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { ensureDailyLedgerUnified, getDailyUsedMinutes, readDailyLedger, writeDailyLedgerDay } from '../utils/dailyLedger';
import { appendBbmResultDiagnostic, buildBbmResultDiagnostic } from '../utils/bbmResultDiagnostics';
import { suaraKlik } from '../utils/audio';

interface SoalViewScreenProps {
  htmlContent: string;
}


const WEEKLY_PROGRESS_KEY = 'bbm_weekly_progress_v1';
const WEEKLY_ARCHIVE_KEY = 'bbm_weekly_archive_v1';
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
      const first = new Map<number, any>();
      logs.forEach((item: any, index: number) => {
        const no = Number(item?.no || index + 1);
        if (!first.has(no) || Number(item?.round || 1) < Number(first.get(no)?.round || 1)) first.set(no, item);
      });
      return sum + [...first.values()].filter((item: any) => Number(item?.ok) !== 1).length;
    }, 0);
    const moods = feedbackRows.filter((item: any) => item?.mapel === key)
      .sort((a: any, b: any) => String(b?.waktu || '').localeCompare(String(a?.waktu || '')));
    const lastMood = moods[0]?.mood || '';
    const needsPractice = (stars.length > 0 && averageStars <= 2.5) ||
      (values.length > 0 && averageScore < 60) ||
      hints >= Math.max(3, rows.length * 3) || wrong >= 3;
    return {
      key, name: WEEKLY_MAPELS[key], sessions: rows.length, averageScore, averageStars,
      hints, repairs, wrong, mood: lastMood, studySeconds: rows.reduce((sum: number, row: any) => sum + Math.max(0, Number(row?.waktuDetik || 0)), 0),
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
    '• Bonus tersisa: ' + report.bonusLeft + ' menit (hangus Minggu 00.00 WIB)',
    '',
    '📚 DETAIL PER MAPEL',
    ...(report.entries.length ? report.entries.map((entry: any) =>
      '• ' + entry.name + ': nilai ' + entry.averageScore.toFixed(1) + '%, ' + entry.sessions + ' sesi, ' +
      entry.averageStars.toFixed(1) + '/5 bintang, petunjuk ' + entry.hints + ', ronde perbaikan ' + entry.repairs +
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
      '• Komentar: ' + (feedback.comment || 'Tidak ada komentar')
    ] : ['', '💬 FEEDBACK PENGALAMAN MINGGU INI: belum diisi (muncul hari Minggu)']),
    '---'
  ].join('\n');
  return baseMessage + recap;
};

const DAILY_REWARD_KEY = 'bbm_daily_reward_ledger_v1';
const DAILY_REWARD_LIMIT = 420;
const getTodayKeyWIB = (now: Date = new Date()) => {
  const d = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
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
  const usedToday = getDailyUsedMinutes();
  const ledgerRemaining = Math.max(0, DAILY_REWARD_LIMIT - usedToday);
  const awardedMinutes = Math.max(0, Number(rewardMinutes) || 0);
  const formulaMinutes = Math.max(0, Number(count) || 0) * 6;
  const statusLine = reportDayNote?.status === 'Hari Sekolah' ? '🏫 Hari Sekolah'
    : reportDayNote?.status === 'Hari Libur' ? '🎈 Hari Libur'
    : reportDayNote?.status === 'Libur Sekolah' ? '📚 Libur Sekolah: ' + (reportDayNote?.reason || '—')
    : '—';
  const activityLines = [
    '📅 HARI INI:',
    '• Status: ' + statusLine,
    '• Ibadah: ' + (reportDayNote?.ibadah ? '✅ Ada — "' + reportDayNote.ibadah + '"' : '—'),
    '• Kegiatan Gereja: ' + (reportDayNote?.kegiatan ? '✅ Ada — "' + reportDayNote.kegiatan + '"' : '—'),
    '• Terpakai: ' + formatMinutesForWhatsApp(usedToday),
    '• Sisa kuota: ' + formatMinutesForWhatsApp(ledgerRemaining),
  ];
  const rewardLines = [
    '',
    '💰 HADIAH BUKA KUNCI:',
    '• Perolehan: ' + count + ' × 6 menit = ' + formatMinutesForWhatsApp(formulaMinutes),
    '• Diterima: ' + formatMinutesForWhatsApp(awardedMinutes),
    '• Sisa kuota hari ini: ' + formatMinutesForWhatsApp(ledgerRemaining),
    '👉 MOHON BUKA FAMILY LINK ' + formatMinutesForWhatsApp(awardedMinutes) + ' YA MI.',
  ];
  const message = [
    '🎉 LAPORAN BELAJAR GRACE 🎉',
    'Mapel: ' + mapelNama,
    'Tanggal: ' + (data.tanggal || formatTodayWIB()),
    '',
    ...activityLines,
    ...rewardLines,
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
  const sessionTimerIdRef = useRef<string>('');
  const dualBindoBank = htmlContent.includes("BBM_BANK_ID='bindo_dual_v1'");
  const dualBingBank = htmlContent.includes("BBM_BANK_ID='bing_dual_v1'");
  const dualModeBank = dualBindoBank || dualBingBank;
  const [resultWaUrl, setResultWaUrl] = useState<string>('');
  const [isSendingWa, setIsSendingWa] = useState<boolean>(false);
  const [hasOpenedWhatsApp, setHasOpenedWhatsApp] = useState<boolean>(false);
  const [feedbackResult, setFeedbackResult] = useState<any>(null);
  const [showWeeklyFeedback, setShowWeeklyFeedback] = useState<boolean>(false);
  const [pendingWhatsAppReport, setPendingWhatsAppReport] = useState<any>(null);
  const [miniReportProgress, setMiniReportProgress] = useState<any>(null);
  const [feedbackRating, setFeedbackRating] = useState<number>(5);
  const [feedbackMood, setFeedbackMood] = useState<string>('😊');
  const [feedbackComfortRating, setFeedbackComfortRating] = useState<number>(5);
  const [feedbackComfortMood, setFeedbackComfortMood] = useState<string>('😊');
  const [feedbackFavoriteSubject, setFeedbackFavoriteSubject] = useState<string>('');
  const [feedbackDifficultSubject, setFeedbackDifficultSubject] = useState<string>('');
  const [feedbackDifficultCustom, setFeedbackDifficultCustom] = useState<string>('');
  const [feedbackComment, setFeedbackComment] = useState<string>('');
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
    setIsSendingWa(true);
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
      const anchor = target?.closest?.('#wa') as HTMLAnchorElement | null;
      if (!anchor?.href) return;

      try {
        const url = new URL(anchor.href);
        const laporan = url.searchParams.get('text') || '';
        if (!/LAPORAN BELAJAR GRACE/i.test(laporan)) return;
        const sesi = JSON.parse(localStorage.getItem('bbm_active_session_v1') || 'null');
        // Bank mingguan memakai tautan laporan yang dihitung Wrapper, bukan tautan bawaan HTML.
        if (/^(?:bindo|bing|ppkn|potek|ipas|literasi|pabd|mtk|pjok|sbdp)-n(?:5|10|15|20|25|30|35|40)-m2-\d{8}-\d{4}$/.test(String(sesi?.sesi_id || ''))) {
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

        const skorMatch = laporan.match(/Nilai belajar \(percobaan pertama\):\s*([\d.,]+)/i);
        const skor = skorMatch ? Number(skorMatch[1].replace(',', '.')) : undefined;
        const jamMenit = laporan.match(/TOTAL WAKTU:\s*(?:(\d+)\s*jam\s*)?(\d+)\s*menit/i);
        const detikSaja = laporan.match(/TOTAL WAKTU:\s*(\d+)\s*detik/i);
        const menit = jamMenit ? Number(jamMenit[1] || 0) * 60 + Number(jamMenit[2] || 0) : detikSaja ? 0 : undefined;
        const completedAt = new Date().toISOString();
        const counted = potongKuota(sesi.mapel, sesi.sesi_id);
        const hasil = {
          ...(sesi.hasil || {}),
          laporan_wa: laporan,
          skor_percobaan_pertama: skor,
          waktu_pengerjaan_menit: menit,
          fin: true,
        };

        if (counted) {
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
        try {
          const pending = JSON.parse(localStorage.getItem('bbm_pending_sessions_v1') || '[]');
          if (Array.isArray(pending)) localStorage.setItem('bbm_pending_sessions_v1', JSON.stringify(pending.filter((item: any) => item?.session?.sesi_id !== sesi.sesi_id)));
        } catch {}
        localStorage.setItem('bbm_active_session_v1', JSON.stringify(confirmed));
        localStorage.removeItem('bbm_session_ready_confirmation_v1');
        showToast(counted ? '✅ Sesi selesai. Rekap tersimpan dan kuota dihitung satu kali.' : '✅ Sesi sudah tercatat selesai. Tidak ada pemotongan kuota ganda.');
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
      const idPattern = dualBindoBank
        ? /^(?:bindo-n(?:5|10|15|20|25|30|35|40)-m2|bindo-n(?:5|10|15|20|25|30|35|40|45|50|55|60)-m1)-\d{8}-\d{9}$/
        : dualBingBank
          ? /^(?:bing-n(?:5|10|15|20|25|30|35|40)-m2|bing-n(?:5|10|15|20|25|30|35|40|45|50|55|60)-m1)-\d{8}-\d{13}$/
          : new RegExp('^' + escapedSubject + '-n(?:5|10|15|20|25|30|35|40)-m2-\\d{8}-\\d{4}$');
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
          ? [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60]
          : [5, 10, 15, 20, 25, 30, 35, 40];
        if (!validReadyCounts.includes(readyCount)) return;
        let configuredCount = readyCount;
        const selectionKey = subject === 'pjok' ? 'bbm_pjok_selection_v1'
          : subject === 'bing' ? 'bbm_bing_selection_v1'
          : subject === 'bindo' && dualBindoBank ? 'bbm_bindo_selection_v1' : '';
        if (selectionKey) {
          try {
            const savedSelection = JSON.parse(localStorage.getItem(selectionKey) || 'null');
            const selectedCount = Number(savedSelection?.n);
            if (savedSelection?.mapel === subject && validReadyCounts.includes(selectedCount)) {
              configuredCount = selectedCount;
            }
          } catch {}
        }
        let configuredMode = 2;
        if ((subject === 'bindo' && dualBindoBank) || (subject === 'bing' && dualBingBank)) {
          try {
            const savedSelection = JSON.parse(localStorage.getItem(selectionKey) || 'null');
            if (savedSelection?.mapel === subject && [1, 2].includes(Number(savedSelection.mode))) configuredMode = Number(savedSelection.mode);
          } catch {}
        }
        iframe.contentWindow?.postMessage({
          type: 'bbm-config', mapel: subject, n: configuredCount, mode: configuredMode
        }, '*');
        return;
      }

      if (data.type === 'bbm-start') {
        const sessionMode = Number(data.mode);
        if ((dualModeBank ? ![1, 2].includes(sessionMode) : sessionMode !== 2) || !idPattern.test(String(data.mapid || ''))) return;
        const count = Number(String(data.mapid).match(countPattern)?.[1] || 0);
        if (count !== Number(data.n)) return;
        if (!dualBingBank) ensureDailyLedgerUnified();
        const weekly = getWeeklyProgress();
        const weeklySubject = weekly.mapel?.[subject];
        if (Number(weeklySubject?.sesi || 0) >= 3) {
          showToast('⛔ Kuota minggu ini untuk ' + mapelNama + ' sudah mencapai 3 sesi.');
          return;
        }
        const active = JSON.parse(localStorage.getItem('bbm_active_session_v1') || 'null');
        const pendingPrefix = subject + '-pending-';
        if (active?.status !== 'TERKONFIRMASI' && active?.sesi_id &&
          !String(active.sesi_id).startsWith(pendingPrefix) && active.sesi_id !== data.mapid) {
          showToast('⏳ Ada sesi lain yang belum selesai. Sesi baru tidak menggantikannya.');
          return;
        }
        localStorage.setItem('bbm_active_session_v1', JSON.stringify({
          sesi_id: data.mapid, mapel: mapelNama, mapel_kode: subject,
          jumlah_soal: count, status: 'BERJALAN', mode: sessionMode,
          dibuat_pada: new Date().toISOString()
        }));
        if (dualModeBank && (subject === 'bindo' || subject === 'bing')) {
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
      const validCompletion = dualModeBank && (subject === 'bindo' || subject === 'bing')
        ? (resultMode === 1 ? data.selesai === true : resultMode === 2 && Number(data.ketuntasan) === 100)
        : resultMode === 2 && Number(data.ketuntasan) === 100;
      if (count !== Number(data.n) || !validCompletion || data.week !== getWeekKeyWIB()) return;
      const active = JSON.parse(localStorage.getItem('bbm_active_session_v1') || 'null');
      if (!active || active.mode !== resultMode || active.sesi_id !== data.mapid || active.mapel !== mapelNama) return;
      if (dualModeBank && sessionTimerIdRef.current === String(data.mapid)) {
        setSessionTimerActive(false);
        setSessionTimerPaused(false);
        setSessionTimerVisible(false);
        sessionTimerIdRef.current = '';
      }
      if (dualModeBank && (subject === 'bindo' || subject === 'bing') && resultMode === 1) {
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
        const countedAlready = localStorage.getItem(bingQuotaKey) === '1';
        const counted = !countedAlready && potongKuota(mapelNama, undefined, true);
        if (counted) localStorage.setItem(bingQuotaKey, '1');
        const rewardMinutes = Math.max(0, count) * 6;
        if (counted) {
          addSaving(rewardMinutes);
          addTodayReward('belajar', rewardMinutes);
          catatRekap({ id: String(data.mapid), jenis: 'Belajar', mapel: mapelNama, jumlahSoal: count,
            skor: Number(data.nilai) || 0, waktu: completedAt, menit: Math.round((Number(data.waktuDetik) || 0) / 60) });
          const weekly = getWeeklyProgress();
          const previous = weekly.mapel.bing || { sesi: 0, kuota: 3, lulus: false, lastPair: [] };
          const firstSession = Number(previous.sesi || 0) === 0;
          weekly.mapel.bing = { ...previous, sesi: Number(previous.sesi || 0) + 1, kuota: 3, lulus: true,
            nilai: Number(data.nilai) || 0, bintang: Number(data.bintang) || 0, hint: Number(data.hint) || 0,
            mapid: data.mapid, tanggal: completedAt };
          weekly.bonusMapel = weekly.bonusMapel || {};
          const bingDayNote = getDailyActivityNote();
          const bingHoliday = bingDayNote?.status === 'Hari Libur' || bingDayNote?.status === 'Libur Sekolah';
          if (firstSession && !bingHoliday) weekly.bonusMapel.bing = Number(weekly.bonusMapel.bing || 0) + 30;
          weekly.totalHadiah = Number(weekly.totalHadiah || 0) + rewardMinutes;
          weekly.results = Array.isArray(weekly.results) ? weekly.results : [];
          weekly.results.push({ mapel: 'bing', mapid: data.mapid, n: count, nilai: Number(data.nilai) || 0,
            bintang: Number(data.bintang) || 0, hint: Number(data.hint) || 0, hadiah: rewardMinutes,
            waktuDetik: Number(data.waktuDetik) || 0, log: Array.isArray(data.log) ? data.log : [],
            rondePerbaikan: Number(data.rondePerbaikan) || 0, lulus: true, tanggal: completedAt });
          saveWeeklyProgress(weekly);
        }
        const confirmed = { ...active, status: 'TERKONFIRMASI', waktu_konfirmasi: completedAt,
          konfirmasi_via: 'BBM_RESULT', hasil: data, hadiah_menit: counted ? rewardMinutes : 0 };
        localStorage.setItem('bbm_confirmed_session_' + data.mapid, JSON.stringify(confirmed));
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
      if (counted) {
        const dayNote = getDailyActivityNote();
        const noteDate = String(dayNote?.date || getTodayKeyWIB()).slice(0, 10);
        const dateParts = noteDate.split('-').map(Number);
        const isSunday = dateParts.length === 3 && dateParts.every(Number.isFinite) &&
          new Date(dateParts[0], dateParts[1] - 1, dateParts[2]).getDay() === 0;
        const isWorshipDay = dayNote?.status === 'Ibadah Gereja' || isSunday;
        const isHoliday = !isWorshipDay &&
          (dayNote?.status === 'Hari Libur' || dayNote?.status === 'Libur Sekolah');
        const dailyNow = new Date();
        const dailyKey = getTodayKeyWIB(dailyNow);
        ensureDailyLedgerUnified();
        const storedLedger = readDailyLedger();
        const previousDays = storedLedger?.days && typeof storedLedger.days === 'object' ? storedLedger.days : {};
        const hasTodayEntry = Object.prototype.hasOwnProperty.call(previousDays, dailyKey);
        const dailyUsedBefore = Math.max(0, Number(hasTodayEntry
          ? previousDays[dailyKey]
          : storedLedger?.date === dailyKey ? storedLedger.total : 0) || 0);
        const sameLedgerDay = storedLedger?.date === dailyKey;
        const dailyLedger: any = {
          ...(storedLedger || {}),
          date: dailyKey,
          total: dailyUsedBefore,
          days: { ...previousDays },
          sessions: sameLedgerDay && Array.isArray(storedLedger?.sessions) ? [...storedLedger.sessions] : []
        };
        const priorAwardIndex = dailyLedger.sessions.findIndex((item: any) => item?.mapid === data.mapid);
        const priorAward = priorAwardIndex >= 0 ? dailyLedger.sessions[priorAwardIndex] : null;
        const rewardMinutes = count * 6;
        rewardWasCapped = false;
        if (priorAwardIndex >= 0) {
          const previousReward = Math.max(0, Number(priorAward.reward) || 0);
          dailyLedger.sessions[priorAwardIndex] = { ...dailyLedger.sessions[priorAwardIndex], reward: rewardMinutes };
          dailyLedger.total = dailyUsedBefore + rewardMinutes - previousReward;
        } else {
          dailyLedger.sessions.push({ mapid: data.mapid, reward: rewardMinutes });
          dailyLedger.total = dailyUsedBefore + rewardMinutes;
        }
        // Satu penulisan menjaga days, date, total, dan sessions tetap konsisten.
        writeDailyLedgerDay(dailyLedger.total, undefined, dailyNow, { sessions: dailyLedger.sessions });
        const dailyRemaining = Math.max(0, DAILY_REWARD_LIMIT - Number(dailyLedger.total || 0));
        const sessionReportPayload = { data, mapelNama, count, rewardMinutes, dailyRemaining, dayNote, isHoliday };
        try { localStorage.setItem('last-session-result', JSON.stringify(sessionReportPayload)); } catch {}
        // Hadiah latihan dicatat pada rekap mingguan; tabunganGame hanya berasal dari GAME.
        catatRekap({
          id: data.mapid, jenis: 'Belajar', mapel: mapelNama, jumlahSoal: count,
          skor: Number(data.nilai) || 0, waktu: completedAt,
          menit: Math.round((Number(data.waktuDetik) || 0) / 60)
        });

        const weekly = getWeeklyProgress();
        const previous = weekly.mapel[subject] || { sesi: 0, kuota: 3, lulus: false, lastPair: [] };
        const firstSession = Number(previous.sesi || 0) === 0;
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
        if (firstSession && !isHoliday) weekly.bonusMapel[subject] = Number(weekly.bonusMapel[subject] || 0) + 30;
        weekly.totalHadiah = Number(weekly.totalHadiah || 0) + rewardMinutes;
        weekly.results = Array.isArray(weekly.results) ? weekly.results : [];
        weekly.results.push({
          mapel: subject, mapid: data.mapid, n: count, nilai: Number(data.nilai) || 0,
          bintang: Number(data.bintang) || 0, hint: Number(data.hint) || 0,
          hadiah: rewardMinutes, waktuDetik: Number(data.waktuDetik) || 0,
          log: Array.isArray(data.log) ? data.log : [],
          rondePerbaikan: Number(data.rondePerbaikan ?? data.totalRondePerbaikan ?? data.perbaikan) || (Array.isArray(data.log) ? data.log.filter((item: any) => Number(item?.round || 1) > 1).length : 0),
          lulus: Boolean(data.lulus), nextPair: Array.isArray(data.nextPair) ? data.nextPair : [],
          tanggal: data.tanggal || completedAt
        });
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
    const parts = getTodayKeyWIB().split('-').map(Number);
    const isSunday = parts.length === 3 && new Date(Date.UTC(parts[0], parts[1] - 1, parts[2])).getUTCDay() === 0;
    const completedSubjects = new Set((Array.isArray(weekly.results) ? weekly.results : []).map((row: any) => String(row?.mapel || '')).filter((key: string) => Boolean(WEEKLY_MAPELS[key]))).size;
    if (isSunday || completedSubjects >= 10) {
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
    weekly.weeklyFeedback = { rating: feedbackRating, mood: feedbackMood, comfortRating: feedbackComfortRating, comfortMood: feedbackComfortMood, favoriteSubject: feedbackFavoriteSubject, difficultPart: feedbackDifficultCustom.trim() || feedbackDifficultSubject, comment: feedbackComment.trim(), waktu: new Date().toISOString() };
    saveWeeklyProgress(weekly);
    setShowWeeklyFeedback(false);
    const savedProgress = readWeeklyProgressFromStorage() || weekly;
    siapkanWhatsAppSesi(savedProgress);
    setMiniReportProgress(savedProgress);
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

  const sendBankConfig = () => {
    try {
      const frame = iframeRef.current?.contentWindow as any;
      const subject = String(frame?.SEL || '').toLowerCase();
      const count = Number(frame?.CNT || 0);
      if (!WEEKLY_MAPELS[subject] || ![5, 10, 15, 20, 25, 30, 35, 40].includes(count)) return;
      let mode = 2;
      if (subject === 'bindo' && dualBindoBank) {
        const selection = JSON.parse(localStorage.getItem('bbm_bindo_selection_v1') || 'null');
        if (selection?.mapel === 'bindo' && [1, 2].includes(Number(selection.mode))) mode = Number(selection.mode);
      }
      frame.postMessage({ type: 'bbm-config', mapel: subject, n: count, mode }, '*');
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
      {sessionTimerVisible && dualModeBank && (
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
            <label style={{ display: 'block', fontWeight: 800, margin: '18px 0 6px' }}>f. Komentar bebas (opsional)</label>
            <textarea value={feedbackComment} onChange={(e) => setFeedbackComment(e.target.value)} rows={3} maxLength={500} placeholder="Ceritakan pengalaman Grace memakai app dan belajar semua mapel minggu ini..." style={{ width: '100%', boxSizing: 'border-box', border: '1px solid #d8dce7', borderRadius: 12, padding: 12, font: 'inherit', resize: 'vertical' }} />
            <button type="button" onClick={simpanFeedbackMingguan} style={{ width: '100%', marginTop: 14, border: 0, borderRadius: 14, padding: 14, background: 'linear-gradient(120deg,#6559d7,#9275ed)', color: '#fff', fontWeight: 900, fontSize: 15 }}>Simpan Feedback 💙</button>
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
              setHasOpenedWhatsApp(true);
              window.open(savedUrl, '_blank', 'noopener,noreferrer');
            }} style={{ display: 'block', marginTop: 16, padding: 16, borderRadius: 14, background: '#16A34A', color: '#fff', textAlign: 'center', textDecoration: 'none', fontWeight: 900, fontSize: 16 }}>📨 Kirim Laporan + Rekap ke WA Mami</a>
            <button type="button" disabled={!hasOpenedWhatsApp} onClick={() => { setMiniReportProgress(null); go('s-dash'); }} style={{ width: '100%', marginTop: 9, padding: 13, border: 0, borderRadius: 12, background: hasOpenedWhatsApp ? '#3157b7' : '#9aa6bf', color: '#fff', fontWeight: 900, opacity: hasOpenedWhatsApp ? 1 : .65, cursor: hasOpenedWhatsApp ? 'pointer' : 'not-allowed' }}>Kembali ke Beranda</button>
          </div>
        </div>
      )}
      {resultWaUrl && !miniReportProgress && (
        <a href={resultWaUrl} target="_blank" rel="noopener noreferrer" onClick={(event) => {
          if (!beginWaSending()) event.preventDefault();
          else setHasOpenedWhatsApp(true);
        }} style={{
          position: 'fixed', bottom: '18px', left: '14px', right: '14px', zIndex: 10000,
          display: 'block', padding: '15px 18px', borderRadius: '14px',
          background: '#16A34A', color: '#FFFFFF', textAlign: 'center',
          fontWeight: 800, fontSize: '16px', textDecoration: 'none',
          boxShadow: '0 4px 18px rgba(0,0,0,.28)',
        }}>📤 Kirim Laporan &amp; Minta Buka Kunci ke WA Mami</a>
      )}
      {resultWaUrl && !miniReportProgress && hasOpenedWhatsApp && (
        <button type="button" onClick={() => go('s-dash')} style={{ position: 'fixed', bottom: '18px', left: '14px', right: '14px', zIndex: 10001, padding: '15px 18px', border: 0, borderRadius: 14, background: '#3157b7', color: '#fff', fontWeight: 900, fontSize: 16 }}>Kembali ke Beranda</button>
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
            Tunggu sebentar…
          </div>
          <div style={{ maxWidth: '310px', fontSize: '16px', lineHeight: 1.6, color: '#DCE6FF' }}>
            Laporan sedang dibuka di WhatsApp. Jangan tekan tombol kirim berulang kali.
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
};);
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
          ? [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60]
          : [5, 10, 15, 20, 25, 30, 35, 40];
        if (!validReadyCounts.includes(readyCount)) return;
        let configuredCount = readyCount;
        const selectionKey = subject === 'pjok' ? 'bbm_pjok_selection_v1'
          : subject === 'bing' ? 'bbm_bing_selection_v1'
          : subject === 'bindo' && dualBindoBank ? 'bbm_bindo_selection_v1' : '';
        if (selectionKey) {
          try {
            const savedSelection = JSON.parse(localStorage.getItem(selectionKey) || 'null');
            const selectedCount = Number(savedSelection?.n);
            if (savedSelection?.mapel === subject && validReadyCounts.includes(selectedCount)) {
              configuredCount = selectedCount;
            }
          } catch {}
        }
        let configuredMode = 2;
        if ((subject === 'bindo' && dualBindoBank) || (subject === 'bing' && dualBingBank)) {
          try {
            const savedSelection = JSON.parse(localStorage.getItem(selectionKey) || 'null');
            if (savedSelection?.mapel === subject && [1, 2].includes(Number(savedSelection.mode))) configuredMode = Number(savedSelection.mode);
          } catch {}
        }
        iframe.contentWindow?.postMessage({
          type: 'bbm-config', mapel: subject, n: configuredCount, mode: configuredMode
        }, '*');
        return;
      }

      if (data.type === 'bbm-start') {
        const sessionMode = Number(data.mode);
        if ((dualModeBank ? ![1, 2].includes(sessionMode) : sessionMode !== 2) || !idPattern.test(String(data.mapid || ''))) return;
        const count = Number(String(data.mapid).match(countPattern)?.[1] || 0);
        if (count !== Number(data.n)) return;
        if (!dualBingBank) ensureDailyLedgerUnified();
        const weekly = getWeeklyProgress();
        const weeklySubject = weekly.mapel?.[subject];
        if (Number(weeklySubject?.sesi || 0) >= 3) {
          showToast('⛔ Kuota minggu ini untuk ' + mapelNama + ' sudah mencapai 3 sesi.');
          return;
        }
        const active = JSON.parse(localStorage.getItem('bbm_active_session_v1') || 'null');
        const pendingPrefix = subject + '-pending-';
        if (active?.status !== 'TERKONFIRMASI' && active?.sesi_id &&
          !String(active.sesi_id).startsWith(pendingPrefix) && active.sesi_id !== data.mapid) {
          showToast('⏳ Ada sesi lain yang belum selesai. Sesi baru tidak menggantikannya.');
          return;
        }
        localStorage.setItem('bbm_active_session_v1', JSON.stringify({
          sesi_id: data.mapid, mapel: mapelNama, mapel_kode: subject,
          jumlah_soal: count, status: 'BERJALAN', mode: sessionMode,
          dibuat_pada: new Date().toISOString()
        }));
        if (dualModeBank && (subject === 'bindo' || subject === 'bing')) {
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
      const validCompletion = dualModeBank && (subject === 'bindo' || subject === 'bing')
        ? (resultMode === 1 ? data.selesai === true : resultMode === 2 && Number(data.ketuntasan) === 100)
        : resultMode === 2 && Number(data.ketuntasan) === 100;
      if (count !== Number(data.n) || !validCompletion || data.week !== getWeekKeyWIB()) return;
      const active = JSON.parse(localStorage.getItem('bbm_active_session_v1') || 'null');
      if (!active || active.mode !== resultMode || active.sesi_id !== data.mapid || active.mapel !== mapelNama) return;
      if (dualModeBank && sessionTimerIdRef.current === String(data.mapid)) {
        setSessionTimerActive(false);
        setSessionTimerPaused(false);
        setSessionTimerVisible(false);
        sessionTimerIdRef.current = '';
      }
      if (dualModeBank && (subject === 'bindo' || subject === 'bing') && resultMode === 1) {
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
      if (counted) {
        const dayNote = getDailyActivityNote();
        const noteDate = String(dayNote?.date || getTodayKeyWIB()).slice(0, 10);
        const dateParts = noteDate.split('-').map(Number);
        const isSunday = dateParts.length === 3 && dateParts.every(Number.isFinite) &&
          new Date(dateParts[0], dateParts[1] - 1, dateParts[2]).getDay() === 0;
        const isWorshipDay = dayNote?.status === 'Ibadah Gereja' || isSunday;
        const isHoliday = !isWorshipDay &&
          (dayNote?.status === 'Hari Libur' || dayNote?.status === 'Libur Sekolah');
        const dailyNow = new Date();
        const dailyKey = getTodayKeyWIB(dailyNow);
        ensureDailyLedgerUnified();
        const storedLedger = readDailyLedger();
        const previousDays = storedLedger?.days && typeof storedLedger.days === 'object' ? storedLedger.days : {};
        const hasTodayEntry = Object.prototype.hasOwnProperty.call(previousDays, dailyKey);
        const dailyUsedBefore = Math.max(0, Number(hasTodayEntry
          ? previousDays[dailyKey]
          : storedLedger?.date === dailyKey ? storedLedger.total : 0) || 0);
        const sameLedgerDay = storedLedger?.date === dailyKey;
        const dailyLedger: any = {
          ...(storedLedger || {}),
          date: dailyKey,
          total: dailyUsedBefore,
          days: { ...previousDays },
          sessions: sameLedgerDay && Array.isArray(storedLedger?.sessions) ? [...storedLedger.sessions] : []
        };
        const priorAwardIndex = dailyLedger.sessions.findIndex((item: any) => item?.mapid === data.mapid);
        const priorAward = priorAwardIndex >= 0 ? dailyLedger.sessions[priorAwardIndex] : null;
        const rewardMinutes = count * 6;
        rewardWasCapped = false;
        if (priorAwardIndex >= 0) {
          const previousReward = Math.max(0, Number(priorAward.reward) || 0);
          dailyLedger.sessions[priorAwardIndex] = { ...dailyLedger.sessions[priorAwardIndex], reward: rewardMinutes };
          dailyLedger.total = dailyUsedBefore + rewardMinutes - previousReward;
        } else {
          dailyLedger.sessions.push({ mapid: data.mapid, reward: rewardMinutes });
          dailyLedger.total = dailyUsedBefore + rewardMinutes;
        }
        // Satu penulisan menjaga days, date, total, dan sessions tetap konsisten.
        writeDailyLedgerDay(dailyLedger.total, undefined, dailyNow, { sessions: dailyLedger.sessions });
        const dailyRemaining = Math.max(0, DAILY_REWARD_LIMIT - Number(dailyLedger.total || 0));
        const sessionReportPayload = { data, mapelNama, count, rewardMinutes, dailyRemaining, dayNote, isHoliday };
        try { localStorage.setItem('last-session-result', JSON.stringify(sessionReportPayload)); } catch {}
        // Hadiah latihan dicatat pada rekap mingguan; tabunganGame hanya berasal dari GAME.
        catatRekap({
          id: data.mapid, jenis: 'Belajar', mapel: mapelNama, jumlahSoal: count,
          skor: Number(data.nilai) || 0, waktu: completedAt,
          menit: Math.round((Number(data.waktuDetik) || 0) / 60)
        });

        const weekly = getWeeklyProgress();
        const previous = weekly.mapel[subject] || { sesi: 0, kuota: 3, lulus: false, lastPair: [] };
        const firstSession = Number(previous.sesi || 0) === 0;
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
        if (firstSession && !isHoliday) weekly.bonusMapel[subject] = Number(weekly.bonusMapel[subject] || 0) + 30;
        weekly.totalHadiah = Number(weekly.totalHadiah || 0) + rewardMinutes;
        weekly.results = Array.isArray(weekly.results) ? weekly.results : [];
        weekly.results.push({
          mapel: subject, mapid: data.mapid, n: count, nilai: Number(data.nilai) || 0,
          bintang: Number(data.bintang) || 0, hint: Number(data.hint) || 0,
          hadiah: rewardMinutes, waktuDetik: Number(data.waktuDetik) || 0,
          log: Array.isArray(data.log) ? data.log : [],
          rondePerbaikan: Number(data.rondePerbaikan ?? data.totalRondePerbaikan ?? data.perbaikan) || (Array.isArray(data.log) ? data.log.filter((item: any) => Number(item?.round || 1) > 1).length : 0),
          lulus: Boolean(data.lulus), nextPair: Array.isArray(data.nextPair) ? data.nextPair : [],
          tanggal: data.tanggal || completedAt
        });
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
    const parts = getTodayKeyWIB().split('-').map(Number);
    const isSunday = parts.length === 3 && new Date(Date.UTC(parts[0], parts[1] - 1, parts[2])).getUTCDay() === 0;
    const completedSubjects = new Set((Array.isArray(weekly.results) ? weekly.results : []).map((row: any) => String(row?.mapel || '')).filter((key: string) => Boolean(WEEKLY_MAPELS[key]))).size;
    if (isSunday || completedSubjects >= 10) {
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
    weekly.weeklyFeedback = { rating: feedbackRating, mood: feedbackMood, comfortRating: feedbackComfortRating, comfortMood: feedbackComfortMood, favoriteSubject: feedbackFavoriteSubject, difficultPart: feedbackDifficultCustom.trim() || feedbackDifficultSubject, comment: feedbackComment.trim(), waktu: new Date().toISOString() };
    saveWeeklyProgress(weekly);
    setShowWeeklyFeedback(false);
    const savedProgress = readWeeklyProgressFromStorage() || weekly;
    siapkanWhatsAppSesi(savedProgress);
    setMiniReportProgress(savedProgress);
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

  const sendBankConfig = () => {
    try {
      const frame = iframeRef.current?.contentWindow as any;
      const subject = String(frame?.SEL || '').toLowerCase();
      const count = Number(frame?.CNT || 0);
      if (!WEEKLY_MAPELS[subject] || ![5, 10, 15, 20, 25, 30, 35, 40].includes(count)) return;
      let mode = 2;
      if (subject === 'bindo' && dualBindoBank) {
        const selection = JSON.parse(localStorage.getItem('bbm_bindo_selection_v1') || 'null');
        if (selection?.mapel === 'bindo' && [1, 2].includes(Number(selection.mode))) mode = Number(selection.mode);
      }
      frame.postMessage({ type: 'bbm-config', mapel: subject, n: count, mode }, '*');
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
      {sessionTimerVisible && dualModeBank && (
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
            <label style={{ display: 'block', fontWeight: 800, margin: '18px 0 6px' }}>f. Komentar bebas (opsional)</label>
            <textarea value={feedbackComment} onChange={(e) => setFeedbackComment(e.target.value)} rows={3} maxLength={500} placeholder="Ceritakan pengalaman Grace memakai app dan belajar semua mapel minggu ini..." style={{ width: '100%', boxSizing: 'border-box', border: '1px solid #d8dce7', borderRadius: 12, padding: 12, font: 'inherit', resize: 'vertical' }} />
            <button type="button" onClick={simpanFeedbackMingguan} style={{ width: '100%', marginTop: 14, border: 0, borderRadius: 14, padding: 14, background: 'linear-gradient(120deg,#6559d7,#9275ed)', color: '#fff', fontWeight: 900, fontSize: 15 }}>Simpan Feedback 💙</button>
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
              setHasOpenedWhatsApp(true);
              window.open(savedUrl, '_blank', 'noopener,noreferrer');
            }} style={{ display: 'block', marginTop: 16, padding: 16, borderRadius: 14, background: '#16A34A', color: '#fff', textAlign: 'center', textDecoration: 'none', fontWeight: 900, fontSize: 16 }}>📨 Kirim Laporan + Rekap ke WA Mami</a>
            <button type="button" disabled={!hasOpenedWhatsApp} onClick={() => { setMiniReportProgress(null); go('s-dash'); }} style={{ width: '100%', marginTop: 9, padding: 13, border: 0, borderRadius: 12, background: hasOpenedWhatsApp ? '#3157b7' : '#9aa6bf', color: '#fff', fontWeight: 900, opacity: hasOpenedWhatsApp ? 1 : .65, cursor: hasOpenedWhatsApp ? 'pointer' : 'not-allowed' }}>Kembali ke Beranda</button>
          </div>
        </div>
      )}
      {resultWaUrl && !miniReportProgress && (
        <a href={resultWaUrl} target="_blank" rel="noopener noreferrer" onClick={(event) => {
          if (!beginWaSending()) event.preventDefault();
          else setHasOpenedWhatsApp(true);
        }} style={{
          position: 'fixed', bottom: '18px', left: '14px', right: '14px', zIndex: 10000,
          display: 'block', padding: '15px 18px', borderRadius: '14px',
          background: '#16A34A', color: '#FFFFFF', textAlign: 'center',
          fontWeight: 800, fontSize: '16px', textDecoration: 'none',
          boxShadow: '0 4px 18px rgba(0,0,0,.28)',
        }}>📤 Kirim Laporan &amp; Minta Buka Kunci ke WA Mami</a>
      )}
      {resultWaUrl && !miniReportProgress && hasOpenedWhatsApp && (
        <button type="button" onClick={() => go('s-dash')} style={{ position: 'fixed', bottom: '18px', left: '14px', right: '14px', zIndex: 10001, padding: '15px 18px', border: 0, borderRadius: 14, background: '#3157b7', color: '#fff', fontWeight: 900, fontSize: 16 }}>Kembali ke Beranda</button>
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
            Tunggu sebentar…
          </div>
          <div style={{ maxWidth: '310px', fontSize: '16px', lineHeight: 1.6, color: '#DCE6FF' }}>
            Laporan sedang dibuka di WhatsApp. Jangan tekan tombol kirim berulang kali.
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
};);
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
          ? [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60]
          : [5, 10, 15, 20, 25, 30, 35, 40];
        if (!validReadyCounts.includes(readyCount)) return;
        let configuredCount = readyCount;
        const selectionKey = subject === 'pjok' ? 'bbm_pjok_selection_v1'
          : subject === 'bing' ? 'bbm_bing_selection_v1'
          : subject === 'bindo' && dualBindoBank ? 'bbm_bindo_selection_v1' : '';
        if (selectionKey) {
          try {
            const savedSelection = JSON.parse(localStorage.getItem(selectionKey) || 'null');
            const selectedCount = Number(savedSelection?.n);
            if (savedSelection?.mapel === subject && validReadyCounts.includes(selectedCount)) {
              configuredCount = selectedCount;
            }
          } catch {}
        }
        let configuredMode = 2;
        if ((subject === 'bindo' && dualBindoBank) || (subject === 'bing' && dualBingBank)) {
          try {
            const savedSelection = JSON.parse(localStorage.getItem(selectionKey) || 'null');
            if (savedSelection?.mapel === subject && [1, 2].includes(Number(savedSelection.mode))) configuredMode = Number(savedSelection.mode);
          } catch {}
        }
        iframe.contentWindow?.postMessage({
          type: 'bbm-config', mapel: subject, n: configuredCount, mode: configuredMode
        }, '*');
        return;
      }

      if (data.type === 'bbm-start') {
        const sessionMode = Number(data.mode);
        if ((dualModeBank ? ![1, 2].includes(sessionMode) : sessionMode !== 2) || !idPattern.test(String(data.mapid || ''))) return;
        const count = Number(String(data.mapid).match(countPattern)?.[1] || 0);
        if (count !== Number(data.n)) return;
        if (!dualBingBank) ensureDailyLedgerUnified();
        const weekly = getWeeklyProgress();
        const weeklySubject = weekly.mapel?.[subject];
        if (Number(weeklySubject?.sesi || 0) >= 3) {
          showToast('⛔ Kuota minggu ini untuk ' + mapelNama + ' sudah mencapai 3 sesi.');
          return;
        }
        const active = JSON.parse(localStorage.getItem('bbm_active_session_v1') || 'null');
        const pendingPrefix = subject + '-pending-';
        if (active?.status !== 'TERKONFIRMASI' && active?.sesi_id &&
          !String(active.sesi_id).startsWith(pendingPrefix) && active.sesi_id !== data.mapid) {
          showToast('⏳ Ada sesi lain yang belum selesai. Sesi baru tidak menggantikannya.');
          return;
        }
        localStorage.setItem('bbm_active_session_v1', JSON.stringify({
          sesi_id: data.mapid, mapel: mapelNama, mapel_kode: subject,
          jumlah_soal: count, status: 'BERJALAN', mode: sessionMode,
          dibuat_pada: new Date().toISOString()
        }));
        if (dualModeBank && (subject === 'bindo' || subject === 'bing')) {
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
      const validCompletion = dualModeBank && (subject === 'bindo' || subject === 'bing')
        ? (resultMode === 1 ? data.selesai === true : resultMode === 2 && Number(data.ketuntasan) === 100)
        : resultMode === 2 && Number(data.ketuntasan) === 100;
      if (count !== Number(data.n) || !validCompletion || data.week !== getWeekKeyWIB()) return;
      const active = JSON.parse(localStorage.getItem('bbm_active_session_v1') || 'null');
      if (!active || active.mode !== resultMode || active.sesi_id !== data.mapid || active.mapel !== mapelNama) return;
      if (dualModeBank && sessionTimerIdRef.current === String(data.mapid)) {
        setSessionTimerActive(false);
        setSessionTimerPaused(false);
        setSessionTimerVisible(false);
        sessionTimerIdRef.current = '';
      }
      if (dualModeBank && (subject === 'bindo' || subject === 'bing') && resultMode === 1) {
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
        const countedAlready = localStorage.getItem(bingQuotaKey) === '1';
        const counted = !countedAlready && potongKuota(mapelNama, undefined, true);
        if (counted) localStorage.setItem(bingQuotaKey, '1');
        const rewardMinutes = Math.max(0, count) * 6;
        if (counted) {
          addSaving(rewardMinutes);
          addTodayReward('belajar', rewardMinutes);
          catatRekap({ id: String(data.mapid), jenis: 'Belajar', mapel: mapelNama, jumlahSoal: count,
            skor: Number(data.nilai) || 0, waktu: completedAt, menit: Math.round((Number(data.waktuDetik) || 0) / 60) });
          const weekly = getWeeklyProgress();
          const previous = weekly.mapel.bing || { sesi: 0, kuota: 3, lulus: false, lastPair: [] };
          const firstSession = Number(previous.sesi || 0) === 0;
          weekly.mapel.bing = { ...previous, sesi: Number(previous.sesi || 0) + 1, kuota: 3, lulus: true,
            nilai: Number(data.nilai) || 0, bintang: Number(data.bintang) || 0, hint: Number(data.hint) || 0,
            mapid: data.mapid, tanggal: completedAt };
          weekly.bonusMapel = weekly.bonusMapel || {};
          const bingDayNote = getDailyActivityNote();
          const bingHoliday = bingDayNote?.status === 'Hari Libur' || bingDayNote?.status === 'Libur Sekolah';
          if (firstSession && !bingHoliday) weekly.bonusMapel.bing = Number(weekly.bonusMapel.bing || 0) + 30;
          weekly.totalHadiah = Number(weekly.totalHadiah || 0) + rewardMinutes;
          weekly.results = Array.isArray(weekly.results) ? weekly.results : [];
          weekly.results.push({ mapel: 'bing', mapid: data.mapid, n: count, nilai: Number(data.nilai) || 0,
            bintang: Number(data.bintang) || 0, hint: Number(data.hint) || 0, hadiah: rewardMinutes,
            waktuDetik: Number(data.waktuDetik) || 0, log: Array.isArray(data.log) ? data.log : [],
            rondePerbaikan: Number(data.rondePerbaikan) || 0, lulus: true, tanggal: completedAt });
          saveWeeklyProgress(weekly);
        }
        const confirmed = { ...active, status: 'TERKONFIRMASI', waktu_konfirmasi: completedAt,
          konfirmasi_via: 'BBM_RESULT', hasil: data, hadiah_menit: counted ? rewardMinutes : 0 };
        localStorage.setItem('bbm_confirmed_session_' + data.mapid, JSON.stringify(confirmed));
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
      if (counted) {
        const dayNote = getDailyActivityNote();
        const noteDate = String(dayNote?.date || getTodayKeyWIB()).slice(0, 10);
        const dateParts = noteDate.split('-').map(Number);
        const isSunday = dateParts.length === 3 && dateParts.every(Number.isFinite) &&
          new Date(dateParts[0], dateParts[1] - 1, dateParts[2]).getDay() === 0;
        const isWorshipDay = dayNote?.status === 'Ibadah Gereja' || isSunday;
        const isHoliday = !isWorshipDay &&
          (dayNote?.status === 'Hari Libur' || dayNote?.status === 'Libur Sekolah');
        const dailyNow = new Date();
        const dailyKey = getTodayKeyWIB(dailyNow);
        ensureDailyLedgerUnified();
        const storedLedger = readDailyLedger();
        const previousDays = storedLedger?.days && typeof storedLedger.days === 'object' ? storedLedger.days : {};
        const hasTodayEntry = Object.prototype.hasOwnProperty.call(previousDays, dailyKey);
        const dailyUsedBefore = Math.max(0, Number(hasTodayEntry
          ? previousDays[dailyKey]
          : storedLedger?.date === dailyKey ? storedLedger.total : 0) || 0);
        const sameLedgerDay = storedLedger?.date === dailyKey;
        const dailyLedger: any = {
          ...(storedLedger || {}),
          date: dailyKey,
          total: dailyUsedBefore,
          days: { ...previousDays },
          sessions: sameLedgerDay && Array.isArray(storedLedger?.sessions) ? [...storedLedger.sessions] : []
        };
        const priorAwardIndex = dailyLedger.sessions.findIndex((item: any) => item?.mapid === data.mapid);
        const priorAward = priorAwardIndex >= 0 ? dailyLedger.sessions[priorAwardIndex] : null;
        const rewardMinutes = count * 6;
        rewardWasCapped = false;
        if (priorAwardIndex >= 0) {
          const previousReward = Math.max(0, Number(priorAward.reward) || 0);
          dailyLedger.sessions[priorAwardIndex] = { ...dailyLedger.sessions[priorAwardIndex], reward: rewardMinutes };
          dailyLedger.total = dailyUsedBefore + rewardMinutes - previousReward;
        } else {
          dailyLedger.sessions.push({ mapid: data.mapid, reward: rewardMinutes });
          dailyLedger.total = dailyUsedBefore + rewardMinutes;
        }
        // Satu penulisan menjaga days, date, total, dan sessions tetap konsisten.
        writeDailyLedgerDay(dailyLedger.total, undefined, dailyNow, { sessions: dailyLedger.sessions });
        const dailyRemaining = Math.max(0, DAILY_REWARD_LIMIT - Number(dailyLedger.total || 0));
        const sessionReportPayload = { data, mapelNama, count, rewardMinutes, dailyRemaining, dayNote, isHoliday };
        try { localStorage.setItem('last-session-result', JSON.stringify(sessionReportPayload)); } catch {}
        // Hadiah latihan dicatat pada rekap mingguan; tabunganGame hanya berasal dari GAME.
        catatRekap({
          id: data.mapid, jenis: 'Belajar', mapel: mapelNama, jumlahSoal: count,
          skor: Number(data.nilai) || 0, waktu: completedAt,
          menit: Math.round((Number(data.waktuDetik) || 0) / 60)
        });

        const weekly = getWeeklyProgress();
        const previous = weekly.mapel[subject] || { sesi: 0, kuota: 3, lulus: false, lastPair: [] };
        const firstSession = Number(previous.sesi || 0) === 0;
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
        if (firstSession && !isHoliday) weekly.bonusMapel[subject] = Number(weekly.bonusMapel[subject] || 0) + 30;
        weekly.totalHadiah = Number(weekly.totalHadiah || 0) + rewardMinutes;
        weekly.results = Array.isArray(weekly.results) ? weekly.results : [];
        weekly.results.push({
          mapel: subject, mapid: data.mapid, n: count, nilai: Number(data.nilai) || 0,
          bintang: Number(data.bintang) || 0, hint: Number(data.hint) || 0,
          hadiah: rewardMinutes, waktuDetik: Number(data.waktuDetik) || 0,
          log: Array.isArray(data.log) ? data.log : [],
          rondePerbaikan: Number(data.rondePerbaikan ?? data.totalRondePerbaikan ?? data.perbaikan) || (Array.isArray(data.log) ? data.log.filter((item: any) => Number(item?.round || 1) > 1).length : 0),
          lulus: Boolean(data.lulus), nextPair: Array.isArray(data.nextPair) ? data.nextPair : [],
          tanggal: data.tanggal || completedAt
        });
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
    const parts = getTodayKeyWIB().split('-').map(Number);
    const isSunday = parts.length === 3 && new Date(Date.UTC(parts[0], parts[1] - 1, parts[2])).getUTCDay() === 0;
    const completedSubjects = new Set((Array.isArray(weekly.results) ? weekly.results : []).map((row: any) => String(row?.mapel || '')).filter((key: string) => Boolean(WEEKLY_MAPELS[key]))).size;
    if (isSunday || completedSubjects >= 10) {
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
    weekly.weeklyFeedback = { rating: feedbackRating, mood: feedbackMood, comfortRating: feedbackComfortRating, comfortMood: feedbackComfortMood, favoriteSubject: feedbackFavoriteSubject, difficultPart: feedbackDifficultCustom.trim() || feedbackDifficultSubject, comment: feedbackComment.trim(), waktu: new Date().toISOString() };
    saveWeeklyProgress(weekly);
    setShowWeeklyFeedback(false);
    const savedProgress = readWeeklyProgressFromStorage() || weekly;
    siapkanWhatsAppSesi(savedProgress);
    setMiniReportProgress(savedProgress);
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

  const sendBankConfig = () => {
    try {
      const frame = iframeRef.current?.contentWindow as any;
      const subject = String(frame?.SEL || '').toLowerCase();
      const count = Number(frame?.CNT || 0);
      if (!WEEKLY_MAPELS[subject] || ![5, 10, 15, 20, 25, 30, 35, 40].includes(count)) return;
      let mode = 2;
      if (subject === 'bindo' && dualBindoBank) {
        const selection = JSON.parse(localStorage.getItem('bbm_bindo_selection_v1') || 'null');
        if (selection?.mapel === 'bindo' && [1, 2].includes(Number(selection.mode))) mode = Number(selection.mode);
      }
      frame.postMessage({ type: 'bbm-config', mapel: subject, n: count, mode }, '*');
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
      {sessionTimerVisible && dualModeBank && (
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
            <label style={{ display: 'block', fontWeight: 800, margin: '18px 0 6px' }}>f. Komentar bebas (opsional)</label>
            <textarea value={feedbackComment} onChange={(e) => setFeedbackComment(e.target.value)} rows={3} maxLength={500} placeholder="Ceritakan pengalaman Grace memakai app dan belajar semua mapel minggu ini..." style={{ width: '100%', boxSizing: 'border-box', border: '1px solid #d8dce7', borderRadius: 12, padding: 12, font: 'inherit', resize: 'vertical' }} />
            <button type="button" onClick={simpanFeedbackMingguan} style={{ width: '100%', marginTop: 14, border: 0, borderRadius: 14, padding: 14, background: 'linear-gradient(120deg,#6559d7,#9275ed)', color: '#fff', fontWeight: 900, fontSize: 15 }}>Simpan Feedback 💙</button>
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
              setHasOpenedWhatsApp(true);
              window.open(savedUrl, '_blank', 'noopener,noreferrer');
            }} style={{ display: 'block', marginTop: 16, padding: 16, borderRadius: 14, background: '#16A34A', color: '#fff', textAlign: 'center', textDecoration: 'none', fontWeight: 900, fontSize: 16 }}>📨 Kirim Laporan + Rekap ke WA Mami</a>
            <button type="button" disabled={!hasOpenedWhatsApp} onClick={() => { setMiniReportProgress(null); go('s-dash'); }} style={{ width: '100%', marginTop: 9, padding: 13, border: 0, borderRadius: 12, background: hasOpenedWhatsApp ? '#3157b7' : '#9aa6bf', color: '#fff', fontWeight: 900, opacity: hasOpenedWhatsApp ? 1 : .65, cursor: hasOpenedWhatsApp ? 'pointer' : 'not-allowed' }}>Kembali ke Beranda</button>
          </div>
        </div>
      )}
      {resultWaUrl && !miniReportProgress && (
        <a href={resultWaUrl} target="_blank" rel="noopener noreferrer" onClick={(event) => {
          if (!beginWaSending()) event.preventDefault();
          else setHasOpenedWhatsApp(true);
        }} style={{
          position: 'fixed', bottom: '18px', left: '14px', right: '14px', zIndex: 10000,
          display: 'block', padding: '15px 18px', borderRadius: '14px',
          background: '#16A34A', color: '#FFFFFF', textAlign: 'center',
          fontWeight: 800, fontSize: '16px', textDecoration: 'none',
          boxShadow: '0 4px 18px rgba(0,0,0,.28)',
        }}>📤 Kirim Laporan &amp; Minta Buka Kunci ke WA Mami</a>
      )}
      {resultWaUrl && !miniReportProgress && hasOpenedWhatsApp && (
        <button type="button" onClick={() => go('s-dash')} style={{ position: 'fixed', bottom: '18px', left: '14px', right: '14px', zIndex: 10001, padding: '15px 18px', border: 0, borderRadius: 14, background: '#3157b7', color: '#fff', fontWeight: 900, fontSize: 16 }}>Kembali ke Beranda</button>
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
            Tunggu sebentar…
          </div>
          <div style={{ maxWidth: '310px', fontSize: '16px', lineHeight: 1.6, color: '#DCE6FF' }}>
            Laporan sedang dibuka di WhatsApp. Jangan tekan tombol kirim berulang kali.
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
};);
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
          ? [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60]
          : [5, 10, 15, 20, 25, 30, 35, 40];
        if (!validReadyCounts.includes(readyCount)) return;
        let configuredCount = readyCount;
        const selectionKey = subject === 'pjok' ? 'bbm_pjok_selection_v1'
          : subject === 'bing' ? 'bbm_bing_selection_v1'
          : subject === 'bindo' && dualBindoBank ? 'bbm_bindo_selection_v1' : '';
        if (selectionKey) {
          try {
            const savedSelection = JSON.parse(localStorage.getItem(selectionKey) || 'null');
            const selectedCount = Number(savedSelection?.n);
            if (savedSelection?.mapel === subject && validReadyCounts.includes(selectedCount)) {
              configuredCount = selectedCount;
            }
          } catch {}
        }
        let configuredMode = 2;
        if ((subject === 'bindo' && dualBindoBank) || (subject === 'bing' && dualBingBank)) {
          try {
            const savedSelection = JSON.parse(localStorage.getItem(selectionKey) || 'null');
            if (savedSelection?.mapel === subject && [1, 2].includes(Number(savedSelection.mode))) configuredMode = Number(savedSelection.mode);
          } catch {}
        }
        iframe.contentWindow?.postMessage({
          type: 'bbm-config', mapel: subject, n: configuredCount, mode: configuredMode
        }, '*');
        return;
      }

      if (data.type === 'bbm-start') {
        const sessionMode = Number(data.mode);
        if ((dualModeBank ? ![1, 2].includes(sessionMode) : sessionMode !== 2) || !idPattern.test(String(data.mapid || ''))) return;
        const count = Number(String(data.mapid).match(countPattern)?.[1] || 0);
        if (count !== Number(data.n)) return;
        if (!dualBingBank) ensureDailyLedgerUnified();
        const weekly = getWeeklyProgress();
        const weeklySubject = weekly.mapel?.[subject];
        if (Number(weeklySubject?.sesi || 0) >= 3) {
          showToast('⛔ Kuota minggu ini untuk ' + mapelNama + ' sudah mencapai 3 sesi.');
          return;
        }
        const active = JSON.parse(localStorage.getItem('bbm_active_session_v1') || 'null');
        const pendingPrefix = subject + '-pending-';
        if (active?.status !== 'TERKONFIRMASI' && active?.sesi_id &&
          !String(active.sesi_id).startsWith(pendingPrefix) && active.sesi_id !== data.mapid) {
          showToast('⏳ Ada sesi lain yang belum selesai. Sesi baru tidak menggantikannya.');
          return;
        }
        localStorage.setItem('bbm_active_session_v1', JSON.stringify({
          sesi_id: data.mapid, mapel: mapelNama, mapel_kode: subject,
          jumlah_soal: count, status: 'BERJALAN', mode: sessionMode,
          dibuat_pada: new Date().toISOString()
        }));
        if (dualModeBank && (subject === 'bindo' || subject === 'bing')) {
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
      const validCompletion = dualModeBank && (subject === 'bindo' || subject === 'bing')
        ? (resultMode === 1 ? data.selesai === true : resultMode === 2 && Number(data.ketuntasan) === 100)
        : resultMode === 2 && Number(data.ketuntasan) === 100;
      if (count !== Number(data.n) || !validCompletion || data.week !== getWeekKeyWIB()) return;
      const active = JSON.parse(localStorage.getItem('bbm_active_session_v1') || 'null');
      if (!active || active.mode !== resultMode || active.sesi_id !== data.mapid || active.mapel !== mapelNama) return;
      if (dualModeBank && sessionTimerIdRef.current === String(data.mapid)) {
        setSessionTimerActive(false);
        setSessionTimerPaused(false);
        setSessionTimerVisible(false);
        sessionTimerIdRef.current = '';
      }
      if (dualModeBank && (subject === 'bindo' || subject === 'bing') && resultMode === 1) {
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
      if (counted) {
        const dayNote = getDailyActivityNote();
        const noteDate = String(dayNote?.date || getTodayKeyWIB()).slice(0, 10);
        const dateParts = noteDate.split('-').map(Number);
        const isSunday = dateParts.length === 3 && dateParts.every(Number.isFinite) &&
          new Date(dateParts[0], dateParts[1] - 1, dateParts[2]).getDay() === 0;
        const isWorshipDay = dayNote?.status === 'Ibadah Gereja' || isSunday;
        const isHoliday = !isWorshipDay &&
          (dayNote?.status === 'Hari Libur' || dayNote?.status === 'Libur Sekolah');
        const dailyNow = new Date();
        const dailyKey = getTodayKeyWIB(dailyNow);
        ensureDailyLedgerUnified();
        const storedLedger = readDailyLedger();
        const previousDays = storedLedger?.days && typeof storedLedger.days === 'object' ? storedLedger.days : {};
        const hasTodayEntry = Object.prototype.hasOwnProperty.call(previousDays, dailyKey);
        const dailyUsedBefore = Math.max(0, Number(hasTodayEntry
          ? previousDays[dailyKey]
          : storedLedger?.date === dailyKey ? storedLedger.total : 0) || 0);
        const sameLedgerDay = storedLedger?.date === dailyKey;
        const dailyLedger: any = {
          ...(storedLedger || {}),
          date: dailyKey,
          total: dailyUsedBefore,
          days: { ...previousDays },
          sessions: sameLedgerDay && Array.isArray(storedLedger?.sessions) ? [...storedLedger.sessions] : []
        };
        const priorAwardIndex = dailyLedger.sessions.findIndex((item: any) => item?.mapid === data.mapid);
        const priorAward = priorAwardIndex >= 0 ? dailyLedger.sessions[priorAwardIndex] : null;
        const rewardMinutes = count * 6;
        rewardWasCapped = false;
        if (priorAwardIndex >= 0) {
          const previousReward = Math.max(0, Number(priorAward.reward) || 0);
          dailyLedger.sessions[priorAwardIndex] = { ...dailyLedger.sessions[priorAwardIndex], reward: rewardMinutes };
          dailyLedger.total = dailyUsedBefore + rewardMinutes - previousReward;
        } else {
          dailyLedger.sessions.push({ mapid: data.mapid, reward: rewardMinutes });
          dailyLedger.total = dailyUsedBefore + rewardMinutes;
        }
        // Satu penulisan menjaga days, date, total, dan sessions tetap konsisten.
        writeDailyLedgerDay(dailyLedger.total, undefined, dailyNow, { sessions: dailyLedger.sessions });
        const dailyRemaining = Math.max(0, DAILY_REWARD_LIMIT - Number(dailyLedger.total || 0));
        const sessionReportPayload = { data, mapelNama, count, rewardMinutes, dailyRemaining, dayNote, isHoliday };
        try { localStorage.setItem('last-session-result', JSON.stringify(sessionReportPayload)); } catch {}
        // Hadiah latihan dicatat pada rekap mingguan; tabunganGame hanya berasal dari GAME.
        catatRekap({
          id: data.mapid, jenis: 'Belajar', mapel: mapelNama, jumlahSoal: count,
          skor: Number(data.nilai) || 0, waktu: completedAt,
          menit: Math.round((Number(data.waktuDetik) || 0) / 60)
        });

        const weekly = getWeeklyProgress();
        const previous = weekly.mapel[subject] || { sesi: 0, kuota: 3, lulus: false, lastPair: [] };
        const firstSession = Number(previous.sesi || 0) === 0;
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
        if (firstSession && !isHoliday) weekly.bonusMapel[subject] = Number(weekly.bonusMapel[subject] || 0) + 30;
        weekly.totalHadiah = Number(weekly.totalHadiah || 0) + rewardMinutes;
        weekly.results = Array.isArray(weekly.results) ? weekly.results : [];
        weekly.results.push({
          mapel: subject, mapid: data.mapid, n: count, nilai: Number(data.nilai) || 0,
          bintang: Number(data.bintang) || 0, hint: Number(data.hint) || 0,
          hadiah: rewardMinutes, waktuDetik: Number(data.waktuDetik) || 0,
          log: Array.isArray(data.log) ? data.log : [],
          rondePerbaikan: Number(data.rondePerbaikan ?? data.totalRondePerbaikan ?? data.perbaikan) || (Array.isArray(data.log) ? data.log.filter((item: any) => Number(item?.round || 1) > 1).length : 0),
          lulus: Boolean(data.lulus), nextPair: Array.isArray(data.nextPair) ? data.nextPair : [],
          tanggal: data.tanggal || completedAt
        });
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
    const parts = getTodayKeyWIB().split('-').map(Number);
    const isSunday = parts.length === 3 && new Date(Date.UTC(parts[0], parts[1] - 1, parts[2])).getUTCDay() === 0;
    const completedSubjects = new Set((Array.isArray(weekly.results) ? weekly.results : []).map((row: any) => String(row?.mapel || '')).filter((key: string) => Boolean(WEEKLY_MAPELS[key]))).size;
    if (isSunday || completedSubjects >= 10) {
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
    weekly.weeklyFeedback = { rating: feedbackRating, mood: feedbackMood, comfortRating: feedbackComfortRating, comfortMood: feedbackComfortMood, favoriteSubject: feedbackFavoriteSubject, difficultPart: feedbackDifficultCustom.trim() || feedbackDifficultSubject, comment: feedbackComment.trim(), waktu: new Date().toISOString() };
    saveWeeklyProgress(weekly);
    setShowWeeklyFeedback(false);
    const savedProgress = readWeeklyProgressFromStorage() || weekly;
    siapkanWhatsAppSesi(savedProgress);
    setMiniReportProgress(savedProgress);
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

  const sendBankConfig = () => {
    try {
      const frame = iframeRef.current?.contentWindow as any;
      const subject = String(frame?.SEL || '').toLowerCase();
      const count = Number(frame?.CNT || 0);
      if (!WEEKLY_MAPELS[subject] || ![5, 10, 15, 20, 25, 30, 35, 40].includes(count)) return;
      let mode = 2;
      if (subject === 'bindo' && dualBindoBank) {
        const selection = JSON.parse(localStorage.getItem('bbm_bindo_selection_v1') || 'null');
        if (selection?.mapel === 'bindo' && [1, 2].includes(Number(selection.mode))) mode = Number(selection.mode);
      }
      frame.postMessage({ type: 'bbm-config', mapel: subject, n: count, mode }, '*');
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
      {sessionTimerVisible && dualModeBank && (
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
            <label style={{ display: 'block', fontWeight: 800, margin: '18px 0 6px' }}>f. Komentar bebas (opsional)</label>
            <textarea value={feedbackComment} onChange={(e) => setFeedbackComment(e.target.value)} rows={3} maxLength={500} placeholder="Ceritakan pengalaman Grace memakai app dan belajar semua mapel minggu ini..." style={{ width: '100%', boxSizing: 'border-box', border: '1px solid #d8dce7', borderRadius: 12, padding: 12, font: 'inherit', resize: 'vertical' }} />
            <button type="button" onClick={simpanFeedbackMingguan} style={{ width: '100%', marginTop: 14, border: 0, borderRadius: 14, padding: 14, background: 'linear-gradient(120deg,#6559d7,#9275ed)', color: '#fff', fontWeight: 900, fontSize: 15 }}>Simpan Feedback 💙</button>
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
              setHasOpenedWhatsApp(true);
              window.open(savedUrl, '_blank', 'noopener,noreferrer');
            }} style={{ display: 'block', marginTop: 16, padding: 16, borderRadius: 14, background: '#16A34A', color: '#fff', textAlign: 'center', textDecoration: 'none', fontWeight: 900, fontSize: 16 }}>📨 Kirim Laporan + Rekap ke WA Mami</a>
            <button type="button" disabled={!hasOpenedWhatsApp} onClick={() => { setMiniReportProgress(null); go('s-dash'); }} style={{ width: '100%', marginTop: 9, padding: 13, border: 0, borderRadius: 12, background: hasOpenedWhatsApp ? '#3157b7' : '#9aa6bf', color: '#fff', fontWeight: 900, opacity: hasOpenedWhatsApp ? 1 : .65, cursor: hasOpenedWhatsApp ? 'pointer' : 'not-allowed' }}>Kembali ke Beranda</button>
          </div>
        </div>
      )}
      {resultWaUrl && !miniReportProgress && (
        <a href={resultWaUrl} target="_blank" rel="noopener noreferrer" onClick={(event) => {
          if (!beginWaSending()) event.preventDefault();
          else setHasOpenedWhatsApp(true);
        }} style={{
          position: 'fixed', bottom: '18px', left: '14px', right: '14px', zIndex: 10000,
          display: 'block', padding: '15px 18px', borderRadius: '14px',
          background: '#16A34A', color: '#FFFFFF', textAlign: 'center',
          fontWeight: 800, fontSize: '16px', textDecoration: 'none',
          boxShadow: '0 4px 18px rgba(0,0,0,.28)',
        }}>📤 Kirim Laporan &amp; Minta Buka Kunci ke WA Mami</a>
      )}
      {resultWaUrl && !miniReportProgress && hasOpenedWhatsApp && (
        <button type="button" onClick={() => go('s-dash')} style={{ position: 'fixed', bottom: '18px', left: '14px', right: '14px', zIndex: 10001, padding: '15px 18px', border: 0, borderRadius: 14, background: '#3157b7', color: '#fff', fontWeight: 900, fontSize: 16 }}>Kembali ke Beranda</button>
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
            Tunggu sebentar…
          </div>
          <div style={{ maxWidth: '310px', fontSize: '16px', lineHeight: 1.6, color: '#DCE6FF' }}>
            Laporan sedang dibuka di WhatsApp. Jangan tekan tombol kirim berulang kali.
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