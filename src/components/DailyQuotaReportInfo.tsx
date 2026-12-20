import React, { useEffect, useState } from 'react';

// Status only becomes 'sent' after Grace explicitly confirms the WhatsApp send.
const SENT_KEY = 'bbm_weekly_report_sent_confirmed_v2';
const PROGRESS_KEY = 'bbm_weekly_progress_v1';
const STATUS_EVENT = 'bbm-weekly-report-status-changed';

const currentWeekKey = () => {
  const date = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const day = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - day);
  return date.getUTCFullYear() + '-' + String(date.getUTCMonth() + 1).padStart(2, '0') + '-' + String(date.getUTCDate()).padStart(2, '0');
};

const readReportInfo = () => {
  const week = currentWeekKey();
  let progress: any = null;
  try {
    progress = JSON.parse(localStorage.getItem('progress-minggu-' + week) || 'null')
      || JSON.parse(localStorage.getItem(PROGRESS_KEY) || 'null');
  } catch {}
  if (progress?.week !== week) progress = null;
  const entries = Object.values(progress?.mapel || {}).filter((item: any) => Number(item?.sesi || 0) > 0) as any[];
  const grades = entries.map((item) => Number(item?.nilai)).filter((value) => Number.isFinite(value) && value > 0);
  const ratings = entries.map((item) => Number(item?.rating || item?.bintang)).filter((value) => Number.isFinite(value) && value > 0);
  const averageGrade = grades.length ? Math.round(grades.reduce((sum, value) => sum + value, 0) / grades.length) : null;
  const averageStars = ratings.length ? (ratings.reduce((sum, value) => sum + value, 0) / ratings.length).toFixed(1) : null;
  let sent = false;
  try { sent = localStorage.getItem(SENT_KEY) === week; } catch {}
  return { week, sent, hasReport: Boolean(progress), averageGrade, averageStars };
};

export const DailyQuotaReportInfo: React.FC = () => {
  const [info, setInfo] = useState(readReportInfo);
  useEffect(() => {
    const refresh = () => setInfo(readReportInfo());
    window.addEventListener(STATUS_EVENT, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener(STATUS_EVENT, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);

  return (
    <div style={{ background: '#fff8e8', border: '1px solid #f0d99c', borderRadius: 14, padding: 14, margin: '14px 0', textAlign: 'left', color: '#4b3b18', lineHeight: 1.55 }}>
      <div style={{ fontWeight: 900, fontSize: 16 }}>⏰ Batas harian: 7 jam (420 menit)</div>
      <div style={{ fontSize: 13, marginTop: 4 }}>Mami atur batas ini di Family Link berdasarkan rapor Grace.</div>
      <div style={{ fontSize: 12, marginTop: 5, opacity: .82 }}>Angka 7 jam adalah referensi/default tampilan, bukan setelan Family Link dan tidak diterapkan otomatis oleh aplikasi.</div>
      {info.hasReport && (info.averageGrade !== null || info.averageStars !== null) && (
        <div style={{ fontSize: 12, marginTop: 7 }}>Data rapor minggu ini tersedia untuk ditinjau Mami{info.averageGrade !== null ? ' · rata-rata nilai ' + info.averageGrade + '%' : ''}{info.averageStars !== null ? ' · rata-rata bintang ' + info.averageStars + '/5' : ''}.</div>
      )}
      {!info.sent ? (
        <div style={{ fontSize: 13, fontWeight: 800, marginTop: 9 }}>Rapor belum dikirim → batas harian TIDAK diubah (tetap sebelumnya).</div>
      ) : (
        <div style={{ fontSize: 13, fontWeight: 800, marginTop: 9 }}>Rapor terkirim → Mami atur batas harian sesuai hasil rapor.</div>
      )}
      <div style={{ fontSize: 12, marginTop: 7 }}>Kirim rapor hasil belajar ke Mami → Mami tinjau → Mami atur batas harian di Family Link sesuai hasil rapor.</div>
    </div>
  );
};
