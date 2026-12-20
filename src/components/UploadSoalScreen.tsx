import React, { useState, useRef, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { deteksiMapelDariHTML, isHariMinggu } from '../utils/storage';
import { expireStalePendingSessions } from '../utils/activeSession';
import { suaraKlik } from '../utils/audio';

interface UploadSoalScreenProps { onLoadHtml: (html: string) => void; }

export const UploadSoalScreen: React.FC<UploadSoalScreenProps> = ({ onLoadHtml }) => {
  const { go, currentMode, currentMapel, currentJumlah, tutupMinggu, showToast } = useApp();
  const [linkInput, setLinkInput] = useState<string>('');
  const [pasteInput, setPasteInput] = useState<string>('');
  const [pendingSessions, setPendingSessions] = useState<any[]>([]);

  const refreshPendingSessions = () => {
    try {
      expireStalePendingSessions();
      const now = Date.now();
      const list = JSON.parse(localStorage.getItem('bbm_pending_sessions_v1') || '[]');
      const valid = Array.isArray(list) ? list.filter((item) => {
        if (!item?.session?.sesi_id || !item?.html || !item?.disimpan_pada) return false;
        const saved = Date.parse(item.disimpan_pada);
        return Number.isFinite(saved) && now - saved <= 24 * 60 * 60 * 1000;
      }) : [];
      setPendingSessions(valid);
    } catch { setPendingSessions([]); }
  };

  const resumePendingSession = (item: any) => {
    suaraKlik();
    if (!item?.session?.sesi_id || !item?.html) { showToast('⚠️ Data sesi tertunda tidak lengkap.'); return; }
    const restored = { ...item.session, status: 'BERJALAN' };
    localStorage.setItem('bbm_active_session_v1', JSON.stringify(restored));
    localStorage.setItem('soalHTMLTerakhir', item.html);
    // Pertahankan catatan konfirmasi pending; hanya alur konfirmasi eksplisit yang boleh menutupnya.
    onLoadHtml(item.html);
    go('s-soal-view');
    showToast('📖 Sesi lama dibuka kembali. Lanjutkan dari soal yang tersimpan.');
  };

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Bank GitHub -new adalah pratinjau mandiri. MAPID dibuat oleh bank saat
  // mengirim bbm-start; jangan lewatkan HTML otomatis ke validator upload manual.
  const openAutomaticGitHubHtml = (html: string) => {
    const bankId = html.match(/\bBBM_BANK_ID\s*=\s*['"]([a-z0-9_]+_dual_v1)['"]/i)?.[1] || '';
    const subject = (html.match(/\b(?:var|let|const)\s+SEL\s*=\s*['"]([a-z0-9_]+)['"]/i)?.[1]?.toLowerCase() || bankId.replace(/_dual_v1$/i, ''));
    const labels: Record<string, string> = {
      bindo: 'B. Indonesia', bing: 'B. Inggris', ppkn: 'PPKn', pjok: 'PJOK',
      ipas: 'IPAS', pabd: 'PABD Kristen', potek: 'POTEK', literasi: 'Pem. Literasi',
      sbdp: 'SBdP', mtk: 'Matematika'
    };
    if (!labels[subject] || bankId !== subject + '_dual_v1' ||
      !['bbm-ready', 'bbm-start', 'bbm-result'].every((eventName) => html.includes(eventName))) {
      showToast('⚠️ Bank GitHub tidak memiliki identitas wrapper yang valid.');
      return;
    }

    let savedSelection: any = null;
    try { savedSelection = JSON.parse(localStorage.getItem('bbm_session_selection_v1') || 'null'); } catch {}
    const jumlah = savedSelection?.mapel === subject ? Number(savedSelection.n) : Number(currentJumlah);
    const mode = savedSelection?.mapel === subject ? Number(savedSelection.mode) : Number(currentMode);
    const allowedCounts = mode === 1
      ? [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60]
      : [5, 10, 15, 20, 25, 30, 35, 40];
    if (![1, 2].includes(mode) || !allowedCounts.includes(jumlah)) {
      showToast('⚠️ Pilihan sesi otomatis tidak valid. Kembali dan pilih jumlah soal lagi.');
      return;
    }

    let previous: any = null;
    try { previous = JSON.parse(localStorage.getItem('bbm_active_session_v1') || 'null'); } catch {}
    if (previous && previous.status !== 'TERKONFIRMASI' && previous.sesi_id &&
      !String(previous.sesi_id).startsWith(subject + '-pending-')) {
      try {
        const previousHtml = localStorage.getItem('soalHTMLTerakhir') || '';
        const pending = JSON.parse(localStorage.getItem('bbm_pending_sessions_v1') || '[]');
        if (previousHtml && Array.isArray(pending) &&
          !pending.some((item: any) => item?.session?.sesi_id === previous.sesi_id)) {
          pending.push({ session: previous, html: previousHtml, disimpan_pada: new Date().toISOString() });
          localStorage.setItem('bbm_pending_sessions_v1', JSON.stringify(pending));
        }
      } catch {
        showToast('⚠️ Sesi sebelumnya belum bisa disimpan ke daftar tertunda.');
        return;
      }
    }

    // Placeholder ini hanya menjembatani sesi yang belum dimulai. SoalViewScreen
    // menggantinya dengan MAPID resmi dari pesan bbm-start milik bank.
    const pendingSessionId = subject + '-pending-' + Date.now();
    localStorage.setItem('bbm_active_session_v1', JSON.stringify({
      sesi_id: pendingSessionId, mapel: labels[subject], mapel_kode: subject,
      jumlah_soal: jumlah, mode, status: 'BERJALAN', dibuat_pada: new Date().toISOString()
    }));
    localStorage.removeItem('bbm_session_ready_confirmation_v1');
    localStorage.removeItem('menungguSoal');
    localStorage.removeItem('waktuBatasTunggu');
    localStorage.removeItem('cobaKirimUlang');
    try { localStorage.setItem('soalHTMLTerakhir', html); } catch {}
    onLoadHtml(html);
    go('s-soal-view');
    showToast('📖 Bank GitHub dimuat. ID sesi resmi akan diterima dari wrapper saat soal dimulai.');
  };

  const processAndOpenHtml = (html: string) => {
    const bindoBank = html.includes('bbm_active_bindo_v3');
    const bingBank = html.includes('bbm_active_bing_v3') && /\bSEL\s*=\s*['"]bing['"]/i.test(html);
    const ppknBank = html.includes('bbm_active_ppkn_v3') && /\bSEL\s*=\s*['"]ppkn['"]/i.test(html);
    const potekBank = html.includes('bbm_active_potek_v2') && /\bSEL\s*=\s*['"]potek['"]/i.test(html);
    const ipasBank = html.includes('bbm_active_ipas_v1') && /\bSEL\s*=\s*['"]ipas['"]/i.test(html);
    const pabdBank = html.includes('bbm_active_pabd_v2') && /\bSEL\s*=\s*['"]pabd['"]/i.test(html);
    const literasiBank = html.includes('bbm_active_literasi_v2') && /\bSEL\s*=\s*['"]literasi['"]/i.test(html);
    const mtkBank = /\bSEL\s*=\s*['"]mtk['"]/i.test(html) && html.includes('bbm-ready') && html.includes('bbm-result');
    const pjokBank = /\bSEL\s*=\s*['"]pjok['"]/i.test(html) && html.includes('bbm-ready') && html.includes('bbm-result');
    const sbdpBank = /\bSEL\s*=\s*['"]sbdp['"]/i.test(html) && html.includes('bbm-ready') && html.includes('bbm-result');
    let bindoN = 0;
    let bingN = 0;
    let ppknN = 0;
    let potekN = 0;
    let ipasN = 0;
    let literasiN = 0;
    let pabdN = 0;
    let mtkN = 0;
    let pjokN = 0;
    let sbdpN = 0;
    try { const cfg = JSON.parse(localStorage.getItem('bbm_bindo_selection_v1') || 'null'); bindoN = Number(cfg?.n || 0); } catch {}
    try { const cfg = JSON.parse(localStorage.getItem('bbm_bing_selection_v1') || 'null'); bingN = Number(cfg?.n || 0); } catch {}
    try { const cfg = JSON.parse(localStorage.getItem('bbm_ppkn_selection_v1') || 'null'); ppknN = Number(cfg?.n || 0); } catch {}
    try { const cfg = JSON.parse(localStorage.getItem('bbm_potek_selection_v1') || 'null'); potekN = Number(cfg?.n || 0); } catch {}
    try { const cfg = JSON.parse(localStorage.getItem('bbm_ipas_selection_v1') || 'null'); ipasN = Number(cfg?.n || 0); } catch {}
    try { const cfg = JSON.parse(localStorage.getItem('bbm_literasi_selection_v1') || 'null'); literasiN = Number(cfg?.n || 0); } catch {}
    try { const cfg = JSON.parse(localStorage.getItem('bbm_pabd_selection_v1') || 'null'); pabdN = Number(cfg?.n || 0); } catch {}
    try { const cfg = JSON.parse(localStorage.getItem('bbm_mtk_selection_v1') || 'null'); mtkN = Number(cfg?.n || 0); } catch {}
    try { const cfg = JSON.parse(localStorage.getItem('bbm_pjok_selection_v1') || 'null'); pjokN = Number(cfg?.n || 0); } catch {}
    try { const cfg = JSON.parse(localStorage.getItem('bbm_sbdp_selection_v1') || 'null'); sbdpN = Number(cfg?.n || 0); } catch {}
    const mapelPakai = bindoBank ? 'B. Indonesia' : bingBank ? 'B. Inggris' : ppknBank ? 'PPKn' : potekBank ? 'POTEK' : ipasBank ? 'IPAS' : literasiBank ? 'Pem. Literasi' : pabdBank ? 'PABD Kristen' : mtkBank ? 'Matematika' : pjokBank ? 'PJOK' : sbdpBank ? 'SBdP' : (deteksiMapelDariHTML(html) || currentMapel);
    const mapelKode = bindoBank ? 'bindo' : bingBank ? 'bing' : ppknBank ? 'ppkn' : potekBank ? 'potek' : ipasBank ? 'ipas' : literasiBank ? 'literasi' : pabdBank ? 'pabd' : mtkBank ? 'mtk' : pjokBank ? 'pjok' : sbdpBank ? 'sbdp' : '';
    if (Number(currentMode) === 2 && mapelKode) {
      const weekDate = new Date(Date.now() + 7 * 60 * 60 * 1000);
      const weekDay = (weekDate.getUTCDay() + 6) % 7;
      weekDate.setUTCDate(weekDate.getUTCDate() - weekDay);
      const weekKey = weekDate.getUTCFullYear() + '-' + String(weekDate.getUTCMonth() + 1).padStart(2, '0') + '-' + String(weekDate.getUTCDate()).padStart(2, '0');
      try {
        const weekly = JSON.parse(localStorage.getItem('bbm_weekly_progress_v1') || 'null');
        if (weekly?.week === weekKey && Number(weekly.mapel?.[mapelKode]?.sesi || 0) >= 3) {
          showToast('⛔ Kuota minggu ini untuk ' + mapelPakai + ' sudah mencapai 3 sesi.');
          return;
        }
      } catch {}
    }
    const dynamicMapId = html.match(/\b(?:const|let|var)\s+MAPID\s*=\s*['"](pabdk|pkn)-n['"]\s*\+\s*NN\s*\+\s*['"]-['"]\s*\+\s*DS8/i);
    const mapIdMatch = html.match(/\b(?:const|let|var)\s+MAPID\s*=\s*['"]([^'"]+)['"]/i)
      || html.match(/\bMAPID\s*[:=]\s*['"]([^'"]+)['"]/i);
    const countMatch = html.match(/\bvar\s+NN\s*=\s*(\d+)/i);
    const now = new Date();
    const dateKey = String(now.getFullYear()) + String(now.getMonth() + 1).padStart(2, '0') + String(now.getDate()).padStart(2, '0');
    let sesiId = pabdBank ? 'pabd-pending-' + Date.now()
      : literasiBank ? 'literasi-pending-' + Date.now()
      : ipasBank ? 'ipas-pending-' + Date.now()
      : bindoBank ? 'bindo-pending-' + Date.now()
      : bingBank ? 'bing-pending-' + Date.now()
      : ppknBank ? 'ppkn-pending-' + Date.now()
      : potekBank ? 'potek-pending-' + Date.now()
      : mtkBank ? 'mtk-pending-' + Date.now()
      : pjokBank ? 'pjok-pending-' + Date.now()
      : sbdpBank ? 'sbdp-pending-' + Date.now()
      : (dynamicMapId && countMatch ? dynamicMapId[1] + '-n' + Number(countMatch[1]) + '-' + dateKey : mapIdMatch?.[1]?.trim() || '');
    if (!sesiId) { showToast('⚠️ HTML belum memiliki MAPID/ID sesi resmi.'); return; }
    if (bindoBank && ![5, 10, 15, 20, 25, 30, 35, 40].includes(bindoN)) { showToast('⚠️ Pilihan jumlah soal B. Indonesia tidak valid. Pilih ulang jumlah 5–40.'); return; }
    if (bingBank && ![5, 10, 15, 20, 25, 30, 35, 40].includes(bingN)) { showToast('⚠️ Pilihan jumlah soal B. Inggris tidak valid. Pilih ulang jumlah 5–40.'); return; }
    if (ppknBank && ![5, 10, 15, 20, 25, 30, 35, 40].includes(ppknN)) { showToast('⚠️ Pilihan jumlah soal PPKn tidak valid. Pilih ulang jumlah 5–40.'); return; }
    if (potekBank && ![5, 10, 15, 20, 25, 30, 35, 40].includes(potekN)) { showToast('⚠️ Pilihan jumlah soal POTEK tidak valid. Pilih ulang jumlah 5–40.'); return; }
    if (ipasBank && ![5, 10, 15, 20, 25, 30, 35, 40].includes(ipasN)) { showToast('⚠️ Pilihan jumlah soal IPAS tidak valid. Pilih ulang jumlah 5–40.'); return; }
    if (literasiBank && ![5, 10, 15, 20, 25, 30, 35, 40].includes(literasiN)) { showToast('⚠️ Pilihan jumlah soal Pem. Literasi tidak valid. Pilih ulang jumlah 5–40.'); return; }
    if (pabdBank && ![5, 10, 15, 20, 25, 30, 35, 40].includes(pabdN)) { showToast('⚠️ Pilihan jumlah soal PABD tidak valid. Pilih ulang jumlah 5–40.'); return; }
    if (mtkBank && ![5, 10, 15, 20, 25, 30, 35, 40].includes(mtkN)) { showToast('⚠️ Pilihan jumlah soal Matematika tidak valid.'); return; }
    if (pjokBank && ![5, 10, 15, 20, 25, 30, 35, 40].includes(pjokN)) { showToast('⚠️ Pilihan jumlah soal PJOK tidak valid.'); return; }
    if (sbdpBank && ![5, 10, 15, 20, 25, 30, 35, 40].includes(sbdpN)) { showToast('⚠️ Pilihan jumlah soal SBdP tidak valid.'); return; }
    if (!mapelPakai) { showToast('⚠️ Mata pelajaran sesi tidak terdeteksi.'); return; }
    if (!bindoBank && !bingBank && !ppknBank && !potekBank && !ipasBank && !literasiBank && !pabdBank && !mtkBank && !pjokBank && !sbdpBank && countMatch && currentJumlah > 0 && Number(countMatch[1]) !== currentJumlah) {
      showToast('⚠️ Jumlah soal pada bank tidak cocok dengan pilihan Grace.'); return;
    }

    let sesiAktif: any = null;
    try { sesiAktif = JSON.parse(localStorage.getItem('bbm_active_session_v1') || 'null'); } catch {}
    if (sesiAktif && sesiAktif.status !== 'TERKONFIRMASI' &&
      sesiAktif.sesi_id && sesiAktif.sesi_id !== sesiId) {
      try {
        const htmlLama = localStorage.getItem('soalHTMLTerakhir') || '';
        const antrean = JSON.parse(localStorage.getItem('bbm_pending_sessions_v1') || '[]');
        if (htmlLama && Array.isArray(antrean) && !antrean.some((item: any) => item?.session?.sesi_id === sesiAktif.sesi_id)) {
          antrean.push({ session: sesiAktif, html: htmlLama, disimpan_pada: new Date().toISOString() });
          localStorage.setItem('bbm_pending_sessions_v1', JSON.stringify(antrean));
          refreshPendingSessions();
        }
        showToast(htmlLama
          ? '📌 Sesi sebelumnya disimpan ke Sesi Tertunda.'
          : '⚠️ Sesi sebelumnya belum selesai, tetapi file soalnya tidak ditemukan untuk dipulihkan.');
      } catch {
        showToast('⚠️ Sesi sebelumnya belum bisa disimpan ke daftar tertunda.');
        return;
      }
    }
    let idsTerhitung: string[] = [];
    try {
      const savedIds = JSON.parse(localStorage.getItem('bbm_sesi_terhitung_v1') || '[]');
      if (Array.isArray(savedIds)) idsTerhitung = savedIds;
    } catch {}
    // ID sementara untuk unggahan dibuat unik di wrapper; MAPID asli bank tetap dipakai saat bbm-start.
    const baseSesiId = sesiId;
    let retryId = 0;
    while (
      idsTerhitung.includes(sesiId) ||
      !!localStorage.getItem('bbm_confirmed_session_' + sesiId)
    ) {
      retryId += 1;
      sesiId = baseSesiId + '-' + retryId;
    }

    localStorage.setItem('bbm_active_session_v1', JSON.stringify({
      sesi_id: sesiId, mapel: mapelPakai, jumlah_soal: bindoBank ? bindoN : bingBank ? bingN : ppknBank ? ppknN : potekBank ? potekN : ipasBank ? ipasN : literasiBank ? literasiN : pabdBank ? pabdN : mtkBank ? mtkN : pjokBank ? pjokN : sbdpBank ? sbdpN : (currentJumlah || 0),
      mapel_kode: bindoBank ? 'bindo' : bingBank ? 'bing' : ppknBank ? 'ppkn' : potekBank ? 'potek' : ipasBank ? 'ipas' : literasiBank ? 'literasi' : pabdBank ? 'pabd' : mtkBank ? 'mtk' : pjokBank ? 'pjok' : sbdpBank ? 'sbdp' : undefined,
      mode: Number(currentMode) === 1 ? 1 : 2,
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
    showToast('📄 Soal dimuat. Kuota baru dipotong saat hasil belajar dikirim ke Mami.');
  };

  useEffect(() => {
    refreshPendingSessions();
    const pending = localStorage.getItem('bbm_pending_github_html_v1');
    if (!pending) return;
    localStorage.removeItem('bbm_pending_github_html_v1');
    openAutomaticGitHubHtml(pending);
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
      {pendingSessions.length > 0 && <section style={{ background: '#fff', color: '#4A148C', borderRadius: 18, padding: 16, marginBottom: 16, border: '2px solid #F8BBD0' }}>
        <h3 style={{ margin: '0 0 8px' }}>🕘 Sesi Tertunda ({pendingSessions.length})</h3>
        <p style={{ margin: '0 0 12px', fontSize: 13 }}>Sesi yang belum selesai tersimpan di HP ini. Pilih untuk melanjutkan.</p>
        {pendingSessions.map((item) => <div key={item.session.sesi_id} style={{ padding: 12, borderRadius: 12, background: '#FFF3F8', marginBottom: 8 }}>
          <div style={{ fontWeight: 800 }}>{item.session.mapel || 'Mapel'} · {item.session.jumlah_soal || '?'} soal</div>
          <div style={{ fontSize: 12, opacity: .75, margin: '4px 0 8px' }}>ID: {item.session.sesi_id}</div>
          <button type="button" className="btn-s" style={{ width: '100%' }} onClick={() => resumePendingSession(item)}>▶ Lanjutkan Sesi Ini</button>
        </div>)}
      </section>}
      <div className="upload-big" onClick={() => fileInputRef.current?.click()} style={{ background: 'rgba(255,255,255,.15)', border: '2px dashed rgba(255,255,255,.5)', borderRadius: '20px', padding: '20px', textAlign: 'center', marginBottom: '14px', cursor: 'pointer' }}>
        <span style={{ fontSize: '36px' }}>📄</span><div style={{ fontWeight: 800, marginTop: '8px' }}>Pilih File HTML Soal</div>
      </div>
      <input type="file" ref={fileInputRef} accept=".html,.htm,text/html" style={{ display: 'none' }} onChange={handleFileChange} />
      <button className="btn-s" onClick={handleBukaTersimpan}>📂 Buka Soal Terakhir yang Diupload</button>
      <button className="btn-s" onClick={handleHapusTersimpan}>🗑️ Hapus Soal Tersimpan</button>
      <div className="info" style={{ marginTop: '14px' }}>Atau masukkan Link / Paste HTML dari Mami:</div>
      <input type="url" value={linkInput} onChange={(e) => setLinkInput(e.target.value)} className="gm-input" placeholder="https://link-soal.com" style={{ color: '#4A148C', borderColor: '#F8BBD0', marginBottom: '8px' }} />
      <button className="btn-s" onClick={handleSimpanLink}>🌐 Simpan & Buka Link</button>
      <textarea value={pasteInput} onChange={(e) => setPasteInput(e.target.value)} className="gm-input" placeholder="Paste kode HTML dari Mami..." style={{ color: '#4A148C', borderColor: '#F8BBD0', minHeight: '100px', marginBottom: '8px' }} />
      <button className="btn-s" onClick={handleSimpanPaste}>📄 Simpan & Buka HTML</button>
      <button className="btn-s back-button-floating" onClick={() => { suaraKlik(); go('s-dash'); }}>← Kembali</button>
    </div>
  );
};
