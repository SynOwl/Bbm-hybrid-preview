import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { MAPEL } from '../data/constants';
import { isHariMinggu } from '../utils/storage';
import { suaraKlik } from '../utils/audio';
import { bukaWA } from '../utils/whatsapp';

export const MapelScreen: React.FC = () => {
 const {go,setCurrentMapel,kuotaSekarang,riwayatMapelMingguIni,mapelMingguGratis,showToast}=useApp();
 const [waktuSisaDetik,setWaktuSisaDetik]=useState(0);
 const [menunggu,setMenunggu]=useState(false);
 const [cobaKirimUlang,setCobaKirimUlang]=useState(0);
 const todaySunday=isHariMinggu();
 useEffect(()=>{
  const waitingMapel=(localStorage.getItem('menungguMapel')||'').toLowerCase();
  // Timer lama/global dibersihkan karena bank POTEK kini sudah tersedia.
  if(localStorage.getItem('menungguSoal')==='true'&&(!waitingMapel||waitingMapel==='potek'||waitingMapel.includes('prakarya')||waitingMapel.includes('teknologi'))){
   localStorage.removeItem('menungguSoal');localStorage.removeItem('waktuBatasTunggu');localStorage.removeItem('cobaKirimUlang');localStorage.removeItem('menungguMapel');
  }
  const isMenunggu=localStorage.getItem('menungguSoal')==='true', batas=parseInt(localStorage.getItem('waktuBatasTunggu')||'0',10), coba=parseInt(localStorage.getItem('cobaKirimUlang')||'0',10);
  setCobaKirimUlang(coba);
  if(isMenunggu&&batas>Date.now()){setMenunggu(true);setWaktuSisaDetik(Math.max(0,Math.floor((batas-Date.now())/1000)));const interval=setInterval(()=>{const cur=Math.max(0,Math.floor((batas-Date.now())/1000));setWaktuSisaDetik(cur);if(cur<=0){clearInterval(interval);setMenunggu(false);}},1000);return()=>clearInterval(interval);}
  else if(isMenunggu&&batas<=Date.now()){setMenunggu(false);setWaktuSisaDetik(0);}
 },[]);
 const handleKirimUlang=()=>{suaraKlik();if(cobaKirimUlang>=3){showToast('😴 Mami mungkin istirahat. Coba lagi nanti ya');return;}const next=cobaKirimUlang+1,batasBaru=Date.now()+30*60*1000;setCobaKirimUlang(next);localStorage.setItem('cobaKirimUlang',String(next));localStorage.setItem('waktuBatasTunggu',String(batasBaru));setMenunggu(true);setWaktuSisaDetik(30*60);bukaWA('💖 BELAJAR BARENG MAMI 💖\n\nMami, tolong kirim file HTML soal untuk Grace ya 💖\n⏳ Grace tunggu 30 menit ya Mami...\n\n✍️ Dari Grace 💖',showToast);showToast(`📤 Permintaan dikirim ulang ke Mami (${next}/3)`);};
 const handleSelectMapel=(nama:string)=>{suaraKlik();setCurrentMapel(nama);go('s-soal');};
 const mm=Math.floor(waktuSisaDetik/60),ss=waktuSisaDetik%60,timerText=`${mm<10?'0':''}${mm}:${ss<10?'0':''}${ss}`;
 return <div className="screen"><div className="head">💖 Pilih Mata Pelajaran</div>
 {menunggu&&waktuSisaDetik>0?<div className="banner-kunci">⏳ Tunggu Mami kirim soal. <span className="timer-kecil">{timerText}</span><button className="btn-kirim-ulang" onClick={handleKirimUlang}>📤 Kirim Ulang ke Mami</button></div>:localStorage.getItem('menungguSoal')==='true'?<div className="banner-kunci">😢 Mami belum kirim soal. Kirim ulang permintaan ya 💙<br/><span style={{fontSize:11,opacity:.8}}>Percobaan: {cobaKirimUlang}/3</span><button className="btn-kirim-ulang" onClick={handleKirimUlang}>📤 Kirim Ulang ke Mami</button></div>:todaySunday?<div className="banner-minggu">🌸 <b>Sesi Latihan Hari Minggu</b><br/>Pilih 1 mapel, tanpa cair/bonus.<br/>Mapel gratis: <b>{mapelMingguGratis}</b> 💙</div>:null}
 <div id="mapelList">{MAPEL.map(m=>{const limit=kuotaSekarang[m.nama]||3,pakai=riwayatMapelMingguIni[m.nama]||0,sisa=limit-pakai,isSundayFree=todaySunday&&m.nama===mapelMingguGratis;const locked=!isSundayFree&&(sisa<=0||menunggu);const warnaKuota=sisa<=0?{color:'#FF5252',fontWeight:900 as const}:{color:'#FFD700',fontWeight:900 as const};
 return <div key={m.nama} className={locked?'opt-item locked':'opt-item'} aria-disabled={locked} style={{opacity:locked?0.5:1,cursor:locked?'not-allowed':'pointer'}} onClick={()=>{if(!locked)handleSelectMapel(m.nama);}}>
 <div className="o-icon">{locked?'🔒':m.icon}</div><div style={{flex:1}}><div className="o-title">{m.nama}</div>{!locked&&<div className="o-sub" style={warnaKuota}>Kuota: {pakai} / {limit}</div>}</div>{isSundayFree?<div style={{fontSize:20}}>🎁</div>:locked?<div style={{fontSize:20}}>🔒</div>:null}</div>;
 })}</div>
 <button className="btn-s back-button-floating" onClick={()=>{suaraKlik();go('s-mode');}}>← Kembali</button></div>;
};