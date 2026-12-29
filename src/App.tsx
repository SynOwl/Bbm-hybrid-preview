import React, { useEffect, useState } from 'react';
import { useApp } from './context/AppContext';
import { repairWeeklyQuotaProgress } from './utils/weeklyQuotaRepair';
import { getWeeklyMode2Gate } from './utils/weeklyMode2Gate';
import { Header } from './components/Header';
import { HariScreen } from './components/HariScreen';
import { DashboardScreen } from './components/DashboardScreen';
import { ModeScreen } from './components/ModeScreen';
import { MapelScreen } from './components/MapelScreen';
import { SoalCountScreen } from './components/SoalCountScreen';
import { MetodeScreen } from './components/MetodeScreen';
import { RincianScreen } from './components/RincianScreen';
import { TungguScreen } from './components/TungguScreen';
import { UploadSoalScreen } from './components/UploadSoalScreen';
import { SoalViewScreen } from './components/SoalViewScreen';
import { BankSoalScreen } from './components/BankSoalScreen';
import { MainScreen } from './components/MainScreen';
import { KlaimScreen } from './components/KlaimScreen';
import { AIScreen } from './components/AIScreen';
import { AIAmanScreen } from './components/AIAmanScreen';
import { LaporanScreen } from './components/LaporanScreen';
import { RekapScreen } from './components/RekapScreen';
import { BadgeScreen } from './components/BadgeScreen';
import { AturanScreen } from './components/AturanScreen';
import { TemaScreen } from './components/TemaScreen';
import { GrupScreen } from './components/GrupScreen';
import { MemberScreen } from './components/MemberScreen';
import { VideoScreen } from './components/VideoScreen';
import { BonusScreen } from './components/BonusScreen';

import { MancingGame } from './components/Games/MancingGame';
import { SasaranGame } from './components/Games/SasaranGame';
import { KotakGame } from './components/Games/KotakGame';
import { RodaGame } from './components/Games/RodaGame';
import { TangkapBebekGame } from './components/Games/TangkapBebekGame';
import { BolaRamalanGame } from './components/Games/BolaRamalanGame';
import { QuizGameModal } from './components/Games/QuizGameModal';

import { RewardModal } from './components/Modals/RewardModal';
import { EventModal } from './components/Modals/EventModal';
import { LevelUpOverlay } from './components/Modals/LevelUpOverlay';
import { GoodbyeModal } from './components/Modals/GoodbyeModal';
import { LightboxModal } from './components/Modals/LightboxModal';
import { VideoReelsModal } from './components/Modals/VideoReelsModal';
import { Toast } from './components/Modals/Toast';
import { useApp as useAppContext } from './context/AppContext';
import { EVENTS } from './data/constants';
import { getUpdateNotices, clearUpdateNotices } from './utils/updateNotices';
import { MonthlyReportReminder } from './components/MonthlyReportReminder';
import { WeeklyReportAuto } from './components/WeeklyReportAuto';
import { MonthlyFeedback } from './components/MonthlyFeedback';
import { DailyStudyReminder } from './components/DailyStudyReminder';
import { DAILY_QUOTA_CONFIG, formatQuotaHours, getDailyQuotaConfig } from './utils/holidayBonus.js';
import { DailyQuotaReportInfo } from './components/DailyQuotaReportInfo';
import { getDailyQuotaState } from './utils/dailyLedger';
import { getWibDateKey, MODE1_QUOTA_NOTICE_SEEN_KEY } from './utils/mode1BonusRequest';


