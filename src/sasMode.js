const EXAMS = {
  '2026-11-30': ['PABD', 'B. Indonesia'],
  '2026-12-01': ['Matematika', 'PPKn'],
  '2026-12-02': ['IPAS', 'PJOK'],
  '2026-12-03': ['B. Inggris', 'SBdP']
};
const SAS_START = '2026-11-30', SAS_END = '2026-12-03';
function iso(d){ return d.toISOString().slice(0,10); }
function addDays(d,n){ const x=new Date(d); x.setDate(x.getDate()+n); return x; }
export function isSASMode(now=new Date()){ const t=iso(now); return t>=SAS_START && t<=SAS_END; }
export function showRewards(now=new Date()){ return !isSASMode(now); }
export function unlockedMapels(now=new Date()){
  if(!isSASMode(now)) return null;
  const tomorrow = iso(addDays(now,1));
  return EXAMS[tomorrow] || null;
}
export function isMapelLocked(name, now=new Date()){
  const u = unlockedMapels(now);
  return u !== null && !u.includes(name);
}