import React from 'react';
import { useApp } from '../context/AppContext';
import { suaraKlik } from '../utils/audio';
import { bukaWA } from '../utils/whatsapp';

export const RincianScreen: React.FC = () => {
  const {
    go,
    selectedDay,
    currentMode,
    currentMapel,
    currentJumlah,
    currentWaktu,
    currentMetode,
    showToast,
  } = useApp();

  const handleKirimKeMami = () => {
    suaraKlik();
    const now = new Date();
    const hari = now.toLocaleDateString('id-ID', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    const jam = now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });

    let pesan = '💖 BELAJAR BARENG MAMI 💖\n';
    pesan += '📅 Hari: ' + hari + '\n';
    pesan += '🕐 Jam: ' + jam + ' WIB\n\n';
    const mapelUntukWA = currentMapel === 'PABD' ? 'PABD — Kristen' : currentMapel;
    pesan += '🏫 Hari Belajar: ' + selectedDay + '\n';
    pesan += '🎓 Kelas: 4 SD\n';
    pesan += '📘 Kurikulum: Kurikulum Merdeka (acuan nasional)\n';
    pesan += '🎮 Mode: ' + (currentMode === 1 ? 'Tambah Waktu' : 'Buka Kunci') + '\n';
    pesan += '📚 Mapel: ' + mapelUntukWA + '\n';
    pesan += '🔢 Soal: ' + currentJumlah + '\n';
    pesan += (currentMode === 2 ? '🎁 Hadiah Buka Kunci: ' : '🎁 Hadiah Tambah Waktu: ') + currentWaktu + '\n';
    if (currentMode === 1) {
      pesan += '\n📌 ATURAN MODE 1 — TAMBAH WAKTU HP\n';
      pesan += '• Pilihan Mode 1: 5–60 soal, hadiah tambah waktu 5 menit per soal.\n';
      pesan += '• Waktu pengerjaan dihitung terpisah: 2 menit per soal.\n';
      pesan += '• Waktu tambahan tidak masuk hitungan batas penggunaan HP 7 jam harian.\n';
    }
    pesan += '⏱️ Waktu pengerjaan: ' + (currentJumlah > 0 ? (currentJumlah * 2) + ' menit (' + currentJumlah + ' soal × 2 menit)' : '-') + '\n';
    pesan += '📍 Metode: ' + currentMetode + '\n';

    if (currentMetode.startsWith('HTML')) {
      pesan += '\n📄 Mami, tolong kirim file HTML soal untuk Grace ya 💖\n';
      pesan += '⏳ Grace tunggu minimal 1 jam ya Mami...\n';
    }
    pesan += '\n✍️ Dari Grace 💖\n\n';

    bukaWA(pesan, showToast);

    if (currentMetode.startsWith('HTML')) {
      localStorage.setItem('menungguSoal', 'true');
      localStorage.setItem('waktuBatasTunggu', String(Date.now() + 60 * 60 * 1000));
      localStorage.setItem('cobaKirimUlang', '0');
      setTimeout(() => {
        go('s-tunggu');
      }, 600);
    }
  };

  return (
    <div className="screen">
      <div className="head">💖 Rincian Lengkap</div>
      <div className="info">
        <b>📅 Hari:</b> {selectedDay || '-'}<br />
        <b>🎮 Mode:</b> {currentMode === 1 ? 'Tambah Waktu' : 'Buka Kunci'}<br />
        <b>📚 Mapel:</b> {currentMapel || '-'}<br />
        <b>🔢 Soal:</b> {currentJumlah ? `${currentJumlah} soal` : '-'}<br />
        <b>🎁 {currentMode === 2 ? 'Hadiah Buka Kunci' : 'Hadiah Tambah Waktu'}:</b> {currentWaktu || '-'}<br />
        <b>⏱️ Waktu pengerjaan:</b> {currentJumlah > 0 ? `${currentJumlah * 2} menit (${currentJumlah} soal × 2 menit)` : '-'}<br />
        <b>📍 Metode:</b> {currentMetode || '-'}
      </div>

      <button className="btn-p" onClick={handleKirimKeMami}>
        💬 Kirim ke WhatsApp Mami
      </button>

      <button
        className="btn-s back-button-floating"
        onClick={() => {
          suaraKlik();
          go('s-metode');
        }}
      >
        ← Kembali
      </button>
    </div>
  );
};
