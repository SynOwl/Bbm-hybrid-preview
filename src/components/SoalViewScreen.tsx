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

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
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
        localStorage.setItem('bbm_active_session_v1', JSON.stringify(confirmed));
        localStorage.removeItem('bbm_session_ready_confirmation_v1');
        showToast(counted ? '✅ Sesi selesai. Rekap tersimpan dan kuota dihitung satu kali.' : '✅ Sesi sudah tercatat selesai. Tidak ada pemotongan kuota ganda.');
        window.setTimeout(() => go('s-upload'), 700);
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
  }, [htmlContent]);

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