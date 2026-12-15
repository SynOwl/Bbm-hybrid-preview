import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';

type Note = { date: string; status: string; reason?: string; ibadah?: string; ibadahTime?: string; kegiatan?: string; updatedAt?: string };
type MenuType = 'Libur Sekolah' | 'Kegiatan Gereja' | 'Ibadah Gereja' | null;
const NOTE_KEY = 'bbm_daily_activity_note_v1';
const NOTES_KEY = 'bbm_daily_activity_notes_v1';
const LIBUR_OPTIONS = ['Sakit', 'Izin', 'Sekolah diliburkan', 'Keperluan keluarga', 'Lainnya'];
const KEGIATAN_OPTIONS = ['Latihan', 'Latihan musik', 'Latihan paduan suara', 'Persiapan acara', 'Pelayanan', 'Rapat', 'Lainnya'];
const IBADAH_OPTIONS = ['Sekolah Minggu', 'Ibadah Umum', 'Ibadah Raya', 'Persekutuan Doa', 'Kebaktian Khusus', 'Lainnya'];
const todayKey = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0'); };
const isWeekday = () => { const day = new Date().getDay(); return day >= 1 && day <= 5; };
const readToday = (): Note => {
  try {
    const date = todayKey();
    const all = JSON.parse(localStorage.getItem(NOTES_KEY) || '{}');
    if (all && all[date]) { const saved = all[date]; if (saved.status === 'Ibadah Gereja') return { ...saved, status: '', ibadah: saved.ibadah || 'Ibadah Gereja' }; if (saved.status === 'Kegiatan Gereja') return { ...saved, status: '', kegiatan: saved.kegiatan || 'Kegiatan Gereja' }; return saved; }
    const legacy = JSON.parse(localStorage.getItem(NOTE_KEY) || 'null');
    if (legacy?.date === date) { if (legacy.status === 'Ibadah Gereja') return { ...legacy, status: '', ibadah: legacy.ibadah || 'Ibadah Gereja' }; if (legacy.status === 'Kegiatan Gereja') return { ...legacy, status: '', kegiatan: legacy.kegiatan || 'Kegiatan Gereja' }; return legacy; }
  } catch {}
  return { date: todayKey(), status: '', ibadah: '', ibadahTime: '', kegiatan: '', reason: '' };
};

