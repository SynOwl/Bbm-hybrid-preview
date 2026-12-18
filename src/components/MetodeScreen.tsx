import React from 'react';
import { useApp } from '../context/AppContext';
import { suaraKlik } from '../utils/audio';

export const MetodeScreen: React.FC = () => {
  const { go, currentMode, currentMapel, setCurrentMetode } = useApp();
  const handleSelect = () => {
    suaraKlik();
    setCurrentMetode('HTML Aplikasi');
    const mapel = String(currentMapel || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
    const isBindo = mapel === 'b indonesia' || mapel === 'bahasa indonesia' || mapel.includes('bahasa indonesia');
    const isBing = mapel === 'b inggris' || mapel === 'bahasa inggris' || mapel.includes('bahasa inggris');
    const todayWIB = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
    go(isBing || (isBindo && todayWIB >= '2026-12-21') ? 's-bank-soal' : currentMode === 1 ? 's-rincian' : 's-bank-soal');
  };
  return (
    <div className="screen">
      <div className="head">💖 Metode Belajar</div>
      <div className="opt-item" onClick={handleSelect}>
        <div className="o-icon">📱</div>
        <div>
          <div className="o-title">HTML Aplikasi</div>
          <div className="o-sub">Periksa bank soal GitHub terlebih dahulu · WhatsApp hanya cadangan</div>
        </div>
      </div>
      <button className="btn-s back-button-floating" onClick={() => { suaraKlik(); go('s-soal'); }}>← Kembali</button>
    </div>
  );
};
