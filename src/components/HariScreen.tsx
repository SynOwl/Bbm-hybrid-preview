import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';

type Note = { date: string; status: string; reason?: string; ibadah?: string; ibadahTime?: string; kegiatan?: string; updatedAt?: string };
type ModalKind = 'ibadah' | 'kegiatan' | 'libur' | null;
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

const PRESETS: Record<Exclude<ModalKind, null>, string[]> = {
  ibadah: ['Sekolah Minggu', 'Kebaktian', 'Persekutuan Doa'],
  kegiatan: ['Paduan suara', 'Sekolah Minggu guru', 'Youth group'],
  libur: ['Sakit', 'Izin', 'Diliburkan'],
};

export const HariScreen: React.FC = () => {
  const { pilihHari } = useApp();
  const [note, setNote] = useState<Note>(readToday);
  const [modal, setModal] = useState<ModalKind>(null);
  const [selectedPreset, setSelectedPreset] = useState('');
  const [manualValue, setManualValue] = useState('');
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
    // Status disimpan langsung; navigasi dilakukan setelah semua catatan hari ini dipilih.
  };
  const openModal = (kind: Exclude<ModalKind, null>) => {
    const current = kind === 'ibadah' ? note.ibadah : kind === 'kegiatan' ? note.kegiatan : note.reason;
    setSelectedPreset(PRESETS[kind].includes(current || '') ? (current || '') : '');
    setManualValue(current && !PRESETS[kind].includes(current) ? current : '');
    setModal(kind);
  };
  const confirmModal = () => {
    if (!modal) return;
    const value = manualValue.trim() || selectedPreset;
    if (!value) return;
    if (modal === 'ibadah') save({ ibadah: value, ibadahTime: '' });
    else if (modal === 'kegiatan') save({ kegiatan: value });
    else save({ status: 'Libur Sekolah', reason: value });
    setModal(null);
  };
  const cardStyle = (active: boolean): React.CSSProperties => ({ width:'100%', display:'flex', alignItems:'center', gap:12, textAlign:'left', padding:'16px 15px', borderRadius:18, border: active ? '2px solid #6559d7' : '1px solid rgba(130,145,180,.35)', background: active ? 'rgba(101,89,215,.15)' : 'rgba(255,255,255,.08)', color:'inherit', fontWeight:850, fontSize:15, cursor:'pointer' });
  const modalTitle = modal === 'ibadah' ? 'Pilih jenis ibadah' : modal === 'kegiatan' ? 'Pilih kegiatan gereja' : 'Pilih alasan libur sekolah';
  const manualLabel = modal === 'libur' ? 'Lainnya (ketik alasan)' : 'Lainnya (ketik manual)';
  return (
    <div className="screen">
      <div className="greet">
        <span className="icons">💖🩵💖</span>
        <h1>Hai Grace!</h1>
        <p>Pilih kartu kegiatan hari ini, ya.</p>
        <div className="date">{todayFormatted}</div>
      </div>
      <div style={{ display:'grid', gap:11 }}>
        <button type="button" style={cardStyle(note.status === 'Hari Sekolah')} onClick={() => save({ status:'Hari Sekolah', reason:'' })}>
          <span style={{fontSize:27}}>🏫</span><span><b>Hari Sekolah</b><small style={{display:'block',opacity:.7,fontWeight:500}}>Senin–Jumat</small></span>
        </button>
        <button type="button" style={cardStyle(note.status === 'Hari Libur')} onClick={() => save({ status:'Hari Libur', reason:'' })}>
          <span style={{fontSize:27}}>🎈</span><span><b>Hari Libur</b><small style={{display:'block',opacity:.7,fontWeight:500}}>Tanggal merah / libur</small></span>
        </button>
        <button type="button" style={cardStyle(Boolean(note.ibadah))} onClick={() => openModal('ibadah')}>
          <span style={{fontSize:27}}>🙏</span><span><b>Ibadah Gereja</b><small style={{display:'block',opacity:.7,fontWeight:500}}>{note.ibadah || 'Ketuk untuk memilih'}</small></span>
        </button>
        <button type="button" style={cardStyle(Boolean(note.kegiatan))} onClick={() => openModal('kegiatan')}>
          <span style={{fontSize:27}}>⛪</span><span><b>Kegiatan Gereja</b><small style={{display:'block',opacity:.7,fontWeight:500}}>{note.kegiatan || 'Ketuk untuk memilih'}</small></span>
        </button>
        <button type="button" style={cardStyle(note.status === 'Libur Sekolah')} onClick={() => openModal('libur')}>
          <span style={{fontSize:27}}>📚</span><span><b>Libur Sekolah</b><small style={{display:'block',opacity:.7,fontWeight:500}}>{note.status === 'Libur Sekolah' ? (note.reason || 'Dipilih') : 'Izin / diliburkan / sakit'}</small></span>
        </button>
      </div>
      <p style={{fontSize:12,opacity:.65,textAlign:'center',marginTop:14}}>Pilihan langsung tersimpan untuk hari ini. Pilih Ibadah/Kegiatan bila perlu, lalu lanjut.</p>
      {note.status && <button type="button" onClick={() => pilihHari(note.status === 'Libur Sekolah' && note.reason ? 'Libur Sekolah (' + note.reason + ')' : note.status)} style={{width:'100%',marginTop:12,padding:'15px 18px',border:0,borderRadius:14,background:'linear-gradient(120deg,#6559d7,#9275ed)',color:'#fff',fontWeight:900,fontSize:16,cursor:'pointer',boxShadow:'0 5px 16px rgba(40,30,120,.22)'}}>Lanjut ke halaman utama ➜</button>}
      {modal && <div role="dialog" aria-modal="true" aria-label={modalTitle} style={{position:'fixed',inset:0,zIndex:15000,background:'rgba(6,11,30,.78)',display:'flex',alignItems:'center',justifyContent:'center',padding:18}}>
        <div style={{width:'100%',maxWidth:370,background:'#fff',color:'#26314b',borderRadius:20,padding:20,boxShadow:'0 16px 45px rgba(0,0,0,.3)'}}>
          <h2 style={{margin:'0 0 14px',fontSize:19}}>{modalTitle}</h2>
          <div style={{display:'grid',gap:8}}>
            {PRESETS[modal].map(value=><button key={value} type="button" aria-pressed={selectedPreset===value} onClick={()=>setSelectedPreset(value)} style={{padding:12,borderRadius:11,border:selectedPreset===value?'2px solid #6559d7':'1px solid #d8deeb',background:selectedPreset===value?'#f0edff':'#f8f9fd',color:'#26314b',fontWeight:800,textAlign:'left'}}>{modal === 'libur' ? ({Sakit:'🤒 Sakit',Izin:'📝 Izin',Diliburkan:'🏖️ Diliburkan (Sekolah libur)'} as Record<string,string>)[value] : value}</button>)}
          </div>
          <label style={{display:'block',fontSize:13,fontWeight:800,margin:'14px 0 6px'}}>{manualLabel}</label>
          <input value={manualValue} onChange={e=>setManualValue(e.target.value)} placeholder={modal === 'libur' ? 'Tulis alasan lainnya…' : 'Tulis pilihan lainnya…'} style={{width:'100%',boxSizing:'border-box',padding:12,border:'1px solid #ccd3e0',borderRadius:11,color:'#26314b',font:'inherit'}} />
          <div style={{display:'flex',gap:8,marginTop:14}}>
            <button type="button" onClick={()=>setModal(null)} style={{flex:1,padding:11,border:0,borderRadius:10,background:'#e9edf5',color:'#36415b',fontWeight:800}}>Batal</button>
            <button type="button" onClick={confirmModal} disabled={!manualValue.trim() && !selectedPreset} style={{flex:1,padding:11,border:0,borderRadius:10,background:'#6559d7',color:'#fff',fontWeight:900,opacity:!manualValue.trim() && !selectedPreset?.length ? .5 : 1}}>OK</button>
          </div>
        </div>
      </div>}
    </div>
  );
};