const PENDING_SESSION_KEY = 'bbm_pending_commit_sessions_v1';
const readPendingCommitSessions = (): any[] => {
  try { const rows = JSON.parse(localStorage.getItem(PENDING_SESSION_KEY) || '[]'); return Array.isArray(rows) ? rows : []; } catch { return []; }
};
const SessionConfirmationOverlay: React.FC<{ screen: string; potongKuota: (mapel: string, sesiId?: string, bonusMingguan?: boolean) => boolean; catatRekap: (item: any) => void; showToast: (message: string) => void }> = ({ screen, potongKuota, catatRekap, showToast }) => {
  const [queue, setQueue] = useState<any[]>([]);
  useEffect(() => {
    setQueue(readPendingCommitSessions().filter((item) => item?.status === 'PENDING'));
  }, [screen]);
  const decide = (yes: boolean) => {
    const item = queue[0];
    if (!item?.session?.sesi_id) return;
    const session = item.session;
    const id = String(session.sesi_id);
    const confirmedKey = 'bbm_confirmed_session_' + id;
    try {
      const already = JSON.parse(localStorage.getItem(confirmedKey) || 'null');
      if (already?.status === 'TERKONFIRMASI') {
        const rest = readPendingCommitSessions().filter((x) => x?.session?.sesi_id !== id);
        localStorage.setItem(PENDING_SESSION_KEY, JSON.stringify(rest));
        setQueue(rest.filter((x) => x?.status === 'PENDING'));
        return;
      }
      const now = new Date().toISOString();
      let weeklyCapRejected = false;
      if (yes) {
        if (Number(session.mode) === 1) {
          const progressKey = 'bbm_mode1_progress_recorded_' + id;
          if (localStorage.getItem(progressKey) !== '1') {
            catatRekap({ id, jenis: 'Belajar', mapel: session.mapel, jumlahSoal: session.jumlah_soal || 0,
              skor: Number(session.hasil?.nilai) || 0, waktu: now,
              menit: Math.round((Number(session.hasil?.waktuDetik) || 0) / 60) });
            const weekDate = new Date(Date.now() + 7 * 60 * 60 * 1000);
            const day = (weekDate.getUTCDay() + 6) % 7;
            weekDate.setUTCDate(weekDate.getUTCDate() - day);
            const week = weekDate.getUTCFullYear() + '-' + String(weekDate.getUTCMonth() + 1).padStart(2, '0') + '-' + String(weekDate.getUTCDate()).padStart(2, '0');
            const key = 'progress-minggu-' + week;
            const keyed = JSON.parse(localStorage.getItem(key) || 'null');
            const legacy = JSON.parse(localStorage.getItem('bbm_weekly_progress_v1') || 'null');
            const prior = keyed?.week === week ? keyed : legacy?.week === week ? legacy : { week, mapel: {}, bonusMapel: {}, totalHadiah: 0, feedback: [], results: [] };
            const code = String(session.mapel_kode || '').toLowerCase();
            // Mode 1 remains in weekly.results for the daily Builder, but never
            // contributes to the Mode 2 weekly subject quota counter.
            prior.results = Array.isArray(prior.results) ? prior.results : [];
            if (!prior.results.some((row: any) => String(row?.mapid || '') === id)) prior.results.push({
              mapel: code, mode: 1, mapid: id, n: session.jumlah_soal, nilai: Number(session.hasil?.nilai) || 0,
              bintang: Number(session.hasil?.bintang) || 0, hint: Number(session.hasil?.hint) || 0,
              hadiah: 0, waktuDetik: Number(session.hasil?.waktuDetik) || 0,
              log: Array.isArray(session.hasil?.log) ? session.hasil.log : [], tanggal: now
            });
            const serialized = JSON.stringify(prior);
            localStorage.setItem(key, serialized); localStorage.setItem('bbm_weekly_progress_v1', serialized);
            localStorage.setItem(progressKey, '1');
          }
        } else {
          const weeklyGate = getWeeklyMode2Gate(localStorage, session.mapel);
          if (!weeklyGate.allowed) {
            weeklyCapRejected = true;
            const rejected = { ...session, status: 'BELUM TERKIRIM', waktu_keputusan: now,
              konfirmasi_via: 'CAP_MINGGUAN_MODE_2', alasan_penolakan: 'CAP_MINGGUAN_MODE_2_3_DARI_3' };
            localStorage.setItem('bbm_uncommitted_session_' + id, JSON.stringify(rejected));
            localStorage.setItem('bbm_active_session_v1', JSON.stringify(rejected));
            showToast('⛔ Sesi Mode 2 ditolak: ' + session.mapel + ' sudah 3/3 minggu ini. Tidak ada kuota atau hadiah yang dicatat. Gunakan Mode 1.');
          } else {
            const counted = potongKuota(session.mapel, id, true);
            if (counted) catatRekap({ id, jenis: 'Belajar', mapel: session.mapel, jumlahSoal: session.jumlah_soal || 0,
              skor: Number(session.hasil?.nilai) || 0, waktu: now,
              menit: Math.round((Number(session.hasil?.waktuDetik) || 0) / 60) });
          }
        }
        if (!weeklyCapRejected) {
          const confirmed = { ...session, status: 'TERKONFIRMASI', waktu_konfirmasi: now, konfirmasi_via: 'KONFIRMASI_PENDING', hasil: session.hasil || {} };
          localStorage.setItem(confirmedKey, JSON.stringify(confirmed));
          try { repairWeeklyQuotaProgress(localStorage); } catch {}
          localStorage.setItem('bbm_active_session_v1', JSON.stringify(confirmed));
          showToast(Number(session.mode) === 1 ? '✅ Progres Mode 1 tercatat tanpa memotong kuota mingguan.' : '✅ Sesi Mode 2 dikonfirmasi; kuota mapel diproses satu kali.');
        }
      } else {
        const uncommitted = { ...session, status: 'BELUM TERKIRIM', waktu_keputusan: now, konfirmasi_via: 'KONFIRMASI_TIDAK' };
        localStorage.setItem('bbm_uncommitted_session_' + id, JSON.stringify(uncommitted));
        localStorage.setItem('bbm_active_session_v1', JSON.stringify(uncommitted));
        showToast('Sesi ditandai BELUM TERKIRIM. Tidak ada kuota atau progres yang dicatat.');
      }
      const rest = readPendingCommitSessions().filter((x) => x?.session?.sesi_id !== id);
      localStorage.setItem(PENDING_SESSION_KEY, JSON.stringify(rest));
      setQueue(rest.filter((x) => x?.status === 'PENDING'));
    } catch { showToast('⚠️ Keputusan sesi belum tersimpan. Coba lagi.'); }
  };
  if (!queue.length) return null;
  const current = queue[0];
  const session = current.session || {};
  const time = new Date(session.dibuat_pada || current.createdAt || Date.now()).toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', hour12: false });
  return <div role="dialog" aria-modal="true" aria-label="Konfirmasi pengiriman sesi" style={{ position: 'fixed', inset: 0, zIndex: 50000, background: 'rgba(3,8,25,.97)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 22 }}>
    <div style={{ width: '100%', maxWidth: 460, background: '#fff', color: '#18213b', borderRadius: 24, padding: 26, textAlign: 'center', boxShadow: '0 24px 80px rgba(0,0,0,.5)' }}>
      <div style={{ fontSize: 42 }}>📨</div><h2 style={{ margin: '8px 0 12px' }}>Konfirmasi laporan</h2>
      <p style={{ fontSize: 18, lineHeight: 1.55 }}>Sesi <strong>{session.mapel || 'Mapel'}</strong> jam <strong>{time}</strong> dengan <strong>{session.jumlah_soal || 0} soal</strong> sudah kirim ke Mami?</p>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 22 }}>
        <button type="button" onClick={() => decide(true)} style={{ minHeight: 52, border: 0, borderRadius: 14, background: '#20b978', color: '#062719', fontWeight: 900, fontSize: 17 }}>Ya</button>
        <button type="button" onClick={() => decide(false)} style={{ minHeight: 52, border: 0, borderRadius: 14, background: '#e8edf5', color: '#25304a', fontWeight: 900, fontSize: 17 }}>Tidak</button>
      </div>
      <p style={{ fontSize: 12, opacity: .65, marginBottom: 0 }}>Sesi tersisa: {queue.length}</p>
    </div>
  </div>;
};

