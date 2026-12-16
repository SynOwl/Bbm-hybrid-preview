export type BbmResultPayload = {
  mapel?: unknown;
  mapid?: unknown;
  n?: unknown;
  ketuntasan?: unknown;
  week?: unknown;
};

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const buildBbmResultDiagnostic = (
  data: BbmResultPayload,
  mapel: string,
  mapelAllowed: boolean,
  mapelNama: string | undefined,
  currentWeek: string,
  active: any,
  now: Date = new Date()
) => {
  const incomingId = String(data.mapid || '');
  const escapedSubject = escapeRegExp(mapel);
  const idPattern = new RegExp('^' + escapedSubject + '-n(?:5|10|15|20|25|30|35|40)-m2-\\d{8}-\\d{4}$');
  const countPattern = new RegExp('^' + escapedSubject + '-n(\\d+)-');
  const idPatternPass = mapelAllowed && idPattern.test(incomingId);
  const idCount = Number(incomingId.match(countPattern)?.[1] || 0);
  const countMatches = idPatternPass && idCount === Number(data.n);
  const completionPass = data.ketuntasan === 100;
  const weekPass = data.week === currentWeek;
  const activeSnapshot = active && typeof active === 'object' ? {
    sesi_id: active.sesi_id || null,
    status: active.status || null,
    mapel: active.mapel || null,
    mode: active.mode ?? null
  } : null;
  const activeSessionPass = Boolean(activeSnapshot && activeSnapshot.mode === 2 &&
    activeSnapshot.sesi_id === incomingId && activeSnapshot.mapel === mapelNama);
  const firstRejectionReason = !mapelAllowed ? 'MAPEL_TIDAK_DIKENAL'
    : !idPatternPass ? 'POLA_ID_TIDAK_COCOK'
    : !countMatches ? 'N_TIDAK_COCOK_DENGAN_ID'
    : !completionPass ? 'KETUNTASAN_BUKAN_100'
    : !weekPass ? 'MINGGU_TIDAK_COCOK'
    : !activeSessionPass ? 'ACTIVE_SESSION_TIDAK_COCOK'
    : null;
  return {
    timestamp: now.toISOString(),
    incomingSessionId: incomingId,
    mapel,
    gates: {
      idPattern: { pass: idPatternPass },
      countMatches: { pass: countMatches, idCount, dataN: Number(data.n) },
      completion: { pass: completionPass, value: data.ketuntasan },
      week: { pass: weekPass, incoming: data.week, current: currentWeek },
      activeSession: { pass: activeSessionPass, snapshot: activeSnapshot }
    },
    firstRejectionReason,
    acceptedByGates: firstRejectionReason === null
  };
};

export const appendBbmResultDiagnostic = (
  diagnostic: ReturnType<typeof buildBbmResultDiagnostic>,
  storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage
): void => {
  try {
    const prior = JSON.parse(storage.getItem('bbm_result_diagnostics_v1') || '[]');
    const rows = Array.isArray(prior) ? prior : [];
    rows.push(diagnostic);
    storage.setItem('bbm_result_diagnostics_v1', JSON.stringify(rows.slice(-100)));
  } catch {}
};
