export const getMode2FirstSessionBonusMinutes = (completedSessions: number): number =>
  Math.max(0, Math.floor(Number(completedSessions) || 0)) === 0 ? 30 : 0;

const MODE1_SUBJECT_NAMES: Record<string, string> = {
  bindo: 'B. Indonesia', bing: 'B. Inggris', ipas: 'IPAS', mtk: 'Matematika',
  pabd: 'PABD', literasi: 'Pem. Literasi', pjok: 'PJOK', potek: 'POTEK',
  ppkn: 'PPKn', sbdp: 'SBdP',
};

export const buildCompletedMode1BonusRows = (results: any[]): Array<{ mapel: string; totalMenit: number }> => {
  const seen = new Set<string>();
  const totals: Record<string, number> = {};
  (Array.isArray(results) ? results : []).forEach((row: any) => {
    const id = String(row?.mapid || '');
    if (row?.mode !== 1 || !id || seen.has(id)) return;
    seen.add(id);
    const key = String(row?.mapel || '');
    const mapel = MODE1_SUBJECT_NAMES[key] || key;
    if (!mapel) return;
    const minutes = Math.max(0, Math.floor(Number(row?.hadiah) || Number(row?.n || 0) * 5));
    if (minutes > 0) totals[mapel] = (totals[mapel] || 0) + minutes;
  });
  return Object.entries(totals).map(([mapel, totalMenit]) => ({ mapel, totalMenit }));
};

export const filterCompletedMode1ResultsForWibDay = (results: any[], now: Date = new Date()): any[] => {
  const today = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  const todayKey = today.getUTCFullYear() + '-' + String(today.getUTCMonth() + 1).padStart(2, '0') + '-' + String(today.getUTCDate()).padStart(2, '0');
  return (Array.isArray(results) ? results : []).filter((row: any) => {
    if (row?.mode !== 1 || !row?.tanggal) return false;
    const parsed = new Date(String(row.tanggal));
    if (Number.isNaN(parsed.getTime())) return String(row.tanggal).slice(0, 10) === todayKey;
    const wib = new Date(parsed.getTime() + 7 * 60 * 60 * 1000);
    const key = wib.getUTCFullYear() + '-' + String(wib.getUTCMonth() + 1).padStart(2, '0') + '-' + String(wib.getUTCDate()).padStart(2, '0');
    return key === todayKey;
  });
};

export const isMode1ClaimForCurrentWibDay = (completedAt: string, now: Date = new Date()): boolean => {
  const completed = new Date(String(completedAt || ''));
  if (Number.isNaN(completed.getTime())) return false;
  const completedWib = new Date(completed.getTime() + 7 * 60 * 60 * 1000);
  const todayWib = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  const completedKey = completedWib.getUTCFullYear() + '-' + String(completedWib.getUTCMonth() + 1).padStart(2, '0') + '-' + String(completedWib.getUTCDate()).padStart(2, '0');
  const todayKey = todayWib.getUTCFullYear() + '-' + String(todayWib.getUTCMonth() + 1).padStart(2, '0') + '-' + String(todayWib.getUTCDate()).padStart(2, '0');
  return completedKey === todayKey;
};