export const HariScreen: React.FC = () => {
  const { pilihHari } = useApp();
  const [note, setNote] = useState<Note>(readToday);
  const [openMenu, setOpenMenu] = useState<MenuType>(null);
  const [selectedReason, setSelectedReason] = useState('');
  const [selectedActivity, setSelectedActivity] = useState('');
  const [selectedWorship, setSelectedWorship] = useState('');
  const [manualText, setManualText] = useState('');
  const todayFormatted = new Date().toLocaleDateString('id-ID', { weekday:'long', day:'numeric', month:'long', year:'numeric' });
  const weekday = isWeekday();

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
    const patch: Partial<Note> = { status, reason: status === 'Libur Sekolah' ? note.reason : '' };
    save(patch);
    pilihHari(status);
  };
  const bukaMenu = (menu: Exclude<MenuType, null>) => {
    setOpenMenu(openMenu === menu ? null : menu);
    setManualText('');
    if (menu === 'Libur Sekolah') setSelectedReason(note.reason || '');
    if (menu === 'Kegiatan Gereja') setSelectedActivity(note.kegiatan || '');
    if (menu === 'Ibadah Gereja') setSelectedWorship(note.ibadah || '');
  };
  const simpanMenu = () => {
    if (openMenu === 'Libur Sekolah') {
      if (!selectedReason) return;
      const detail = [selectedReason, manualText.trim()].filter(Boolean).join(' — ');
      save({ status: 'Libur Sekolah', reason: detail });
      pilihHari('Libur Sekolah — ' + detail);
    } else if (openMenu === 'Kegiatan Gereja') {
      if (!selectedActivity) return;
      const detail = [selectedActivity, manualText.trim()].filter(Boolean).join(' — ');
      save({ kegiatan: detail });
      pilihHari('Kegiatan Gereja — ' + detail);
    } else if (openMenu === 'Ibadah Gereja') {
      if (!selectedWorship) return;
      const detail = [selectedWorship, manualText.trim()].filter(Boolean).join(' — ');
      save({ ibadah: detail });
      pilihHari('Ibadah Gereja — ' + detail);
    }
    setOpenMenu(null);
  };
  const cardStyle = (active: boolean): React.CSSProperties => ({ width:'100%', display:'flex', alignItems:'center', gap:12, textAlign:'left', padding:'16px 15px', borderRadius:18, border: active ? '2px solid #6559d7' : '1px solid rgba(130,145,180,.35)', background: active ? 'rgba(101,89,215,.15)' : 'rgba(255,255,255,.08)', color:'inherit', fontWeight:850, fontSize:15, cursor:'pointer' });
  const optionStyle = (active: boolean): React.CSSProperties => ({ padding:'10px 12px', borderRadius:12, border: active ? '2px solid #6559d7' : '1px solid rgba(130,145,180,.35)', background: active ? 'rgba(101,89,215,.18)' : 'rgba(255,255,255,.06)', color:'inherit', fontWeight:700, cursor:'pointer', textAlign:'left' });
  const menuPanel = (title: string, options: string[], selected: string, setSelected: (value: string) => void) => (
    <div style={{ marginTop:9, padding:14, borderRadius:16, border:'1px solid rgba(130,145,180,.3)', background:'rgba(255,255,255,.045)' }}>
      <b style={{display:'block', marginBottom:10}}>{title}</b>
      <div style={{display:'grid', gridTemplateColumns:'repeat(2, minmax(0, 1fr))', gap:8}}>
        {options.map(option => <button key={option} type="button" style={optionStyle(selected === option)} onClick={() => setSelected(option)}>{option}</button>)}
      </div>
      <label style={{display:'block', fontSize:13, fontWeight:700, marginTop:13, marginBottom:6}}>Keterangan tambahan / ketik manual</label>
      <input value={manualText} onChange={e => setManualText(e.target.value)} placeholder="Tulis keterangan di sini (opsional)" style={{width:'100%', boxSizing:'border-box', padding:'12px', borderRadius:11, border:'1px solid rgba(130,145,180,.4)', background:'rgba(255,255,255,.08)', color:'inherit', fontSize:14}} />
      <div style={{display:'flex', gap:8, marginTop:12}}>
        <button type="button" disabled={!selected} onClick={simpanMenu} style={{flex:1, padding:12, border:0, borderRadius:11, background:'#6559d7', color:'#fff', fontWeight:800, opacity:selected ? 1 : .45}}>Simpan & lanjut</button>
        <button type="button" onClick={() => setOpenMenu(null)} style={{padding:'12px 16px', borderRadius:11, border:'1px solid rgba(130,145,180,.4)', background:'transparent', color:'inherit', fontWeight:700}}>Batal</button>
      </div>
    </div>
  );

  return (
    <div className="screen">
      <div className="greet">
        <span className="icons">💖🩵💖</span>
        <h1>Hai Grace!</h1>
        <p>Pilih kartu kegiatan hari ini, ya.</p>
        <div className="date">{todayFormatted}</div>
      </div>
      <div style={{ display:'grid', gap:11 }}>
        {weekday && <button type="button" style={cardStyle(note.status === 'Hari Sekolah')} onClick={() => pilihKartu('Hari Sekolah')}>
          <span style={{fontSize:27}}>🏫</span><span><b>Hari Sekolah</b><small style={{display:'block',opacity:.7,fontWeight:500}}>Khusus Senin–Jumat</small></span>
        </button>}
        <button type="button" style={cardStyle(note.status === 'Hari Libur')} onClick={() => pilihKartu('Hari Libur')}>
          <span style={{fontSize:27}}>🎈</span><span><b>Hari Libur</b><small style={{display:'block',opacity:.7,fontWeight:500}}>Tanggal merah / libur</small></span>
        </button>
        <div>
          <button type="button" style={cardStyle(!!note.ibadah || note.status === 'Ibadah Gereja')} onClick={() => bukaMenu('Ibadah Gereja')}>
            <span style={{fontSize:27}}>🙏</span><span><b>Ibadah Gereja</b><small style={{display:'block',opacity:.7,fontWeight:500}}>Acara ibadah · jatah Mode 2 sampai 7 jam/hari</small></span>
          </button>
          {openMenu === 'Ibadah Gereja' && menuPanel('Pilih jenis ibadah:', IBADAH_OPTIONS, selectedWorship, setSelectedWorship)}
        </div>
        <div>
          <button type="button" style={cardStyle(!!note.kegiatan || note.status === 'Kegiatan Gereja')} onClick={() => bukaMenu('Kegiatan Gereja')}>
            <span style={{fontSize:27}}>⛪</span><span><b>Kegiatan Gereja</b><small style={{display:'block',opacity:.7,fontWeight:500}}>Pilih jenis kegiatan</small></span>
          </button>
          {openMenu === 'Kegiatan Gereja' && menuPanel('Pilih kegiatan gereja:', KEGIATAN_OPTIONS, selectedActivity, setSelectedActivity)}
        </div>
        {weekday && <div>
          <button type="button" style={cardStyle(note.status === 'Libur Sekolah')} onClick={() => bukaMenu('Libur Sekolah')}>
            <span style={{fontSize:27}}>📚</span><span><b>Libur Sekolah</b><small style={{display:'block',opacity:.7,fontWeight:500}}>Khusus Senin–Jumat · Pilih alasan</small></span>
          </button>
          {openMenu === 'Libur Sekolah' && menuPanel('Pilih alasan libur sekolah:', LIBUR_OPTIONS, selectedReason, setSelectedReason)}
        </div>}
      </div>
      <p style={{fontSize:12,opacity:.65,textAlign:'center',marginTop:14}}>Ketuk satu kartu untuk memilih. Keterangan akan ikut tercatat di Log WA.</p>
    </div>
  );
};
