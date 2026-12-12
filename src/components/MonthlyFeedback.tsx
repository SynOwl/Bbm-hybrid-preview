import React, { useEffect, useMemo, useState } from 'react';
import { MAPEL_DEFAULT } from '../data/constants';

const monthKey=(d:Date)=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');
const isMonthEnd=(d:Date)=>d.getDate()>=28;
const keyFor=(d:Date)=>'feedback-bulan-'+monthKey(d);
const getMonthlyData=(key:string)=>{
 let usage:any[]=[];let archives:any[]=[];let current:any=null;
 try{usage=JSON.parse(localStorage.getItem('bbm_monthly_usage_ledger_v1')||'[]');}catch{}
 try{archives=JSON.parse(localStorage.getItem('bbm_weekly_archive_v1')||'[]');}catch{}
 try{current=JSON.parse(localStorage.getItem('bbm_weekly_progress_v1')||'null');}catch{}
 const progress=[...(Array.isArray(archives)?archives:[]),...(current?[current]:[])];
 const results=progress.flatMap((p:any)=>Array.isArray(p.results)?p.results:[]).filter((x:any)=>String(x.tanggal||'').slice(0,7)===key);
 const sessions=(Array.isArray(usage)?usage:[]).filter((x:any)=>x?.waktu&&new Date(x.waktu).getFullYear()+'-'+String(new Date(x.waktu).getMonth()+1).padStart(2,'0')===key);
 const unique=[...new Set(sessions.map((x:any)=>x.mapel))];
 const stars=results.map((x:any)=>Number(x.bintang||0)).filter((x:number)=>x>0);
 const bonusHangus=progress.filter((p:any)=>String(p.week||'').slice(0,7)===key).reduce((sum:number,p:any)=>sum+Object.values(p.bonus||{}).reduce((a:number,v:any)=>a+Math.max(0,Number(v)||0),0),0);
 return {sessions,results,unique,avg:stars.length?(stars.reduce((a:number,b:number)=>a+b,0)/stars.length).toFixed(1):'Belum ada',reward:results.reduce((a:number,x:any)=>a+Math.max(0,Number(x.hadiah)||0),0),bonusHangus};
};
export const MonthlyFeedback:React.FC<{screen:string}> = ({screen})=>{
 const [open,setOpen]=useState(false);
 const [rating,setRating]=useState(5);
 const [favorite,setFavorite]=useState(MAPEL_DEFAULT[0]||'');
 const [hardest,setHardest]=useState(MAPEL_DEFAULT[0]||'');
 const [liked,setLiked]=useState('');
 const [suggestion,setSuggestion]=useState('');
 const [target,setTarget]=useState('');
 const [prepared,setPrepared]=useState(false);
 const today=new Date();const mk=useMemo(()=>monthKey(today),[]);
 const storageKey=keyFor(today);
 useEffect(()=>{
  if(screen!=='s-dash'||!isMonthEnd(new Date()))return;
  if(localStorage.getItem(storageKey))return;
  setOpen(true);
 },[screen,storageKey]);
 const send=()=>{
  const data=getMonthlyData(mk);
  const feedback={rating,favorite,hardest,liked,suggestion,target,submittedAt:new Date().toISOString()};
  try{localStorage.setItem(storageKey,JSON.stringify(feedback));}catch{}
  const lines=['💌 FEEDBACK BULANAN GRACE','📅 Periode: '+mk,'⭐ Rating aplikasi: '+rating+'/5','💖 Mapel favorit: '+favorite,'📚 Mapel paling susah: '+hardest,'','😊 Yang Grace sukai (verbatim):',liked||'-','🛠️ Saran Grace (verbatim):',suggestion||'-','🎯 Target bulan depan (verbatim):',target||'-','','📊 REKAP BULANAN','• Total sesi: '+data.sessions.length,'• Mapel selesai: '+data.unique.length+'/10','• Rata-rata bintang: '+data.avg+'/5','• Total hadiah cair: '+data.reward+' menit','• Bonus hangus/tersisa di arsip: '+data.bonusHangus+' menit','','🧭 REKOMENDASI UNTUK MAMI',data.unique.length<10?'• Bantu Grace menyusun jadwal untuk mapel yang belum tersentuh.':'• Pertahankan pemerataan latihan semua mapel.',Number(data.avg)<3?'• Periksa mapel dengan rating rendah dan beri pendampingan.':'• Beri apresiasi atas usaha dan konsistensi Grace.'];
  setPrepared(true);
  window.open('https://wa.me/6285778843327?text='+encodeURIComponent(lines.join('\n')),'_blank');
 };
 if(!open)return null;
 return <div role="dialog" aria-modal="true" aria-label="Feedback bulanan Grace" style={{position:'fixed',inset:0,zIndex:13000,background:'rgba(6,11,30,.84)',display:'flex',alignItems:'center',justifyContent:'center',padding:16}}>
  <div style={{width:'100%',maxWidth:450,maxHeight:'90vh',overflowY:'auto',background:'#fff',color:'#26314b',borderRadius:20,padding:20}}>
   <h2 style={{textAlign:'center',marginTop:0}}>🌷 Feedback Bulanan Grace</h2>
   <p style={{fontSize:13}}>Ceritakan pengalaman Grace memakai BBM bulan ini.</p>
   <label style={{fontWeight:800}}>1. Rating aplikasi: {rating}/5</label><div style={{display:'flex',justifyContent:'center',gap:7,margin:'5px 0 14px'}}>{[1,2,3,4,5].map(n=><button key={n} onClick={()=>setRating(n)} style={{border:0,background:'transparent',fontSize:30,color:n<=rating?'#f4b400':'#cbd0da'}}>★</button>)}</div>
   <label>2. Mapel favorit</label><select value={favorite} onChange={e=>setFavorite(e.target.value)} style={{width:'100%',padding:10,margin:'5px 0 12px'}}>{MAPEL_DEFAULT.map(x=><option key={x}>{x}</option>)}</select>
   <label>3. Mapel paling susah</label><select value={hardest} onChange={e=>setHardest(e.target.value)} style={{width:'100%',padding:10,margin:'5px 0 12px'}}>{MAPEL_DEFAULT.map(x=><option key={x}>{x}</option>)}</select>
   <label>4. Apa yang disukai?</label><textarea value={liked} onChange={e=>setLiked(e.target.value)} rows={3} style={{width:'100%',boxSizing:'border-box',padding:10,margin:'5px 0 12px'}}/>
   <label>5. Saran perbaikan</label><textarea value={suggestion} onChange={e=>setSuggestion(e.target.value)} rows={3} style={{width:'100%',boxSizing:'border-box',padding:10,margin:'5px 0 12px'}}/>
   <label>6. Target bulan depan</label><textarea value={target} onChange={e=>setTarget(e.target.value)} rows={3} style={{width:'100%',boxSizing:'border-box',padding:10,margin:'5px 0 12px'}}/>
   <button onClick={send} style={{width:'100%',padding:13,border:0,borderRadius:12,background:'#168653',color:'#fff',fontWeight:900}}>📲 Simpan & Buka WhatsApp Mami</button>
   <button onClick={()=>setOpen(false)} style={{width:'100%',padding:10,border:0,background:'transparent',color:'#65708a',marginTop:6}}>Isi nanti</button>
   {prepared&&<p style={{fontSize:11}}>Feedback tersimpan di perangkat ini dengan kunci {storageKey}.</p>}
  </div>
 </div>;
};
