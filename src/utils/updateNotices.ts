const KEY = 'bbm_pending_update_notices_v1';

export function addUpdateNotice(message: string): void {
  try {
    const current = JSON.parse(localStorage.getItem(KEY) || '[]') as string[];
    if (!current.includes(message)) {
      current.push(message);
      localStorage.setItem(KEY, JSON.stringify(current));
    }
  } catch {
    // Notifikasi tidak boleh mengganggu fungsi utama aplikasi.
  }
}

export function getUpdateNotices(): string[] {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

export function clearUpdateNotices(): void {
  try { localStorage.removeItem(KEY); } catch {}
}
