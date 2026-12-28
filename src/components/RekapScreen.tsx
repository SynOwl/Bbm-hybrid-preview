import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { suaraKlik, suaraHadiah, suaraSalah } from '../utils/audio';
import { bukaWA } from '../utils/whatsapp';
import { getSheetsConfig } from '../services/sheetsSync';

export const RekapScreen: React.FC = () => {
  const {
    go,
    rekapList,
    resetRekap,
    showToast,
    sheetsSyncStatus,
    lastSyncTime,
    syncErrorMessage,
    offlineQueueCount,
    syncToSheets,
    pullFromSheets,
    testSheetsConn,
    updateSheetsConfig,
  } = useApp();

  const [showConfigModal, setShowConfigModal] = useState<boolean>(false);
  const [inputUrl, setInputUrl] = useState<string>('');
  const [inputToken, setInputToken] = useState<string>('');
  const [showToken, setShowToken] = useState<boolean>(false);
  const [testingConn, setTestingConn] = useState<boolean>(false);
  const [testResult, setTestResult] = useState<{
    success: boolean;
    message: string;
    probeId?: string;
    testTabMissing?: boolean;
  } | null>(null);
  const [isSyncingAction, setIsSyncingAction] = useState<boolean>(false);
  const [weeklyProgress, setWeeklyProgress] = useState<any>(null);
  const [claimCommand, setClaimCommand] = useState<string>('');
  const [claimMessage, setClaimMessage] = useState<string>('');

  useEffect(() => {
    const weekDate = new Date(Date.now() + 7 * 60 * 60 * 1000);
    const day = (weekDate.getUTCDay() + 6) % 7;
    weekDate.setUTCDate(weekDate.getUTCDate() - day);
    const week = weekDate.getUTCFullYear() + '-' + String(weekDate.getUTCMonth() + 1).padStart(2, '0') + '-' + String(weekDate.getUTCDate()).padStart(2, '0');
    try {
      const keyed = JSON.parse(localStorage.getItem('progress-minggu-' + week) || 'null');
      let saved = keyed?.week === week ? keyed : JSON.parse(localStorage.getItem('bbm_weekly_progress_v1') || 'null');
      if (saved && !saved.bonusMapel) saved.bonusMapel = saved.bonus || {};
      if (saved) delete saved.bonus;
      if (!saved || saved.week !== week) {
        if (saved?.week) {
          const archive = JSON.parse(localStorage.getItem('bbm_weekly_archive_v1') || '[]');
          const safeArchive = Array.isArray(archive) ? archive.filter((x: any) => x?.week !== saved.week) : [];
          safeArchive.unshift(saved);
          localStorage.setItem('bbm_weekly_archive_v1', JSON.stringify(safeArchive.slice(0, 4)));
        }
        saved = { week, mapel: {}, bonusMapel: {}, totalHadiah: 0, feedback: [], results: [] };
        const freshSerialized = JSON.stringify(saved);
        localStorage.setItem('progress-minggu-' + week, freshSerialized);
        localStorage.setItem('bbm_weekly_progress_v1', freshSerialized);
      } else {
        const migratedSerialized = JSON.stringify(saved);
        localStorage.setItem('progress-minggu-' + week, migratedSerialized);
        localStorage.setItem('bbm_weekly_progress_v1', migratedSerialized);
      }
      setWeeklyProgress(saved);
    } catch {
      setWeeklyProgress({ week, mapel: {}, bonusMapel: {}, totalHadiah: 0, feedback: [], results: [] });
    }
  }, []);

  const ambilBonusDenganPerintah = () => {
    const match = claimCommand.trim().match(/^AMBIL\s+(\d+)$/i);
    if (!match || !weeklyProgress) {
      setClaimMessage('Format perintah: AMBIL 1');
      return;
    }
    const subjects = Object.keys(weeklyProgress.bonusMapel || {}).filter((key) => Number(weeklyProgress.bonusMapel[key] || 0) > 0);
    const index = Number(match[1]) - 1;
    const subject = subjects[index];
    if (!subject) {
      setClaimMessage('Nomor bonus tidak tersedia atau bonus sudah diambil.');
      return;
    }
    const minutes = Number(weeklyProgress.bonusMapel[subject] || 0);
    const next = {
      ...weeklyProgress,
      bonusMapel: { ...weeklyProgress.bonusMapel, [subject]: 0 },
      bonusDiambil: { ...(weeklyProgress.bonusDiambil || {}), [subject]: minutes },
    };
    const serialized = JSON.stringify(next);
    localStorage.setItem('progress-minggu-' + weeklyProgress.week, serialized);
    localStorage.setItem('bbm_weekly_progress_v1', serialized);
    setWeeklyProgress(next);
    setClaimMessage('Bonus mapel ' + minutes + ' menit untuk ' + subject + ' ditandai diambil. Saldo ini tetap terpisah dari tabunganGame.');
    setClaimCommand('');
  };

  useEffect(() => {
    const cfg = getSheetsConfig();
    setInputUrl(cfg.webAppUrl);
    setInputToken(cfg.token);
  }, [showConfigModal]);

  const now = new Date();
  const awal = new Date(now);
  const diff = (now.getDay() + 6) % 7;
  awal.setDate(now.getDate() - diff);
  awal.setHours(0, 0, 0, 0);

  const mingguIni = rekapList.filter((x) => {
    return x.waktu ? new Date(x.waktu) >= awal : true;
  });

  let totalMenit = 0;
  let totalSoal = 0;
  let totalBonus = 0;
  let totalBelajar = 0;
  const nilaiList: number[] = [];

  mingguIni.forEach((x) => {
    if (x.jenis === 'Bonus') {
      totalBonus++;
      totalMenit += x.menit || 0;
    }
    if (x.jenis === 'Belajar') {
      totalBelajar++;
      totalSoal += x.jumlahSoal || 0;
      if (typeof x.skor === 'number') nilaiList.push(x.skor);
    }
  });

  const rata = nilaiList.length
    ? Math.round(nilaiList.reduce((a, b) => a + b, 0) / nilaiList.length)
    : null;

  // Export hanya membaca snapshot minggu berjalan; tidak menulis/mengubah ledger.
  const handleExportMasteryLedger = () => {
    try {
      const weekDate = new Date(Date.now() + 7 * 60 * 60 * 1000);
      const day = (weekDate.getUTCDay() + 6) % 7;
      weekDate.setUTCDate(weekDate.getUTCDate() - day);
      const week = weekDate.getUTCFullYear() + '-' + String(weekDate.getUTCMonth() + 1).padStart(2, '0') + '-' + String(weekDate.getUTCDate()).padStart(2, '0');
      const keyed = JSON.parse(localStorage.getItem('progress-minggu-' + week) || 'null');
      const legacy = JSON.parse(localStorage.getItem('bbm_weekly_progress_v1') || 'null');
      const snapshot = keyed?.week === week ? keyed : legacy?.week === week ? legacy : weeklyProgress;
      const payload = {
        schema: 'bbm-weekly-mastery-export-v1',
        exportedAt: new Date().toISOString(),
        week,
        progress: { mapel: snapshot?.mapel && typeof snapshot.mapel === 'object' ? snapshot.mapel : {} },
        weekly: { results: Array.isArray(snapshot?.results) ? snapshot.results : [] }
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'bbm-ledger-grace-' + week + '.json';
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      showToast('✅ Export ledger JSON berhasil diunduh. Kirim file ini ke Mami.');
    } catch (error) {
      showToast('⚠️ Export ledger gagal. Data lokal tidak diubah; coba lagi.');
    }
  };

  const handleKirimRekapWA = () => {
    suaraKlik();
    let pesan = '📊 REKAP MINGGUAN GRACE\n\n';
    pesan += `📅 Dibuat: ${now.toLocaleString('id-ID')}\n`;
    pesan += `🧾 Total aktivitas: ${mingguIni.length}\n\n`;

    mingguIni
      .slice()
      .reverse()
      .forEach((x, i) => {
        pesan += `${i + 1}. ${x.jenis || 'Aktivitas'} - ${x.nama || x.mapel || 'Kegiatan'}`;
        if (x.jenis === 'Bonus') pesan += ` | +${x.menit || 0} menit`;
        if (x.jenis === 'Belajar') {
          pesan += ` | ${x.jumlahSoal || 0} soal`;
          if (typeof x.skor === 'number') pesan += ` | skor ${x.skor}`;
        }
        pesan += '\n';
      });

    bukaWA(pesan, showToast);
  };

  const handleManualSync = async () => {
    suaraKlik();
    setIsSyncingAction(true);
    const res = await syncToSheets(true);
    setIsSyncingAction(false);
    if (res.success) {
      suaraHadiah();
      showToast(res.message);
    } else {
      suaraSalah();
      showToast(`⚠️ ${res.message}`);
    }
  };

  const handleManualPull = async () => {
    suaraKlik();
    setIsSyncingAction(true);
    const res = await pullFromSheets();
    setIsSyncingAction(false);
    if (res.success) {
      suaraHadiah();
      showToast(res.message);
    } else {
      suaraSalah();
      showToast(`⚠️ ${res.message}`);
    }
  };

  const handleTestConnection = async () => {
    suaraKlik();
    setTestingConn(true);
    setTestResult(null);
    const res = await testSheetsConn(inputUrl, inputToken);
    setTestingConn(false);
    setTestResult(res);
    if (res.success) {
      suaraHadiah();
    } else {
      suaraSalah();
    }
  };

  const handleSaveConfig = () => {
    suaraKlik();
    updateSheetsConfig(inputUrl, inputToken);
    setShowConfigModal(false);
    setTestResult(null);
  };

  // Status visual badge
  let statusBadgeColor = '#9E9E9E';
  let statusBadgeText = '⚙️ Belum Dikonfigurasi';
  let statusDetailText = 'Atur Google Apps Script Web App untuk mengaktifkan sinkronisasi online.';

  if (sheetsSyncStatus === 'synced') {
    statusBadgeColor = '#2E7D32';
    statusBadgeText = '🟢 Tersinkron ke Google Sheets';
    statusDetailText = lastSyncTime ? `Terakhir tersinkron: ${lastSyncTime}` : 'Semua data tersimpan aman di spreadsheet.';
  } else if (sheetsSyncStatus === 'syncing' || isSyncingAction) {
    statusBadgeColor = '#1565C0';
    statusBadgeText = '⏳ Sedang Menyinkronkan...';
    statusDetailText = 'Menghubungkan ke Google Apps Script...';
  } else if (sheetsSyncStatus === 'error') {
    statusBadgeColor = '#C62828';
    statusBadgeText = '🔴 Koneksi Belum Berhasil';
    statusDetailText = syncErrorMessage || 'Data tetap aman di HP Grace dan akan otomatis dikirim saat online.';
  } else if (sheetsSyncStatus === 'idle') {
    statusBadgeColor = '#00838F';
    statusBadgeText = '📡 Siap Sinkronisasi';
    statusDetailText = offlineQueueCount > 0 ? `${offlineQueueCount} data menunggu pengiriman.` : 'Koneksi spreadsheet aktif.';
  }

  return (
    <div className="screen">
      <div className="head">💖 📊 Rekap Mingguan</div>

      {/* Box Status Sinkronisasi Google Sheets */}
      <div
        style={{
          background: 'rgba(0,0,0,0.3)',
          borderRadius: '16px',
          padding: '14px 16px',
          marginBottom: '14px',
          border: '1px solid rgba(255,255,255,0.12)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
          <div
            style={{
              fontSize: '12px',
              fontWeight: 800,
              color: '#FFF',
              background: statusBadgeColor,
              padding: '3px 10px',
              borderRadius: '12px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
            }}
          >
            {statusBadgeText}
          </div>
          <button
            onClick={() => {
              suaraKlik();
              setShowConfigModal(true);
            }}
            style={{
              background: 'rgba(255,255,255,0.18)',
              border: 'none',
              color: '#FFF',
              borderRadius: '8px',
              fontSize: '11px',
              fontWeight: 700,
              padding: '4px 8px',
              cursor: 'pointer',
            }}
          >
            ⚙️ Atur Sheets
          </button>
        </div>

        <div style={{ fontSize: '11px', opacity: 0.85, marginBottom: '10px', lineHeight: 1.4 }}>
          {statusDetailText}
          {offlineQueueCount > 0 && sheetsSyncStatus !== 'synced' && (
            <div style={{ color: '#FFD54F', marginTop: '4px', fontWeight: 700 }}>
              📦 {offlineQueueCount} data tersimpan di antrean offline HP Grace
            </div>
          )}
        </div>

        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            onClick={handleManualSync}
            disabled={isSyncingAction}
            style={{
              flex: 1,
              background: 'linear-gradient(135deg, #FF6F00, #FFA000)',
              color: '#FFF',
              border: 'none',
              borderRadius: '10px',
              padding: '8px 10px',
              fontSize: '12px',
              fontWeight: 800,
              cursor: isSyncingAction ? 'not-allowed' : 'pointer',
              opacity: isSyncingAction ? 0.7 : 1,
            }}
          >
            {isSyncingAction ? '⏳ Menyinkronkan...' : '🔄 Kirim ke Sheets'}
          </button>
          <button
            onClick={handleManualPull}
            disabled={isSyncingAction}
            style={{
              flex: 1,
              background: 'rgba(255,255,255,0.15)',
              color: '#FFF',
              border: '1px solid rgba(255,255,255,0.25)',
              borderRadius: '10px',
              padding: '8px 10px',
              fontSize: '12px',
              fontWeight: 700,
              cursor: isSyncingAction ? 'not-allowed' : 'pointer',
            }}
          >
            📥 Ambil dari Sheets
          </button>
        </div>
      </div>

      <div className="info">
        <b>Minggu ini</b>: {mingguIni.length} aktivitas<br />
        🎮 Bonus: {totalBonus} kali • ⏱️ {totalMenit} menit<br />
        📚 Belajar: {totalBelajar} sesi • 🔢 {totalSoal} soal
        {rata !== null && (
          <>
            <br />
            📈 Rata-rata skor: <b>{rata}</b>
          </>
        )}
      </div>

      {weeklyProgress && (
        <div style={{ background: 'linear-gradient(145deg, rgba(30,48,92,.96), rgba(47,38,91,.96))', border: '1px solid rgba(255,255,255,.16)', borderRadius: 18, padding: 16, marginBottom: 16, color: '#fff' }}>
          <div style={{ fontSize: 17, fontWeight: 900 }}>📊 Rapor Mini Minggu Ini</div>
          <div style={{ fontSize: 12, opacity: .8, marginTop: 3 }}>Minggu mulai {weeklyProgress.week} · tersimpan di perangkat ini</div>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', margin: '12px 0' }}>
            <div><b>{Object.values(weeklyProgress.mapel || {}).filter((x: any) => Number(x?.sesi || 0) > 0).length}/10</b><div style={{ fontSize: 11, opacity: .8 }}>Mapel selesai</div></div>
            <div><b>{(() => { const values = Object.values(weeklyProgress.mapel || {}).filter((x: any) => Number(x?.rating || 0) > 0).map((x: any) => Number(x.rating)); return values.length ? (values.reduce((a: number,b: number)=>a+b,0)/values.length).toFixed(1) : '—'; })()}/5</b><div style={{ fontSize: 11, opacity: .8 }}>Rata-rata bintang</div></div>
            <div><b>{Number(weeklyProgress.totalHadiah || 0)} menit</b><div style={{ fontSize: 11, opacity: .8 }}>Hadiah cair</div></div>
          </div>
          <div style={{ display: 'grid', gap: 7 }}>
            {Object.entries(weeklyProgress.mapel || {}).filter(([, value]: any) => Number(value?.sesi || 0) > 0).map(([key, value]: any) => (
              <div key={key} style={{ background: 'rgba(255,255,255,.09)', borderRadius: 11, padding: '9px 11px', fontSize: 12 }}>
                <b>{key === 'bing' ? 'B. Inggris' : key === 'bindo' ? 'B. Indonesia' : key === 'ppkn' ? 'PPKn' : key === 'pabd' ? 'PABD Kristen' : key === 'potek' ? 'POTEK' : key === 'ipas' ? 'IPAS' : key === 'mtk' ? 'Matematika' : key === 'literasi' ? 'Pem. Literasi' : key === 'pjok' ? 'PJOK' : 'SBdP'}</b>
                <span> · {'⭐'.repeat(Math.max(0, Math.min(5, Number(value.rating || value.bintang || 0))))}{'☆'.repeat(Math.max(0, 5 - Math.min(5, Number(value.rating || value.bintang || 0))))} · {Number(value.nilai || 0)}% {value.mood || ''}</span>
                {value.komen && <div style={{ opacity: .85, marginTop: 3 }}>“{value.komen}”</div>}
              </div>
            ))}
          </div>
          <div style={{ marginTop: 12, fontSize: 13, fontWeight: 800 }}>🎁 Bonus tersisa</div>
          {(() => {
            const items = Object.entries(weeklyProgress.bonusMapel || {}).filter(([, value]) => Number(value || 0) > 0);
            return items.length ? items.map(([key, value], index) => (
              <div key={key} style={{ fontSize: 12, marginTop: 5 }}>{index + 1}. {key.toUpperCase()} · {Number(value)} menit · perintah <b>AMBIL {index + 1}</b></div>
            )) : <div style={{ fontSize: 12, opacity: .8 }}>Tidak ada bonus tersimpan.</div>;
          })()}
          <div style={{ display: 'flex', gap: 7, marginTop: 10 }}>
            <input value={claimCommand} onChange={(e) => setClaimCommand(e.target.value)} placeholder="Ketik AMBIL 1" style={{ minWidth: 0, flex: 1, borderRadius: 10, border: '1px solid rgba(255,255,255,.3)', padding: 10, fontSize: 13 }} />
            <button type="button" onClick={ambilBonusDenganPerintah} style={{ border: 0, borderRadius: 10, padding: '0 14px', background: '#2fd08a', color: '#07351f', fontWeight: 900 }}>Ambil</button>
          </div>
          {claimMessage && <div style={{ marginTop: 7, fontSize: 12 }}>{claimMessage}</div>}
          <div style={{ marginTop: 9, fontSize: 12 }}>
            Bonus diambil: <b>{Object.values(weeklyProgress.bonusDiambil || {}).reduce((sum: number, value: any) => sum + Number(value || 0), 0)} menit</b>
            {' · '}Total hadiah + bonus diambil: <b>{Number(weeklyProgress.totalHadiah || 0) + Object.values(weeklyProgress.bonusDiambil || {}).reduce((sum: number, value: any) => sum + Number(value || 0), 0)} menit</b>
          </div>
          <div style={{ marginTop: 10, padding: 10, borderRadius: 10, background: 'rgba(255,255,255,.08)', fontSize: 12 }}>
            <b>🌱 Rekomendasi</b>
            {(() => {
              const rows = (Object.entries(weeklyProgress.mapel || {}) as Array<[string, any]>).filter(([, value]) => Number(value?.sesi || 0) > 0);
              if (!rows.length) return <div>Mulai dari satu mapel dulu. Semangat belajar!</div>;
              const lowest = rows.slice().sort((a, b) => Number(a[1].nilai || 0) - Number(b[1].nilai || 0))[0] as [string, any];
              const strongest = rows.slice().sort((a, b) => Number(b[1].nilai || 0) - Number(a[1].nilai || 0))[0] as [string, any];
              const names: Record<string,string> = { bing:'B. Inggris', bindo:'B. Indonesia', ppkn:'PPKn', pabd:'PABD Kristen', potek:'POTEK', ipas:'IPAS', mtk:'Matematika', literasi:'Pem. Literasi', pjok:'PJOK', sbdp:'SBdP' };
              return <><div>✓ Pertahankan {names[strongest[0]] || strongest[0]}.</div>{Number(lowest[1].nilai || 0) < 80 && <div>⚠ Latih lagi {names[lowest[0]] || lowest[0]}.</div>}</>;
            })()}
          </div>
          <div style={{ marginTop: 10, fontSize: 11, opacity: .75 }}>Bonus yang belum diambil akan hangus saat minggu berganti pada Senin 00.00 WIB.</div>
        </div>
      )}

      <div style={{ marginBottom: '14px' }}>
        {mingguIni.length === 0 ? (
          <div className="info" style={{ textAlign: 'center' }}>
            Belum ada data minggu ini 💖
          </div>
        ) : (
          mingguIni
            .slice()
            .reverse()
            .map((item, idx) => {
              const tgl = item.waktu
                ? new Date(item.waktu).toLocaleString('id-ID', {
                    weekday: 'short',
                    day: 'numeric',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : 'Baru saja';

              let detail = '';
              if (item.jenis === 'Bonus') detail = `⏱️ +${item.menit || 0} menit`;
              else if (item.jenis === 'Belajar') {
                detail = `📚 ${item.jumlahSoal || 0} soal`;
                if (typeof item.skor === 'number') detail += ` • Skor ${item.skor}`;
              }

              return (
                <div
                  key={item.id || idx}
                  className="opt-item"
                  style={{
                    cursor: 'default',
                    flexDirection: 'column',
                    alignItems: 'flex-start',
                    gap: '4px',
                  }}
                >
                  <div style={{ display: 'flex', width: '100%', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div
                      style={{
                        fontSize: '12px',
                        fontWeight: 800,
                        color: '#FFD54F',
                        background: 'rgba(0,0,0,0.3)',
                        padding: '2px 8px',
                        borderRadius: '10px',
                      }}
                    >
                      {item.jenis || 'Aktivitas'}
                    </div>
                    {item.synced ? (
                      <span style={{ fontSize: '11px', color: '#81C784', fontWeight: 700 }} title="Tersimpan di Google Sheets">
                        ☁️ Terkirim
                      </span>
                    ) : (
                      <span style={{ fontSize: '11px', color: '#FFB74D', fontWeight: 700 }} title="Tersimpan lokal di HP Grace">
                        📱 Lokal
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: '15px', fontWeight: 800 }}>
                    {item.nama || item.mapel || 'Kegiatan'}
                  </div>
                  <div style={{ fontSize: '11px', opacity: 0.8 }}>{tgl}</div>
                  <div style={{ fontSize: '13px', fontWeight: 700 }}>{detail}</div>
                </div>
              );
            })
        )}
      </div>

      <button className="btn-p" onClick={handleExportMasteryLedger}>📦 Export Ledger JSON (untuk audit Mami)</button>

      <button className="btn-p" onClick={handleKirimRekapWA}>
        💬 Kirim Rekap ke Mami
      </button>

      <button className="btn-s" onClick={resetRekap}>
        🧹 Reset Rekap
      </button>

      <button
        className="btn-s back-button-floating"
        onClick={() => {
          suaraKlik();
          go('s-dash');
        }}
      >
        ← Kembali
      </button>

      {/* Modal Pengaturan Google Sheets */}
      {showConfigModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            background: 'rgba(0,0,0,0.7)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
          }}
          onClick={() => setShowConfigModal(false)}
        >
          <div
            style={{
              background: '#FFF',
              color: '#333',
              borderRadius: '20px',
              maxWidth: '440px',
              width: '100%',
              padding: '20px',
              maxHeight: '90vh',
              overflowY: 'auto',
              boxShadow: '0 20px 40px rgba(0,0,0,0.4)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
              <div style={{ fontSize: '17px', fontWeight: 800, color: '#4A148C' }}>
                ⚙️ Pengaturan Google Sheets
              </div>
              <button
                onClick={() => setShowConfigModal(false)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  fontSize: '20px',
                  cursor: 'pointer',
                  color: '#666',
                }}
              >
                ✕
              </button>
            </div>

            <div style={{ fontSize: '12px', color: '#555', marginBottom: '16px', lineHeight: 1.4 }}>
              Integrasikan spreadsheet Google Sheets secara otomatis melalui <b>Google Apps Script Web App</b> dengan token keamanan rahasia.
            </div>

            <div style={{ marginBottom: '12px' }}>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: 800, color: '#4A148C', marginBottom: '4px' }}>
                GOOGLE APPS SCRIPT WEB APP URL
              </label>
              <input
                type="text"
                placeholder="https://script.google.com/macros/s/.../exec"
                value={inputUrl}
                onChange={(e) => setInputUrl(e.target.value)}
                style={{
                  width: '100%',
                  padding: '10px 12px',
                  borderRadius: '10px',
                  border: '1.5px solid #CE93D8',
                  fontSize: '12px',
                  boxSizing: 'border-box',
                  color: '#333',
                }}
              />
              <span style={{ fontSize: '10px', color: '#777' }}>
                Didapatkan dari menu Deploy &gt; New deployment &gt; Web app di Apps Script.
              </span>
            </div>

            <div style={{ marginBottom: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                <label style={{ fontSize: '11px', fontWeight: 800, color: '#4A148C' }}>
                  TOKEN AUTENTIKASI RAHASIA
                </label>
                <button
                  type="button"
                  onClick={() => setShowToken(!showToken)}
                  style={{ background: 'none', border: 'none', fontSize: '10px', color: '#8E24AA', cursor: 'pointer', fontWeight: 700 }}
                >
                  {showToken ? '🙈 Sembunyikan' : '👁️ Lihat'}
                </button>
              </div>
              <input
                type={showToken ? 'text' : 'password'}
                placeholder="Masukkan token rahasia..."
                value={inputToken}
                onChange={(e) => setInputToken(e.target.value)}
                style={{
                  width: '100%',
                  padding: '10px 12px',
                  borderRadius: '10px',
                  border: '1.5px solid #CE93D8',
                  fontSize: '12px',
                  boxSizing: 'border-box',
                  color: '#333',
                }}
              />
              <span style={{ fontSize: '10px', color: '#777' }}>
                Harus sama dengan token di <code>Code.gs</code> atau Script Properties.
              </span>
            </div>

            {testResult && (
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: '10px',
                  fontSize: '12px',
                  marginBottom: '14px',
                  background: testResult.success ? '#E8F5E9' : '#FFEBEE',
                  color: testResult.success ? '#2E7D32' : '#C62828',
                  border: `1px solid ${testResult.success ? '#A5D6A7' : '#FFCDD2'}`,
                  fontWeight: 600,
                }}
              >
                {testResult.success ? '✅ ' : '❌ '}
                {testResult.message}
              </div>
            )}

            <div style={{ display: 'flex', gap: '8px', marginBottom: '16px' }}>
              <button
                type="button"
                onClick={handleTestConnection}
                disabled={testingConn}
                style={{
                  flex: 1,
                  background: '#F3E5F5',
                  color: '#4A148C',
                  border: '1px solid #CE93D8',
                  borderRadius: '10px',
                  padding: '10px',
                  fontSize: '12px',
                  fontWeight: 800,
                  cursor: testingConn ? 'not-allowed' : 'pointer',
                }}
              >
                {testingConn ? '⏳ Menguji...' : '🧪 Uji Koneksi'}
              </button>

              <button
                type="button"
                onClick={handleSaveConfig}
                style={{
                  flex: 1,
                  background: 'linear-gradient(135deg, #8E24AA, #D81B60)',
                  color: '#FFF',
                  border: 'none',
                  borderRadius: '10px',
                  padding: '10px',
                  fontSize: '12px',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                💾 Simpan
              </button>
            </div>

            <div
              style={{
                background: '#F9F9F9',
                borderRadius: '12px',
                padding: '12px',
                fontSize: '11px',
                color: '#666',
                border: '1px solid #EEE',
                lineHeight: 1.4,
              }}
            >
              <b style={{ color: '#4A148C' }}>📋 Perlindungan Data Spreadsheet: "Progres Belajar Grace"</b><br />
              • Tab A dan B <b>terlindungi penuh</b> (tidak dibaca, diubah, atau disentuh oleh BBM).<br />
              • Tab resmi BBM: <code>BBM_Rekap_Aktivitas</code> &amp; <code>BBM_Status_Grace</code>.<br />
              • Tab uji coba tulis-baca: <code>BBM_Integration_Test</code> (rollback otomatis).<br />
              • Tab tidak dibuat otomatis saat aplikasi berjalan demi menjaga integritas spreadsheet.<br />
              • Pastikan setelan deployment Apps Script <i>Who has access</i> adalah <b>Anyone</b>.
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
