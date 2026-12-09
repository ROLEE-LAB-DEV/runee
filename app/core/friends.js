// 친구 러너 사본과 둘만의 연습 전적 (2026-11-24 친선전 1차). 이 기기에만 저장한다(store 'friends'). 서버·계정 없음.
//   모양: { list: [{ id, name, sum, kind, got, week, look, outfit, bodyType, stage(1~9), stats, gear }], record: { [id]: { win, loss, draw, last } } }
export const MAX_FRIENDS = 10;
export const MIN_AGE = 14;

export const read = store => {
  const data = store.get('friends');
  return { list: Array.isArray(data?.list) ? data.list : [], record: data?.record && typeof data.record === 'object' ? data.record : {} };
};
const write = (store, next) => store.set('friends', next);

/** 만 나이 계산 (생일 전이면 한 살 덜). birthDate 'YYYY-MM-DD' */
export function ageOn(birthDate, now = new Date()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDate ?? '');
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const probe = new Date(Date.UTC(y, mo - 1, d));
  if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== mo - 1 || probe.getUTCDate() !== d) return null;
  const ny = now.getFullYear(), nm = now.getMonth() + 1, nd = now.getDate();
  if (y > ny || (y === ny && (mo > nm || (mo === nm && d > nd)))) return null;   // 미래 날짜
  return ny - y - (nm < mo || (nm === mo && nd < d) ? 1 : 0);
}

/** 러너 코드 쓰기 가능 여부: 'ok' | 'ask'(생년월일을 아직 안 적음) | 'under'(만 14세 미만) */
export function gate(profile, now = new Date()) {
  const age = ageOn(profile?.birthDate, now);
  if (age == null) return 'ask';
  return age >= MIN_AGE ? 'ok' : 'under';
}

/** 생년월일 저장. 가능한 날짜가 아니면 false */
export function saveBirthDate(store, value, now = new Date()) {
  if (ageOn(value, now) == null) return false;
  store.set('profile', { ...(store.get('profile') ?? {}), birthDate: value });
  return true;
}

/** 받은 코드(parseCode().data)를 사본으로 저장. → { ok, entry } | { ok: false, reason: 'full'|'dup'|'kind' } */
export function add(store, parsed, { name, sum, now = new Date() } = {}) {
  if (parsed.kind !== 'd') return { ok: false, reason: 'kind' };
  const { list, record } = read(store);
  if (sum && list.some(item => item.sum === sum)) return { ok: false, reason: 'dup' };
  if (list.length >= MAX_FRIENDS) return { ok: false, reason: 'full' };
  const label = [...String(name ?? '').trim()].slice(0, 10).join('') || parsed.name;
  const entry = {
    id: 'f' + now.getTime().toString(36) + Math.floor(Math.random() * 1296).toString(36), name: label, sum: sum ?? null, kind: parsed.kind, got: now.toISOString(),
    week: parsed.week, look: { person: parsed.person, hairColor: parsed.hairColor, eyewear: parsed.eyewear }, outfit: parsed.outfit,
    bodyType: parsed.bodyType, stage: parsed.stage, stats: parsed.stats, gear: parsed.gear,
  };
  write(store, { list: [...list, entry], record });
  return { ok: true, entry };
}

export function rename(store, id, name) {
  const { list, record } = read(store);
  const label = [...String(name ?? '').trim()].slice(0, 10).join('');
  if (!label) return false;
  write(store, { list: list.map(item => item.id === id ? { ...item, name: label } : item), record });
  return true;
}

/** 친구 사본과 그 친구와의 전적을 함께 지운다 */
export function remove(store, id) {
  const { list, record } = read(store);
  const { [id]: _gone, ...rest } = record;
  write(store, { list: list.filter(item => item.id !== id), record: rest });
}

export function clearRecord(store, id) {
  const { list, record } = read(store);
  const { [id]: _gone, ...rest } = record;
  write(store, { list, record: rest });
}

export function clearAll(store) { store.set('friends', undefined); }

/** 한 판 결과를 둘만의 전적에 더한다. outcome: 'win' | 'loss' | 'draw'. 보상·성장에는 아무것도 하지 않는다. */
export function recordMatch(store, id, outcome, now = new Date()) {
  const { list, record } = read(store);
  if (!list.some(item => item.id === id)) return null;
  const before = record[id] ?? { win: 0, loss: 0, draw: 0 };
  const next = { ...before, [outcome]: (before[outcome] ?? 0) + 1, last: now.toISOString() };
  write(store, { list, record: { ...record, [id]: next } });
  return next;
}
