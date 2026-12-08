import React from 'react';
import { useApp } from '../context/AppContext';
import { bukaWA } from '../utils/whatsapp';
import { suaraKlik } from '../utils/audio';

export const BankSoalScreen: React.FC = () => {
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

  const mapel = currentMapel || 'B. Indonesia';
  const modeNama = currentMode === 1 ? 'Tambah Waktu' : 'Buka Kunci';
  const waktuPengerjaanMenit = Math.max(0, currentJumlah) * 2;
  const labelHadiahWaktu = currentMode === 2 ? '🎁 Hadiah Buka Kunci: ' : '🎁 Hadiah Tambah Waktu: ';

  const mintaBankSoal = () => {
    suaraKlik();
    const now = new Date();
    const hari = now.toLocaleDateString('id-ID', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    const jam = now.toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });

    const aturanMode = currentMode === 1
      ? [
          '📌 ATURAN MODE TAMBAH WAKTU',
          '• Selesaikan latihan sesuai jumlah soal dan waktu yang dipilih.',
          '• Setiap 20 menit belajar menghasilkan 15 menit tabungan waktu.',
          '• Waktu belajar mode ini tidak masuk hitungan batas HP harian 7 jam.',
        ]
      : [
          '📌 ATURAN MODE BUKA KUNCI',
          '• Kerjakan semua soal dengan teliti sampai selesai.',
          '• Nilai harus 100% benar untuk memenuhi syarat buka kunci.',
          '• Setiap soal mendapat waktu 2 menit.',
          '• Total waktu pengerjaan dihitung dari jumlah soal × 2 menit.',
        ];

    const pesan = [
      '💖 BELAJAR BARENG MAMI 💖',
      '📅 Hari: ' + hari,
      '🕐 Jam: ' + jam + ' WIB',
      '',
      '🏫 Hari Belajar: ' + (selectedDay || '-'),
      '🎮 Mode: ' + modeNama,
      '📚 Mapel: ' + mapel,
      '🔢 Soal: ' + (currentJumlah > 0 ? currentJumlah : '-') ,
      labelHadiahWaktu + (currentWaktu || '-'),
      '⏱️ Waktu pengerjaan: ' + (currentJumlah > 0 ? waktuPengerjaanMenit + ' menit (' + currentJumlah + ' soal × 2 menit)' : '-'),
      '📍 Metode: ' + (currentMetode || 'HTML Aplikasi'),
      '',
      ...aturanMode,
      '',
      '📄 Mami, tolong kirim file HTML soal untuk Grace ya 💖',
      '⏳ Grace tunggu minimal 30 menit ya Mami...',
      '',
      '✍️ Dari Grace 💖',
    ].join('\n');

    bukaWA(pesan, showToast);

    localStorage.setItem('menungguSoal', 'true');
    localStorage.setItem('waktuBatasTunggu', String(Date.now() + 30 * 60 * 1000));
    localStorage.setItem('cobaKirimUlang', '0');
    setTimeout(() => go('s-tunggu'), 600);
  };

  return (
    <div className="screen" style={{ maxWidth: 620, margin: '0 auto', padding: '18px 16px 32px' }}>
      <div style={{ background: 'linear-gradient(135deg,#514fc2,#9275ed)', color: '#fff', borderRadius: 22, padding: 22, marginBottom: 16 }}>
        <div style={{ fontSize: 12, fontWeight: 900, letterSpacing: 1 }}>PERMINTAAN BELAJAR GRACE</div>
        <h2 style={{ margin: '9px 0 6px', fontSize: 24 }}>Belajar Bareng Mami 💖</h2>
        <div style={{ fontSize: 14, lineHeight: 1.55, opacity: .94 }}>
          Kirim rincian pilihan belajar Grace ke WhatsApp Mami. Mami akan menyiapkan file HTML soal.
        </div>
      </div>

      <div style={{ background: '#fff', border: '1px solid #e9eaf4', borderRadius: 20, padding: 18, marginBottom: 14 }}>
        <div style={{ fontSize: 13, color: '#7b8199', fontWeight: 800 }}>RINCIAN PERMINTAAN</div>
        <div style={{ fontSize: 16, fontWeight: 900, color: '#303957', marginTop: 8 }}>{mapel}</div>
        <div style={{ fontSize: 13, color: '#7b8199', marginTop: 7 }}>
          {currentJumlah > 0 ? currentJumlah + ' soal · pengerjaan ' + waktuPengerjaanMenit + ' menit' : 'Jumlah soal belum dipilih'} · hadiah {currentWaktu || 'belum dipilih'} · Mode {modeNama}
        </div>
      </div>

      <button
        type="button"
        onClick={mintaBankSoal}
        style={{ width: '100%', minHeight: 54, border: 0, borderRadius: 16, padding: 14, background: 'linear-gradient(115deg,#6559d7,#9275ed)', color: '#fff', fontWeight: 900, fontSize: 15, cursor: 'pointer' }}
      >
        📲 Kirim Permintaan ke WhatsApp Mami
      </button>

      <button
        type="button"
        className="btn-s back-button-floating"
        onClick={() => go('s-metode')}
        style={{ width: '100%', marginTop: 10 }}
      >
        ← Kembali
      </button>
    </div>
  );
};
