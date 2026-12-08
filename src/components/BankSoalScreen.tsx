import React from 'react';
import { useApp } from '../context/AppContext';
import { bukaWA } from '../utils/whatsapp';

export const BankSoalScreen: React.FC = () => {
  const { go, currentMapel, currentJumlah, showToast } = useApp();
  const mapel = currentMapel || 'B. Indonesia';

  const mintaBankSoal = () => {
    const jumlah = currentJumlah > 0 ? currentJumlah + ' soal' : 'sesuai kebutuhan';
    const pesan = [
      '📚 PERMINTAAN BANK SOAL GRACE',
      '',
      'Mami, Grace ingin meminta bank soal untuk mapel: ' + mapel + '.',
      'Jumlah: ' + jumlah + '.',
      'Gunakan semua tema yang tersedia untuk mapel ini.',
      'Mohon kirim/siapkan bank soal melalui Mami ya.',
      '',
      'Permintaan ini hanya untuk mapel ' + mapel + '.'
    ].join('\n');
    bukaWA(pesan, showToast);
  };

  return (
    <div className="screen" style={{ maxWidth: 620, margin: '0 auto', padding: '18px 16px 32px' }}>
      <div style={{ background: 'linear-gradient(135deg,#514fc2,#9275ed)', color: '#fff', borderRadius: 22, padding: 22, marginBottom: 16 }}>
        <div style={{ fontSize: 12, fontWeight: 900, letterSpacing: 1 }}>MODE BANK SOAL</div>
        <h2 style={{ margin: '9px 0 6px', fontSize: 24 }}>Latihan soal dinonaktifkan</h2>
        <div style={{ fontSize: 14, lineHeight: 1.55, opacity: .94 }}>
          Bank soal di aplikasi sedang dimatikan dulu. Tidak ada soal, kunci jawaban, atau penilaian yang ditampilkan.
        </div>
      </div>

      <div style={{ background: '#fff', border: '1px solid #e9eaf4', borderRadius: 20, padding: 18, marginBottom: 14 }}>
        <div style={{ fontSize: 13, color: '#7b8199', fontWeight: 800 }}>MAPEL YANG DIPILIH</div>
        <div style={{ fontSize: 21, fontWeight: 900, color: '#303957', marginTop: 5 }}>{mapel}</div>
        <div style={{ fontSize: 13, color: '#7b8199', marginTop: 7 }}>
          Jumlah permintaan: {currentJumlah > 0 ? currentJumlah + ' soal' : 'sesuai kebutuhan'} · Semua tema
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
