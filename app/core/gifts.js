// 완주 선물 원장(개발 5차 가, 2026-11-20). 선물을 "언제 주고 무엇을 보여 줄지"는 라 묶음이 이 위에 만든다.
// store 'gifts' = [{ kind, key, items, pity, version, openedAt }, ...] — 잠근 순서(= 연 순서)대로.
//   kind: 'daily'(오늘의 완주 선물) | 'weekly'(주간 완주 선물), key: 'YYYY-MM-DD'(달린 날 또는 그 주 월요일)
//   같은 kind + key는 한 번만 들어간다. 한 번 잠근 결과는 바꾸지 않는다(다시 굴리기 없음).
// 가입일은 store 'profile'.joinedAt(ISO 시각). 그 날짜(한국 시간)보다 앞의 날짜에는 선물이 없다.
export const KINDS = ['daily', 'weekly'];
const KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const KST = 540;

/** ISO 시각(또는 Date) → 그 시간대의 날짜 'YYYY-MM-DD'. 기본 한국 시간. */
export function dayKey(at, offsetMinutes = KST) {
  const t = at instanceof Date ? at.getTime() : Date.parse(at);
  if (!Number.isFinite(t)) return null;
  return new Date(t + offsetMinutes * 60_000).toISOString().slice(0, 10);
}

function validEntry(e) {
  return !!e && typeof e === 'object' && KINDS.includes(e.kind) && typeof e.key === 'string' && KEY_RE.test(e.key)
    && Array.isArray(e.items);
}

/** 저장된 값을 원장 목록으로: 모양이 틀린 줄은 빼고, 같은 kind + key는 처음 것만 남긴다. */
export function normalize(ledger) {
  const out = [], seen = new Set();
  for (const e of Array.isArray(ledger) ? ledger : []) {
    if (!validEntry(e)) continue;
    const id = e.kind + ':' + e.key;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(e);
  }
  return out;
}

export const has = (ledger, kind, key) => normalize(ledger).some(e => e.kind === kind && e.key === key);

/** 원장의 마지막 pity(다음 선물에 넘길 값). 없으면 null → 부르는 쪽이 engine.newGiftPity()를 쓴다. */
export function lastPity(ledger) {
  const list = normalize(ledger);
  for (let i = list.length - 1; i >= 0; i--) if (list[i].pity) return structuredClone(list[i].pity);
  return null;
}

/** 가입일(그날 포함) 뒤의 날짜인가. 가입일을 모르면 false(선물을 주지 않는다). */
export function afterJoin(key, joinedAt) {
  const join = joinedAt ? dayKey(joinedAt) : null;
  return !!join && typeof key === 'string' && KEY_RE.test(key) && key >= join;
}

/** 선물을 받을 날짜 가운데 아직 원장에 없고 가입일 뒤인 것을 날짜 순서로. */
export function pendingKeys(keys, ledger, joinedAt, kind = 'daily') {
  const list = normalize(ledger);
  return [...new Set(keys || [])].filter(k => afterJoin(k, joinedAt) && !list.some(e => e.kind === kind && e.key === k)).sort();
}

/**
 * 원장에 선물 하나를 잠근다(순수 함수). gift는 engine.rollGift의 결과 { version, kind, key, items, pity }.
 * → { ledger, added }. 이미 같은 kind + key가 있으면 원장을 그대로 돌려주고 added: false.
 */
export function add(ledger, gift, openedAt = new Date()) {
  const list = normalize(ledger);
  const entry = { kind: gift?.kind, key: gift?.key, items: structuredClone(gift?.items), pity: gift?.pity ? structuredClone(gift.pity) : null,
    version: gift?.version ?? null, openedAt: openedAt instanceof Date ? openedAt.toISOString() : openedAt };
  if (!validEntry(entry)) throw new RangeError('선물 모양이 맞지 않아요: kind·key·items가 필요해요');
  if (list.some(e => e.kind === entry.kind && e.key === entry.key)) return { ledger: list, added: false };
  return { ledger: [...list, entry], added: true };
}

/** store(또는 transaction의 draft)에서 읽기·잠그기 */
export const read = s => normalize(s.get('gifts', []));
export function lock(s, gift, openedAt = new Date()) {
  const { ledger, added } = add(read(s), gift, openedAt);
  if (added) s.set('gifts', ledger);
  return added;
}
