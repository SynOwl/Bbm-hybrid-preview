export const ACTIVE_SESSION_KEY = 'bbm_active_session_v1';
export const EXPIRED_SESSION_ARCHIVE_KEY = 'bbm_expired_sessions_v1';
const ACTIVE_SESSION_MAX_AGE_MS = 24 * 60 * 60 * 1000;

type SessionStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export const readActiveSession = (storage: SessionStorage = localStorage): any | null => {
  try {
    const value = JSON.parse(storage.getItem(ACTIVE_SESSION_KEY) || 'null');
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
};

export const archiveActiveSession = (
  status: 'KEDALUWARSA' | 'DIBUANG_MANUAL',
  storage: SessionStorage = localStorage,
  now: Date = new Date()
): boolean => {
  try {
    const active = readActiveSession(storage);
    if (!active?.sesi_id || active.status !== 'BERJALAN') return false;
    const archiveRaw = storage.getItem(EXPIRED_SESSION_ARCHIVE_KEY);
    let archive: any[] = [];
    try {
      const parsed = JSON.parse(archiveRaw || '[]');
      if (Array.isArray(parsed)) archive = parsed;
    } catch {}
    archive = archive.filter(item => item?.session?.sesi_id !== active.sesi_id);
    archive.push({
      session: { ...active, status },
      archivedAt: now.toISOString(),
      reason: status === 'KEDALUWARSA' ? 'ACTIVE_SESSION_OLDER_THAN_24H' : 'MANUAL_DISCARD_CONFIRMED'
    });
    storage.setItem(EXPIRED_SESSION_ARCHIVE_KEY, JSON.stringify(archive.slice(-100)));
    storage.removeItem(ACTIVE_SESSION_KEY);
    return true;
  } catch {
    return false;
  }
};

export const expireStaleActiveSession = (
  now: Date = new Date(),
  storage: SessionStorage = localStorage
): boolean => {
  const active = readActiveSession(storage);
  if (!active || active.status !== 'BERJALAN') return false;
  const started = Date.parse(String(active.dibuat_pada || active.createdAt || active.startedAt || ''));
  if (!Number.isFinite(started) || now.getTime() - started <= ACTIVE_SESSION_MAX_AGE_MS) return false;
  return archiveActiveSession('KEDALUWARSA', storage, now);
};
