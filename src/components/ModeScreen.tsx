import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { suaraKlik } from '../utils/audio';
import { getDailyQuotaState } from '../utils/dailyLedger';
import { archiveActiveSession, expireStaleActiveSession, readActiveSession } from '../utils/activeSession';

const getDailyQuota = () => getDailyQuotaState();

export const ModeScreen: React.FC = () => {
  const { go, setCurrentMode } = useApp();
  const [activeSession, setActiveSession] = useState<any>(null);
  useEffect(() => {
    const refreshActiveSession = () => {
      expireStaleActiveSession();
      setActiveSession(readActiveSession());
    };
    refreshActiveSession();
    window.addEventListener('focus', refreshActiveSession);
    return () => window.removeEventListener('focus', refreshActiveSession);
  }, []);
  const handleDiscardActiveSession = () => {
    if (!window.confirm('Buang sesi aktif yang belum terkonfirmasi dan simpan ke arsip? Sesi ini tidak akan dihitung selesai.')) return;
    if (archiveActiveSession('DIBUANG_MANUAL')) setActiveSession(null);
  };
  const dailyQuota = getDailyQuota();
  const mode2Locked = dailyQuota.maxQuestions < 5;

  const handleSelect = (mode: number) => {
    if (mode === 2 && getDailyQuota().maxQuestions < 5) return;
    suaraKlik();
    setCurrentMode(mode);
    go('s-mapel');
  };

  return (
    <div className="screen">
      <div className="head">💖 Menu Pakai HP</div>
      {activeSession?.status === 'BERJALAN' && <div style={{ background: '#fff8e8', border: '1px solid #d6a84b', borderRadius: 12, padding: 12, marginBottom: 12, color: '#303957' }}>
        <b>⏳ Ada sesi aktif yang belum terkonfirmasi.</b>
        <div style={{ fontSize: 12, overflowWrap: 'anywhere', margin: '6px 0' }}>{activeSession.sesi_id}</div>
        <button type="button" className="btn-s" onClick={handleDiscardActiveSession} style={{ width: '100%' }}>🗂️ Buang sesi aktif dan arsipkan</button>
      </div>}
      <div className="opt-item" onClick={() => handleSelect(1)}>
        <div className="o-icon">⏱️</div>
        <div>
          <div className="o-title">1. TAMBAH WAKTU HP</div>
          <div className="o-sub">Tidak masuk hitungan 7 jam harian</div>
        </div>
      </div>

      <div className="opt-item" onClick={() => handleSelect(2)} aria-disabled={mode2Locked} style={mode2Locked ? { opacity: 0.45, filter: 'grayscale(1)', cursor: 'not-allowed', pointerEvents: 'none' } : undefined}>
        <div className="o-icon">🔒</div>
        <div>
          <div className="o-title">2. BUKA KUNCI HP</div>
          <div className="o-sub">{mode2Locked ? '🔒 Terkunci · kuota harian tidak cukup' : 'Harus 100% benar'}</div>
        </div>
      </div>
      {mode2Locked && <div style={{ background: '#fff0f0', border: '1px solid #f3b6b6', borderRadius: 14, padding: 13, marginTop: 10, color: '#303957', lineHeight: 1.5 }}>
        {dailyQuota.remaining < 6
          ? <>🔒 <b>Mode Buka Kunci terkunci hari ini.</b><br />Kuota harian 7 jam sudah terpakai semua. Besok bisa main lagi ya Grace! 🐰</>
          : <>Sisa kuota {dailyQuota.remaining} menit belum cukup untuk sesi minimal 5 soal (30 menit).</>}
        <button type="button" className="btn-s" onClick={() => go('s-dash')} style={{ width: '100%', marginTop: 10 }}>🏠 Kembali ke Beranda</button>
      </div>}

      <button
        className="btn-s back-button-floating"
        onClick={() => {
          suaraKlik();
          go('s-dash');
        }}
      >
        ← Kembali
      </button>
    </div>
  );
};
