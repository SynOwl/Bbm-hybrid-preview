import React, { useEffect, useState } from 'react';
import { DailyQuotaReportInfo } from './DailyQuotaReportInfo';
const dayKey=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
export const DailyStudyReminder:React.FC<{screen:string}> = ({screen})=>{
 const [open,setOpen]=useState(false);
 const [url,setUrl]=useState('');
 useEffect(()=>{
  if(screen!=='s-dash')return;
  const check=()=>{
   const now=new Date();const key=dayKey();
   if(now.getHours()<18||localStorage.getItem('bbm_study_done_'+key)||localStorage.getItem('bbm_study_reminder_seen_'+key))return;
   let note:any=null;try{note=JSON.parse(localStorage.getItem('bbm_daily_activity_note_v1')||'null');}catch{}
   if(note?.date!==key||note.status!=='Hari Sekolah')return;
   const remain=Math.max(0,21-now.getHours()- (now.getMinutes()>0?1:0));
   const mins=now.getMinutes()>0?60-now.getMinutes():0;
   const remainingText=mins?remain+' jam '+mins+' menit':remain+' jam';
   const message='⏰ Grace belum latihan hari ini. Sisa waktu sampai jam tidur: '+remainingText+'.';
   setUrl('https://wa.me/6285778843327?text='+encodeURIComponent(message));
   setOpen(true);
  };
  check();const timer=window.setInterval(check,60000);return()=>window.clearInterval(timer);
 },[screen]);
 if(!open)return null;
 return <div role="dialog" aria-modal="true" aria-label="Pengingat belajar" style={{position:'fixed',inset:0,zIndex:14000,background:'rgba(6,11,30,.8)',display:'flex',alignItems:'center',justifyContent:'center',padding:18}}>
  <div style={{width:'100%',maxWidth:380,maxHeight:'90vh',overflowY:'auto',background:'#fff',color:'#26314b',borderRadius:18,padding:20,textAlign:'center'}}>
   <div style={{fontSize:36}}>⏰</div><h2>Pengingat untuk Mami</h2>
   <p>Grace belum latihan hari ini. Mau memberi tahu Mami melalui WhatsApp?</p>
   <DailyQuotaReportInfo />
   <a href={url} target="_blank" rel="noreferrer" onClick={()=>{try{localStorage.setItem('bbm_study_reminder_seen_'+dayKey(),'1');}catch{}setOpen(false);}} style={{display:'block',padding:13,borderRadius:11,background:'#168653',color:'#fff',fontWeight:800,textDecoration:'none'}}>📲 Buka WhatsApp Mami</a>
   <button onClick={()=>{try{localStorage.setItem('bbm_study_reminder_seen_'+dayKey(),'1');}catch{}setOpen(false);}} style={{width:'100%',marginTop:8,padding:10,border:0,background:'#eef1f6',borderRadius:10,color:'#39445d'}}>Nanti saja</button>
   <small style={{display:'block',marginTop:10,opacity:.65}}>Pengingat muncul saat aplikasi terbuka. WhatsApp tetap perlu dikirim dengan menekan tombol kirim.</small>
  </div>
 </div>;
};
