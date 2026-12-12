import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';

type Note = { date: string; status: string; reason?: string; ibadah?: string; ibadahTime?: string; kegiatan?: string; updatedAt?: string };
const NOTE_KEY = 'bbm_daily_activity_note_v1';
const NOTES_KEY = 'bbm_daily_activity_notes_v1';
const todayKey = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0'); };
const readToday = (): Note => {
  try {
    const date = todayKey();
    const all = JSON.parse(localStorage.getItem(NOTES_KEY) || '{}');
    if (all && all[date]) return all[date];
    const legacy = JSON.parse(localStorage.getItem(NOTE_KEY) || 'null');
    if (legacy?.date === date) return legacy;
  } catch {}
  return { date: todayKey(), status: '', ibadah: '', ibadahTime: '', kegiatan: '', reason: '' };
};

export const HariScreen: React.FC = () => {
  const { pilihHari } = useApp();
  const [note, setNote] = useState<Note>(readToday);
  const todayFormatted = new Date().toLocaleDateString('id-ID', { weekday:'long', day:'numeric', month:'long', year:'numeric' });

  useEffect(() => { setNote(readToday()); }, []);
  const save = (patch: Partial<Note>) => {
    const next = { ...note, ...patch, date: todayKey(), updatedAt: new Date().toISOString() };
    setNote(next);
    try {
      const all = JSON.parse(localStorage.getItem(NOTES_KEY) || '{}');
      all[next.date] = next;
      localStorage.setItem(NOTES_KEY, JSON.stringify(all));
      localStorage.setItem(NOTE_KEY, JSON.stringify(next));
    } catch {}
  };
  const pilihKartu = (status: string) => {
    const patch: Partial<Note> = { status, reason: '' };
    if (status === 'Ibadah Gereja') patch.ibadah = 'Ibadah Gereja';
    if (status === 'Kegiatan Gereja') patch.kegiatan = 'Kegiatan Gereja';
    if (status !== 'Ibadah Gereja') patch.ibadah = '';
    if (status !== 'Kegiatan Gereja') patch.kegiatan = '';
    save(patch);
    pilihHari(status);
  };
  const cardStyle = (active: boolean): React.CSSProperties => ({ width:'100%', display:'flex', alignItems:'center', gap:12, textAlign:'left', padding:'16px 15px', borderRadius:18, border: active ? '2px solid #6559d7' : '1px solid rgba(130,145,180,.35)', background: active ? 'rgba(101,89,215,.15)' : 'rgba(255,255,255,.08)', color:'inherit', fontWeight:850, fontSize:15, cursor:'pointer' });
  return (
    <div className="screen">
      <div className="greet">
        <span className="icons">💖🩵💖</span>
        <h1>Hai Grace!</h1>
        <p>Pilih kartu kegiatan hari ini, ya.</p>
        <div className="date">{todayFormatted}</div>
      </div>
      <div style={{ display:'grid', gap:11 }}>
        <button type="button" style={cardStyle(note.status === 'Hari Sekolah')} onClick={() => pilihKartu('Hari Sekolah')}>
          <span style={{fontSize:27}}>🏫</span><span><b>Hari Sekolah</b><small style={{display:'block',opacity:.7,fontWeight:500}}>Senin–Jumat</small></span>
        </button>
        <button type="button" style={cardStyle(note.status === 'Hari Libur')} onClick={() => pilihKartu('Hari Libur')}>
          <span style={{fontSize:27}}>🎈</span><span><b>Hari Libur</b><small style={{display:'block',opacity:.7,fontWeight:500}}>Tanggal merah / libur</small></span>
        </button>
        <button type="button" style={cardStyle(note.status === 'Ibadah Gereja')} onClick={() => pilihKartu('Ibadah Gereja')}>
          <span style={{fontSize:27}}>🙏</span><span><b>Ibadah Gereja</b><small style={{display:'block',opacity:.7,fontWeight:500}}>Pilih untuk masuk</small></span>
        </button>
        <button type="button" style={cardStyle(note.status === 'Kegiatan Gereja')} onClick={() => pilihKartu('Kegiatan Gereja')}>
          <span style={{fontSize:27}}>⛪</span><span><b>Kegiatan Gereja</b><small style={{display:'block',opacity:.7,fontWeight:500}}>Pilih untuk masuk</small></span>
        </button>
        <button type="button" style={cardStyle(note.status === 'Libur Sekolah')} onClick={() => pilihKartu('Libur Sekolah')}>
          <span style={{fontSize:27}}>📚</span><span><b>Libur Sekolah</b><small style={{display:'block',opacity:.7,fontWeight:500}}>Pilih untuk masuk</small></span>
        </button>
      </div>
      <p style={{fontSize:12,opacity:.65,textAlign:'center',marginTop:14}}>Ketuk satu kartu untuk langsung masuk ke halaman utama.</p>
    </div>
  );
};
