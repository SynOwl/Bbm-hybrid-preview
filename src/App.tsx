import React, { useEffect, useState } from 'react';
import { useApp } from './context/AppContext';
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


const SessionConfirmationOverlay: React.FC<{ screen: string; potongKuota: (mapel: string, sesiId?: string) => boolean; catatRekap: (item: any) => void; showToast: (message: string) => void }> = ({ screen, potongKuota, catatRekap, showToast }) => {
  useEffect(() => {
    // Konfirmasi sesi hanya boleh dilakukan lewat tindakan eksplisit Grace.
    // Jangan mengubah/menghapus bbm_session_ready_confirmation_v1 saat mount.
    void screen; void potongKuota; void catatRekap; void showToast;
  }, [screen, potongKuota, catatRekap, showToast]);

  return null;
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
      <MonthlyReportReminder screen={screen} showToast={showToast} />
      <WeeklyReportAuto screen={screen} />
      <MonthlyFeedback screen={screen} />
      <DailyStudyReminder screen={screen} />
      <SessionConfirmationOverlay screen={screen} potongKuota={potongKuota} catatRekap={catatRekap} showToast={showToast} />
    </div>
  );
};
export default App;
