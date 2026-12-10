import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { MODE1_OPTIONS, MODE2_OPTIONS } from '../data/constants';
import { suaraKlik } from '../utils/audio';

export const SoalCountScreen: React.FC = () => {
  const { go, currentMode, setCurrentJumlah, setCurrentWaktu, setCurrentMetode } = useApp();
  const [pilihan, setPilihan] = useState<{ soal: number; waktu: string } | null>(null);
  const options = currentMode === 1 ? MODE1_OPTIONS : MODE2_OPTIONS;

  const handleSelect = (soal: number, waktu: string) => {
    suaraKlik();
    setPilihan({ soal, waktu });
  };

  const konfirmasiPilihan = () => {
    if (!pilihan) return;
    suaraKlik();
    setCurrentJumlah(pilihan.soal);
    setCurrentWaktu(pilihan.waktu);
    setCurrentMetode('HTML Aplikasi');
    setPilihan(null);
    go(currentMode === 1 ? 's-rincian' : 's-bank-soal');
  };

  return (
    <div className="screen">
      <div className="head">💖 Mau berapa soal?</div>
      <div>
        {options.map((opt) => (
          <div
            key={opt.soal}
            className="opt-item"
            onClick={() => handleSelect(opt.soal, opt.waktu)}
          >
            <div className="o-icon">🔢</div>
            <div>
              <div className="o-title">{opt.soal} soal</div>
              <div className="o-sub">≈ {opt.waktu}</div>
            </div>
          </div>
        ))}
      </div>

      {pilihan && <div role="dialog" aria-modal="true" aria-labelledby="konfirmasi-jumlah-title" style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(20,18,45,.72)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
        <div style={{ width: '100%', maxWidth: 380, background: '#fff', color: '#303957', borderRadius: 22, padding: 22, boxShadow: '0 16px 50px rgba(0,0,0,.25)' }}>
          <div style={{ fontSize: 30, textAlign: 'center' }}>📝</div>
          <h3 id="konfirmasi-jumlah-title" style={{ textAlign: 'center', margin: '8px 0' }}>Yakin pilih {pilihan.soal} soal?</h3>
          <p style={{ textAlign: 'center', lineHeight: 1.5, fontSize: 14 }}>Kamu akan mengerjakan <b>{pilihan.soal} soal</b>. Periksa dulu, ya!</p>
          <p style={{ textAlign: 'center', lineHeight: 1.5, fontSize: 13, color: '#9a4b35' }}>Kalau sudah tekan “Ya, mulai”, jumlah soal tidak bisa diganti saat sesi berjalan. Kalau mau ganti, tekan “Pilih lagi”.</p>
          <button type="button" className="btn-s" onClick={konfirmasiPilihan} style={{ width: '100%', marginTop: 8 }}>✅ Ya, mulai belajar</button>
          <button type="button" className="btn-s" onClick={() => { suaraKlik(); setPilihan(null); }} style={{ width: '100%', marginTop: 8, background: '#f1f1f7', color: '#4b4b65' }}>↩ Pilih lagi</button>
        </div>
      </div>}

      <button
        className="btn-s back-button-floating"
        onClick={() => {
          suaraKlik();
          go('s-mapel');
        }}
      >
        ← Kembali
      </button>
    </div>
  );
};
