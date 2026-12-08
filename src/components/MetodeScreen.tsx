import React from 'react';
import { useApp } from '../context/AppContext';
import { suaraKlik } from '../utils/audio';

export const MetodeScreen: React.FC = () => {
  const { go, setCurrentMetode } = useApp();

  const handleSelect = () => {
    suaraKlik();
    setCurrentMetode('HTML Aplikasi');
    go('s-bank-soal');
  };

  return (
    <div className="screen">
      <div className="head">💖 Metode Belajar</div>
      <div className="opt-item" onClick={handleSelect}>
        <div className="o-icon">📱</div>
        <div>
          <div className="o-title">HTML Aplikasi</div>
          <div className="o-sub">Bank soal aplikasi sedang nonaktif · Permintaan dikirim ke WhatsApp Mami</div>
        </div>
      </div>

      <button
        className="btn-s back-button-floating"
        onClick={() => {
          suaraKlik();
          go('s-soal');
        }}
      >
        ← Kembali
      </button>
    </div>
  );
};
