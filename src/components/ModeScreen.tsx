import React from 'react';
import { useApp } from '../context/AppContext';
import { suaraKlik } from '../utils/audio';

const DAILY_REWARD_KEY = 'bbm_daily_reward_ledger_v1';
const getDailyQuota = () => {
  const d = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const date = d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
  let ledger: any = null;
  try { ledger = JSON.parse(localStorage.getItem(DAILY_REWARD_KEY) || 'null'); } catch {}
  const used = ledger?.date === date ? Math.min(420, Math.max(0, Number(ledger.total) || 0)) : 0;
  const remaining = Math.max(0, 420 - used);
  return { remaining, maxQuestions: Math.floor(remaining / 6) };
};

export const ModeScreen: React.FC = () => {
  const { go, setCurrentMode } = useApp();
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
