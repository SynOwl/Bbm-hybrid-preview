import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { bukaWA } from '../utils/whatsapp';
import { getDailyUsedMinutes } from '../utils/dailyLedger';
import { MAPEL } from '../data/constants';
import {
  BUILDER_MAPEL_NUMBER,
  buildMode1BonusRequestLines,
  formatBonusMinutes,
  readMode1BonusRequest,
  saveMode1BonusRequest,
  type Mode1BonusRequest,
} from '../utils/mode1BonusRequest';

type BonusItem = { id: number; mapel: string; menit: number; diambil: boolean };
type BonusLedger = { week: string; bonuses: BonusItem[]; claimed?: string[] };
type BonusAmount = { jam: string; menit: string };

const bonusWeekWIB = () => {
  const d = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const day = d.getUTCDay();
  d.setUTCDate(d.getUTCDate() - ((day + 6) % 7));
  return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
};
const readLedger = (): BonusLedger => {
  try {
    const value = JSON.parse(localStorage.getItem('bbm_weekly_bonus_v1') || 'null');
    if (value?.week === bonusWeekWIB() && Array.isArray(value.bonuses)) return { ...value, claimed: Array.isArray(value.claimed) ? value.claimed : [] };
  } catch {}
  return { week: bonusWeekWIB(), bonuses: [], claimed: [] };
};
const dailyQuota = () => {
  const used = getDailyUsedMinutes();
  return { allowance: 420, used, remaining: Math.max(0, 420 - used) };
};

