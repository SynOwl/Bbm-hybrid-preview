import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { bukaWA } from '../utils/whatsapp';

type BonusItem = { id: number; mapel: string; menit: number; diambil: boolean };
type BonusLedger = { week: string; bonuses: BonusItem[]; claimed?: string[] };
const DAILY_REWARD_KEY = 'bbm_daily_reward_ledger_v1';
const todayWIB = () => {
  const d = new Date(Date.now() + 7 * 60 * 60 * 1000);
  return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
};
const bonusWeekWIB = () => {
  const d = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const day = d.getUTCDay();
  if (day === 0) d.setUTCDate(d.getUTCDate() + 1);
  else d.setUTCDate(d.getUTCDate() - ((day + 6) % 7));
  return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
};
const isSundayWIB = () => new Date(Date.now() + 7 * 60 * 60 * 1000).getUTCDay() === 0;
const readLedger = (): BonusLedger => {
  try {
    const value = JSON.parse(localStorage.getItem('bbm_weekly_bonus_v1') || 'null');
    if (value?.week === bonusWeekWIB() && Array.isArray(value.bonuses)) return { ...value, claimed: Array.isArray(value.claimed) ? value.claimed : [] };
  } catch {}
  return { week: bonusWeekWIB(), bonuses: [], claimed: [] };
};
const formatMinutes = (minutes: number) => {
  const hours = Math.floor(minutes / 60), rest = minutes % 60;
  return hours ? hours + ' jam' + (rest ? ' ' + rest + ' menit' : '') : minutes + ' menit';
};
const dailyQuota = () => {
  const date = todayWIB();
  let ledger: any = null;
  try { ledger = JSON.parse(localStorage.getItem(DAILY_REWARD_KEY) || 'null'); } catch {}
  const storedUsed = ledger?.days && typeof ledger.days === 'object' ? ledger.days[date] : (ledger?.date === date ? ledger.total : 0);
  const used = Math.min(420, Math.max(0, Number(storedUsed) || 0));
  return { allowance: 420, used, remaining: Math.max(0, 420 - used) };
};

export const BonusScreen: React.FC = () => {
  const { go, showToast } = useApp();
  const [ledger, setLedger] = useState<BonusLedger>(readLedger);
  const [notice, setNotice] = useState('');
  const [quota, setQuota] = useState(dailyQuota);
  const [lastClaim, setLastClaim] = useState<{ id: number; mapel: string; used: number; remaining: number } | null>(null);
  const available = ledger.bonuses.filter(item => !item.diambil);
  const total = available.reduce((sum, item) => sum + Math.max(0, Number(item.menit) || 0), 0);

  useEffect(() => {
    setLedger(readLedger());
    setQuota(dailyQuota());
  }, []);

  const claim = (id: number) => {
    if (isSundayWIB()) {
      setNotice('Bonus pekan sebelumnya sudah hangus sejak Minggu 00.00 WIB.');
      return;
    }
    const current = readLedger();
    const item = current.bonuses.find(x => x.id === id && !x.diambil);
    if (!item) { setLedger(current); return; }
    try {
      const next: BonusLedger = {
        ...current,
        bonuses: current.bonuses.map(x => x.id === id ? { ...x, diambil: true } : x),
        claimed: [...(current.claimed || []), item.mapel],
      };
      localStorage.setItem('bbm_weekly_bonus_v1', JSON.stringify(next));
      setLedger(next);
      const currentQuota = dailyQuota();
      setQuota(currentQuota);
      setLastClaim({ id: item.id, mapel: item.mapel, used: currentQuota.used, remaining: currentQuota.remaining });
      setNotice('✅ Bonus ditandai sudah diambil. Kuota harian tidak berubah.');
      showToast('✅ Bonus ditandai diambil. Mami akan mengatur Family Link secara manual.');
    } catch {
      setNotice('⚠️ Status bonus belum bisa disimpan. Coba lagi.');
    }
  };

  return (
    <div className="screen">
      <div className="greet">
        <span className="icons">💰🎁💰</span>
        <h1>💰 Bonus Tersimpan</h1>
        <p>Bonus +30 menit dari sesi pertama setiap mapel, Senin–Sabtu. Pengaturan waktu dilakukan Mami secara manual di Family Link.</p>
      </div>
      <div className="card" style={{ padding: 16, marginBottom: 14 }}>
        <b>Total bonus tersimpan</b>
        <div style={{ fontSize: 30, fontWeight: 900, margin: '6px 0' }}>{total} menit</div>
        <div style={{ fontSize: 13, opacity: .75 }}>Maksimal 300 menit per minggu · Bonus hangus Minggu 00.00 WIB.</div>
      </div>
      <div className="card" style={{ padding: 16, marginBottom: 14 }}>
        <b>Kuota harian tetap</b>
        <div style={{ fontSize: 24, fontWeight: 900, margin: '6px 0' }}>420 menit (7 jam)</div>
        <div style={{ fontSize: 13, opacity: .75 }}>Terpakai {formatMinutes(quota.used)} · Sisa {formatMinutes(quota.remaining)}. Bonus tidak mengubah kuota harian.</div>
      </div>
      {notice && <div role="status" className="card" style={{ padding: 12, marginBottom: 12 }}>{notice}</div>}
      {isSundayWIB() && <div className="card" style={{ padding: 12, marginBottom: 12 }}>Bonus tidak dapat diklaim pada hari Minggu. Bonus pekan sebelumnya sudah hangus.</div>}
      {lastClaim && <div className="card" style={{ padding: 14, marginBottom: 12 }}>
        <div style={{ fontWeight: 800, marginBottom: 10 }}>✅ Bonus {lastClaim.id} ({lastClaim.mapel}) ditandai diambil.</div>
        <button type="button" className="btn-p" style={{ width: '100%', minHeight: 48 }} onClick={() => {
          const pesan = `Mi, Grace ambil bonus ${lastClaim.id} (${lastClaim.mapel}) +30 menit.\nTolong tambahin ke Family Link ya!\nKuota harian hari ini: ${formatMinutes(lastClaim.used)} terpakai, ${formatMinutes(lastClaim.remaining)} sisa.`;
          bukaWA(pesan, showToast);
        }}>📨 Kirim ke Mami</button>
      </div>}
      <div style={{ display: 'grid', gap: 10 }}>
        {available.length ? available.map(item => (
          <div key={item.id} className="card" style={{ padding: 13, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <div><b>{item.id}. {item.mapel}</b><div style={{ fontSize: 13, opacity: .75 }}>+{item.menit} menit</div></div>
            <button type="button" className="btn-p" disabled={isSundayWIB()} onClick={() => claim(item.id)}>AMBIL {item.id}</button>
          </div>
        )) : <div className="card" style={{ padding: 16, textAlign: 'center' }}>Belum ada bonus tersimpan untuk periode ini.</div>}
      </div>
      <button type="button" className="btn-s" style={{ width: '100%', marginTop: 18 }} onClick={() => go('s-dash')}>← Kembali ke Beranda</button>
    </div>
  );
};
