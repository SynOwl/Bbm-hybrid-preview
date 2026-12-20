import React, { useEffect, useMemo, useState } from 'react';

const KEY='bbm_weekly_progress_v1';
const getWeeklyKey=()=> 'progress-minggu-'+weekKey();
const SENT='bbm_weekly_report_sent_confirmed_v2';
const REPORT_STATUS_EVENT='bbm-weekly-report-status-changed';
const names:Record<string,string>={bing:'B. Inggris',bindo:'B. Indonesia',ppkn:'PPKn',pabd:'PABD Kristen',potek:'POTEK',ipas:'IPAS',mtk:'Matematika',literasi:'Pem. Literasi',pjok:'PJOK',sbdp:'SBdP'};
const weekKey=()=>{const d=new Date(Date.now()+7*3600000);const day=(d.getUTCDay()+6)%7;d.setUTCDate(d.getUTCDate()-day);return d.getUTCFullYear()+'-'+String(d.getUTCMonth()+1).padStart(2,'0')+'-'+String(d.getUTCDate()).padStart(2,'0');};
const getProgress=()=>{try{const wk=weekKey();const x=JSON.parse(localStorage.getItem(getWeeklyKey())||'null')||JSON.parse(localStorage.getItem(KEY)||'null');if(x?.week!==wk)return null;return {...x,bonusMapel:x.bonusMapel||x.bonus||{}};}catch{return null;}};
const report=(p:any)=>{
 const entries=Object.entries(p?.mapel||{}).filter(([,v]:any)=>Number(v?.sesi||0)>0);
 const stars=entries.map(([,v]:any)=>Number(v?.rating||v?.bintang||0)).filter((n:number)=>n>0);
 const avg=stars.length?(stars.reduce((a:number,b:number)=>a+b,0)/stars.length).toFixed(1):'Belum ada rating';
 const bonus=Object.entries(p?.bonusMapel||{}).filter(([,v])=>Number(v||0)>0);
 const feedback=Array.isArray(p?.feedback)?p.feedback:[];
 const recommendations=entries.filter(([,v]:any)=>Number(v?.nilai||0)<70||Number(v?.rating||v?.bintang||0)<=2).map(([k]:any)=>names[k]||k);
 const lines=['📊 RAPOR MINGGUAN GRACE','📅 Minggu mulai: '+(p?.week||weekKey()),'📚 Total mapel selesai: '+entries.length+'/10','⭐ Rata-rata bintang: '+avg+'/5','','DETAIL PER MAPEL:',
 ...Object.keys(names).map(k=>{const v=p?.mapel?.[k];return '• '+names[k]+': '+(v?'⭐'.repeat(Math.max(0,Math.min(5,Number(v.rating||v.bintang||0))))+' · Nilai '+Number(v.nilai||0)+'% · Mood '+(v.mood||'Belum diisi')+' · '+Number(v.sesi||0)+' sesi':'Belum ada sesi');}),
 '','💬 FEEDBACK GRACE:',...(feedback.length?feedback.map((x:any)=>'• '+(names[x.mapel]||x.mapel)+': '+(x.mood||'-')+' · '+Number(x.rating||0)+'/5 · '+(x.komen||'Tanpa komentar')):['Belum ada feedback']),
 '','💰 Total hadiah cair minggu ini: '+Math.floor(Number(p?.totalHadiah||0)/60)+' jam'+(Number(p?.totalHadiah||0)%60?' '+(Number(p?.totalHadiah||0)%60)+' menit':'')+' ('+Number(p?.totalHadiah||0)+' menit)',
 '• Bonus mapel tersisa: '+bonus.reduce((sum,[,v])=>sum+Math.max(0,Number(v)||0),0)+' menit',
 '🎁 BONUS TERSISA:',...(bonus.length?bonus.map(([k,v])=>'• '+(names[k]||k)+': '+Number(v)+' menit (belum diambil)'):['Tidak ada bonus tersisa']),
 bonus.length?'⚠️ Bonus yang belum diambil dapat hangus saat periode minggu berakhir.':'',
 '','🧭 REKOMENDASI:',
 ...(recommendations.length?recommendations.map(x=>'• Perlu latihan tambahan: '+x):['• Pertahankan konsistensi pada mapel yang sudah baik.']),
 entries.length<10?'• Masih ada '+(10-entries.length)+' mapel yang belum selesai.':'• Semua 10 mapel sudah selesai.',
 '• Pertimbangkan mode SAS untuk persiapan ujian bila diperlukan.'];
 return lines.filter(Boolean).join('\n');
};
export const WeeklyReportAuto:React.FC<{screen:string}> = ({screen})=>{
 const [open,setOpen]=useState(false);
 const [progress,setProgress]=useState<any>(null);
 const [prepared,setPrepared]=useState(false);
 const wk=useMemo(()=>weekKey(),[]);
 useEffect(()=>{
  if(screen!=='s-dash')return;
  const check=()=>{
   const p=getProgress();if(!p)return;
   const done=Object.values(p.mapel||{}).filter((v:any)=>Number(v?.sesi||0)>0).length;
   const d=new Date();const sunday=d.getDay()===0;const evening=d.getHours()>=19;
   const should=done>=10||(sunday&&evening);
   if(!should||localStorage.getItem(SENT)===p.week)return;
   setProgress(p);setOpen(true);
  };
  check();const timer=window.setInterval(check,60000);return()=>window.clearInterval(timer);
 },[screen,wk]);
 const url=progress?'https://wa.me/6285778843327?text='+encodeURIComponent(report(progress)):'';
 if(!open)return null;
 return <div role="dialog" aria-modal="true" aria-label="Rapor mingguan otomatis" style={{position:'fixed',inset:0,zIndex:12000,background:'rgba(6,11,30,.82)',display:'flex',alignItems:'center',justifyContent:'center',padding:16}}>
  <div style={{width:'100%',maxWidth:460,maxHeight:'88vh',overflowY:'auto',background:'#fff',color:'#26314b',borderRadius:20,padding:20}}>
   <h2 style={{textAlign:'center',marginTop:0}}>📊 Rapor Mingguan Siap</h2>
   <p>Rapor muncul setelah semua 10 mapel selesai atau pada Minggu malam. Periksa lalu buka WhatsApp Mami.</p>
   <div style={{background:'#f2f5fb',padding:12,borderRadius:12,whiteSpace:'pre-wrap',fontSize:12,maxHeight:260,overflowY:'auto'}}>{progress?report(progress):''}</div>
   <a href={url} target="_blank" rel="noreferrer" onClick={()=>setPrepared(true)} style={{display:'block',textAlign:'center',marginTop:12,padding:13,borderRadius:12,background:'#168653',color:'#fff',fontWeight:800,textDecoration:'none'}}>📲 Buka WhatsApp Mami</a>
   <button disabled={!prepared} onClick={()=>{try{localStorage.setItem(SENT,progress.week);window.dispatchEvent(new Event(REPORT_STATUS_EVENT));}catch{}setOpen(false);}} style={{width:'100%',marginTop:8,padding:12,border:0,borderRadius:11,background:prepared?'#3157b7':'#aab2c2',color:'#fff',fontWeight:800}}>Saya sudah mengirim rapor ke Mami</button>
   <small style={{display:'block',marginTop:10,opacity:.65}}>Setelah menekan Kirim di WhatsApp, konfirmasikan di sini. Aplikasi tidak dapat memverifikasi pengiriman WhatsApp; status ini berdasarkan konfirmasi Grace. Rapor dihitung dari data localStorage perangkat ini.</small>
  </div>
 </div>;
};
