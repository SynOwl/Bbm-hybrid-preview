import React, { useState, useRef, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { suaraKlik } from '../utils/audio';

interface SoalViewScreenProps {
  htmlContent: string;
}

export const SoalViewScreen: React.FC<SoalViewScreenProps> = ({ htmlContent }) => {
  const { go, showToast, potongKuota, catatRekap } = useApp();
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [resultWaUrl, setResultWaUrl] = useState<string>('');

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    setResultWaUrl('');
    let attachedDocument: Document | null = null;

    const onFrameClick = (event: Event) => {
      const target = event.target as Element | null;
      const anchor = target?.closest?.('#wa') as HTMLAnchorElement | null;
      if (!anchor?.href) return;

      try {
        const url = new URL(anchor.href);
        const laporan = url.searchParams.get('text') || '';
        if (!/LAPORAN BELAJAR GRACE/i.test(laporan)) return;

        const sesi = JSON.parse(localStorage.getItem('bbm_active_session_v1') || 'null');
        // Bank B. Indonesia hanya boleh dihitung dari event bbm-result setelah 100% tuntas.
        if (/^(?:pabd|bindo|bing|ppkn|potek)-n(?:5|10|15|20|25|30|35|40)-m2-\d{8}-\d{4}$/.test(String(sesi?.sesi_id || ''))) return;
        if (!sesi?.sesi_id || !sesi?.mapel) {
          showToast('⚠️ ID sesi tidak ditemukan. Laporan WhatsApp tetap bisa dikirim.');
          return;
        }

        const skorMatch = laporan.match(/Nilai belajar \(percobaan pertama\):\s*([\d.,]+)/i);
        const skor = skorMatch ? Number(skorMatch[1].replace(',', '.')) : undefined;
        const jamMenit = laporan.match(/TOTAL WAKTU:\s*(?:(\d+)\s*jam\s*)?(\d+)\s*menit/i);
        const detikSaja = laporan.match(/TOTAL WAKTU:\s*(\d+)\s*detik/i);
        const menit = jamMenit ? Number(jamMenit[1] || 0) * 60 + Number(jamMenit[2] || 0) : detikSaja ? 0 : undefined;
        const completedAt = new Date().toISOString();
        const counted = potongKuota(sesi.mapel, sesi.sesi_id);
        const hasil = {
          ...(sesi.hasil || {}),
          laporan_wa: laporan,
          skor_percobaan_pertama: skor,
          waktu_pengerjaan_menit: menit,
          fin: true,
        };

        if (counted) {
          catatRekap({
            id: sesi.sesi_id,
            jenis: 'Belajar',
            mapel: sesi.mapel,
            jumlahSoal: sesi.jumlah_soal || 0,
            ...(skor !== undefined ? { skor } : {}),
            ...(menit !== undefined ? { menit } : {}),
            waktu: completedAt,
          });
        }

        const confirmed = {
          ...sesi,
          hasil,
          status: 'TERKONFIRMASI',
          waktu_konfirmasi: completedAt,
          konfirmasi_via: 'KIRIM_KE_WA_MAMI',
        };
        localStorage.setItem('bbm_confirmed_session_' + sesi.sesi_id, JSON.stringify(confirmed));
        try {
          const pending = JSON.parse(localStorage.getItem('bbm_pending_sessions_v1') || '[]');
          if (Array.isArray(pending)) localStorage.setItem('bbm_pending_sessions_v1', JSON.stringify(pending.filter((item: any) => item?.session?.sesi_id !== sesi.sesi_id)));
        } catch {}
        localStorage.setItem('bbm_active_session_v1', JSON.stringify(confirmed));
        localStorage.removeItem('bbm_session_ready_confirmation_v1');
        showToast(counted ? '✅ Sesi selesai. Rekap tersimpan dan kuota dihitung satu kali.' : '✅ Sesi sudah tercatat selesai. Tidak ada pemotongan kuota ganda.');
        // Jangan pindahkan layar setelah tautan WA ditekan; biarkan halaman hasil tetap terbuka.
      } catch {
        showToast('⚠️ Laporan WhatsApp terbuka, tetapi penyelesaian sesi belum dapat dicatat.');
      }
    };

    const attach = () => {
      try {
        const doc = iframe.contentDocument;
        if (!doc || doc === attachedDocument) return;
        if (attachedDocument) attachedDocument.removeEventListener('click', onFrameClick, true);
        attachedDocument = doc;
        doc.addEventListener('click', onFrameClick, true);
      } catch {
        showToast('⚠️ Tombol laporan tidak dapat dihubungkan ke aplikasi.');
      }
    };

    iframe.addEventListener('load', attach);
    attach();
    return () => {
      iframe.removeEventListener('load', attach);
      if (attachedDocument) attachedDocument.removeEventListener('click', onFrameClick, true);
    };
  }, [htmlContent, potongKuota, catatRekap, showToast]);

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    const weekKeyWIB = () => {
      const d = new Date(Date.now() + 7 * 60 * 60 * 1000);
      const day = (d.getUTCDay() + 6) % 7;
      d.setUTCDate(d.getUTCDate() - day);
      return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
    };
    const onMessage = (event: MessageEvent) => {
      if (event.source !== iframe.contentWindow) return;
      const data = event.data;
      if (!data || typeof data !== 'object') return;
      const subject = String(data.mapel || '').toLowerCase();
      if (!['pabd', 'bindo', 'bing', 'ppkn', 'potek'].includes(subject)) return;
      const isPabd = subject === 'pabd';
      const isBing = subject === 'bing';
      const isPpkn = subject === 'ppkn';
      const isPotek = subject === 'potek';
      const mapelNama = isPabd ? 'PABD' : isBing ? 'B. Inggris' : isPpkn ? 'PPKn' : isPotek ? 'POTEK' : 'B. Indonesia';
      const idPattern = isPabd ? /^pabd-n(5|10|15|20|25|30|35|40)-m2-\d{8}-\d{4}$/ : isBing
        ? /^bing-n(5|10|15|20|25|30|35|40)-m2-\d{8}-\d{4}$/
        : isPpkn ? /^ppkn-n(5|10|15|20|25|30|35|40)-m2-\d{8}-\d{4}$/
        : isPotek ? /^potek-n(5|10|15|20|25|30|35|40)-m2-\d{8}-\d{4}$/
        : /^bindo-n(5|10|15|20|25|30|35|40)-m2-\d{8}-\d{4}$/;
      const countPattern = isPabd ? /^pabd-n(\d+)-/ : isBing ? /^bing-n(\d+)-/ : isPpkn ? /^ppkn-n(\d+)-/ : isPotek ? /^potek-n(\d+)-/ : /^bindo-n(\d+)-/;
      if (data.type === 'bbm-start') {
        if (data.mode !== 2 || !idPattern.test(String(data.mapid || ''))) return;
        const count = Number(String(data.mapid).match(countPattern)?.[1] || 0);
        if (count !== Number(data.n)) return;
        const active = JSON.parse(localStorage.getItem('bbm_active_session_v1') || 'null');
        const pendingPrefix = isPabd ? 'pabd-pending-' : isBing ? 'bing-pending-' : isPpkn ? 'ppkn-pending-' : isPotek ? 'potek-pending-' : 'bindo-pending-';
        if (active?.status !== 'TERKONFIRMASI' && active?.sesi_id && !String(active.sesi_id).startsWith(pendingPrefix) && active.sesi_id !== data.mapid) {
          showToast('⏳ Ada sesi lain yang belum selesai. Sesi baru tidak menggantikannya.');
          return;
        }
        localStorage.setItem('bbm_active_session_v1', JSON.stringify({
          sesi_id: data.mapid, mapel: mapelNama, jumlah_soal: count,
          status: 'BERJALAN', mode: 2, dibuat_pada: new Date().toISOString()
        }));
        return;
      }
      if (data.type !== 'bbm-result') return;
      // Ambil tautan WA dari bank dan sediakan tombol cadangan di luar iframe.
      window.setTimeout(() => {
        try {
          const link = iframe.contentDocument?.querySelector('#wa') as HTMLAnchorElement | null;
          if (link?.href) setResultWaUrl(link.href);
        } catch {}
      }, 0);
      if (!idPattern.test(String(data.mapid || '')) || data.mode !== 2) return;
      const count = Number(String(data.mapid).match(countPattern)?.[1] || 0);
      if (count !== Number(data.n) || data.ketuntasan !== 100 || data.week !== weekKeyWIB()) return;
      const active = JSON.parse(localStorage.getItem('bbm_active_session_v1') || 'null');
      if (!active || active.sesi_id !== data.mapid || active.mapel !== mapelNama) return;
      const completedAt = new Date().toISOString();
      const counted = potongKuota(mapelNama, data.mapid);
      if (counted) catatRekap({
        id: data.mapid, jenis: 'Belajar', mapel: mapelNama, jumlahSoal: count,
        skor: Number(data.nilai) || 0, waktu: completedAt,
        menit: Math.round((Number(data.waktuDetik) || 0) / 60)
      });
      const confirmed = { ...active, status: 'TERKONFIRMASI', waktu_konfirmasi: completedAt, konfirmasi_via: 'BBM_RESULT', hasil: data };
      localStorage.setItem('bbm_confirmed_session_' + data.mapid, JSON.stringify(confirmed));
      try {
        const pending = JSON.parse(localStorage.getItem('bbm_pending_sessions_v1') || '[]');
        if (Array.isArray(pending)) localStorage.setItem('bbm_pending_sessions_v1', JSON.stringify(pending.filter((item: any) => item?.session?.sesi_id !== data.mapid)));
      } catch {}
      localStorage.setItem('bbm_active_session_v1', JSON.stringify(confirmed));
      localStorage.removeItem('bbm_session_ready_confirmation_v1');
      showToast(counted ? '✅ ' + mapelNama + ' tuntas 100%. Kuota dan rekap tercatat satu kali. Silakan kirim laporan ke Mami dari halaman hasil.' : '✅ Hasil ' + mapelNama + ' sudah pernah tercatat; tidak dihitung ulang. Silakan kirim laporan ke Mami dari halaman hasil.');
      // Tetap di halaman hasil agar tombol Kirim WA bisa ditekan. Jangan paksa kembali ke upload.
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [htmlContent, potongKuota, catatRekap, showToast, go]);

  const toggleFullscreen = () => {
    suaraKlik();
    if (!isFullscreen) {
      const el = document.documentElement;
      if (el.requestFullscreen) {
        el.requestFullscreen().catch(() => {});
        setIsFullscreen(true);
      }
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
        setIsFullscreen(false);
      }
    }
  };

  const handleClose = () => {
    suaraKlik();
    const sesi = JSON.parse(localStorage.getItem('bbm_active_session_v1') || 'null');
    if (sesi?.status !== 'TERKONFIRMASI') {
      showToast('Latihan belum ditandai selesai. Selesaikan soal lalu klik “Kirim Hasil ke Mami”. Progres tetap tersimpan.');
    }
    if (isFullscreen && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
    go('s-upload');
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 500,
        background: '#FFF',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <iframe
        ref={iframeRef}
        title="Soal Grace"
        srcDoc={htmlContent}
        className="soal-frame"
        sandbox="allow-scripts allow-same-origin allow-modals allow-popups allow-forms"
        style={{ flex: 1, width: '100%', height: '100%', border: 'none' }}
      />
      {resultWaUrl && (
        <a href={resultWaUrl} target="_blank" rel="noopener noreferrer" style={{
          position: 'fixed', bottom: '18px', left: '14px', right: '14px', zIndex: 10000,
          display: 'block', padding: '15px 18px', borderRadius: '14px',
          background: '#16A34A', color: '#FFFFFF', textAlign: 'center',
          fontWeight: 800, fontSize: '16px', textDecoration: 'none',
          boxShadow: '0 4px 18px rgba(0,0,0,.28)',
        }}>📨 Kirim Hasil + Log Jawaban ke Mami</a>
      )}
      <div
        style={{
          position: 'fixed',
          top: '12px',
          right: '12px',
          zIndex: 9999,
          display: 'flex',
          gap: '6px',
        }}
      >
        <button className="btn-melayang" onClick={toggleFullscreen}>
          {isFullscreen ? '⤦ Keluar FS' : '⛶ Fullscreen'}
        </button>
        <button className="btn-melayang" onClick={handleClose}>
          ← Tutup
        </button>
      </div>
    </div>
  );
};