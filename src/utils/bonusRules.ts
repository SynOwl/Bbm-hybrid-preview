export const getMode2FirstSessionBonusMinutes = (completedSessions: number, isHoliday = false): number =>
  !isHoliday && Math.max(0, Math.floor(Number(completedSessions) || 0)) === 0 ? 30 : 0;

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
