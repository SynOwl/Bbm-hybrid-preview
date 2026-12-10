import React, { useState, useRef, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { deteksiMapelDariHTML, isHariMinggu } from '../utils/storage';
import { suaraKlik } from '../utils/audio';

interface UploadSoalScreenProps { onLoadHtml: (html: string) => void; }

export const UploadSoalScreen: React.FC<UploadSoalScreenProps> = ({ onLoadHtml }) => {
  const { go, currentMapel, currentJumlah, tutupMinggu, showToast, potongKuota, catatRekap } = useApp();
  const [linkInput, setLinkInput] = useState<string>('');
  const [pasteInput, setPasteInput] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const processAndOpenHtml = (html: string) => {
    const bindoBank = html.includes('bbm_active_bindo_v3');\n    let bindoN = 0;\n    try { const cfg = JSON.parse(localStorage.getItem('bbm_bindo_selection_v1') || 'null'); bindoN = Number(cfg?.n || 0); } catch {}\n    const mapelPakai = bindoBank ? 'B. Indonesia' : (deteksiMapelDariHTML(html) || currentMapel);
    const dynamicMapId = html.match(/\b(?:const|let|var)\s+MAPID\s*=\s*['"](pabdk|pkn)-n['"]\s*\+\s*NN\s*\+\s*['"]-['"]\s*\+\s*DS8/i);
    const mapIdMatch = html.match(/\b(?:const|let|var)\s+MAPID\s*=\s*['"]([^'"]+)['"]/i)
      || html.match(/\bMAPID\s*[:=]\s*['"]([^'"]+)['"]/i);
    const countMatch = html.match(/\bvar\s+NN\s*=\s*(\d+)/i);
    const now = new Date();
    const dateKey = String(now.getFullYear()) + String(now.getMonth() + 1).padStart(2, '0') + String(now.getDate()).padStart(2, '0');
    const sesiId = bindoBank ? 'bindo-pending-' + Date.now() : (dynamicMapId && countMatch ? dynamicMapId[1] + '-n' + Number(countMatch[1]) + '-' + dateKey : mapIdMatch?.[1]?.trim() || '');
    if (!sesiId) { showToast('⚠️ HTML belum memiliki MAPID/ID sesi resmi.'); return; }\n    if (bindoBank && ![5, 10, 15, 20, 25, 30, 35, 40].includes(bindoN)) { showToast('⚠️ Pilihan jumlah soal B. Indonesia tidak valid. Pilih ulang jumlah 5–40.'); return; }
    if (!mapelPakai) { showToast('⚠️ Mata pelajaran sesi tidak terdeteksi.'); return; }
    if (!bindoBank && countMatch && currentJumlah > 0 && Number(countMatch[1]) !== currentJumlah) {
      showToast('⚠️ Jumlah soal pada bank tidak cocok dengan pilihan Grace.'); return;
    }

    let sesiAktif: any = null;
    try { sesiAktif = JSON.parse(localStorage.getItem('bbm_active_session_v1') || 'null'); } catch {}
    // Pemulihan sesi lintas hari: Mami sudah memastikan sesi agama kemarin selesai,
    // tetapi versi lama tidak merekam klik WhatsApp. Tutup sesi lama sekali agar bank baru bisa dibuka.
    if (sesiAktif && sesiAktif.status !== 'TERKONFIRMASI' && sesiAktif.dibuat_pada) {
      const dibuat = new Date(sesiAktif.dibuat_pada);
      const tanggalDibuat = Number.isNaN(dibuat.getTime()) ? '' :
        String(dibuat.getFullYear()) + String(dibuat.getMonth() + 1).padStart(2, '0') + String(dibuat.getDate()).padStart(2, '0');
      const mapelLamaAgama = /pabd|agama|kristen|katolik|islam|pak/i.test(String(sesiAktif.mapel || ''));
      const sesiBerbeda = Boolean(sesiAktif.sesi_id && sesiAktif.sesi_id !== sesiId);
      // Mami sudah memastikan sesi agama sebelumnya selesai melalui WhatsApp.
      // Pulihkan juga jika metadata tanggal sesi lama tidak ada/keliru, selama bank baru berbeda.
      const sesiLamaSudahLewat = Boolean(tanggalDibuat && tanggalDibuat < dateKey);
      if ((sesiLamaSudahLewat || (mapelLamaAgama && sesiBerbeda)) && sesiAktif.sesi_id && sesiAktif.mapel) {
        const completedAt = new Date().toISOString();
        const counted = potongKuota(sesiAktif.mapel, sesiAktif.sesi_id);
        if (counted) {
          catatRekap({
            id: sesiAktif.sesi_id,
            jenis: 'Belajar',
            mapel: sesiAktif.mapel,
            jumlahSoal: sesiAktif.jumlah_soal || 0,
            waktu: completedAt,
          });
        }
        const recovered = {
          ...sesiAktif,
          status: 'TERKONFIRMASI',
          waktu_konfirmasi: completedAt,
          pemulihan_sesi_lama: true,
          catatan_pemulihan: 'Sesi lama dinyatakan selesai oleh Mami; laporan skor tidak tersedia pada versi sebelumnya.',
        };
        localStorage.setItem('bbm_confirmed_session_' + sesiAktif.sesi_id, JSON.stringify(recovered));
        localStorage.setItem('bbm_active_session_v1', JSON.stringify(recovered));
        localStorage.removeItem('bbm_session_ready_confirmation_v1');
        sesiAktif = recovered;
        showToast('✅ Sesi agama kemarin dibereskan. Grace bisa membuka bank soal berikutnya.');
      }
    }
    if (sesiAktif && sesiAktif.status !== 'TERKONFIRMASI' &&
      (sesiAktif.sesi_id !== sesiId || sesiAktif.status === 'MENUNGGU_KONFIRMASI')) {
      showToast('⏳ Selesaikan sesi yang sedang berjalan dulu, ya.'); return;
    }
    let idsTerhitung: string[] = [];
    try { idsTerhitung = JSON.parse(localStorage.getItem('bbm_sesi_terhitung_v1') || '[]'); } catch {}
    if (idsTerhitung.includes(sesiId)) {
      showToast('⚠️ ID sesi ini sudah pernah dihitung. Minta HTML dengan ID sesi baru.'); return;
    }

    localStorage.setItem('bbm_active_session_v1', JSON.stringify({
      sesi_id: sesiId, mapel: mapelPakai, jumlah_soal: bindoBank ? bindoN : (currentJumlah || 0),
      status: 'BERJALAN', dibuat_pada: new Date().toISOString()
    }));
    localStorage.removeItem('bbm_session_ready_confirmation_v1');
    localStorage.removeItem('menungguSoal');
    localStorage.removeItem('waktuBatasTunggu');
    localStorage.removeItem('cobaKirimUlang');
    try { localStorage.setItem('soalHTMLTerakhir', html); } catch {}
    if (isHariMinggu()) tutupMinggu();
    onLoadHtml(html);
    go('s-soal-view');
    showToast('📄 Soal dimuat. Kuota baru dipotong saat Grace klik “Kirim Hasil ke Mami”.');
  };

  useEffect(() => {
    const pending = localStorage.getItem('bbm_pending_github_html_v1');
    if (!pending) return;
    localStorage.removeItem('bbm_pending_github_html_v1');
    processAndOpenHtml(pending);
  }, []);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/\.html?$/i.test(file.name)) { showToast('⚠️ File harus .html'); e.target.value = ''; return; }
    showToast('⏳ Membaca file...');
    const reader = new FileReader();
    reader.onload = (ev) => { const html = ev.target?.result as string; if (html) processAndOpenHtml(html); };
    reader.onerror = () => showToast('⚠️ Gagal baca file');
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleBukaTersimpan = () => {
    suaraKlik();
    const html = localStorage.getItem('soalHTMLTerakhir');
    if (!html) { showToast('⚠️ Belum ada soal tersimpan'); return; }
    processAndOpenHtml(html);
  };
  const handleHapusTersimpan = () => {
    suaraKlik();
    if (window.confirm('Hapus soal tersimpan?')) { localStorage.removeItem('soalHTMLTerakhir'); showToast('🗑️ Dihapus'); }
  };
  const handleSimpanLink = () => {
    suaraKlik();
    let link = linkInput.trim();
    if (!link) { showToast('⚠️ Link belum diisi'); return; }
    if (!/^https?:\/\//i.test(link)) link = 'https://' + link;
    localStorage.setItem('soalLinkTerakhir', link);
    window.open(link, '_blank');
    showToast('🌐 Link dibuka!');
  };
  const handleSimpanPaste = () => {
    suaraKlik();
    const html = pasteInput.trim();
    if (!html) { showToast('⚠️ HTML belum diisi'); return; }
    processAndOpenHtml(html);
  };

  return (
    <div className="screen">
      <div className="head">💖 Upload Soal dari Mami</div>
      <div className="info">Bank GitHub dibuka otomatis dari menu HTML Aplikasi. Bagian ini tetap tersedia untuk upload manual.</div>
      <div className="upload-big" onClick={() => fileInputRef.current?.click()} style={{ background: 'rgba(255,255,255,.15)', border: '2px dashed rgba(255,255,255,.5)', borderRadius: '20px', padding: '20px', textAlign: 'center', marginBottom: '14px', cursor: 'pointer' }}>
        <span style={{ fontSize: '36px' }}>📄</span><div style={{ fontWeight: 800, marginTop: '8px' }}>Pilih File HTML Soal</div>
      </div>
      <input type="file" ref={fileInputRef} accept=".html,.htm,text/html" style={{ display: 'none' }} onChange={handleFileChange} />
      <button className="btn-s" onClick={handleBukaTersimpan}>📂 Buka Soal Terakhir yang Diupload</button>
      <button className="btn-s" onClick={handleHapusTersimpan}>🗑️ Hapus Soal Tersimpan</button>
      <div className="info" style={{ marginTop: '14px' }}>Atau masukkan Link / Paste HTML dari Mami:</div>
      <input type="url" value={linkInput} onChange={(e) => setLinkInput(e.target.value)} className="gm-input" placeholder="https://link-soal.com" style={{ color: '#4A148C', borderColor: '#F8BBD0', marginBottom: '8px' }} />
      <button className="btn-s" onClick={handleSimpanLink}>🌐 Simpan & Buka Link</button>
      <textarea value={pasteInput} onChange={(e) => setPasteInput(e.target.value)} className="gm-input" placeholder="Paste kode HTML di sini..." style={{ color: '#4A148C', borderColor: '#F8BBD0', minHeight: '100px', marginBottom: '8px' }} />
      <button className="btn-s" onClick={handleSimpanPaste}>📄 Simpan & Buka HTML</button>
      <button className="btn-s back-button-floating" onClick={() => { suaraKlik(); go('s-dash'); }}>← Kembali</button>
    </div>
  );
};
