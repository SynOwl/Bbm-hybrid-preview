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
  return { date: todayKey(), status: '', ibadah: '', ibadahTime: '', kegiatan: '' };
};
export const HariScreen: React.FC = () => {
  const { pilihHari } = useApp();
  const [note, setNote] = useState<Note>(readToday);
  const [modal, setModal] = useState<ModalKind>(null);
  const [pickedIbadah, setPickedIbadah] = useState('');
  const [pickedTime, setPickedTime] = useState('');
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
    if (patch.status !== undefined) pilihHari(patch.status === 'Libur Sekolah' && next.reason ? 'Libur Sekolah (' + next.reason + ')' : patch.status || 'Belum dipilih');
  };
  const openIbadah = () => { setPickedIbadah(note.ibadah || ''); setPickedTime(note.ibadahTime || ''); setModal('ibadah'); };
  const chooseIbadah = (value: string) => { save({ ibadah: value, ibadahTime: pickedTime }); setModal(null); };
  const times = ['08.00-09.30','09.00-10.30','10.00-11.30','16.00-17.30'];
  const cardStyle = (active: boolean): React.CSSProperties => ({ width:'100%', display:'flex', alignItems:'center', gap:12, textAlign:'left', padding:'16px 15px', borderRadius:18, border: active ? '2px solid #6559d7' : '1px solid rgba(130,145,180,.35)', background: active ? 'rgba(101,89,215,.15)' : 'rgba(255,255,255,.08)', color:'inherit', fontWeight:850, fontSize:15, cursor:'pointer' });
  const modalTitle = modal === 'ibadah' ? 'Pilih jenis ibadah' : modal === 'kegiatan' ? 'Pilih kegiatan gereja' : 'Pilih alasan libur sekolah';
  const options = modal === 'ibadah' ? ['Sekolah Minggu','Kebaktian','Persekutuan Doa'] : modal === 'kegiatan' ? ['Paduan suara','Sekolah Minggu guru','Youth group'] : ['Izin','Diliburkan','Sakit'];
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
        <button type="button" style={cardStyle(Boolean(note.ibadah))} onClick={openIbadah}>
          <span style={{fontSize:27}}>🙏</span><span><b>Ibadah Gereja</b><small style={{display:'block',opacity:.7,fontWeight:500}}>{note.ibadah ? note.ibadah + (note.ibadahTime ? ' ('+note.ibadahTime+')' : '') : 'Ketuk untuk memilih'}</small></span>
        </button>
        <button type="button" style={cardStyle(Boolean(note.kegiatan))} onClick={() => setModal('kegiatan')}>
          <span style={{fontSize:27}}>⛪</span><span><b>Kegiatan Gereja</b><small style={{display:'block',opacity:.7,fontWeight:500}}>{note.kegiatan || 'Ketuk untuk memilih'}</small></span>
        </button>
        <button type="button" style={cardStyle(note.status === 'Libur Sekolah')} onClick={() => setModal('libur')}>
          <span style={{fontSize:27}}>📚</span><span><b>Libur Sekolah</b><small style={{display:'block',opacity:.7,fontWeight:500}}>{note.status === 'Libur Sekolah' ? (note.reason || 'Dipilih') : 'Izin / diliburkan / sakit'}</small></span>
        </button>
      </div>
      <p style={{fontSize:12,opacity:.65,textAlign:'center',marginTop:14}}>Pilihan langsung tersimpan untuk hari ini. Tidak perlu menekan tombol Simpan.</p>
      {modal && <div role="dialog" aria-modal="true" aria-label={modalTitle} style={{position:'fixed',inset:0,zIndex:15000,background:'rgba(6,11,30,.78)',display:'flex',alignItems:'center',justifyContent:'center',padding:18}}>
        <div style={{width:'100%',maxWidth:370,background:'#fff',color:'#26314b',borderRadius:20,padding:20,boxShadow:'0 16px 45px rgba(0,0,0,.3)'}}>
          <h2 style={{margin:'0 0 14px',fontSize:19}}>{modalTitle}</h2>
          {modal === 'ibadah' && <div style={{marginBottom:12}}>
            <div style={{fontSize:12,fontWeight:800,marginBottom:7}}>Jam (opsional)</div>
            <div style={{display:'flex',gap:6,flexWrap:'wrap'}}>{times.map(t=><button key={t} type="button" onClick={()=>setPickedTime(t)} style={{padding:'7px 9px',borderRadius:9,border:pickedTime===t?'2px solid #6559d7':'1px solid #ccd2df',background:pickedTime===t?'#f0edff':'white',color:'#26314b'}}>{t}</button>)}</div>
            <button type="button" onClick={()=>setPickedTime('')} style={{marginTop:7,border:0,background:'transparent',color:'#59647d'}}>Tanpa jam</button>
          </div>}
          <div style={{display:'grid',gap:8}}>
            {options.map(value=><button key={value} type="button" onClick={()=>{
              if(modal==='ibadah') chooseIbadah(value);
              else if(modal==='kegiatan'){save({kegiatan:value});setModal(null);}
              else {save({status:'Libur Sekolah',reason:value});setModal(null);}
            }} style={{padding:12,borderRadius:11,border:'1px solid #d8deeb',background:'#f8f9fd',color:'#26314b',fontWeight:800,textAlign:'left'}}>{value}</button>)}
          </div>
          <button type="button" onClick={()=>setModal(null)} style={{width:'100%',marginTop:12,padding:10,border:0,borderRadius:10,background:'#e9edf5',color:'#36415b',fontWeight:800}}>Tutup</button>
        </div>
      </div>}
    </div>
  );
};
