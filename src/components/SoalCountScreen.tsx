import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { MODE1_OPTIONS, MODE2_OPTIONS } from '../data/constants';
import { suaraKlik } from '../utils/audio';

const DAILY_REWARD_KEY = 'bbm_daily_reward_ledger_v1';
const DAILY_REWARD_LIMIT = 420;
const APP_BUILD_COMMIT = import.meta.env.VITE_BUILD_COMMIT || 'unknown';
const APP_BUILD_TIME = import.meta.env.VITE_BUILD_TIME || 'unknown';
const readConfirmationAudit = () => {
  const rows: any[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i) || '';
      if (!key.startsWith('bbm_confirmed_session_')) continue;
      const raw = localStorage.getItem(key);
      try {
        const item = JSON.parse(raw || 'null');
        if (!item || typeof item !== 'object' || Array.isArray(item)) {
          rows.push({ key, timestamp: 'tidak terbaca', source: 'TIDAK DIKETAHUI', raw });
          continue;
        }
        const automatic = item.konfirmasi_otomatis === true || item.konfirmasi_via === 'AUTO_CONFIRM';
        const manual = item.konfirmasi_via === 'KIRIM_KE_WA_MAMI';
        const source = automatic ? 'AUTO' : manual ? 'MANUAL' : item.konfirmasi_via === 'BBM_RESULT' ? 'BBM_RESULT / bukan bukti klik manual' : 'TIDAK DIKETAHUI';
        rows.push({
          sesi_id: item.sesi_id || item.id || key.replace('bbm_confirmed_session_', ''),
          mapel: item.mapel || '',
          timestamp: item.waktu_konfirmasi || item.completedAt || item.updatedAt || 'timestamp tidak tercatat',
          source,
          raw
        });
      } catch {
        rows.push({ key, timestamp: 'tidak terbaca', source: 'TIDAK DIKETAHUI', raw });
      }
    }
  } catch {}
  return rows.sort((a, b) => String(a.timestamp).localeCompare(String(b.timestamp)));
};
const readRawAuditKeys = () => {
  const keys = [
    'bbm_sesi_terhitung_v1',
    'riwayatMapelMingguIni',
    'kuotaSekarang',
    'bbm_weekly_bonus_v1',
    'bbm_weekly_progress_v1',
    'bbm_session_ready_confirmation_v1',
    'bbm_pending_sessions_v1',
    'bbm_active_session_v1',
    'menungguSoal',
    'menungguMapel',
    'waktuBatasTunggu',
    'cobaKirimUlang'
  ];
  const result: Record<string, string> = {};
  keys.forEach(key => {
    try { result[key] = localStorage.getItem(key) ?? '(key tidak ada)'; }
    catch { result[key] = '(gagal dibaca)'; }
  });
  try {
    const week = (() => { const d = new Date(Date.now() + 7 * 60 * 60 * 1000); const day = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - day); return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0'); })();
    const key = 'progress-minggu-' + week;
    result[key] = localStorage.getItem(key) ?? '(key tidak ada)';
  } catch {}
  return result;
};
const dailyQuotaState = () => {
  const d = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const date = d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
  let ledger: any = null;
  try { ledger = JSON.parse(localStorage.getItem(DAILY_REWARD_KEY) || 'null'); } catch {}
  const used = ledger?.date === date ? Math.min(DAILY_REWARD_LIMIT, Math.max(0, Number(ledger.total) || 0)) : 0;
  const remaining = Math.max(0, DAILY_REWARD_LIMIT - used);
  return { remaining, maxQuestions: Math.floor(remaining / 6) };
};
const formatQuota = (minutes: number) => {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return hours ? hours + ' jam' + (rest ? ' ' + rest + ' menit' : '') : minutes + ' menit';
};

export const SoalCountScreen: React.FC = () => {
  const { go, currentMode, setCurrentJumlah, setCurrentWaktu, setCurrentMetode } = useApp();
  const [pilihan, setPilihan] = useState<{ soal: number; waktu: string } | null>(null);
  const options = currentMode === 1 ? MODE1_OPTIONS : MODE2_OPTIONS;
  const dailyQuota = dailyQuotaState();
  const mode2Unavailable = currentMode === 2 && dailyQuota.maxQuestions < 5;
  const diagnosticLedgerRaw = (() => { try { return localStorage.getItem(DAILY_REWARD_KEY) ?? '(key tidak ada)'; } catch { return '(localStorage tidak dapat dibaca)'; } })();
  const diagnosticLedger = (() => { try { return JSON.parse(diagnosticLedgerRaw); } catch { return null; } })();
  const diagnosticLedgerStatus = diagnosticLedgerRaw === '(key tidak ada)' ? 'KEY TIDAK ADA' : (diagnosticLedger && typeof diagnosticLedger === 'object' && !Array.isArray(diagnosticLedger) && (Object.keys(diagnosticLedger).length > 0) ? 'TERBACA' : 'LEDGER RUSAK');
    const diagnosticConfirmationAudit = readConfirmationAudit();
  const diagnosticPendingAudit = readRawAuditKeys();
const diagnosticDate = (() => { const d = new Date(Date.now() + 7 * 60 * 60 * 1000); return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0'); })();
  const diagnosticBankUsed = diagnosticLedger?.days && typeof diagnosticLedger.days === 'object' ? diagnosticLedger.days[diagnosticDate] : (diagnosticLedger?.date === diagnosticDate ? diagnosticLedger.total : 0);
  const diagnosticBankRemaining = Math.max(0, 420 - Math.min(420, Math.max(0, Number(diagnosticBankUsed) || 0)));
  const diagnosticBankState = { date: diagnosticDate, used: 420 - diagnosticBankRemaining, remaining: diagnosticBankRemaining, maxQuestions: Math.floor(diagnosticBankRemaining / 6) };

  const handleSelect = (soal: number, waktu: string) => {
    if (currentMode === 2 && soal > dailyQuotaState().maxQuestions) return;
    suaraKlik();
    setPilihan({ soal, waktu });
  };

  const konfirmasiPilihan = () => {
    if (!pilihan) return;
    if (currentMode === 2 && pilihan.soal > dailyQuotaState().maxQuestions) { setPilihan(null); return; }
    suaraKlik();
    setCurrentJumlah(pilihan.soal);
    setCurrentWaktu(pilihan.waktu);
    setCurrentMetode('HTML Aplikasi');
    setPilihan(null);
    go(currentMode === 1 ? 's-rincian' : 's-bank-soal');
  };

  return (
    <div className="screen">
      <details open style={{ background: '#fff8e8', border: '2px solid #d6a84b', borderRadius: 12, padding: 12, marginBottom: 14, color: '#303957' }}>
        <summary style={{ fontWeight: 900, cursor: 'pointer' }}>🛠️ Diagnostik kuota sementara · Mami</summary>
        <div style={{ fontSize: 12, marginTop: 8, lineHeight: 1.5 }}>
          <b>Build aplikasi:</b> {APP_BUILD_COMMIT.slice(0, 7)} · {APP_BUILD_TIME}<br />
          <b>Status ledger:</b> {diagnosticLedgerStatus}<br />
          <b>Waktu WIB / tanggal kunci:</b> {diagnosticDate}<br />
          <b>SoalCountScreen.dailyQuotaState():</b> {JSON.stringify(dailyQuota)}<br />
          <b>BankSoalScreen.dailyQuotaState() (pembacaan days):</b> {JSON.stringify(diagnosticBankState)}<br />
          <b>ISI MENTAH localStorage · bbm_daily_reward_ledger_v1:</b>
          <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: 11, background: '#f2f2f2', padding: 9, borderRadius: 8 }}>{diagnosticLedgerRaw}</pre>
          <b>CATATAN KONFIRMASI SESI (read-only; sumber dari record tersimpan):</b>
          <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: 11, background: '#f2f2f2', padding: 9, borderRadius: 8 }}>{JSON.stringify(diagnosticConfirmationAudit, null, 2)}</pre>
          <b>ISI MENTAH KEY TERLINDUNGI, RIWAYAT MAPEL, BONUS MINGGUAN, KONFIRMASI & PENDING:</b>
          <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: 11, background: '#f2f2f2', padding: 9, borderRadius: 8 }}>{JSON.stringify(diagnosticPendingAudit, null, 2)}</pre>
        </div>
      </details>
      <div className="head">💖 Mau berapa soal?</div>
      {currentMode === 2 && <div style={{ background: mode2Unavailable ? '#fff0f0' : '#eef8ff', border: '1px solid ' + (mode2Unavailable ? '#f3b6b6' : '#b8ddf4'), borderRadius: 14, padding: 13, marginBottom: 14, color: '#303957', lineHeight: 1.5 }}>
        {dailyQuota.remaining < 6
          ? <><b>🔒 Mode Buka Kunci terkunci hari ini.</b><br />Kuota harian 7 jam sudah terpakai semua. Besok bisa main lagi ya Grace! 🐰</>
          : <><b>Sisa kuota hari ini: {formatQuota(dailyQuota.remaining)} ({dailyQuota.remaining} menit) · Max {dailyQuota.maxQuestions} soal</b>{dailyQuota.maxQuestions < 5 && <div>Sisa kuota belum cukup untuk sesi minimal 5 soal (30 menit).</div>}</>}
      </div>}
      <div>
        {options.map((opt) => {
          const disabled = currentMode === 2 && (mode2Unavailable || opt.soal > dailyQuota.maxQuestions);
          return <div key={opt.soal} className="opt-item" role="button" aria-disabled={disabled} tabIndex={disabled ? -1 : 0}
            onClick={() => { if (!disabled) handleSelect(opt.soal, opt.waktu); }}
            style={disabled ? { opacity: 0.38, filter: 'grayscale(1)', cursor: 'not-allowed', pointerEvents: 'none' } : undefined}>
            <div className="o-icon">🔢</div>
            <div><div className="o-title">{opt.soal} soal</div><div className="o-sub">≈ {opt.waktu}{disabled && currentMode === 2 ? ' · melebihi sisa kuota' : ''}</div></div>
          </div>;
        })}
      </div>
      {mode2Unavailable && <button type="button" className="btn-s" onClick={() => go('s-dash')} style={{ width: '100%', marginTop: 12 }}>🏠 Kembali ke Beranda</button>}

      {pilihan && <div role="dialog" aria-modal="true" aria-labelledby="konfirmasi-jumlah-title" style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(20,18,45,.72)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
        <div style={{ width: '100%', maxWidth: 380, background: '#fff', color: '#303957', borderRadius: 22, padding: 22, boxShadow: '0 16px 50px rgba(0,0,0,.25)' }}>
          <div style={{ fontSize: 30, textAlign: 'center' }}>📝</div>
          <h3 id="konfirmasi-jumlah-title" style={{ textAlign: 'center', margin: '8px 0' }}>Yakin pilih {pilihan.soal} soal?</h3>
          <p style={{ textAlign: 'center', lineHeight: 1.5, fontSize: 14 }}>Kamu akan mengerjakan <b>{pilihan.soal} soal</b>. Periksa dulu, ya!</p>
          <p style={{ textAlign: 'center', lineHeight: 1.5, fontSize: 13, color: '#9a4b35' }}>Kalau sudah tekan “Ya, mulai”, jumlah soal tidak bisa diganti saat sesi berjalan. Kalau mau ganti, tekan “Pilih lagi”.</p>
          {currentMode === 2 && pilihan.soal > dailyQuotaState().maxQuestions && <p style={{ textAlign: 'center', lineHeight: 1.5, fontSize: 13, color: '#b42318', fontWeight: 800 }}>Kuota hari ini tidak cukup untuk {pilihan.soal} soal. Maksimal {dailyQuotaState().maxQuestions} soal.</p>}
          <button type="button" className="btn-s" onClick={konfirmasiPilihan} disabled={currentMode === 2 && pilihan.soal > dailyQuotaState().maxQuestions} style={{ width: '100%', marginTop: 8, opacity: currentMode === 2 && pilihan.soal > dailyQuotaState().maxQuestions ? 0.45 : 1 }}>✅ Ya, mulai belajar</button>
          <button type="button" className="btn-s" onClick={() => { suaraKlik(); setPilihan(null); }} style={{ width: '100%', marginTop: 8, background: '#f1f1f7', color: '#4b4b65' }}>↩ Pilih lagi</button>
        </div>
      </div>}

      <button
        className="btn-s back-button-floating"
        onClick={() => {
          suaraKlik();
          go('s-mapel');
        }}
      >
        ← Kembali
      </button>
    </div>
  );
};
