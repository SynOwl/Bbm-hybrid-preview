import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { bukaWA } from '../utils/whatsapp';
import { getDailyQuotaState } from '../utils/dailyLedger';
import { MAPEL } from '../data/constants';
import {
  buildMode1BonusRequestLines,
  formatBonusMinutes,
  readMode1BonusRequest,
  saveMode1BonusRequest,
  type Mode1BonusRequest,
} from '../utils/mode1BonusRequest';
import { buildCompletedMode1BonusRows, filterCompletedMode1ResultsForWibDay } from '../utils/bonusRules';

type BonusItem = { id: number; mapel: string; menit: number; diambil: boolean };
type BonusLedger = { week: string; bonuses: BonusItem[]; claimed?: string[] };

const bonusWeekWIB = () => {
  const d = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const day = d.getUTCDay();
  d.setUTCDate(d.getUTCDate() - ((day + 6) % 7));
  return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
};
const readLedger = (): BonusLedger => {
  const week = bonusWeekWIB();
  try {
    const value = JSON.parse(localStorage.getItem('bbm_weekly_bonus_v1') || 'null');
    if (value?.week === week && Array.isArray(value.bonuses)) return { ...value, claimed: Array.isArray(value.claimed) ? value.claimed : [] };
    if (value?.week && value.week !== week && Array.isArray(value.bonuses) && value.bonuses.length) {
      let archive: BonusLedger[] = [];
      try { const parsed = JSON.parse(localStorage.getItem('bbm_weekly_bonus_archive_v1') || '[]'); archive = Array.isArray(parsed) ? parsed : []; } catch {}
      if (!archive.some(item => item.week === value.week)) {
        archive.unshift({ ...value, claimed: Array.isArray(value.claimed) ? value.claimed : [] });
        localStorage.setItem('bbm_weekly_bonus_archive_v1', JSON.stringify(archive.slice(0, 52)));
      }
    }
    const fresh = { week, bonuses: [], claimed: [] };
    localStorage.setItem('bbm_weekly_bonus_v1', JSON.stringify(fresh));
    return fresh;
  } catch {}
  return { week, bonuses: [], claimed: [] };
};
const readCompletedMode1BonusRows = (): Array<{ mapel: string; totalMenit: number }> => {
  const now = new Date();
  const today = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  const todayKey = today.getUTCFullYear() + '-' + String(today.getUTCMonth() + 1).padStart(2, '0') + '-' + String(today.getUTCDate()).padStart(2, '0');
  const weekStart = new Date(today);
  const day = (weekStart.getUTCDay() + 6) % 7;
  weekStart.setUTCDate(weekStart.getUTCDate() - day);
  const week = weekStart.getUTCFullYear() + '-' + String(weekStart.getUTCMonth() + 1).padStart(2, '0') + '-' + String(weekStart.getUTCDate()).padStart(2, '0');
  try {
    const progress = JSON.parse(localStorage.getItem('progress-minggu-' + week) || localStorage.getItem('bbm_weekly_progress_v1') || 'null');
    if (!progress || progress.week !== week || !Array.isArray(progress.results)) return [];
    const todaySessions = filterCompletedMode1ResultsForWibDay(progress.results, now);
    return buildCompletedMode1BonusRows(todaySessions);
  } catch { return []; }
};
const dailyQuota = () => {
  const state = getDailyQuotaState();
  return {
    allowance: Math.max(0, Number(state.effectiveQuotaMinutes) || 0),
    used: Math.max(0, Number(state.used) || 0),
    remaining: Math.max(0, Number(state.remaining) || 0),
  };
};