export const BonusScreen: React.FC = () => {
  const { go, showToast, setCurrentMode } = useApp();
  const [ledger, setLedger] = useState<BonusLedger>(readLedger);
  const [notice, setNotice] = useState('');
  const [quota, setQuota] = useState(dailyQuota);
  const [lastClaim, setLastClaim] = useState<{ id: number; mapel: string; used: number; remaining: number } | null>(null);
  const [selectedMapels, setSelectedMapels] = useState<string[]>([]);
  const [amounts, setAmounts] = useState<Record<string, BonusAmount>>({});
  const [request, setRequest] = useState<Mode1BonusRequest | null>(readMode1BonusRequest);
  const [requestError, setRequestError] = useState('');
  const available = ledger.bonuses.filter(item => !item.diambil);
  const total = available.reduce((sum, item) => sum + Math.max(0, Number(item.menit) || 0), 0);
  const requestedTotal = useMemo(() => selectedMapels.reduce((sum, mapel) => {
    const value = amounts[mapel] || { jam: '0', menit: '0' };
    return sum + Math.max(0, Math.floor(Number(value.jam) || 0)) * 60 + Math.max(0, Math.min(59, Math.floor(Number(value.menit) || 0)));
  }, 0), [selectedMapels, amounts]);

  useEffect(() => {
    setLedger(readLedger());
    setQuota(dailyQuota());
    setRequest(readMode1BonusRequest());
  }, []);

  const claim = (id: number) => {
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
      setNotice('✅ Bonus tersimpan ditandai sudah diambil. Kuota harian tidak berubah.');
      showToast('✅ Status bonus tersimpan. Mami tetap mengatur Family Link secara manual.');
    } catch {
      setNotice('⚠️ Status bonus belum bisa disimpan. Coba lagi.');
    }
  };

  const toggleMapel = (mapel: string) => {
    setSelectedMapels(current => current.includes(mapel) ? current.filter(item => item !== mapel) : [...current, mapel]);
    setRequestError('');
  };
  const updateAmount = (mapel: string, field: keyof BonusAmount, value: string) => {
    setAmounts(current => ({ ...current, [mapel]: { ...(current[mapel] || { jam: '0', menit: '0' }), [field]: value } }));
  };
  const saveRequest = () => {
    const rows = selectedMapels.map(mapel => ({
      mapel,
      jam: Number(amounts[mapel]?.jam || 0),
      menit: Number(amounts[mapel]?.menit || 0),
    }));
    const saved = saveMode1BonusRequest(rows);
    if (!saved) {
      setRequestError('Pilih minimal satu mapel dan isi bonus lebih dari 0 menit.');
      return;
    }
    setRequest(saved);
    setRequestError('');
    showToast('📝 Rincian rekomendasi bonus tersimpan. Belum diterapkan ke Family Link.');
  };
  const sendRequest = () => {
    if (!request) return;
    const message = [
      '💖 PERMOHONAN REKOMENDASI BONUS TIME MODE 1 💖',
      'Mi, mohon tinjau rincian bonus Grace berikut:',
      ...buildMode1BonusRequestLines(request),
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
        <p style={{ fontSize: 13, lineHeight: 1.5, opacity: .8, margin: '6px 0 12px' }}>Nomor Builder bersifat permanen dan berbeda dari ID bonus mingguan. Pilih satu atau beberapa mapel, lalu tentukan bonus jam dan menit untuk masing-masing mapel.</p>
        <div style={{ display: 'grid', gap: 9 }}>
          {MAPEL.map(item => {
            const selected = selectedMapels.includes(item.nama);
            const amount = amounts[item.nama] || { jam: '0', menit: '0' };
            return <div key={item.nama} style={{ border: '1px solid var(--border, #d8deea)', borderRadius: 12, padding: 10 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 9, fontWeight: 800 }}>
                <input type="checkbox" checked={selected} onChange={() => toggleMapel(item.nama)} />
                <span>{item.icon} Pilihan Builder #{BUILDER_MAPEL_NUMBER[item.nama]} — {item.nama}</span>
              </label>
              {selected && <><div style={{ fontSize: 12, fontWeight: 800, marginTop: 8 }}>Pilihan Builder #{BUILDER_MAPEL_NUMBER[item.nama]} — {item.nama} — {formatBonusMinutes(Math.max(0, Math.floor(Number(amount.jam) || 0)) * 60 + Math.max(0, Math.min(59, Math.floor(Number(amount.menit) || 0))) )}</div><div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 9, marginTop: 10 }}>
                <label style={{ fontSize: 12 }}>Jam
                  <input aria-label={'Bonus jam ' + item.nama} type="number" min="0" step="1" inputMode="numeric" value={amount.jam} onChange={event => updateAmount(item.nama, 'jam', event.target.value)} style={{ display: 'block', width: '100%', padding: 9, borderRadius: 8, border: '1px solid #b9c3d4', marginTop: 4 }} />
                </label>
                <label style={{ fontSize: 12 }}>Menit (0–59)
                  <input aria-label={'Bonus menit ' + item.nama} type="number" min="0" max="59" step="1" inputMode="numeric" value={amount.menit} onChange={event => updateAmount(item.nama, 'menit', event.target.value)} style={{ display: 'block', width: '100%', padding: 9, borderRadius: 8, border: '1px solid #b9c3d4', marginTop: 4 }} />
                </label>
              </div></>}
            </div>;
          })}
        </div>
        <div style={{ background: '#eef4ff', borderRadius: 12, padding: 12, marginTop: 12, color: '#20345b' }}>
          <div style={{ fontSize: 12, fontWeight: 800 }}>TOTAL BONUS DIMINTA</div>
          <div style={{ fontSize: 25, fontWeight: 900 }}>{formatBonusMinutes(requestedTotal)}</div>
          <div style={{ fontSize: 12 }}>{selectedMapels.length} mapel dipilih · {requestedTotal} menit</div>
        </div>
        {requestError && <div role="alert" style={{ color: '#b42318', fontSize: 13, marginTop: 9 }}>{requestError}</div>}
        <button type="button" className="btn-p" onClick={saveRequest} style={{ width: '100%', minHeight: 48, marginTop: 12 }}>Simpan Rincian Rekomendasi</button>
      </div>

      {request && <div className="card" style={{ padding: 16, marginBottom: 14 }}>
        <b>📋 Rincian rekomendasi tersimpan</b>
        <div style={{ fontSize: 12, opacity: .72, margin: '4px 0 10px' }}>Status: MENUNGGU PERSETUJUAN MAMI · bukan bonus yang sudah diberikan</div>
        {request.items.map((item, index) => <div key={item.mapel} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '7px 0', borderBottom: '1px solid #e5e9f0' }}>
          <span>Pilihan Builder #{item.builderNumber} — {item.mapel}</span><b>{formatBonusMinutes(item.totalMenit)}</b>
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
        <b>Kuota harian tetap</b>
        <div style={{ fontSize: 24, fontWeight: 900, margin: '6px 0' }}>420 menit (7 jam)</div>
        <div style={{ fontSize: 13, opacity: .75 }}>Terpakai {formatBonusMinutes(quota.used)} · Sisa {formatBonusMinutes(quota.remaining)}. Rekomendasi bonus tidak mengubah kuota harian.</div>
      </div>
      {notice && <div role="status" className="card" style={{ padding: 12, marginBottom: 12 }}>{notice}</div>}
      {lastClaim && <div className="card" style={{ padding: 14, marginBottom: 12 }}>
        <div style={{ fontWeight: 800, marginBottom: 10 }}>✅ ID bonus mingguan #{lastClaim.id} ({lastClaim.mapel}) ditandai diambil.</div>
        <button type="button" className="btn-p" style={{ width: '100%', minHeight: 48 }} onClick={() => {
          const pesan = `Mi, Grace menandai ID bonus mingguan #${lastClaim.id} (${lastClaim.mapel}) +30 menit sudah diambil.\nKuota harian hari ini: ${formatBonusMinutes(lastClaim.used)} terpakai, ${formatBonusMinutes(lastClaim.remaining)} sisa.`;
          bukaWA(pesan, showToast);
        }}>📨 Kirim status bonus tersimpan ke Mami</button>
      </div>}
      <div style={{ display: 'grid', gap: 10 }}>
        {available.length ? available.map(item => (
          <div key={item.id} className="card" style={{ padding: 13, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <div><b>ID bonus mingguan #{item.id} — {item.mapel}</b><div style={{ fontSize: 13, opacity: .75 }}>+{item.menit} menit</div></div>
            <button type="button" className="btn-p" onClick={() => claim(item.id)}>AMBIL ID #{item.id}</button>
          </div>
        )) : <div className="card" style={{ padding: 16, textAlign: 'center' }}>Belum ada bonus tersimpan untuk periode ini.</div>}
      </div>
      <button type="button" className="btn-s" style={{ width: '100%', marginTop: 18 }} onClick={() => go('s-dash')}>← Kembali ke Beranda</button>
    </div>
  );
};
