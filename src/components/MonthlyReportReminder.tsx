import React, { useEffect, useMemo, useState } from 'react';
import { MAPEL_DEFAULT } from '../data/constants';
import { bukaWA } from '../utils/whatsapp';

type UsageItem = { id: string; mapel: string; jumlahSoal?: number; waktu: string };

const LEDGER_KEY = 'bbm_monthly_usage_ledger_v1';
const SENT_KEY = 'bbm_monthly_report_ack_v1';

function monthKey(date: Date) {
  return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0');
}

function previousMonth(now: Date) {
  return new Date(now.getFullYear(), now.getMonth() - 1, 1);
}

export const MonthlyReportReminder: React.FC<{ screen: string; showToast: (message: string) => void }> = ({ screen, showToast }) => {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<UsageItem[]>([]);
  const [prepared, setPrepared] = useState(false);
  const target = useMemo(() => previousMonth(new Date()), []);
  const targetKey = monthKey(target);
  const monthName = target.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });

  useEffect(() => {
    if (screen !== 's-dash') return;
    try {
      const sent = localStorage.getItem(SENT_KEY);
      if (sent === targetKey) return;
      const ledger: UsageItem[] = JSON.parse(localStorage.getItem(LEDGER_KEY) || '[]');
      const filtered = Array.isArray(ledger) ? ledger.filter((x) => x?.waktu && monthKey(new Date(x.waktu)) === targetKey) : [];
      setItems(filtered);
      setOpen(true);
    } catch {
      showToast('⚠️ Rekap bulanan belum bisa dibaca dari penyimpanan perangkat.');
    }
  // showToast sengaja tidak menjadi dependency: fungsi context berubah tiap render.
  // Tanpanya modal bisa terbuka ulang tepat setelah Grace menutupnya.
  }, [screen, targetKey]);

  const counts = MAPEL_DEFAULT.map((mapel) => ({
    mapel,
    sesi: items.filter((x) => x.mapel === mapel).length,
    soal: items.filter((x) => x.mapel === mapel).reduce((sum, x) => sum + (Number(x.jumlahSoal) || 0), 0),
  }));

  const sendReport = () => {
    const lines = [
      '📊 REKAP BULANAN BANK SOAL BBM',
      '📅 Periode: ' + monthName,
      '📚 Total sesi selesai: ' + items.length,
      '',
      ...counts.map((x) => '• ' + x.mapel + ': ' + x.sesi + ' sesi / ' + x.soal + ' soal'),
      '',
      'Rincian sesi:',
      ...items.slice().sort((a, b) => a.waktu.localeCompare(b.waktu)).map((x) =>
        '• ' + new Date(x.waktu).toLocaleDateString('id-ID') + ' — ' + x.mapel + ' — ' + (x.jumlahSoal || 0) + ' soal (ID: ' + x.id + ')'
      ),
      '',
      'Rekap ini dikirim untuk evaluasi pembagian kuota bank soal bulan berikutnya.',
    ];
    bukaWA(lines.join('\n'), showToast);
    setPrepared(true);
  };

  const confirmSent = () => {
    try { localStorage.setItem(SENT_KEY, targetKey); } catch {}
    setOpen(false);
    showToast('✅ Pengingat rekap ' + monthName + ' ditandai sudah dikirim.');
  };

  if (!open) return null;
  return (
    <div role="dialog" aria-modal="true" aria-label="Kirim rekap bulanan" style={{ position: 'fixed', inset: 0, zIndex: 11000, background: 'rgba(8,14,30,.82)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div style={{ width: '100%', maxWidth: 460, maxHeight: '88vh', overflowY: 'auto', background: '#fff', color: '#25304a', borderRadius: 22, padding: 22, boxShadow: '0 18px 55px rgba(0,0,0,.35)' }}>
        <div style={{ textAlign: 'center', fontSize: 38 }}>📊</div>
        <h2 style={{ textAlign: 'center', margin: '6px 0 4px' }}>Rekap Bulanan Grace</h2>
        <p style={{ textAlign: 'center', marginTop: 0, color: '#58627a' }}>Rekap {monthName} perlu dikirim ke Mami untuk evaluasi kuota bulan ini.</p>
        <div style={{ background: '#f2f5fb', borderRadius: 14, padding: 12, margin: '14px 0' }}>
          <b>{items.length} sesi selesai tercatat</b>
          <div style={{ marginTop: 8, display: 'grid', gap: 5 }}>
            {counts.map((x) => <div key={x.mapel} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 13 }}><span>{x.mapel}</span><b>{x.sesi} sesi · {x.soal} soal</b></div>)}
          </div>
        </div>
        {items.length === 0 && <p style={{ color: '#9a5b00', fontSize: 13 }}>Belum ada sesi bulan ini di catatan perangkat. Jika Grace belajar dari perangkat lain atau data belum tersinkron, rekap ini belum lengkap.</p>}
        <button onClick={sendReport} style={{ width: '100%', border: 0, borderRadius: 12, padding: 13, background: '#168653', color: '#fff', fontWeight: 800, marginTop: 8 }}>📲 Kirim Rekap ke WhatsApp Mami</button>
        <button onClick={confirmSent} disabled={!prepared} style={{ width: '100%', border: 0, borderRadius: 12, padding: 12, background: prepared ? '#3157b7' : '#aab2c2', color: '#fff', fontWeight: 800, marginTop: 8, cursor: prepared ? 'pointer' : 'not-allowed' }}>Saya sudah mengirim rekap</button>
        <p style={{ fontSize: 11, color: '#69738a', lineHeight: 1.45, marginBottom: 0 }}>Pengingat berhenti setelah Grace menekan konfirmasi. BBM belum dapat memverifikasi tanda terima WhatsApp secara otomatis. Rekap ini hanya mencakup sesi yang tercatat pada perangkat ini.</p>
      </div>
    </div>
  );
};
