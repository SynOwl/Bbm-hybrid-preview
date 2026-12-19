import React, { useState, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { MEMBER } from '../data/constants';
import { hitungUsiaMember } from '../utils/storage';
import { suaraKlik } from '../utils/audio';

// Semua album lokal diurutkan secara numerik agar 1, 2, ... 10 tampil benar.
const sortPhotoEntries = (entries: Record<string, string>) =>
  Object.entries(entries)
    .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
    .map(([, src]) => src);

// Pilih sekali dari foto-foto terbaru; pilihan otomatis disimpan agar tidak berubah
// setiap aplikasi dibuka. Foto yang dipilih pengguna tetap memiliki prioritas.
const getStableRandomProfilePhoto = (memberId: string, photos: string[]): string => {
  const storageKey = `bbm_h2h_auto_profile_photo_v1_${memberId}`;
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved && photos.includes(saved)) return saved;
    const newestPhotos = photos.slice(-Math.min(5, photos.length));
    if (newestPhotos.length === 0) return '';
    const selected = newestPhotos[Math.floor(Math.random() * newestPhotos.length)];
    localStorage.setItem(storageKey, selected);
    return selected;
  } catch {
    const newestPhotos = photos.slice(-Math.min(5, photos.length));
    return newestPhotos.length
      ? newestPhotos[Math.floor(Math.random() * newestPhotos.length)]
      : '';
  }
};

// Foto per member memakai nama folder yang sama dengan ID member.
const memberPhotos: Record<string, string[]> = {
  ana: sortPhotoEntries(import.meta.glob<string>('../../assets/h2h/ana/*.{jpg,jpeg,png,webp,avif}', { eager: true, query: '?url', import: 'default' })),
  carmen: sortPhotoEntries(import.meta.glob<string>('../../assets/h2h/carmen/*.{jpg,jpeg,png,webp,avif}', { eager: true, query: '?url', import: 'default' })),
  ian: sortPhotoEntries(import.meta.glob<string>('../../assets/h2h/ian/*.{jpg,jpeg,png,webp,avif}', { eager: true, query: '?url', import: 'default' })),
  jiwoo: sortPhotoEntries(import.meta.glob<string>('../../assets/h2h/jiwoo/*.{jpg,jpeg,png,webp,avif}', { eager: true, query: '?url', import: 'default' })),
  juun: sortPhotoEntries(import.meta.glob<string>('../../assets/h2h/juun/*.{jpg,jpeg,png,webp,avif}', { eager: true, query: '?url', import: 'default' })),
  stella: sortPhotoEntries(import.meta.glob<string>('../../assets/h2h/stella/*.{jpg,jpeg,png,webp,avif}', { eager: true, query: '?url', import: 'default' })),
  yeon: sortPhotoEntries(import.meta.glob<string>('../../assets/h2h/yeon/*.{jpg,jpeg,png,webp,avif}', { eager: true, query: '?url', import: 'default' })),
  yuha: sortPhotoEntries(import.meta.glob<string>('../../assets/h2h/yuha/*.{jpg,jpeg,png,webp,avif}', { eager: true, query: '?url', import: 'default' })),
};

const ot8Photos = sortPhotoEntries(import.meta.glob<string>('../../assets/h2h/ot8/*.{jpg,jpeg,png,webp,avif}', {
  eager: true,
  query: '?url',
  import: 'default',
}));

// Video khusus Carmen ditampilkan di detail profil Carmen.
const carmenVideos = Object.entries(import.meta.glob<string>('../../assets/h2h/carmen/*.{mp4,webm,mov,m4v}', {
  eager: true,
  query: '?url',
  import: 'default',
}))
  .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
  .map(([, src]) => src);

// Banner OT8: pilih sekali dari maksimal 5 foto terbaru dan simpan agar stabil.
const getStableRandomOT8Banner = (photos: string[]): string => {
  const storageKey = 'bbm_h2h_auto_group_banner_v1';
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved && photos.includes(saved)) return saved;
    const newestPhotos = photos.slice(-Math.min(5, photos.length));
    if (!newestPhotos.length) return '';
    const selected = newestPhotos[Math.floor(Math.random() * newestPhotos.length)];
    localStorage.setItem(storageKey, selected);
    return selected;
  } catch {
    const newestPhotos = photos.slice(-Math.min(5, photos.length));
    return newestPhotos.length
      ? newestPhotos[Math.floor(Math.random() * newestPhotos.length)]
      : '';
  }
};

