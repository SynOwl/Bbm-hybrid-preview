import React, { useState } from 'react';
import { useApp } from '../context/AppContext';

type DayStatus = 'Hari Sekolah' | 'Hari Libur' | 'Libur Sekolah' | '';

export const HariScreen: React.FC = () => {
  const { pilihHari } = useApp();
  const [status, setStatus] = useState<DayStatus>('');
  const [reason, setReason] = useState('Izin');
  const [ibadah, setIbadah] = useState('');
  const [ibadahTime, setIbadahTime] = useState('');
  const [kegiatan, setKegiatan] = useState('');
  const todayFormatted = new Date().toLocaleDateString('id-ID', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  });

  const submit = () => {
    const note = {
      date: new Date().toLocaleDateString('en-CA'),
      status: status || '',
      reason: status === 'Libur Sekolah' ? reason : '',
      ibadah: ibadah.trim(),
      ibadahTime: ibadahTime.trim(),
      kegiatan: kegiatan.trim(),
      updatedAt: new Date().toISOString(),
    };
    try { localStorage.setItem('bbm_daily_activity_note_v1', JSON.stringify(note)); } catch {}
    pilihHari(status === 'Libur Sekolah' ? 'Libur Sekolah (' + reason + ')' : status || 'Belum dicatat');
  };

  return (
    <div className="screen">
      <div className="greet">
        <span className="icons">💖🩵💖</span>
        <h1>Hai Grace!</h1>
        <p>Catat kegiatan hari ini, ya.</p>
        <div className="date">{todayFormatted}</div>
      </div>
      <div className="card" style={{ padding: 16, marginBottom: 14 }}>
        <h2 style={{ marginTop: 0 }}>📅 Status Hari Ini</h2>
        <div style={{ display: 'grid', gap: 9 }}>
          {(['Hari Sekolah', 'Hari Libur', 'Libur Sekolah'] as DayStatus[]).map((item) => (
            <button type="button" key={item} onClick={() => setStatus(item)}
              style={{ padding: 13, borderRadius: 13, border: status === item ? '2px solid #6559d7' : '1px solid #ccd2df', background: status === item ? '#f0edff' : '#fff', textAlign: 'left', fontWeight: 800 }}>
              {item === 'Hari Sekolah' ? '🏫 ' : item === 'Hari Libur' ? '🎈 ' : '📚 '}{item}
            </button>
          ))}
        </div>
        {status === 'Libur Sekolah' && (
          <div style={{ marginTop: 12 }}>
            <label>Alasan libur</label>
            <select value={reason} onChange={(e) => setReason(e.target.value)} style={{ width: '100%', padding: 11, marginTop: 6 }}>
              <option>Izin</option><option>Sekolah diliburkan</option><option>Sakit</option>
            </select>
          </div>
        )}
      </div>
      <div className="card" style={{ padding: 16, marginBottom: 14 }}>
        <h2 style={{ marginTop: 0 }}>🙏 Ibadah Gereja (opsional)</h2>
        <label>Jenis ibadah</label>
        <input value={ibadah} onChange={(e) => setIbadah(e.target.value)} placeholder="Contoh: Sekolah Minggu"
          style={{ width: '100%', boxSizing: 'border-box', padding: 11, marginTop: 6 }} />
        <label style={{ display: 'block', marginTop: 10 }}>Jam ibadah (opsional)</label>
        <input value={ibadahTime} onChange={(e) => setIbadahTime(e.target.value)} placeholder="Contoh: 09.00-10.30"
          style={{ width: '100%', boxSizing: 'border-box', padding: 11, marginTop: 6 }} />
      </div>
      <div className="card" style={{ padding: 16, marginBottom: 14 }}>
        <h2 style={{ marginTop: 0 }}>⛪ Kegiatan Gereja (opsional)</h2>
        <input value={kegiatan} onChange={(e) => setKegiatan(e.target.value)} placeholder="Contoh: Paduan suara anak"
          style={{ width: '100%', boxSizing: 'border-box', padding: 11, marginTop: 6 }} />
      </div>
      <button type="button" onClick={submit} style={{ width: '100%', padding: 15, borderRadius: 14, fontWeight: 900 }}>
        Simpan Catatan & Lanjut
      </button>
    </div>
  );
};