const UpdateNoticeModal: React.FC = () => {
  const { screen, selectedDay } = useAppContext();
  const [notices, setNotices] = useState<string[]>([]);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (screen !== 's-dash' || !selectedDay || visible) return;
    const checkForNotices = () => {
      const pending = getUpdateNotices();
      const now = new Date();
      const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const lastEventNotice = localStorage.getItem('bbm_h2h_event_notice_date_v1');
      const monthDay = `${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const todayEvents = EVENTS.filter((event) => event.tgl === monthDay);
      const eventLines = lastEventNotice === today ? [] : todayEvents.map((event) => `${event.emoji} Hari ini: ${event.nama}`);
      const all = [...pending, ...eventLines];
      if (all.length) {
        setNotices(all);
        setVisible(true);
      }
    };
    checkForNotices();
    const interval = window.setInterval(checkForNotices, 1500);
    return () => window.clearInterval(interval);
  }, [screen, selectedDay, visible]);

  const close = () => {
    clearUpdateNotices();
    try { localStorage.setItem('bbm_h2h_event_notice_date_v1', new Date().toISOString().slice(0, 10)); } catch {}
    setVisible(false);
  };

  if (!visible) return null;
  return (
    <div role="dialog" aria-modal="true" aria-label="Update terbaru" style={{ position: 'fixed', inset: 0, zIndex: 10000, background: 'rgba(10, 18, 35, .88)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
      <div style={{ width: '100%', maxWidth: 440, maxHeight: '85vh', overflowY: 'auto', background: 'var(--card-bg, #fff)', color: 'var(--text, #222)', borderRadius: 24, padding: 24, boxShadow: '0 20px 60px rgba(0,0,0,.35)' }}>
        <div style={{ fontSize: 42, textAlign: 'center' }}>💌</div>
        <h2 style={{ textAlign: 'center', margin: '8px 0' }}>Update Terbaru H2H</h2>
        <p style={{ textAlign: 'center', opacity: .75, marginTop: 0 }}>Ada kabar baru sejak terakhir kamu membuka aplikasi!</p>
        <div style={{ display: 'grid', gap: 10, margin: '20px 0' }}>
          {notices.map((notice, index) => <div key={index} style={{ padding: 14, borderRadius: 14, background: 'rgba(120, 140, 180, .13)', lineHeight: 1.45 }}>{notice}</div>)}
        </div>
        <button className="btn-p" style={{ width: '100%' }} onClick={close}>Tutup dan lanjutkan 💙</button>
      </div>
    </div>
  );
};

// Bersihkan kredit bonus harian lama; bonus mingguan tidak pernah mengubah batas harian 420 menit.
const runOneTimeRecoverySeed = () => {
  try {
    // Jangan bersihkan kredit/bonus lama saat aplikasi dibuka; pertahankan sebagai bukti.
    if (localStorage.getItem('bbm_seed_done_v1') === '1') return;

    // Jangan sentuh ledger yang sudah ada sebelum kondisi perangkat diverifikasi.
    // Seed historis hanya boleh mengisi perangkat yang benar-benar belum punya ledger.
    const existingLedgerRaw = localStorage.getItem('bbm_daily_reward_ledger_v1');
    if (existingLedgerRaw !== null) {
      localStorage.setItem('bbm_seed_done_v1', '1');
      return;
    }

    // Recovery seed tidak pernah membuat/menulis ledger harian saat launch.
    localStorage.setItem('bbm_weekly_bonus_v1', JSON.stringify({
      week: '2026-12-14',
      bonuses: [
        { id: 1, mapel: 'B. Inggris', menit: 30, diambil: false },
        { id: 2, mapel: 'B. Indonesia', menit: 30, diambil: false },
        { id: 3, mapel: 'POTEK', menit: 30, diambil: false },
      ],
      claimed: [],
    }));
    localStorage.setItem('bbm_seed_done_v1', '1');
  } catch (error) {
    console.warn('BBM recovery seed belum berhasil; akan dicoba lagi saat aplikasi dibuka.', error);
  }
};


const HolidayBonusNotice: React.FC = () => {
  const [visible, setVisible] = useState(false);
  const config = getDailyQuotaConfig();
  useEffect(() => {
    if (!config.isHolidayBonus) return;
    try {
      if (localStorage.getItem('bbm_bonus_notice_seen_v1') !== '1') setVisible(true);
    } catch {
      setVisible(true);
    }
  }, []);
  const close = () => {
    try { localStorage.setItem('bbm_bonus_notice_seen_v1', '1'); } catch {}
    setVisible(false);
  };
  if (!visible) return null;
  const dateLabel = (key: string) => new Date(key + 'T00:00:00+07:00').toLocaleDateString('id-ID', {
    timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', year: 'numeric'
  });
  const holidayRange = dateLabel(DAILY_QUOTA_CONFIG.holiday_start_wib) + ' – ' + dateLabel(DAILY_QUOTA_CONFIG.holiday_end_wib);
  const bonusLabel = formatQuotaHours(config.bonusMinutes);
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="holiday-bonus-title" style={{ position: 'fixed', inset: 0, zIndex: 12000, background: 'rgba(8, 14, 35, .94)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
      <div style={{ width: '100%', maxWidth: 480, maxHeight: '90vh', overflowY: 'auto', background: 'var(--card-bg, #fff)', color: 'var(--text, #202944)', borderRadius: 26, padding: 28, boxShadow: '0 24px 70px rgba(0,0,0,.45)', textAlign: 'center' }}>
        <div style={{ fontSize: 56, lineHeight: 1.2 }} aria-hidden="true">🎁</div>
        <h1 id="holiday-bonus-title" style={{ margin: '12px 0', fontSize: 28 }}>🎁 Bonus Libur!</h1>
        <p style={{ fontSize: 17, lineHeight: 1.65, margin: '16px 0 14px' }}>
          🎁 Bonus libur <strong>+{bonusLabel}</strong> per hari selama {holidayRange}. Bonus ini ditampilkan terpisah dari referensi batas harian. Menit main tetap harus didapat dari belajar dulu ya. Periode bonus berakhir 5 Jan 2027.
        </p>
        <DailyQuotaReportInfo />
        <p style={{ fontSize: 12, lineHeight: 1.5, opacity: .72, margin: '12px 0 20px' }}>
          Bonus libur aplikasi tidak mengubah pengaturan Family Link. Mami tetap mengatur batas perangkat secara manual.
        </p>
        <button type="button" className="btn-p" onClick={close} style={{ width: '100%', minHeight: 52, fontSize: 16, fontWeight: 900 }}>Mengerti, Mulai!</button>
      </div>
    </div>
  );
};


const Mode1QuotaExhaustedNotice: React.FC = () => {
  const { go, setCurrentMode } = useAppContext();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const checkQuota = () => {
      const quota = getDailyQuotaState();
      if (Number(quota.remaining) > 0) return;
      const today = getWibDateKey();
      try {
        if (localStorage.getItem(MODE1_QUOTA_NOTICE_SEEN_KEY) !== today) setVisible(true);
      } catch {
        setVisible(true);
      }
    };
    checkQuota();
    const interval = window.setInterval(checkQuota, 1500);
    window.addEventListener('focus', checkQuota);
    window.addEventListener('storage', checkQuota);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', checkQuota);
      window.removeEventListener('storage', checkQuota);
    };
  }, []);

  const dismiss = () => {
    try { localStorage.setItem(MODE1_QUOTA_NOTICE_SEEN_KEY, getWibDateKey()); } catch {}
    setVisible(false);
  };
  const openMode1Builder = () => {
    dismiss();
    setCurrentMode(1);
    go('s-bonus');
  };
  if (!visible) return null;
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="mode1-quota-title" style={{ position: 'fixed', inset: 0, zIndex: 14000, background: 'rgba(5, 10, 28, .96)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
      <div style={{ width: '100%', maxWidth: 460, background: 'var(--card-bg, #fff)', color: 'var(--text, #202944)', borderRadius: 26, padding: 25, textAlign: 'center', boxShadow: '0 24px 70px rgba(0,0,0,.5)' }}>
        <div style={{ fontSize: 54 }} aria-hidden="true">⏰🎁</div>
        <h1 id="mode1-quota-title" style={{ fontSize: 25, margin: '10px 0' }}>Kuota Harian Habis</h1>
        <p style={{ lineHeight: 1.6, margin: '12px 0 18px' }}>Kuota harian Grace sudah mencapai batas. Grace bisa beralih ke <b>Mode 1 (Bonus Time)</b> untuk latihan bebas tanpa kuota mingguan, atau menyusun rekomendasi bonus beberapa mapel untuk ditinjau Mami.</p>
        <button type="button" className="btn-p" onClick={openMode1Builder} style={{ width: '100%', minHeight: 52, fontSize: 16, fontWeight: 900 }}>Buka Mode 1</button>
        <button type="button" className="btn-s" onClick={dismiss} style={{ width: '100%', minHeight: 48, marginTop: 10 }}>Nanti saja</button>
        <div style={{ fontSize: 11, opacity: .68, marginTop: 12 }}>Permintaan bonus hanya rekomendasi. Mami tetap menyetujui dan mengatur Family Link secara manual.</div>
      </div>
    </div>
  );
};

export const App: React.FC = () => {
  const { screen, potongKuota, catatRekap, showToast } = useApp();
  useState(() => { runOneTimeRecoverySeed(); return true; });
  const [activeHtml, setActiveHtml] = useState<string>('');
  useEffect(() => {
    // Ringankan galeri panjang: browser memuat gambar saat mendekati layar.
    const prepareImages = (root: ParentNode) => {
      root.querySelectorAll('img').forEach((img, index) => {
        if (!img.hasAttribute('loading')) img.setAttribute('loading', index < 2 ? 'eager' : 'lazy');
        if (!img.hasAttribute('decoding')) img.setAttribute('decoding', 'async');
      });
    };
    prepareImages(document);
    const observer = new MutationObserver((records) => {
      records.forEach((record) => record.addedNodes.forEach((node) => {
        if (node instanceof HTMLElement) {
          if (node.tagName === 'IMG') {
            if (!node.hasAttribute('loading')) node.setAttribute('loading', 'lazy');
            node.setAttribute('decoding', 'async');
          }
          prepareImages(node);
        }
      }));
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  const [activeQuiz, setActiveQuiz] = useState<
    'hitung' | 'pola' | 'angka' | 'urutan' | 'kata' | 'teka' | null
  >(null);

  return (
    <div className="app">
      {screen !== 's-soal-view' && <Header />}

      {screen === 's-hari' && <HariScreen />}
      {screen === 's-dash' && <DashboardScreen />}
      {screen === 's-mode' && <ModeScreen />}
      {screen === 's-mapel' && <MapelScreen />}
      {screen === 's-soal' && <SoalCountScreen />}
      {screen === 's-metode' && <MetodeScreen />}
      {screen === 's-rincian' && <RincianScreen />}
      {screen === 's-tunggu' && <TungguScreen />}
      {screen === 's-upload' && <UploadSoalScreen onLoadHtml={setActiveHtml} />}
      {screen === 's-soal-view' && <SoalViewScreen htmlContent={activeHtml} />}
      {screen === 's-bank-soal' && <BankSoalScreen />}
      {screen === 's-main' && <MainScreen onOpenQuiz={setActiveQuiz} />}
      {screen === 's-mancing' && <MancingGame />}
      {screen === 's-sasaran' && <SasaranGame />}
      {screen === 's-kotak' && <KotakGame />}
      {screen === 's-roda' && <RodaGame />}
      {screen === 's-bebek' && <TangkapBebekGame />}
      {screen === 's-bola' && <BolaRamalanGame />}
      {screen === 's-klaim' && <KlaimScreen />}
      {screen === 's-ai' && <AIScreen />}
      {screen === 's-ai-aman' && <AIAmanScreen />}
      {screen === 's-laporan' && <LaporanScreen />}
      {screen === 's-rekap' && <RekapScreen />}
      {screen === 's-badge' && <BadgeScreen />}
      {screen === 's-aturan' && <AturanScreen />}
      {screen === 's-tema' && <TemaScreen />}
      {screen === 's-grup' && <GrupScreen />}
      {screen === 's-member' && <MemberScreen />}
      {screen === 's-video' && <VideoScreen />}
      {screen === 's-bonus' && <BonusScreen />}

      {/* Global Modals & Overlays */}
      <QuizGameModal gameType={activeQuiz} onClose={() => setActiveQuiz(null)} />
      <RewardModal />
      <EventModal />
      <LevelUpOverlay />
      <GoodbyeModal />
      <LightboxModal />
      <VideoReelsModal />
      <Toast />
      <UpdateNoticeModal />
      <HolidayBonusNotice />
      <Mode1QuotaExhaustedNotice />
      <MonthlyReportReminder screen={screen} showToast={showToast} />
      <WeeklyReportAuto screen={screen} />
      <MonthlyFeedback screen={screen} />
      <DailyStudyReminder screen={screen} />
      <SessionConfirmationOverlay screen={screen} potongKuota={potongKuota} catatRekap={catatRekap} showToast={showToast} />
    </div>
  );
};
export default App;