const ot8Videos = Object.entries(import.meta.glob<string>('../../assets/h2h/ot8/*.{mp4,webm,mov,m4v}', {
  eager: true,
  query: '?url',
  import: 'default',
}))
  .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
  .map(([, src]) => src);

// Foto grup disimpan berdasarkan jumlah anggota, tanpa perlu nama member.
const duoPhotos = Object.entries(import.meta.glob<string>('../../assets/h2h/duo/*.{jpg,jpeg,png,webp,avif}', {
  eager: true,
  query: '?url',
  import: 'default',
}))
  .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
  .map(([, src]) => src);
const trioPhotos = Object.entries(import.meta.glob<string>('../../assets/h2h/trio/*.{jpg,jpeg,png,webp,avif}', {
  eager: true,
  query: '?url',
  import: 'default',
}))
  .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
  .map(([, src]) => src);
const unitPhotos = Object.entries(import.meta.glob<string>('../../assets/h2h/unit/*.{jpg,jpeg,png,webp,avif}', {
  eager: true,
  query: '?url',
  import: 'default',
}))
  .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
  .map(([, src]) => src);

const GroupPhotoAlbum: React.FC<{
  title: string;
  emoji: string;
  photos: string[];
  openLightbox: (src: string) => void;
}> = ({ title, emoji, photos, openLightbox }) => (
  <section className="member-detail" style={{ marginBottom: '12px' }}>
    <div style={{ fontSize: '13px', fontWeight: 800, marginBottom: '8px' }}>
      {emoji} Foto {title} <span style={{ opacity: .8 }}>({photos.length})</span>
    </div>
    {photos.length > 0 ? (
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '7px' }}>
        {photos.map((photo, index) => (
          <img
            key={photo}
            src={photo}
            alt={`Foto ${title} ${index + 1}`}
            loading="lazy"
            onClick={() => openLightbox(photo)}
            style={{
              width: '100%',
              aspectRatio: '1 / 1',
              objectFit: 'cover',
              borderRadius: '9px',
              cursor: 'zoom-in',
              border: '1px solid rgba(255,255,255,.35)',
            }}
          />
        ))}
      </div>
    ) : (
      <div style={{ fontSize: '12px', opacity: .8 }}>
        Belum ada foto di kategori ini. Tambahkan foto ke folder kategori yang sesuai.
      </div>
    )}
  </section>
);

