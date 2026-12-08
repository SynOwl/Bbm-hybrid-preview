import React, {useEffect,useMemo,useState} from 'react';
import {useApp} from '../context/AppContext';
import {bukaWA} from '../utils/whatsapp';
import {MAPEL} from '../data/constants';
import bankBindo from '../data/bank-bindo.json';
type Q={id:string;mapel:string;tipe:'pg'|'bs';soal:string;opsi?:string[];kunci:string;hint:string[];jelasan:string;tags:string[]};
type Mode='baru'|'ulang'|'semua';
const BANK=bankBindo as Q[], KEY='grace_bank_bindo_history_v1', LIMIT=120;
const readHistory=()=>{try{return JSON.parse(localStorage.getItem(KEY)||'{"answered":[],"wrong":[]}')}catch{return{answered:[],wrong:[]}}};
const shuffle=<T,>(a:T[])=>{const x=a.slice();for(let i=x.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[x[i],x[j]]=[x[j],x[i]];}return x;};
export const BankSoalScreen:React.FC=()=>{
 const {go,showToast,currentMapel,currentJumlah}=useApp();
 const [mapel,setMapel]=useState(currentMapel || 'B. Indonesia'),[jumlah,setJumlah]=useState(currentJumlah || 10),[mode,setMode]=useState<Mode>('baru'),[tema,setTema]=useState('Semua tema'),[topik,setTopik]=useState('');
 const [history,setHistory]=useState(readHistory),[questions,setQuestions]=useState<Q[]>([]),[answers,setAnswers]=useState<Record<string,string|null>>({});
 const [index,setIndex]=useState(0),[seconds,setSeconds]=useState(LIMIT),[hint,setHint]=useState(0),[started,setStarted]=useState(false),[finished,setFinished]=useState(false),[paused,setPaused]=useState(false);
 const themes=useMemo(()=>['Semua tema',...Array.from(new Set(BANK.map(q=>q.tags[0])))],[]);
 const available=useMemo(()=>{if(mapel!=='B. Indonesia')return[];let a=BANK;if(tema!=='Semua tema')a=a.filter(q=>q.tags[0]===tema);const k=topik.trim().toLowerCase();if(k)a=a.filter(q=>(q.soal+' '+q.tags.join(' ')).toLowerCase().includes(k));if(mode==='baru')a=a.filter(q=>!history.answered.includes(q.id));if(mode==='ulang')a=a.filter(q=>history.wrong.includes(q.id));return a;},[mapel,tema,topik,mode,history]);
 const q=questions[index],correct=questions.filter(x=>answers[x.id]===x.kunci).length,score=questions.length?Math.round(correct/questions.length*100):0,stars=questions.length?Math.round(correct/questions.length*5):0;
 useEffect(()=>{if(!started||finished||paused||!q||answers[q.id]!==undefined)return;const t=window.setInterval(()=>setSeconds(s=>{if(s<=1){setAnswers(a=>({...a,[q.id]:null}));setIndex(i=>i+1);setHint(0);return LIMIT;}return s-1;}),1000);return()=>window.clearInterval(t);},[started,finished,paused,q,answers]);
 useEffect(()=>{if(!started||index<questions.length||!questions.length)return;setFinished(true);const h={answered:Array.from(new Set(history.answered.concat(questions.map(x=>x.id)))),wrong:Array.from(new Set(history.wrong.filter((id: string)=>!questions.some(x=>x.id===id)).concat(questions.filter(x=>answers[x.id]!==x.kunci).map(x=>x.id))))};setHistory(h);try{localStorage.setItem(KEY,JSON.stringify(h));}catch{}},[started,index,questions,answers]);
 const start=()=>{if(available.length<jumlah){showToast('Stok sesuai pilihan hanya '+available.length+' soal.');return;}setQuestions(shuffle(available).slice(0,jumlah));setAnswers({});setIndex(0);setSeconds(LIMIT);setHint(0);setFinished(false);setPaused(false);setStarted(true);};
 const choose=(v:string)=>{if(q&&answers[q.id]===undefined)setAnswers(a=>({...a,[q.id]:v}));};
 const next=()=>{if(!q)return;if(answers[q.id]===undefined)setAnswers(a=>({...a,[q.id]:null}));setIndex(i=>i+1);setSeconds(LIMIT);setHint(0);};
 const speak=(v:string)=>{if(!('speechSynthesis'in window)){showToast('Fitur suara tidak tersedia.');return;}window.speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(v);u.lang='id-ID';u.rate=.9;window.speechSynthesis.speak(u);};
 const send=()=>{const d=questions.map((x,i)=>(i+1)+'. '+x.soal+'\nJawaban: '+(answers[x.id]??'Tidak dijawab')+' · Kunci: '+x.kunci).join('\n\n');bukaWA(['📚 LAPORAN LATIHAN GRACE','Tanggal: '+new Date().toLocaleDateString('id-ID'),'Mapel: '+mapel,'Jumlah: '+questions.length,'Benar: '+correct,'Nilai: '+score+'/100','Bintang: '+'⭐'.repeat(stars),'',d].join('\n'),showToast);};
 const request=()=>bukaWA('📩 PERMINTAAN SOAL BARU DARI GRACE\nMapel: '+mapel+'\nJumlah: '+jumlah+'\nTopik: '+(topik||tema)+'\nMohon tambahkan paket ini ke bank soal lokal BBM x H2H.',showToast);
 const panel:React.CSSProperties={background:'rgba(255,255,255,.12)',border:'1px solid rgba(255,255,255,.25)',borderRadius:16,padding:14,marginBottom:12},btn:React.CSSProperties={width:'100%',padding:12,border:0,borderRadius:12,fontWeight:800,marginTop:8};
 return <div className="screen"><div className="head">📚 Bank Soal Grace</div>
 {!started&&<><div className="info">Pilih latihan dari bank yang tertanam. B. Indonesia tersedia offline; paket mapel lain dapat diminta ke Mami.</div><div style={panel}>
 <label>Mapel</label><select className="gm-input" value={mapel} onChange={e=>setMapel(e.target.value)}>{MAPEL.map(m=><option key={m.nama} value={m.nama}>{m.icon} {m.nama}</option>)}</select>
 <label>Jumlah soal</label><select className="gm-input" value={jumlah} onChange={e=>setJumlah(+e.target.value)}>{[5,10,15,20,25,30,35,40].map(n=><option key={n}>{n}</option>)}</select>
 <label>Tema</label><select className="gm-input" value={tema} onChange={e=>setTema(e.target.value)}>{themes.map(t=><option key={t}>{t}</option>)}</select>
 <label>Topik khusus</label><input className="gm-input" value={topik} onChange={e=>setTopik(e.target.value)} placeholder="sinonim, imbuhan, paragraf..."/>
 <label>Mode</label><select className="gm-input" value={mode} onChange={e=>setMode(e.target.value as Mode)}><option value="baru">Soal baru</option><option value="ulang">Ulangi soal salah</option><option value="semua">Semua soal</option></select>
 <p>Tersedia: <b>{available.length}</b> soal · timer 2 menit/soal.</p></div>
 {available.length>=jumlah?<button className="btn-p" style={btn} onClick={start}>▶ Mulai latihan</button>:<div className="info">Paket soal untuk pilihan ini belum tersedia di bank lokal. Saat ini bank soal yang tersedia adalah Bahasa Indonesia.</div>}
 <button className="btn-s" style={btn} onClick={()=>go('s-dash')}>← Kembali</button></>}
 {started&&!finished&&q&&!paused&&<><div style={panel}><b>{mapel} · {index+1}/{questions.length}</b><button className="btn-s" style={{float:'right',padding:'6px 12px',marginTop:0}} onClick={()=>setPaused(true)}>Ⅱ Jeda</button><div style={{clear:'both'}}/><small>{q.tags[0]} · {q.tags[1]}</small><h3>{q.soal}</h3><button className="btn-s" onClick={()=>speak(q.soal)}>🔊 Dengarkan soal</button></div>
 <div style={panel}>{(q.tipe==='pg'?q.opsi||[]:['BENAR','SALAH']).map((v,i)=><button key={v} disabled={answers[q.id]!==undefined} style={{...btn,textAlign:'left',background:answers[q.id]===v?'#ffe08a':'white',color:'#321'}} onClick={()=>choose(v)}>{q.tipe==='pg'?String.fromCharCode(65+i)+'. ':''}{v}</button>)}{answers[q.id]!==undefined&&<b>{answers[q.id]===q.kunci?'✅ Benar! ⭐⭐⭐⭐⭐':'💡 Belum tepat.'}</b>}</div>
 <div style={panel}><b>Petunjuk {hint}/{q.hint.length}</b>{hint>0&&<p>{q.hint[hint-1]}</p>}<button className="btn-s" disabled={hint>=q.hint.length} onClick={()=>setHint(h=>h+1)}>💡 Petunjuk berikutnya</button><button className="btn-p" style={btn} disabled={answers[q.id]===undefined} onClick={next}>{index===questions.length-1?'Lihat hasil':'Soal berikutnya →'}</button><button className="btn-s" style={btn} onClick={()=>setStarted(false)}>Keluar</button></div></>}
 {started&&!finished&&paused&&<div style={{...panel,textAlign:'center'}}><h3>⏸️ Latihan dijeda</h3><p>Waktu soal berhenti sementara.</p><button className="btn-p" style={btn} onClick={()=>setPaused(false)}>▶ Lanjutkan latihan</button><button className="btn-s" style={btn} onClick={()=>{setPaused(false);setStarted(false);}}>Keluar dari latihan</button></div>}
 {finished&&<div style={panel}><h2 style={{textAlign:'center'}}>🏆 Latihan selesai</h2><div style={{textAlign:'center',fontSize:28}}>{'⭐'.repeat(stars)||'☆'}</div><h2 style={{textAlign:'center'}}>{score}/100</h2><p style={{textAlign:'center'}}>{correct} benar dari {questions.length} soal.</p>{questions.map((x,i)=><div key={x.id} style={{borderTop:'1px solid #ffffff44',padding:8}}><b>{i+1}. {x.soal}</b><p>Jawaban: {answers[x.id]??'Tidak dijawab'} · Kunci: {x.kunci}</p><small>{x.jelasan}</small></div>)}<button className="btn-p" style={btn} onClick={send}>💬 Kirim hasil ke WhatsApp Mami</button><button className="btn-s" style={btn} onClick={()=>{setStarted(false);setFinished(false);}}>Latihan lagi</button><button className="btn-s" style={btn} onClick={()=>go('s-dash')}>Beranda</button></div>}
 </div>;
};