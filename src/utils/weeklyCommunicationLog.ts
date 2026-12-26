const KEY = 'bbm_weekly_wa_send_log_v1';
export type WeeklyWaSendStatus = 'dibuka_menunggu_konfirmasi' | 'berhasil_dikonfirmasi' | 'gagal' | 'fallback_salin';
export interface WeeklyWaSendEntry { kind: string; status: WeeklyWaSendStatus; at: string; }
export const readWeeklyWaLog = (): WeeklyWaSendEntry[] => {
  try { const rows = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(rows) ? rows.filter((row: any) => row && row.at && row.status) : []; } catch { return []; }
};
export const appendWeeklyWaLog = (kind: string, status: WeeklyWaSendStatus, at = new Date()): void => {
  try { const rows = readWeeklyWaLog(); rows.push({ kind, status, at: at.toISOString() }); localStorage.setItem(KEY, JSON.stringify(rows.slice(-40))); } catch {}
};
export const formatWeeklyWaLog = (rows = readWeeklyWaLog()): string => {
  if (!rows.length) return 'Belum ada riwayat pengiriman.';
  const labels: Record<string, string> = { dibuka_menunggu_konfirmasi: 'dibuka, menunggu konfirmasi', berhasil_dikonfirmasi: 'berhasil (dikonfirmasi pengguna)', gagal: 'gagal', fallback_salin: 'fallback salin' };
  return rows.slice(-10).reverse().map(row => { let time = row.at; try { time = new Date(row.at).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }); } catch {} return '• ' + row.kind + ' — ' + (labels[row.status] || row.status) + ' — ' + time; }).join('\n');
};