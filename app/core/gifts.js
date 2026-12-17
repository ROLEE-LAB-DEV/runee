// 완주 선물 원장(개발 5차 가, 2026-11-20). 선물을 "언제 주고 무엇을 보여 줄지"는 라 묶음이 이 위에 만든다.
// store 'gifts' = { since, entries: [{ kind, key, items, pity, version, openedAt }, ...] } — entries는 잠근 순서(= 연 순서)대로.
//   since: 선물 기능이 이 앱에서 처음 생긴 때(원장을 처음 만든 때, ISO). 선물은 가입일과 since 가운데 늦은 날부터 준다
//          (본기지 결정 11-20: 가입일이 더 이르더라도 그 앞의 지난 달린 날을 한꺼번에 몰아 주지 않는다).
//   옛 모양(목록만)도 읽는다.
//   kind: 'daily'(오늘의 완주 선물) | 'weekly'(주간 완주 선물), key: 'YYYY-MM-DD'(달린 날 또는 그 주 월요일)
//   같은 kind + key는 한 번만 들어간다. 한 번 잠근 결과는 바꾸지 않는다(다시 굴리기 없음).
// 가입 전후는 한국 자정으로 가른다. 가입 뒤 달린 기록의 일일 선물은 현지 날짜가 전날이어도 받을 수 있다(gift-grant.js).
export const KINDS = ['daily', 'weekly', 'collection'];
const KEY_RE = /^(\d{4}-\d{2}-\d{2}|badges-\d+)$/; // 날짜(달린 날·주) 또는 배지 수집 단계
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

const entriesOf = v => (Array.isArray(v) ? v : Array.isArray(v?.entries) ? v.entries : []);
/** 저장된 값의 선물 시작일(ISO). 없으면 null. */
export const sinceOf = v => (v && !Array.isArray(v) && typeof v.since === 'string' && Number.isFinite(Date.parse(v.since)) ? v.since : null);

/** 선물을 주기 시작하는 때: 가입일과 원장 시작일 가운데 늦은 쪽. 하나라도 모르면 null(주지 않는다). */
export function startAt(joinedAt, since) {
  const a = Date.parse(joinedAt), b = Date.parse(since);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return a >= b ? joinedAt : since;
}

/** 저장된 값(또는 목록)을 원장 목록으로: 모양이 틀린 줄은 빼고, 같은 kind + key는 처음 것만 남긴다. */
export function normalize(ledger) {
  const out = [], seen = new Set();
  for (const e of entriesOf(ledger)) {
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

/** 시작 시각(그날 포함, 보통 startAt(...)) 뒤의 날짜인가. 모르면 false(선물을 주지 않는다). */
export function afterJoin(key, joinedAt) {
  const join = joinedAt ? dayKey(joinedAt) : null;
  return !!join && typeof key === 'string' && KEY_RE.test(key) && key >= join;
}

/** 선물을 받을 날짜를 한국 날짜로만 건넬 때 시작일 전과 이미 받은 날을 뺀다. */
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
    ...(gift?.kind === 'weekly' && Array.isArray(gift.runIds) && { runIds: [...gift.runIds] }),
    version: gift?.version ?? null, openedAt: openedAt instanceof Date ? openedAt.toISOString() : openedAt,
    ...(gift?.odds ? { odds: structuredClone(gift.odds) } : {}) }; // odds: 이 선물을 열 때의 실제 확률(확률 보기에 그대로)
  if (!validEntry(entry)) throw new RangeError('선물 모양이 맞지 않아요: kind·key·items가 필요해요');
  if (list.some(e => e.kind === entry.kind && e.key === entry.key)) return { ledger: list, added: false };
  return { ledger: [...list, entry], added: true };
}

/** store(또는 transaction의 draft)에서 읽기·잠그기. 원장 값의 다른 칸(seen 등)은 그대로 둔다. */
export const read = s => normalize(s.get('gifts', null));
export const readSince = s => sinceOf(s.get('gifts', null));
const rest = raw => (raw && !Array.isArray(raw) && typeof raw === 'object' ? raw : {});
export const giftId = e => e.kind + ':' + e.key;
/** 화면에서 아직 건네받지(열어 보지) 않은 선물. 받은 것 자체는 잠글 때 이미 보관함·지갑에 들어가 있다. */
export function unseen(s) {
  const raw = s.get('gifts', null);
  const seen = new Set(Array.isArray(rest(raw).seen) ? rest(raw).seen : []);
  return normalize(raw).filter(e => !seen.has(giftId(e)));
}
export function markSeen(s, entries) {
  const raw = s.get('gifts', null);
  const seen = new Set(Array.isArray(rest(raw).seen) ? rest(raw).seen : []);
  for (const e of entries || []) seen.add(typeof e === 'string' ? e : giftId(e));
  s.set('gifts', { ...rest(raw), since: sinceOf(raw) || new Date().toISOString(), entries: normalize(raw), seen: [...seen] });
}
/** 원장 시작일이 없으면 지금으로 적어 둔다(옛 목록 모양도 이때 { since, entries }로). 시작일을 돌려준다. */
export function ensureSince(s, now = new Date()) {
  const raw = s.get('gifts', null);
  const since = sinceOf(raw);
  if (since && !Array.isArray(raw)) return since;
  const at = since || (now instanceof Date ? now.toISOString() : now);
  s.set('gifts', { ...rest(raw), since: at, entries: normalize(raw) });
  return at;
}
export function lock(s, gift, openedAt = new Date()) {
  const since = ensureSince(s, openedAt);
  const { ledger, added } = add(read(s), gift, openedAt);
  if (added) s.set('gifts', { ...rest(s.get('gifts', null)), since, entries: ledger });
  return added;
}