export const MemberScreen: React.FC = () => {
  const {
    go,
    fotoGrup,
    setFotoGrup,
    memberCustomPhotos,
    memberOfficialPhotos,
    h2hProfile,
    saveMemberPhoto,
    resetMemberPhoto,
    openLightbox,
    showToast,
    currentTema,
    applyTema,
  } = useApp();

  const members = h2hProfile?.members?.length === 8 ? h2hProfile.members : MEMBER;
  const savedManualGroupPhoto = (() => {
    try {
      const saved = localStorage.getItem('fotoGrupH2H') || '';
      return saved.startsWith('data:image/') ? saved : '';
    } catch { return ''; }
  })();
  const bannerPhoto = savedManualGroupPhoto || (fotoGrup.startsWith('data:image/') ? fotoGrup : '') || getStableRandomOT8Banner(ot8Photos);
  const [groupPhotoFailed, setGroupPhotoFailed] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showGroupAlbum, setShowGroupAlbum] = useState(false);
  const [activeUploadMemberId, setActiveUploadMemberId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const groupFileInputRef = useRef<HTMLInputElement>(null);

  const toggleMember = (id: string) => {
    suaraKlik();
    setExpandedId((prev) => (prev === id ? null : id));
  };

  const triggerUploadMember = (id: string) => {
    suaraKlik();
    setActiveUploadMemberId(id);
    fileInputRef.current?.click();
  };

  const handleMemberFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeUploadMemberId) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = ev.target?.result as string;
      if (dataUrl) {
        saveMemberPhoto(activeUploadMemberId, dataUrl);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleGroupFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('⚠️ Pilih file gambar dari Galeri HP.');
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = ev.target?.result;
      if (typeof dataUrl === 'string' && dataUrl.startsWith('data:image/')) {
        setGroupPhotoFailed(false);
        setFotoGrup(dataUrl);
        showToast('✅ Foto grup tersimpan di HP!');
      } else {
        showToast('⚠️ Foto grup tidak berhasil dibaca. Coba pilih lagi.');
      }
    };
    reader.onerror = () => showToast('⚠️ Foto grup gagal dibaca. Coba pilih lagi.');
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleRemoveGroupPhoto = () => {
    suaraKlik();
    if (window.confirm('Hapus foto grup?')) {
      setGroupPhotoFailed(false);
      setFotoGrup('');
      showToast('🗑️ Foto grup direset');
    }
  };

  return (
    <div className="screen">
      <div className="head">💖 {h2hProfile?.group?.name || 'Hearts2Hearts'} OT8</div>
      <div className="info">
        💖 Profil 8 member Hearts2Hearts. Ketuk nama untuk membuka biodata. Tekan 📸 untuk memilih
        foto dari Galeri HP. Foto disimpan di HP Grace, terpisah dari katalog online.
      </div>

      {/* Group banner */}
      <div
        className="grup-banner"
        onClick={() => {
          if (bannerPhoto && !groupPhotoFailed) openLightbox(bannerPhoto);
          else groupFileInputRef.current?.click();
        }}
      >
        {bannerPhoto && !groupPhotoFailed ? (
          <>
            <img
              src={bannerPhoto}
              alt="Foto grup Hearts2Hearts OT8"
              onError={() => setGroupPhotoFailed(true)}
            />
            <span
              className="edit-badge"
              onClick={(e) => {
                e.stopPropagation();
                groupFileInputRef.current?.click();
              }}
            >
              🔄 Ganti
            </span>
          </>
        ) : (
          <div className="empty" style={{ minHeight: 190, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 18, background: 'linear-gradient(135deg, rgba(255,105,180,.22), rgba(137,120,255,.24), rgba(75,190,220,.20))', border: '1px solid rgba(255,255,255,.24)', color: 'inherit', textAlign: 'center', padding: 20 }}>
            <span aria-hidden="true" style={{ fontSize: 42 }}>💖</span>
            <strong>Hearts2Hearts OT8</strong>
            <small>{groupPhotoFailed ? 'Foto belum dapat dimuat.' : 'Belum ada foto grup.'}</small>
            <button type="button" className="edit-badge" onClick={(e) => { e.stopPropagation(); groupFileInputRef.current?.click(); }}>🔄 Ganti dari Galeri</button>
          </div>
        )}
      </div>

      <button
        type="button"
        className="btn-s"
        style={{ width: '100%', marginTop: '10px', marginBottom: showGroupAlbum ? '8px' : '14px' }}
        onClick={() => {
          suaraKlik();
          setShowGroupAlbum((open) => !open);
        }}
      >
        {showGroupAlbum ? '✕ Tutup Album OT8' : `📸 Album Foto & Video OT8 (${(ot8Photos.length || h2hProfile?.group?.photoGallery?.length || 0) + ot8Videos.length})`}
      </button>

      {showGroupAlbum && (
        <div className="member-detail" style={{ marginBottom: '14px' }}>
          <div style={{ fontSize: '13px', fontWeight: 800, marginBottom: '8px' }}>💖 Galeri Hearts2Hearts OT8 ({(ot8Photos.length ? ot8Photos : (h2hProfile?.group?.photoGallery || [])).length} foto · {ot8Videos.length} video)</div>
          {(ot8Photos.length || (h2hProfile?.group?.photoGallery || []).length) > 0 ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '7px' }}>
              {(ot8Photos.length ? ot8Photos : (h2hProfile?.group?.photoGallery || [])).map((photo, index) => (
                <img
                  key={photo}
                  src={photo}
                  alt={`Foto grup OT8 ${index + 1}`}
                  loading="lazy"
                  onClick={() => openLightbox(photo)}
                  onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                  style={{ width: '100%', aspectRatio: '1 / 1', objectFit: 'cover', borderRadius: '10px', cursor: 'zoom-in', border: '1px solid rgba(255,255,255,.35)' }}
                />
              ))}
            </div>
          ) : null}
          {ot8Videos.length > 0 && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '10px', marginTop: '10px' }}>
              {ot8Videos.map((video, index) => (
                <video
                  key={video}
                  src={video}
                  controls
                  playsInline
                  preload="metadata"
                  aria-label={`Video grup OT8 ${index + 1}`}
                  style={{ width: '100%', maxHeight: '320px', borderRadius: '10px', background: '#000' }}
                />
              ))}
            </div>
          )}
          {ot8Photos.length === 0 && (h2hProfile?.group?.photoGallery || []).length === 0 && ot8Videos.length === 0 && (
            <div style={{ fontSize: '12px', opacity: .85 }}>Album OT8 belum berisi foto atau video.</div>
          )}
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '14px' }}>
        <button
          className="btn-s"
          style={{
            marginBottom: '0',
            fontSize: '12px',
            padding: '12px 8px',
            borderColor: currentTema === 'h2h' ? 'rgba(255,255,255,.95)' : 'rgba(255,255,255,.35)',
            background: currentTema === 'h2h' ? 'rgba(255,255,255,.22)' : 'rgba(0,0,0,.25)',
          }}
          onClick={() => {
            suaraKlik();
            applyTema('h2h');
            showToast('🌊 Tema: H2H OT8 (Grup)');
          }}
        >
          {currentTema === 'h2h' ? '✓ Tema H2H OT8' : '🌊 Tema H2H OT8'}
        </button>
        <button
          className="btn-s"
          style={{
            marginBottom: '0',
            fontSize: '12px',
            padding: '12px 8px',
          }}
          onClick={handleRemoveGroupPhoto}
        >
          🗑️ Hapus Foto
        </button>
      </div>

      {/* Hidden file inputs */}
      <input
        type="file"
        ref={fileInputRef}
        accept="image/*"
        style={{ display: 'none' }}
        onChange={handleMemberFileChange}
      />
      <input
        type="file"
        ref={groupFileInputRef}
        accept="image/*"
        style={{ display: 'none' }}
        onChange={handleGroupFileChange}
      />

      {/* 8 Members Grid */}
      <div className="member-grid">
        {members.map((m) => {
          const isExpanded = expandedId === m.id;
          const customPhoto = memberCustomPhotos[m.id];
          const officialPhoto = memberOfficialPhotos[m.id];
          const automaticPhoto = customPhoto
            ? ''
            : getStableRandomProfilePhoto(m.id, memberPhotos[m.id] || []);
          const displayPhoto =
            customPhoto ||
            automaticPhoto ||
            officialPhoto ||
            m.photoUrl ||
            `https://api.dicebear.com/7.x/bottts/svg?seed=${m.id}`;

          return (
            <div key={m.id} className="member-card" data-member={m.id}>
              <div className="member-top">
                <div
                  className="member-ava"
                  onClick={() => openLightbox(displayPhoto)}
                  title="Lihat foto"
                >
                  <img
                    src={displayPhoto}
                    alt={m.nama}
                    onError={(e) => {
                      (e.target as HTMLElement).style.display = 'none';
                    }}
                  />
                  <span>{m.emoji}</span>
                </div>

                <div className="member-info" onClick={() => toggleMember(m.id)}>
                  <b>
                    {m.nama} {m.hangul}
                  </b>
                  <span>{m.posisi}</span>
                </div>

                <span
                  className="member-cam"
                  onClick={() => triggerUploadMember(m.id)}
                  title="Ganti Foto"
                >
                  📸
                </span>
              </div>

              {isExpanded && (
                <div className="member-detail">
                  <div className="row">
                    <span className="k">Nama lengkap</span>
                    <span>{m.namaLengkap}</span>
                  </div>
                  <div className="row">
                    <span className="k">Tanggal lahir</span>
                    <span>{m.tgl}</span>
                  </div>
                  <div className="row">
                    <span className="k">Usia</span>
                    <span>{hitungUsiaMember(m.tgl)}</span>
                  </div>
                  <div className="row">
                    <span className="k">Asal</span>
                    <span>{m.tempat}</span>
                  </div>
                  <div className="row">
                    <span className="k">Kebangsaan</span>
                    <span>{m.kebangsaan}</span>
                  </div>
                  <div className="row">
                    <span className="k">Peran</span>
                    <span>{m.posisi}</span>
                  </div>

                  <div
                    style={{
                      background: 'rgba(0,0,0,.25)',
                      borderRadius: '12px',
                      padding: '8px 10px',
                      fontSize: '11.5px',
                      marginTop: '8px',
                      textShadow: '0 2px 5px rgba(0,0,0,.95)',
                    }}
                  >
                    💡 {m.fun}
                  </div>

                  {((memberPhotos[m.id] || []).length || (m.photoGallery || []).length) > 0 && (
                    <div style={{ marginTop: '10px' }}>
                      <div style={{ fontSize: '12px', fontWeight: 800, marginBottom: '7px' }}>
                        📷 Galeri Foto {m.nama} ({(memberPhotos[m.id] || []).length || (m.photoGallery || []).length})
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '6px' }}>
                        {((memberPhotos[m.id] || []).length ? memberPhotos[m.id] : (m.photoGallery || [])).map((photo, index) => (
                          <img
                            key={photo}
                            src={photo}
                            alt={`Foto ${m.nama} ${index + 1}`}
                            loading="lazy"
                            onClick={() => openLightbox(photo)}
                            onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                            style={{ width: '100%', aspectRatio: '1 / 1', objectFit: 'cover', borderRadius: '9px', cursor: 'zoom-in', border: '1px solid rgba(255,255,255,.35)' }}
                          />
                        ))}
                      </div>
                    </div>
                  )}

                  {m.id === 'carmen' && carmenVideos.length > 0 && (
                    <div style={{ marginTop: '10px' }}>
                      <div style={{ fontSize: '12px', fontWeight: 800, marginBottom: '7px' }}>
                        🎬 Video Carmen ({carmenVideos.length})
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '10px' }}>
                        {carmenVideos.map((video) => (
                          <video
                            key={video}
                            src={video}
                            controls
                            playsInline
                            preload="metadata"
                            style={{ width: '100%', maxHeight: '320px', borderRadius: '10px', background: '#000' }}
                          />
                        ))}
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    className="btn-s"
                    style={{
                      marginTop: '10px',
                      marginBottom: '4px',
                      padding: '10px 14px',
                      fontSize: '12.5px',
                      borderColor: currentTema === m.id ? 'rgba(255,255,255,.95)' : 'rgba(255,255,255,.4)',
                      background: currentTema === m.id ? 'rgba(255,255,255,.22)' : 'rgba(0,0,0,.25)',
                    }}
                    onClick={() => {
                      suaraKlik();
                      applyTema(m.id);
                      showToast(`🎨 Tema berganti ke ${m.nama} ${m.emoji}`);
                    }}
                  >
                    {currentTema === m.id ? `✓ Tema Aktif: ${m.nama} ${m.emoji}` : `🎨 Pasang Tema ${m.nama} ${m.emoji}`}
                  </button>

                  <button
                    type="button"
                    className="upload-btn"
                    onClick={() => triggerUploadMember(m.id)}
                  >
                    📸 Ganti Foto dari Galeri
                  </button>

                  {customPhoto && (
                    <button
                      type="button"
                      className="upload-btn"
                      style={{
                        border: '1px solid rgba(255,255,255,.45)',
                        background: 'rgba(0,0,0,.22)',
                      }}
                      onClick={() => {
                        suaraKlik();
                        resetMemberPhoto(m.id);
                      }}
                    >
                      ↩️ Kembalikan ke Foto Resmi
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Galeri foto grup: diletakkan di bagian paling bawah profil member */}
      <div className="head" style={{ marginTop: '18px' }}>📸 Galeri Foto Grup</div>
      <div className="info" style={{ fontSize: '12px' }}>
        Foto bersama disusun berdasarkan jumlah member. Nama file bebas, tidak perlu nama member.
      </div>
      <GroupPhotoAlbum title="Duo" emoji="👭" photos={duoPhotos} openLightbox={openLightbox} />
      <GroupPhotoAlbum title="Trio" emoji="👭" photos={trioPhotos} openLightbox={openLightbox} />
      <GroupPhotoAlbum title="Unit (4–7 member)" emoji="💖" photos={unitPhotos} openLightbox={openLightbox} />

      <button
        type="button"
        className="btn-s member-back-floating back-button-floating"
        onClick={() => {
          suaraKlik();
          go('s-dash');
        }}
        aria-label="Kembali ke menu sebelumnya"
        style={{
          position: 'fixed',
          right: 'max(18px, env(safe-area-inset-right))',
          bottom: 'max(18px, env(safe-area-inset-bottom))',
          zIndex: 1500,
          width: 'auto',
          minWidth: '112px',
          margin: 0,
          boxShadow: '0 4px 18px rgba(0,0,0,.4)',
        }}
      >
        ← Kembali
      </button>
    </div>
  );
};