export const BonusScreen: React.FC = () => {
  const { go, showToast, setCurrentMode, addSaving, addTodayReward } = useApp();
  const [ledger, setLedger] = useState<BonusLedger>(readLedger);
  const [notice, setNotice] = useState('');
  const [quota, setQuota] = useState(dailyQuota);
  const [lastClaim, setLastClaim] = useState<{ id: number; mapel: string; used: number; remaining: number } | null>(null);
  const [earnedRows, setEarnedRows] = useState<Array<{ mapel: string; totalMenit: number }>>(readCompletedMode1BonusRows);
  const [request, setRequest] = useState<Mode1BonusRequest | null>(readMode1BonusRequest);
  const [requestError, setRequestError] = useState('');
  const available = ledger.bonuses.filter(item => !item.diambil);
  const total = available.reduce((sum, item) => sum + Math.max(0, Number(item.menit) || 0), 0);
  const requestedTotal = earnedRows.reduce((sum, row) => sum + row.totalMenit, 0);

  useEffect(() => {
    setLedger(readLedger());
    setQuota(dailyQuota());
    setRequest(readMode1BonusRequest());
    setEarnedRows(readCompletedMode1BonusRows());
  }, []);

  useEffect(() => {
    let timer: number | undefined;
    const refreshDailyMode1 = () => {
      setEarnedRows(readCompletedMode1BonusRows());
      setRequest(readMode1BonusRequest());
    };
    const scheduleMidnightRefresh = () => {
      const now = Date.now();
      const wib = new Date(now + 7 * 60 * 60 * 1000);
      const nextWibMidnightUtc = Date.UTC(wib.getUTCFullYear(), wib.getUTCMonth(), wib.getUTCDate() + 1) - 7 * 60 * 60 * 1000;
      timer = window.setTimeout(() => {
        refreshDailyMode1();
        scheduleMidnightRefresh();
      }, Math.max(1, nextWibMidnightUtc - now));
    };
    const onVisible = () => { if (!document.hidden) refreshDailyMode1(); };
    scheduleMidnightRefresh();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const claim = (id: number) => {
    const current = readLedger();
    const item = current.bonuses.find(x => x.id === id && !x.diambil);
    if (!item) { setLedger(current); return; }
    try {
      const next: BonusLedger = {
        ...current,
        bonuses: current.bonuses.map(x => x.id === id ? { ...x, diambil: true } : x),
        claimed: [...new Set([...(current.claimed || []), item.mapel])],
      };
      localStorage.setItem('bbm_weekly_bonus_v1', JSON.stringify(next));
      const creditKey = 'bbm_weekly_bonus_device_credited_v1';
      let credited: string[] = [];
      try { const parsed = JSON.parse(localStorage.getItem(creditKey) || '[]'); credited = Array.isArray(parsed) ? parsed : []; } catch {}
      const creditId = current.week + ':' + item.id;
      if (!credited.includes(creditId)) {
        localStorage.setItem(creditKey, JSON.stringify([...credited, creditId]));
        addSaving(Math.max(0, Number(item.menit) || 0));
        addTodayReward('bonus', Math.max(0, Number(item.menit) || 0));
      }
      setLedger(next);
      const currentQuota = dailyQuota();
      setQuota(currentQuota);
      setLastClaim({ id: item.id, mapel: item.mapel, used: currentQuota.used, remaining: currentQuota.remaining });
      setNotice('✅ Bonus +30 menit masuk ke waktu perangkat. Terpakai/Sisa kuota Mode 2 tidak berubah.');
      showToast('🎁 Bonus masuk ke waktu perangkat satu kali. Pengaturan Family Link tetap manual oleh Mami.');
    } catch {
      setNotice('⚠️ Status bonus belum bisa disimpan. Coba lagi.');
    }
  };

  const saveRequest = () => {
    const currentRows = readCompletedMode1BonusRows();
    setEarnedRows(currentRows);
    const rows = currentRows.map(row => ({ mapel: row.mapel, jam: Math.floor(row.totalMenit / 60), menit: row.totalMenit % 60 }));
    const saved = saveMode1BonusRequest(rows);
    if (!saved) { setRequest(null); setRequestError('Belum ada sesi Mode 1 yang selesai hari ini.'); return; }
    setRequest(saved);
    setRequestError('');
    showToast('📝 Rincian berdasarkan sesi Mode 1 hari ini tersimpan. Menunggu persetujuan Mami.');
  };
  const sendRequest = () => {
    const currentRequest = readMode1BonusRequest();
    if (!currentRequest) {
      setRequest(null);
      showToast('Klaim Mode 1 sudah kedaluwarsa atau belum dibuat hari ini. Selesaikan sesi dan buat klaim pada hari yang sama.');
      return;
    }
    setRequest(currentRequest);
    const message = [
      '💖 PERMOHONAN REKOMENDASI BONUS TIME MODE 1 💖',
      'Mi, mohon tinjau rincian bonus Grace berikut:',
      ...buildMode1BonusRequestLines(currentRequest),
      '',
      'Persetujuan dan pengaturan Family Link tetap dilakukan Mami secara manual.',
    ].join('\n');
    bukaWA(message, showToast);
  };

  return (
    <div className="screen">
      <div className="greet">
        <span className="icons">💰🎁💰</span>
        <h1>💰 Bonus & Rekomendasi Mode 1</h1>
        <p>Mode 1 tetap latihan bebas tanpa kuota mingguan. Builder ini hanya menyusun permintaan bonus untuk ditinjau Mami.</p>
      </div>

      <div className="card" style={{ padding: 16, marginBottom: 14 }}>
        <b>📝 Builder Bonus Time Mode 1</b>
        <p style={{ fontSize: 13, lineHeight: 1.5, opacity: .8, margin: '6px 0 12px' }}>Mapel hanya muncul setelah Grace menyelesaikan sesi Mode 1 pada mapel tersebut. Nominal dihitung otomatis dari sesi selesai (jumlah soal × 5 menit); tidak ada input nominal manual.</p>
        {earnedRows.length ? <div style={{ display: 'grid', gap: 8 }}>
          {earnedRows.map((row, index) => <div key={row.mapel} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, border: '1px solid var(--border, #d8deea)', borderRadius: 10, padding: 11 }}>
            <b>{index + 1}. {row.mapel}</b><b>{formatBonusMinutes(row.totalMenit)}</b>
          </div>)}
        </div> : <div style={{ border: '1px dashed #aab4c5', borderRadius: 10, padding: 12, fontSize: 13 }}>Belum ada sesi Mode 1 selesai hari ini. Selesaikan latihan dan buat rekomendasi pada hari WIB yang sama.</div>}
        <div style={{ background: '#eef4ff', borderRadius: 12, padding: 12, marginTop: 12, color: '#20345b' }}>
          <div style={{ fontSize: 12, fontWeight: 800 }}>TOTAL REKOMENDASI</div>
          <div style={{ fontSize: 25, fontWeight: 900 }}>{formatBonusMinutes(requestedTotal)}</div>
          <div style={{ fontSize: 12 }}>{earnedRows.length} mapel dengan sesi Mode 1 selesai · {requestedTotal} menit</div>
        </div>
        {requestError && <div role="alert" style={{ color: '#b42318', fontSize: 13, marginTop: 9 }}>{requestError}</div>}
        <button type="button" className="btn-p" disabled={!earnedRows.length} onClick={saveRequest} style={{ width: '100%', minHeight: 48, marginTop: 12, opacity: earnedRows.length ? 1 : .55 }}>Buat Rekomendasi dari Sesi Selesai</button>
      </div>

      {request && <div className="card" style={{ padding: 16, marginBottom: 14 }}>
        <b>📋 Rincian rekomendasi tersimpan</b>
        <div style={{ fontSize: 12, opacity: .72, margin: '4px 0 10px' }}>Status: MENUNGGU PERSETUJUAN MAMI · bukan bonus yang sudah diberikan</div>
        {request.items.map((item, index) => <div key={item.mapel} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '7px 0', borderBottom: '1px solid #e5e9f0' }}>
          <span>{index + 1}. {item.mapel}</span><b>{formatBonusMinutes(item.totalMenit)}</b>
        </div>)}
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '12px 0', fontWeight: 900 }}>
          <span>TOTAL</span><span>{formatBonusMinutes(request.totalMenit)} ({request.totalMenit} menit)</span>
        </div>
        <div style={{ fontSize: 12, lineHeight: 1.5, opacity: .8 }}>Rincian ini hanya rekomendasi. Aplikasi tidak mengubah Family Link, ledger hadiah, atau kuota.</div>
        <button type="button" className="btn-p" style={{ width: '100%', minHeight: 46, marginTop: 10 }} onClick={sendRequest}>📨 Kirim Rincian ke Mami via WhatsApp</button>
      </div>}

      <button type="button" className="btn-s" style={{ width: '100%', minHeight: 46, marginBottom: 14 }} onClick={() => { setCurrentMode(1); go('s-mapel'); }}>▶️ Mulai Latihan Mode 1</button>

      <div className="card" style={{ padding: 16, marginBottom: 14 }}>
        <b>Total bonus tersimpan dari sesi mingguan</b>
        <div style={{ fontSize: 30, fontWeight: 900, margin: '6px 0' }}>{total} menit</div>
        <div style={{ fontSize: 13, opacity: .75 }}>Bonus +30 menit dari sesi pertama setiap mapel, Senin–Minggu. Pengaturan Family Link dilakukan Mami secara manual.</div>
      </div>
      <div className="card" style={{ padding: 16, marginBottom: 14 }}>
        <b>Kuota harian</b>
        <div style={{ fontSize: 24, fontWeight: 900, margin: '6px 0' }}>{formatBonusMinutes(quota.allowance)} ({quota.allowance} menit)</div>
        <div style={{ fontSize: 13, opacity: .75 }}>Terpakai {formatBonusMinutes(quota.used)} · Sisa {formatBonusMinutes(quota.remaining)}. Batas mengikuti konfigurasi harian, termasuk bonus libur; rekomendasi Mode 1 tidak mengubah kuota.</div>
      </div>
      {notice && <div role="status" className="card" style={{ padding: 12, marginBottom: 12 }}>{notice}</div>}
      {lastClaim && <div className="card" style={{ padding: 14, marginBottom: 12 }}>
        <div style={{ fontWeight: 800, marginBottom: 10 }}>✅ Bonus {lastClaim.id} ({lastClaim.mapel}) ditandai diambil.</div>
        <button type="button" className="btn-p" style={{ width: '100%', minHeight: 48 }} onClick={() => {
          const pesan = `Mi, Grace menandai bonus tersimpan ${lastClaim.id} (${lastClaim.mapel}) +30 menit sudah diambil.\nKuota harian hari ini: ${formatBonusMinutes(lastClaim.used)} terpakai, ${formatBonusMinutes(lastClaim.remaining)} sisa.`;
          bukaWA(pesan, showToast);
        }}>📨 Kirim status bonus tersimpan ke Mami</button>
      </div>}
      <div style={{ display: 'grid', gap: 10 }}>
        {available.length ? available.map(item => (
          <div key={item.id} className="card" style={{ padding: 13, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <div><b>{item.id}. {item.mapel}</b><div style={{ fontSize: 13, opacity: .75 }}>+{item.menit} menit</div></div>
            <button type="button" className="btn-p" onClick={() => claim(item.id)}>AMBIL {item.id}</button>
          </div>
        )) : <div className="card" style={{ padding: 16, textAlign: 'center' }}>Belum ada bonus tersimpan untuk periode ini.</div>}
      </div>
      <button type="button" className="btn-s" style={{ width: '100%', marginTop: 18 }} onClick={() => go('s-dash')}>← Kembali ke Beranda</button>
    </div>
  );
};
