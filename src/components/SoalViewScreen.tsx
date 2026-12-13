import React, { useState, useRef, useEffect } from 'react';
import { useApp } from '../context/AppContext';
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
const readWeeklyProgressFromStorage = () => {
  const week = getWeekKeyWIB();
  try {
    const keyed = JSON.parse(localStorage.getItem(getWeeklyProgressStorageKey(week)) || 'null');
    if (keyed && keyed.week === week) return keyed;
    const legacy = JSON.parse(localStorage.getItem(WEEKLY_PROGRESS_KEY) || 'null');
    if (legacy && legacy.week === week) {
      // Migrasi satu kali dari key lama ke key mingguan eksplisit.
      localStorage.setItem(getWeeklyProgressStorageKey(week), JSON.stringify(legacy));
      return legacy;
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
  const fresh = { week, mapel: {}, bonus: {}, totalHadiah: 0, feedback: [], results: [] };
  saveWeeklyProgress(fresh);
  return fresh;
};
const saveWeeklyProgress = (progress: any) => {
  try {
    const week = progress?.week || getWeekKeyWIB();
    const serialized = JSON.stringify({ ...progress, week });
    localStorage.setItem(getWeeklyProgressStorageKey(week), serialized);
    localStorage.setItem(WEEKLY_PROGRESS_KEY, serialized); // tetap sinkron untuk layar/fitur lama
  } catch {}
};
const generateWeeklyReport = (progress = readWeeklyProgressFromStorage()) => {
  const mapelData = progress?.mapel && typeof progress.mapel === 'object' ? progress.mapel : {};
  const sessions = Array.isArray(progress?.results) ? progress.results : [];
  const byMapel: Record<string, any[]> = {};
  sessions.forEach((session: any) => {
    const key = String(session?.mapel || '');
    if (!key) return;
    if (!byMapel[key]) byMapel[key] = [];
    byMapel[key].push(session);
  });
  // Fallback untuk data lama yang belum memiliki array results.
  Object.entries(mapelData).forEach(([key, value]: [string, any]) => {
    if (!byMapel[key]?.length && Number(value?.sesi || 0) > 0) {
      byMapel[key] = [{ bintang: Number(value?.bintang || 0), nilai: Number(value?.nilai || 0), mapel: key }];
    }
  });
  const entries = Object.keys(WEEKLY_MAPELS).filter(key => byMapel[key]?.length).map(key => {
    const rows = byMapel[key];
    const stars = rows.map((row: any) => Number(row?.bintang ?? row?.rating ?? 0)).filter((n: number) => n > 0);
    const average = stars.length ? stars.reduce((a: number, b: number) => a + b, 0) / stars.length : 0;
    return { key, name: WEEKLY_MAPELS[key], sessions: rows.length, averageStars: average, starsCount: stars.length };
  });
  const allSessionStars = sessions.map((row: any) => Number(row?.bintang ?? row?.rating ?? 0)).filter((n: number) => n > 0);
  const fallbackStars = allSessionStars.length ? allSessionStars : entries.flatMap(entry => byMapel[entry.key].map((row: any) => Number(row?.bintang ?? row?.rating ?? 0))).filter((n: number) => n > 0);
  const averageStars = fallbackStars.length
    ? fallbackStars.reduce((a: number, b: number) => a + b, 0) / fallbackStars.length
    : 0;
  const totalHadiah = Math.max(0, Number(progress?.totalHadiah || 0));
  return { week: progress?.week || getWeekKeyWIB(), entries, averageStars, totalHadiah, progress };
};
const generateWhatsAppMessage = (baseMessage: string, progress = readWeeklyProgressFromStorage()) => {
  const report = generateWeeklyReport(progress);
  const recap = [
    '',
    '---',
    '📊 REKAP MINGGUAN SEMENTARA',
    '• Mapel selesai: ' + report.entries.length + '/10',
    '• Rata-rata Bintang: ' + (report.entries.length && report.averageStars ? report.averageStars.toFixed(1) : '0.0'),
    '• Total Hadiah: ' + (report.totalHadiah / 60).toFixed(1).replace('.', ',') + ' Jam',
    '',
    'Detail:',
    ...(report.entries.length ? report.entries.map((entry, index) =>
      (index + 1) + '. ' + entry.name + ' - ' + (entry.averageStars ? '⭐'.repeat(Math.max(1, Math.min(5, Math.round(entry.averageStars)))) : '☆☆☆☆☆')
    ) : ['Belum ada mapel yang tercatat.']),
    '---'
  ].join('\\n');
  return baseMessage + recap;
};

const DAILY_REWARD_KEY = 'bbm_daily_reward_ledger_v1';
const DAILY_REWARD_LIMIT = 420;
const getTodayKeyWIB = () => {
  const d = new Date(Date.now() + 7 * 60 * 60 * 1000);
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
  const d = new Date();
  const today = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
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
  logs.forEach((entry: any) => {
    const no = Number(entry?.no);
    if (!Number.isFinite(no) || no < 1) return;
    if (!firstAttempts.has(no) || Number(entry?.round || 1) < Number(firstAttempts.get(no)?.round || 1)) firstAttempts.set(no, entry);
  });
  const correct = [...firstAttempts.values()].filter((entry: any) => Number(entry?.ok) === 1).length;
  const score = Number(data.nilai);
  const percent = Number.isFinite(score) ? score : Math.round((correct / Math.max(1, count)) * 100);
  const starCount = Math.max(0, Math.min(5, Math.round(Number(data.bintang) || 0)));
  const stars = starCount ? '⭐'.repeat(starCount) : '☆';
  const minutes = Math.max(0, Math.round((Number(data.waktuDetik) || 0) / 60));
  const detail = logs.length ? logs.map((entry: any, index: number) => [
    (Number(entry?.no) || index + 1) + '. ' + String(entry?.topik || entry?.q || 'Soal').slice(0, 180),
    '   Jawaban: ' + String(entry?.jawab ?? '-').slice(0, 180),
    '   Kunci: ' + String(entry?.kunci ?? '-').slice(0, 180),
    '   ' + (Number(entry?.ok) === 1 ? '✅ Benar' : '❌ Belum tepat')
  ].join('\n')).join('\n') : 'Log jawaban tidak tersedia.';
  const activityLines = [
    '📅 CATATAN HARI INI:',
    '• Status: ' + (dayNote?.status || '-'),
    ...(dayNote?.status === 'Libur Sekolah' ? ['• Alasan: ' + (dayNote?.reason || '-')] : []),
    '• Ibadah: ' + (dayNote?.ibadah || '-'),
    '• Kegiatan: ' + (dayNote?.kegiatan || '-'),
  ];
  const message = isHoliday ? [
    '🏖️ HARI LIBUR - TIDAK ADA LATIHAN WAJIB',
    '🏖️ Catatan: Hari ini libur, tidak ada target latihan wajib.',
    'Grace istirahat hari ini. Tidak ada hadiah buka kunci yang perlu di-add.',
    '',
    ...activityLines,
    '',
    'Mapel: ' + mapelNama,
    'Tanggal: ' + (data.tanggal || formatTodayWIB()),
    'Latihan opsional selesai. Tidak ada hadiah buka kunci.',
    '',
    '--- LOG JAWABAN (LATIHAN OPSIONAL) ---',
    detail
  ].join('\n') : [
    '🎉 LAPORAN BELAJAR GRACE 🎉',
    'Mapel: ' + mapelNama,
    'Tanggal: ' + (data.tanggal || formatTodayWIB()),
    '',
    ...activityLines,
    '',
    '📊 NILAI:',
    '• Benar: ' + correct + '/' + count + ' (' + percent + '%)',
    '• Bintang: ' + stars,
    '• Waktu: ' + formatMinutesForWhatsApp(minutes),
    '',
    '💰 HADIAH BUKA KUNCI:',
    '• Perolehan: ' + formatMinutesForWhatsApp(rewardMinutes),
    '• Sisa kuota hari ini: ' + formatMinutesForWhatsApp(dailyRemaining),
    '',
    '👉 MOHON BUKA FAMILY LINK ' + formatMinutesForWhatsApp(rewardMinutes) + ' YA MI.',
    '(Laporan detail terlampir di bawah)',
    '',
    '--- LOG JAWABAN ---',
    detail
  ].join('\n');
  const fullMessage = generateWhatsAppMessage(message, readWeeklyProgressFromStorage() || weeklyProgress);
  return 'https://wa.me/6285778843327?text=' + encodeURIComponent(fullMessage);../context/AppContext';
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
const readWeeklyProgressFromStorage = () => {
  const week = getWeekKeyWIB();
  try {
    const keyed = JSON.parse(localStorage.getItem(getWeeklyProgressStorageKey(week)) || 'null');
    if (keyed && keyed.week === week) return keyed;
    const legacy = JSON.parse(localStorage.getItem(WEEKLY_PROGRESS_KEY) || 'null');
    if (legacy && legacy.week === week) {
      // Migrasi satu kali dari key lama ke key mingguan eksplisit.
      localStorage.setItem(getWeeklyProgressStorageKey(week), JSON.stringify(legacy));
      return legacy;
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
  const fresh = { week, mapel: {}, bonus: {}, totalHadiah: 0, feedback: [], results: [] };
  saveWeeklyProgress(fresh);
  return fresh;
};
const saveWeeklyProgress = (progress: any) => {
  try {
    const week = progress?.week || getWeekKeyWIB();
    const serialized = JSON.stringify({ ...progress, week });
    localStorage.setItem(getWeeklyProgressStorageKey(week), serialized);
    localStorage.setItem(WEEKLY_PROGRESS_KEY, serialized); // tetap sinkron untuk layar/fitur lama
  } catch {}
};
const generateWeeklyReport = (progress = readWeeklyProgressFromStorage()) => {
  const mapelData = progress?.mapel && typeof progress.mapel === 'object' ? progress.mapel : {};
  const sessions = Array.isArray(progress?.results) ? progress.results : [];
  const byMapel: Record<string, any[]> = {};
  sessions.forEach((session: any) => {
    const key = String(session?.mapel || '');
    if (!key) return;
    if (!byMapel[key]) byMapel[key] = [];
    byMapel[key].push(session);
  });
  // Fallback untuk data lama yang belum memiliki array results.
  Object.entries(mapelData).forEach(([key, value]: [string, any]) => {
    if (!byMapel[key]?.length && Number(value?.sesi || 0) > 0) {
      byMapel[key] = [{ bintang: Number(value?.bintang || 0), nilai: Number(value?.nilai || 0), mapel: key }];
    }
  });
  const entries = Object.keys(WEEKLY_MAPELS).filter(key => byMapel[key]?.length).map(key => {
    const rows = byMapel[key];
    const stars = rows.map((row: any) => Number(row?.bintang ?? row?.rating ?? 0)).filter((n: number) => n > 0);
    const average = stars.length ? stars.reduce((a: number, b: number) => a + b, 0) / stars.length : 0;
    return { key, name: WEEKLY_MAPELS[key], sessions: rows.length, averageStars: average, starsCount: stars.length };
  });
  const allSessionStars = sessions.map((row: any) => Number(row?.bintang ?? row?.rating ?? 0)).filter((n: number) => n > 0);
  const fallbackStars = allSessionStars.length ? allSessionStars : entries.flatMap(entry => byMapel[entry.key].map((row: any) => Number(row?.bintang ?? row?.rating ?? 0))).filter((n: number) => n > 0);
  const averageStars = fallbackStars.length
    ? fallbackStars.reduce((a: number, b: number) => a + b, 0) / fallbackStars.length
    : 0;
  const totalHadiah = Math.max(0, Number(progress?.totalHadiah || 0));
  return { week: progress?.week || getWeekKeyWIB(), entries, averageStars, totalHadiah, progress };
};
const generateWhatsAppMessage = (baseMessage: string, progress = readWeeklyProgressFromStorage()) => {
  const report = generateWeeklyReport(progress);
  const recap = [
    '',
    '---',
    '📊 REKAP MINGGUAN SEMENTARA',
    '• Mapel selesai: ' + report.entries.length + '/10',
    '• Rata-rata Bintang: ' + (report.entries.length && report.averageStars ? report.averageStars.toFixed(1) : '0.0'),
    '• Total Hadiah: ' + (report.totalHadiah / 60).toFixed(1).replace('.', ',') + ' Jam',
    '',
    'Detail:',
    ...(report.entries.length ? report.entries.map((entry, index) =>
      (index + 1) + '. ' + entry.name + ' - ' + (entry.averageStars ? '⭐'.repeat(Math.max(1, Math.min(5, Math.round(entry.averageStars)))) : '☆☆☆☆☆')
    ) : ['Belum ada mapel yang tercatat.']),
    '---'
  ].join('\\n');
  return baseMessage + recap;
};

const DAILY_REWARD_KEY = 'bbm_daily_reward_ledger_v1';
const DAILY_REWARD_LIMIT = 420;
const getTodayKeyWIB = () => {
  const d = new Date(Date.now() + 7 * 60 * 60 * 1000);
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
  const d = new Date();
  const today = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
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
  logs.forEach((entry: any) => {
    const no = Number(entry?.no);
    if (!Number.isFinite(no) || no < 1) return;
    if (!firstAttempts.has(no) || Number(entry?.round || 1) < Number(firstAttempts.get(no)?.round || 1)) firstAttempts.set(no, entry);
  });
  const correct = [...firstAttempts.values()].filter((entry: any) => Number(entry?.ok) === 1).length;
  const score = Number(data.nilai);
  const percent = Number.isFinite(score) ? score : Math.round((correct / Math.max(1, count)) * 100);
  const starCount = Math.max(0, Math.min(5, Math.round(Number(data.bintang) || 0)));
  const stars = starCount ? '⭐'.repeat(starCount) : '☆';
  const minutes = Math.max(0, Math.round((Number(data.waktuDetik) || 0) / 60));
  const detail = logs.length ? logs.map((entry: any, index: number) => [
    (Number(entry?.no) || index + 1) + '. ' + String(entry?.topik || entry?.q || 'Soal').slice(0, 180),
    '   Jawaban: ' + String(entry?.jawab ?? '-').slice(0, 180),
    '   Kunci: ' + String(entry?.kunci ?? '-').slice(0, 180),
    '   ' + (Number(entry?.ok) === 1 ? '✅ Benar' : '❌ Belum tepat')
  ].join('\n')).join('\n') : 'Log jawaban tidak tersedia.';
  const activityLines = [
    '📅 CATATAN HARI INI:',
    '• Status: ' + (dayNote?.status || '-'),
    ...(dayNote?.status === 'Libur Sekolah' ? ['• Alasan: ' + (dayNote?.reason || '-')] : []),
    '• Ibadah: ' + (dayNote?.ibadah || '-'),
    '• Kegiatan: ' + (dayNote?.kegiatan || '-'),
  ];
  const message = isHoliday ? [
    '🏖️ HARI LIBUR - TIDAK ADA LATIHAN WAJIB',
    '🏖️ Catatan: Hari ini libur, tidak ada target latihan wajib.',
    'Grace istirahat hari ini. Tidak ada hadiah buka kunci yang perlu di-add.',
    '',
    ...activityLines,
    '',
    'Mapel: ' + mapelNama,
    'Tanggal: ' + (data.tanggal || formatTodayWIB()),
    'Latihan opsional selesai. Tidak ada hadiah buka kunci.',
    '',
    '--- LOG JAWABAN (LATIHAN OPSIONAL) ---',
    detail
  ].join('\n') : [
    '🎉 LAPORAN BELAJAR GRACE 🎉',
    'Mapel: ' + mapelNama,
    'Tanggal: ' + (data.tanggal || formatTodayWIB()),
    '',
    ...activityLines,
    '',
    '📊 NILAI:',
    '• Benar: ' + correct + '/' + count + ' (' + percent + '%)',
    '• Bintang: ' + stars,
    '• Waktu: ' + formatMinutesForWhatsApp(minutes),
    '',
    '💰 HADIAH BUKA KUNCI:',
    '• Perolehan: ' + formatMinutesForWhatsApp(rewardMinutes),
    '• Sisa kuota hari ini: ' + formatMinutesForWhatsApp(dailyRemaining),
    '',
    '👉 MOHON BUKA FAMILY LINK ' + formatMinutesForWhatsApp(rewardMinutes) + ' YA MI.',
    '(Laporan detail terlampir di bawah)',
    '',
    '--- LOG JAWABAN ---',
    detail
  ].join('\n');
  const weeklyEntries = Object.entries(weeklyProgress?.mapel || {})
    .filter(([, value]: any) => Number(value?.sesi || 0) > 0)
    .sort(([a]: any, [b]: any) => Object.keys(WEEKLY_MAPELS).indexOf(a) - Object.keys(WEEKLY_MAPELS).indexOf(b));
  const weeklyRatings = weeklyEntries.map(([, value]: any) => Number(value?.rating || value?.bintang || 0)).filter((n: number) => n > 0);
  const averageStars = weeklyRatings.length
    ? (weeklyRatings.reduce((sum: number, n: number) => sum + n, 0) / weeklyRatings.length).toFixed(1)
    : '0.0';
  const totalBonusLeft = Object.values(weeklyProgress?.bonus || {}).reduce((sum: number, value: any) => sum + Math.max(0, Number(value) || 0), 0);
  const totalPaid = Math.max(0, Number(weeklyProgress?.totalHadiah || 0));
  const weeklyRecap = [
    '',
    '=================================',
    '📊 REKAP MINGGUAN SEMENTARA',
    '=================================',
    '• Mapel selesai: ' + weeklyEntries.length + '/10',
    '• Rata-rata bintang: ' + averageStars + '/5',
    '• Total hadiah cair: ' + Math.floor(totalPaid / 60) + ' jam (' + totalPaid + ' menit)',
    '• Sisa bonus: ' + totalBonusLeft + ' menit',
    '',
    '📈 DETAIL:',
    ...(weeklyEntries.length ? weeklyEntries.map(([key, value]: any, index: number) => {
      const rating = Math.max(0, Math.min(5, Math.round(Number(value?.rating || value?.bintang || 0))));
      return (index + 1) + '. ' + (WEEKLY_MAPELS[key] || key) + ' ' + '⭐'.repeat(rating) + '☆'.repeat(5 - rating);
    }) : ['Belum ada mapel yang selesai.']),
    '================================='
  ];
  const fullMessage = message + '\n' + weeklyRecap.join('\n');
  return 'https://wa.me/6285778843327?text=' + encodeURIComponent(fullMessage);
};

export const SoalViewScreen: React.FC<SoalViewScreenProps> = ({ htmlContent }) => {
  const { go, showToast, potongKuota, catatRekap, addSaving } = useApp();
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [resultWaUrl, setResultWaUrl] = useState<string>('');
  const [isSendingWa, setIsSendingWa] = useState<boolean>(false);
  const [feedbackResult, setFeedbackResult] = useState<any>(null);
  const [pendingWhatsAppReport, setPendingWhatsAppReport] = useState<any>(null);
  const [miniReportProgress, setMiniReportProgress] = useState<any>(null);
  const [feedbackRating, setFeedbackRating] = useState<number>(5);
  const [feedbackMood, setFeedbackMood] = useState<string>('😊');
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
        if (/^(?:bindo|bing|ppkn|potek|ipas|literasi|pabd|mtk|pjok|sbdp)-n(?:5|10|15|20|25|30|35|40)-m2-\\d{8}-\\d{4}$/.test(String(sesi?.sesi_id || ''))) {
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
      const subject = String(data.mapel || '').toLowerCase();
      if (!allowed.includes(subject)) return;
      const mapelNama = WEEKLY_MAPELS[subject];
      const idPattern = new RegExp('^' + subject + '-n(?:5|10|15|20|25|30|35|40)-m2-\\d{8}-\\d{4}$');
      const countPattern = new RegExp('^' + subject + '-n(\\d+)-');

      if (data.type === 'bbm-ready') {
        const readyCount = Number(data.n);
        if (![5, 10, 15, 20, 25, 30, 35, 40].includes(readyCount)) return;
        iframe.contentWindow?.postMessage({
          type: 'bbm-config', mapel: subject, n: readyCount, mode: 2
        }, '*');
        return;
      }

      if (data.type === 'bbm-start') {
        if (data.mode !== 2 || !idPattern.test(String(data.mapid || ''))) return;
        const count = Number(String(data.mapid).match(countPattern)?.[1] || 0);
        if (count !== Number(data.n)) return;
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
          jumlah_soal: count, status: 'BERJALAN', mode: 2,
          dibuat_pada: new Date().toISOString()
        }));
        return;
      }

      if (data.type !== 'bbm-result') return;
      if (!idPattern.test(String(data.mapid || ''))) return;
      const count = Number(String(data.mapid).match(countPattern)?.[1] || 0);
      if (count !== Number(data.n) || data.ketuntasan !== 100 || data.week !== getWeekKeyWIB()) return;
      const active = JSON.parse(localStorage.getItem('bbm_active_session_v1') || 'null');
      if (!active || active.mode !== 2 || active.sesi_id !== data.mapid || active.mapel !== mapelNama) return;

      const completedAt = new Date().toISOString();
      const todayLocal = new Date();
      const todayStudyKey = todayLocal.getFullYear() + '-' + String(todayLocal.getMonth() + 1).padStart(2, '0') + '-' + String(todayLocal.getDate()).padStart(2, '0');
      try { localStorage.setItem('bbm_study_done_' + todayStudyKey, '1'); } catch {}
      const counted = potongKuota(mapelNama, data.mapid, true);
      if (counted) {
        const dayNote = getDailyActivityNote();
        const isHoliday = dayNote.status === 'Hari Libur' || dayNote.status === 'Libur Sekolah';
        const dailyKey = getTodayKeyWIB();
        let dailyLedger: any = null;
        try { dailyLedger = JSON.parse(localStorage.getItem(DAILY_REWARD_KEY) || 'null'); } catch {}
        if (!dailyLedger || dailyLedger.date !== dailyKey) dailyLedger = { date: dailyKey, total: 0, sessions: [] };
        dailyLedger.sessions = Array.isArray(dailyLedger.sessions) ? dailyLedger.sessions : [];
        const priorAward = dailyLedger.sessions.find((item: any) => item?.mapid === data.mapid);
        // Ibadah Gereja memberi jatah hadiah Mode 2 hingga batas harian 7 jam.
        // Nilai ini tetap masuk ledger hadiah harian, bukan mengubah aturan Mode 1.
        const isWorshipDay = dayNote?.status === 'Ibadah Gereja' && Boolean(dayNote?.ibadah);
        const requestedReward = isWorshipDay ? DAILY_REWARD_LIMIT : count * 6;
        const dailyUsedBefore = Math.max(0, Number(dailyLedger.total) || 0);
        const rewardMinutes = isHoliday ? 0 : priorAward
          ? Math.max(0, Number(priorAward.reward) || 0)
          : Math.min(requestedReward, Math.max(0, DAILY_REWARD_LIMIT - dailyUsedBefore));
        if (!isHoliday && !priorAward) {
          dailyLedger.sessions.push({ mapid: data.mapid, reward: rewardMinutes });
          dailyLedger.total = dailyUsedBefore + rewardMinutes;
          try { localStorage.setItem(DAILY_REWARD_KEY, JSON.stringify(dailyLedger)); } catch {}
        }
        const dailyRemaining = Math.max(0, DAILY_REWARD_LIMIT - Number(dailyLedger.total || 0));
        if (rewardMinutes) addSaving(rewardMinutes);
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
        weekly.bonus = weekly.bonus || {};
        if (firstSession && !isHoliday) weekly.bonus[subject] = Number(weekly.bonus[subject] || 0) + 30;
        weekly.totalHadiah = Number(weekly.totalHadiah || 0) + rewardMinutes;
        weekly.results = Array.isArray(weekly.results) ? weekly.results : [];
        weekly.results.push({
          mapel: subject, mapid: data.mapid, n: count, nilai: Number(data.nilai) || 0,
          bintang: Number(data.bintang) || 0, hint: Number(data.hint) || 0,
          hadiah: rewardMinutes, waktuDetik: Number(data.waktuDetik) || 0,
          lulus: Boolean(data.lulus), nextPair: Array.isArray(data.nextPair) ? data.nextPair : [],
          tanggal: data.tanggal || completedAt
        });
        saveWeeklyProgress(weekly);
        setPendingWhatsAppReport({ data, mapelNama, count, rewardMinutes, dailyRemaining, dayNote, isHoliday });
        setResultWaUrl('');
        setMiniReportProgress(null);
        setFeedbackRating(5);
        setFeedbackMood('😊');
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
        ? (getDailyActivityNote().status === 'Hari Libur' || getDailyActivityNote().status === 'Libur Sekolah'
          ? '🏖️ Latihan opsional selesai. Tidak ada hadiah buka kunci hari ini.'
          : '✅ ' + mapelNama + ' tuntas. Hadiah cair, bonus +30 menit tersimpan, dan progress mingguan dicatat.')
        : '✅ Hasil ' + mapelNama + ' sudah pernah tercatat; tidak dihitung ulang.');
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [htmlContent, potongKuota, catatRekap, addSaving, showToast]);

  const simpanFeedbackMingguan = () => {
    if (!feedbackResult) return;
    const weekly = getWeeklyProgress();
    const item = {
      mapel: feedbackResult.mapel, mapid: feedbackResult.mapid,
      rating: feedbackRating, mood: feedbackMood,
      komen: feedbackComment.trim(), waktu: new Date().toISOString()
    };
    weekly.feedback = Array.isArray(weekly.feedback) ? weekly.feedback.filter((x: any) => x.mapid !== item.mapid) : [];
    weekly.feedback.push(item);
    if (weekly.mapel?.[item.mapel]) {
      weekly.mapel[item.mapel].rating = item.rating;
      weekly.mapel[item.mapel].mood = item.mood;
      weekly.mapel[item.mapel].komen = item.komen;
    }
    saveWeeklyProgress(weekly);
    setFeedbackResult(null);
    if (pendingWhatsAppReport) {
      setResultWaUrl(buildWeeklyWhatsAppUrl(
        pendingWhatsAppReport.data,
        pendingWhatsAppReport.mapelNama,
        pendingWhatsAppReport.count,
        pendingWhatsAppReport.rewardMinutes,
        pendingWhatsAppReport.dailyRemaining,
        pendingWhatsAppReport.dayNote,
        pendingWhatsAppReport.isHoliday,
        weekly
      ));
      setPendingWhatsAppReport(null);
    }
    setMiniReportProgress(readWeeklyProgressFromStorage() || weekly);
    const order = ['bing','bindo','ppkn','pabd','potek','ipas','mtk','literasi','pjok','sbdp'];
    const nextSubject = order.find((key) => !Number(weekly.mapel?.[key]?.sesi || 0));
    showToast(nextSubject
      ? '💙 Feedback tersimpan. Mapel berikutnya: ' + WEEKLY_MAPELS[nextSubject] + '.'
      : '🏆 Feedback tersimpan. Selesai hari ini! Semua 10 mapel sudah tercatat.');
  };

  const sendBankConfig = () => {
    try {
      const frame = iframeRef.current?.contentWindow as any;
      const subject = String(frame?.SEL || '').toLowerCase();
      const count = Number(frame?.CNT || 0);
      if (!WEEKLY_MAPELS[subject] || ![5, 10, 15, 20, 25, 30, 35, 40].includes(count)) return;
      frame.postMessage({ type: 'bbm-config', mapel: subject, n: count, mode: 2 }, '*');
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
        <div role="dialog" aria-modal="true" aria-label="Feedback belajar" style={{ position: 'fixed', inset: 0, zIndex: 30000, background: 'rgba(6,11,30,.88)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 18 }}>
          <div style={{ width: '100%', maxWidth: 420, maxHeight: '90vh', overflowY: 'auto', background: '#fff', color: '#24304d', borderRadius: 22, padding: 22, boxShadow: '0 18px 50px rgba(0,0,0,.3)' }}>
            <div style={{ textAlign: 'center', fontSize: 34 }}>💬</div>
            <h2 style={{ textAlign: 'center', margin: '6px 0 4px' }}>Bagaimana latihan {feedbackResult.mapelNama}?</h2>
            <p style={{ textAlign: 'center', fontSize: 13, opacity: .7, marginTop: 0 }}>Feedback ini masuk ke Rapor Minggu Ini.</p>
            <div style={{ fontWeight: 800, margin: '16px 0 8px' }}>Rating</div>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 8 }}>
              {[1,2,3,4,5].map((n) => <button key={n} type="button" onClick={() => setFeedbackRating(n)} aria-label={n + ' bintang'} style={{ border: 0, background: 'transparent', fontSize: 30, color: n <= feedbackRating ? '#f4b400' : '#cbd0da', cursor: 'pointer' }}>★</button>)}
            </div>
            <div style={{ fontWeight: 800, margin: '16px 0 8px' }}>Mood Grace</div>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              {['😊','😐','😤','🤔'].map((m) => <button key={m} type="button" onClick={() => setFeedbackMood(m)} style={{ flex: 1, padding: 10, borderRadius: 12, border: feedbackMood === m ? '2px solid #6559d7' : '1px solid #ddd', background: feedbackMood === m ? '#f0edff' : '#fff', fontSize: 25 }}>{m}</button>)}
            </div>
            <label style={{ display: 'block', fontWeight: 800, margin: '16px 0 6px' }}>Komentar (opsional)</label>
            <textarea value={feedbackComment} onChange={(e) => setFeedbackComment(e.target.value)} rows={3} maxLength={500} placeholder="Apa yang Grace suka atau bagian yang terasa sulit?" style={{ width: '100%', boxSizing: 'border-box', border: '1px solid #d8dce7', borderRadius: 12, padding: 12, font: 'inherit', resize: 'vertical' }} />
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
              const bonusLeft = Object.values(miniReportProgress.bonus || {}).reduce((sum: number, value: any) => sum + Math.max(0, Number(value) || 0), 0);
              const paid = report.totalHadiah;
              return <>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: 8, margin: '14px 0' }}>
                  <div style={{ background: '#f0f3fb', borderRadius: 12, padding: 11 }}><b style={{ fontSize: 20 }}>{entries.length}/10</b><div style={{ fontSize: 11 }}>Mapel selesai</div></div>
                  <div style={{ background: '#f0f3fb', borderRadius: 12, padding: 11 }}><b style={{ fontSize: 20 }}>{average}/5</b><div style={{ fontSize: 11 }}>Rata-rata bintang</div></div>
                  <div style={{ background: '#f0f3fb', borderRadius: 12, padding: 11 }}><b style={{ fontSize: 18 }}>{Math.floor(paid / 60)} jam ({paid} menit)</b><div style={{ fontSize: 11 }}>Total hadiah cair</div></div>
                  <div style={{ background: '#f0f3fb', borderRadius: 12, padding: 11 }}><b style={{ fontSize: 20 }}>{bonusLeft} menit</b><div style={{ fontSize: 11 }}>Sisa bonus</div></div>
                </div>
                <div style={{ fontWeight: 900, margin: '12px 0 8px' }}>📈 Progres semua mapel</div>
                <div style={{ display: 'grid', gap: 7 }}>
                  {entries.length ? entries.map((entry: any) => {
                    const rating = Math.max(0, Math.min(5, Math.round(entry.averageStars)));
                    return <div key={entry.key} style={{ background: '#f5f6fa', borderRadius: 10, padding: '9px 11px', fontSize: 12 }}>
                      <b>{entry.name}</b> · {'⭐'.repeat(rating)}{'☆'.repeat(5 - rating)} · {entry.sessions} sesi
                    </div>;
                  }) : <div style={{ fontSize: 12, opacity: .7 }}>Belum ada mapel yang tercatat.</div>}
                </div>
              </>;
            })()}
            {resultWaUrl && <a href={resultWaUrl} target="_blank" rel="noopener noreferrer" onClick={(event) => {
              if (!beginWaSending()) event.preventDefault();
            }} style={{ display: 'block', marginTop: 16, padding: 13, borderRadius: 12, background: '#16A34A', color: '#fff', textAlign: 'center', textDecoration: 'none', fontWeight: 900 }}>📤 Kirim Laporan Mingguan ke WhatsApp Mami</a>}
            <button type="button" onClick={() => { setMiniReportProgress(null); go('s-dash'); }} style={{ width: '100%', marginTop: 9, padding: 13, border: 0, borderRadius: 12, background: '#3157b7', color: '#fff', fontWeight: 900 }}>Tutup &amp; Kembali ke Beranda</button>
          </div>
        </div>
      )}
      {resultWaUrl && !miniReportProgress && (
        <a href={resultWaUrl} target="_blank" rel="noopener noreferrer" onClick={(event) => {
          if (!beginWaSending()) event.preventDefault();
        }} style={{
          position: 'fixed', bottom: '18px', left: '14px', right: '14px', zIndex: 10000,
          display: 'block', padding: '15px 18px', borderRadius: '14px',
          background: '#16A34A', color: '#FFFFFF', textAlign: 'center',
          fontWeight: 800, fontSize: '16px', textDecoration: 'none',
          boxShadow: '0 4px 18px rgba(0,0,0,.28)',
        }}>📤 Kirim Laporan &amp; Minta Buka Kunci ke WA Mami</a>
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