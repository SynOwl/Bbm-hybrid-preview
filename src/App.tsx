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


const SessionConfirmationOverlay: React.FC<{ screen: string; potongKuota: (mapel: string, sesiId?: string) => boolean; catatRekap: (item: any) => void; showToast: (message: string) => void }> = ({ screen, potongKuota, catatRekap, showToast }) => {
  const [session, setSession] = useState<any>(null);

  useEffect(() => {
    if (screen === 's-soal-view') { setSession(null); return; }
    try {
      const raw = localStorage.getItem('bbm_session_ready_confirmation_v1');
      setSession(raw ? JSON.parse(raw) : null);
    } catch { setSession(null); }
  }, [screen]);

  const confirmSent = () => {
    if (!session?.sesi_id || !session?.mapel) {
      showToast('⚠️ Data sesi tidak lengkap. Kuota belum dihitung.');
      return;
    }
    const counted = potongKuota(session.mapel, session.sesi_id);
    if (!counted) {
      showToast('Sesi ini sudah pernah dihitung atau gagal disimpan. Tidak ada pemotongan ulang.');
      return;
    }
    const confirmedAt = new Date().toISOString();
    const confirmed = { ...session, status: 'TERKONFIRMASI', waktu_konfirmasi: confirmedAt, laporan_wa_dikonfirmasi: true };
    const hasil = session.hasil || {};
    const skor = Number(hasil.skor_percobaan_pertama ?? hasil.skor ?? hasil.score ?? 0);
    const menit = Number(hasil.waktu_pengerjaan_menit ?? hasil.waktuMenit ?? 0);
    catatRekap({ id: session.sesi_id, jenis: 'Belajar', mapel: session.mapel, jumlahSoal: session.jumlah_soal || 0, skor, menit, waktu: confirmedAt });
    try {
      localStorage.setItem('bbm_confirmed_session_' + session.sesi_id, JSON.stringify(confirmed));
      localStorage.setItem('bbm_active_session_v1', JSON.stringify(confirmed));
      localStorage.removeItem('bbm_session_ready_confirmation_v1');
    } catch {}
    setSession(null);
    showToast('✅ Konfirmasi tersimpan. Satu sesi masuk hitungan kuota ' + session.mapel + '.');
  };

  if (!session || screen === 's-soal-view') return null;
  return (
    <div role="dialog" aria-modal="true" aria-label="Konfirmasi hasil latihan" style={{ position: 'fixed', inset: 0, zIndex: 20000, background: 'linear-gradient(145deg,#17132d,#30204d)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 22 }}>
      <div style={{ width: '100%', maxWidth: 460, borderRadius: 26, padding: 24, background: 'rgba(255,255,255,.09)', border: '1px solid rgba(255,255,255,.18)', boxShadow: '0 24px 70px rgba(0,0,0,.35)' }}>
        <div style={{ textAlign: 'center', fontSize: 42 }}>💖</div>
        <h2 style={{ textAlign: 'center', margin: '8px 0 6px', color: '#ffe29a' }}>Konfirmasi Hasil Latihan</h2>
        <p style={{ textAlign: 'center', lineHeight: 1.55, opacity: .92 }}>Grace, sebelum lanjut, pastikan laporan hasil latihan ini sudah dikirim ke WhatsApp Mami.</p>
        <div style={{ borderRadius: 16, padding: 16, background: 'rgba(0,0,0,.2)', lineHeight: 1.8, margin: '18px 0' }}>
          <b>Mapel:</b> {session.mapel}<br />
          <b>Jumlah soal:</b> {session.jumlah_soal || '-'}<br />
          <b>ID sesi:</b> {session.sesi_id}<br />
          <b>Status:</b> Menunggu konfirmasi<br />
          <b>Kuota:</b> Belum dihitung
        </div>
        <button type="button" onClick={confirmSent} style={{ width: '100%', minHeight: 54, border: 0, borderRadius: 16, padding: 14, background: 'linear-gradient(115deg,#f5c95b,#e7a72f)', color: '#281c37', fontWeight: 900, fontSize: 16, cursor: 'pointer' }}>
          ✓ Saya Sudah Kirim ke Mami
        </button>
        <p style={{ textAlign: 'center', fontSize: 11, opacity: .72, marginBottom: 0 }}>Kuota baru dihitung setelah Grace menekan tombol ini. Konfirmasi merupakan pernyataan Grace; aplikasi tidak dapat memeriksa status kirim WhatsApp secara langsung.</p>
      </div>
    </div>
  );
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

export const App: React.FC = () => {
  const { screen, potongKuota, catatRekap, showToast } = useApp();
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
      <SessionConfirmationOverlay screen={screen} potongKuota={potongKuota} catatRekap={catatRekap} showToast={showToast} />
    </div>
  );
};
export default App;
