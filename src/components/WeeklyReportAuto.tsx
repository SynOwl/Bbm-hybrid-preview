import React, { useEffect, useMemo, useState } from 'react';
import { appendWeeklyWaLog, formatWeeklyWaLog } from '../utils/weeklyCommunicationLog';

const KEY='bbm_weekly_progress_v1';
const getWeeklyKey=()=> 'progress-minggu-'+weekKey();
const SENT='bbm_weekly_report_sent_confirmed_v2';
const REPORT_STATUS_EVENT='bbm-weekly-report-status-changed';
const names:Record<string,string>={bing:'B. Inggris',bindo:'B. Indonesia',ppkn:'PPKn',pabd:'PABD Kristen',potek:'POTEK',ipas:'IPAS',mtk:'Matematika',literasi:'Pem. Literasi',pjok:'PJOK',sbdp:'SBdP'};
const weekKey=()=>{const d=new Date(Date.now()+7*3600000);const day=(d.getUTCDay()+6)%7;d.setUTCDate(d.getUTCDate()-day);return d.getUTCFullYear()+'-'+String(d.getUTCMonth()+1).padStart(2,'0')+'-'+String(d.getUTCDate()).padStart(2,'0');};
const getProgress=()=>{try{const wk=weekKey();const x=JSON.parse(localStorage.getItem(getWeeklyKey())||'null')||JSON.parse(localStorage.getItem(KEY)||'null');if(x?.week!==wk)return null;return {...x,bonusMapel:x.bonusMapel||x.bonus||{}};}catch{return null;}};
const duration=(seconds:number)=>{const total=Math.max(0,Math.floor(Number(seconds)||0));const h=Math.floor(total/3600),m=Math.floor((total%3600)/60);return h?h+' jam '+m+' menit':m+' menit';};
const report=(p:any)=>{
 const results=Array.isArray(p?.results)?p.results:[];
 const entries=Object.keys(names).map(key=>{
  const rows=results.filter((row:any)=>String(row?.mapel||'')===key);if(!rows.length){const legacy=p?.mapel?.[key];if(!legacy||Number(legacy?.sesi||0)<=0)return null;return {key,name:names[key],sessions:Number(legacy.sesi)||0,stars:Number(legacy.rating??legacy.bintang??0)||0,pass:Number(legacy.passBaru??legacy.pass??0)||0,wajib:Number(legacy.wajibUlang??0)||0,seconds:Number(legacy.waktuDetik||legacy.studySeconds||0)||0};}
  const stars=rows.map((row:any)=>Number(row?.bintang??row?.rating??0)).filter((n:number)=>n>0);
  const logs=rows.flatMap((row:any)=>Array.isArray(row?.log)?row.log:[]);const first=new Map<string,any>();
  logs.forEach((item:any,index:number)=>{const id=String(item?.id||item?.questionId||((item?.q||item?.topik)?String(item?.type||'')+'|'+String(item?.q||item?.topik):item?.no||index));const old=first.get(id);if(!old||Number(item?.round||1)<Number(old?.round||1))first.set(id,item);});
  const firstRows=[...first.values()];
  const pass=rows.reduce((sum:number,row:any)=>sum+Math.max(0,Number(row?.passBaru??row?.passNew??0)||0),0)||firstRows.filter((x:any)=>Number(x?.ok)===1).length;
  const wajib=rows.reduce((sum:number,row:any)=>sum+Math.max(0,Number(row?.wajibUlang??0)||0),0)||firstRows.filter((x:any)=>Number(x?.ok)!==1).length;
  return {key,name:names[key],sessions:rows.length,stars:stars.length?stars.reduce((a:number,b:number)=>a+b,0)/stars.length:0,pass,wajib,seconds:rows.reduce((sum:number,row:any)=>sum+Math.max(0,Number(row?.waktuDetik||0)),0)};
 }).filter(Boolean) as any[];
 const totalSeconds=entries.reduce((sum:number,x:any)=>sum+x.seconds,0);
 const bonus=Object.entries(p?.bonusMapel||{}).filter(([,v])=>Number(v||0)>0);
 const totalReward=results.reduce((sum:number,row:any)=>sum+Math.max(0,Number(row?.hadiah||0)),0)||Math.max(0,Number(p?.totalHadiah||0));
 const feedback=p?.weeklyFeedback||null;
 const lines=['📊 RAPOR MINGGUAN GRACE','📅 Minggu mulai: '+(p?.week||weekKey()),'📚 Mapel selesai: '+entries.length+'/10','⏱️ Total waktu pengerjaan: '+duration(totalSeconds),'','DETAIL PER MAPEL:',
 ...Object.keys(names).map(key=>{const x=entries.find((e:any)=>e.key===key);return x?'• '+x.name+': '+(x.stars?x.stars.toFixed(1)+'/5 bintang':'bintang —')+' · Pass '+x.pass+' · Wajib ulang '+x.wajib+' · Waktu '+duration(x.seconds)+' · '+x.sessions+' sesi':'• '+names[key]+': belum ada sesi';}),
 '','💬 FEEDBACK GRACE:',...(feedback?['• Rating: '+Number(feedback.rating||0)+'/5 · Mood: '+(feedback.mood||'—'),'• Kesulitan soal: '+(feedback.difficultyRating||'Belum diisi'),'• Hint: '+(feedback.hintHelpfulness||'Belum dinilai'),'• Jenis soal: '+(feedback.questionType||'—')+' · '+(feedback.questionTypeComment||'—'),'• Mapel favorit: '+(names[feedback.favoriteSubject]||feedback.favoriteSubject||'—'),'• Bagian paling sulit: '+(feedback.difficultPart||'—'),'• Komentar: '+(feedback.comment||'—')]:['Belum ada feedback mingguan']),
 '','💰 Total hadiah tercatat: '+totalReward+' menit','🎁 Bonus mingguan tersisa: '+bonus.reduce((sum,[,v])=>sum+Math.max(0,Number(v)||0),0)+' menit','', '🧾 RIWAYAT PENGIRIMAN WA:',formatWeeklyWaLog(),'','---'];
 return lines.join('\n');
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
 const text=progress?report(progress):'';
 const url=text?'https://wa.me/6285778843327?text='+encodeURIComponent(text):'';
 if(!open)return null;
 return <div role="dialog" aria-modal="true" aria-label="Rapor mingguan otomatis" style={{position:'fixed',inset:0,zIndex:12000,background:'rgba(6,11,30,.82)',display:'flex',alignItems:'center',justifyContent:'center',padding:16}}>
  <div style={{width:'100%',maxWidth:460,maxHeight:'88vh',overflowY:'auto',background:'#fff',color:'#26314b',borderRadius:20,padding:20}}>
   <h2 style={{textAlign:'center',marginTop:0}}>📊 Rapor Mingguan Siap</h2>
   <p>Rapor muncul setelah semua 10 mapel selesai atau pada Minggu malam. Periksa lalu buka WhatsApp Mami.</p>
   <div style={{background:'#f2f5fb',padding:12,borderRadius:12,whiteSpace:'pre-wrap',fontSize:12,maxHeight:260,overflowY:'auto'}}>{progress?report(progress):''}</div>
   <a href={url} target="_blank" rel="noreferrer" onClick={()=>{appendWeeklyWaLog('rapor_mingguan','dibuka_menunggu_konfirmasi');setPrepared(true);}} style={{display:'block',textAlign:'center',marginTop:12,padding:13,borderRadius:12,background:'#168653',color:'#fff',fontWeight:800,textDecoration:'none'}}>📲 Buka WhatsApp Mami</a>
   <button onClick={async()=>{try{await navigator.clipboard.writeText(text);appendWeeklyWaLog('rapor_mingguan','fallback_salin');setPrepared(true);}catch{appendWeeklyWaLog('rapor_mingguan','gagal');}}} style={{width:'100%',marginTop:8,padding:12,border:0,borderRadius:11,background:'#e9edf7',color:'#26314b',fontWeight:800}}>Gagal membuka WA? Salin laporan</button>
   <button disabled={!prepared} onClick={()=>{try{appendWeeklyWaLog('rapor_mingguan','berhasil_dikonfirmasi');localStorage.setItem(SENT,progress.week);window.dispatchEvent(new Event(REPORT_STATUS_EVENT));}catch{}setOpen(false);}} style={{width:'100%',marginTop:8,padding:12,border:0,borderRadius:11,background:prepared?'#3157b7':'#aab2c2',color:'#fff',fontWeight:800}}>Saya sudah mengirim rapor ke Mami</button>
   <small style={{display:'block',marginTop:10,opacity:.65}}>Setelah menekan Kirim di WhatsApp, konfirmasikan di sini. Aplikasi tidak dapat memverifikasi pengiriman WhatsApp; Aplikasi tidak dapat memverifikasi pengiriman WhatsApp; status ini berdasarkan konfirmasi Grace. Status berhasil dicatat setelah Grace mengonfirmasi; jika gagal, gunakan tombol salin.</small>
  </div>
 </div>;
};
