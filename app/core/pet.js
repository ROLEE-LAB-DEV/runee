// 펫 (B3 5장, 첫 시험 1차: 믹스견 하나). 계산은 모두 앱 안(core)에서 하고 engine/은 바꾸지 않는다.
// store 'pets' = {
//   current: 'pet-dog'(아이템 id, 예전 키 그대로), since, history,       ← 기존
//   kind: 'pet-dog', name: '콩이', role: 'pace'|'cheer'|'hill', roleChangedAt: ISO|null,
//   companionSince: ISO(펫을 만난 시각), togetherSweat: 함께한 달리기 땀방울(만난 뒤에 시작한 달리기만)
// }
// 능력치: 모습 단계(아기·어린·다 큰)에서 0.1 / 0.15 / 0.2를 역할이 정한 능력치 하나에 준다. ctx.ownedItems()가 펫 아이템의 bonus를 이 값으로 바꿔 엔진에 넘긴다.
// 자라는 값은 달리기 땀방울뿐이다. 앱을 여는 것·쓰다듬기·인증·대결은 표정·말풍선만 바꾸고 값을 늘리지 않는다. 쉬어도 줄지 않는다.
import { isRecordedRun } from './run-eligibility.js';

export const ROLES = {
  pace:  { name: '페이스 친구', stat: 'tempo',  line: '대결에서 기본 속도를 조금 받쳐 줘요' },
  cheer: { name: '응원단',     stat: 'sprint', line: '대결 막판 속도를 조금 받쳐 줘요' },
  hill:  { name: '언덕 친구',   stat: 'legs',   line: '대결 오르막 구간을 조금 받쳐 줘요' },
};
export const FORMS = [
  { n: 1, name: '아기',  at: 0,    bonus: 0.1 },
  { n: 2, name: '어린',  at: 220,  bonus: 0.15 },
  { n: 3, name: '다 큰', at: 1000, bonus: 0.2 },
];
export const NAME_EXAMPLES = ['콩이', '보리', '두부', '모찌'];
const DAY = 86400000;

export const read = store => store.get('pets') || null;

export function formOf(together) {
  const t = Math.max(0, together || 0);
  return [...FORMS].reverse().find(f => t >= f.at) || FORMS[0];
}
/** 다음 모습까지 { next: 모습|null, left: 남은 땀방울, ratio: 0~1 } */
export function progress(together) {
  const t = Math.max(0, together || 0), cur = formOf(t), next = FORMS.find(f => f.n === cur.n + 1) || null;
  return { form: cur, next, left: next ? Math.max(0, next.at - t) : 0, ratio: next ? (t - cur.at) / (next.at - cur.at) : 1 };
}
export const bonusOf = pets => {
  if (!pets) return null;
  const role = ROLES[pets.role] || ROLES.pace;
  return { [role.stat]: formOf(pets.togetherSweat).bonus };
};

/** 이름: 1~8자, 한글·영문·숫자. 아주 짧은 금칙어 거르기(기기 안 목록) */
const BAD = ['시발', '씨발', '병신', '좆', '개새', 'fuck', 'shit'];
export function validName(name) {
  const t = String(name ?? '').trim();
  if (t.length < 1 || t.length > 8) return '1~8자로 적어 주세요.';
  if (!/^[가-힣A-Za-z0-9]+$/.test(t)) return '한글·영문·숫자만 쓸 수 있어요.';
  if (BAD.some(w => t.toLowerCase().includes(w))) return '다른 이름으로 지어 주세요.';
  return null;
}

/** 펫을 새로 만난다(처음 설정). */
export function adopt(store, { kind = 'pet-dog', name, role = 'pace', now = new Date() } = {}) {
  const since = now.toISOString();
  store.set('pets', { current: kind, since, history: [{ id: kind, since }], kind, name: name || '콩이', role, roleChangedAt: null, companionSince: since, togetherSweat: 0 });
}
/** 예전 자료(이름·역할이 없는 펫)를 새 모양으로 채운다. 이미 있으면 그대로. */
export function migrate(store) {
  const p = read(store);
  if (!p || p.role) return;
  const kind = p.current || 'pet-dog';
  store.set('pets', { ...p, kind, name: p.name || (kind === 'pet-cat' ? '모찌' : kind === 'pet-bird' ? '휘리' : '콩이'), role: 'pace', roleChangedAt: null, companionSince: p.since || new Date().toISOString(), togetherSweat: p.togetherSweat || 0 });
}
/** 고양이·새를 고른 사람은 목록에서 숨겨졌으므로 한 번 다시 고르게 한다(같은 펫, 모습만 바뀜). */
// 2차(phase2)에서는 코리안 숏헤어(pet-cat)가 정식 선택지라 다시 고르게 하지 않는다. 새는 계속 보관.
export const needsRepick = (pets, phase2 = false) => !!pets && (phase2 ? ['pet-bird'] : ['pet-cat', 'pet-bird']).includes(pets.kind || pets.current);
/** 2차: 처음 설정으로 펫을 만난 뒤 7일 안에 한 번 종류를 다시 고를 수 있다(B3 13절 11번). 같은 펫(이름·함께한 달리기 그대로)의 모습 바꾸기다. */
export const REPICK_DAYS = 7;
export function canRepickKind(pets, now = new Date()) {
  if (!pets || pets.kindRepicked) return false;
  const since = Date.parse(pets.companionSince);
  return Number.isFinite(since) && now - since <= REPICK_DAYS * DAY;
}
export function repick(store, kind = 'pet-dog', { once = false } = {}) {
  const p = read(store); if (!p) return;
  store.set('pets', { ...p, current: kind, kind, ...(once ? { kindRepicked: true } : {}), history: [...(p.history || []), { id: kind, since: new Date().toISOString() }] });
  const ch = store.get('character');
  if (ch) store.set('character', { ...ch, equipped: { ...ch.equipped, pet: kind } });
  const inv = store.get('inventory', []) || [];
  if (!inv.some(i => i.id === kind)) store.set('inventory', [...inv, { id: kind, got: new Date().toISOString(), paid: false, source: 'start' }]);
}
export const rename = (store, name) => { const p = read(store); if (p && !validName(name)) store.set('pets', { ...p, name: name.trim() }); };
/** 역할은 주 1번 바꿀 수 있다. 바꿨으면 true */
export function canChangeRole(pets, now = new Date()) { return !pets?.roleChangedAt || now - new Date(pets.roleChangedAt) >= 7 * DAY; }
export function setRole(store, role, now = new Date()) {
  const p = read(store); if (!p || !ROLES[role] || p.role === role || !canChangeRole(p, now)) return false;
  store.set('pets', { ...p, role, roleChangedAt: now.toISOString() });
  return true;
}
/** 달리기 하나를 함께 달린 것으로 세어도 되나: 펫을 만난 뒤에 시작한 달리기 */
export const countsWith = (pets, run) => !!pets?.companionSince && isRecordedRun(run) && Date.parse(run.startedAt) >= Date.parse(pets.companionSince);

function koreaWeek(time) {
  const day = Math.floor((time + 9 * 3600000) / DAY);
  return (day - ((day + 3) % 7 + 7) % 7) * DAY - 9 * 3600000;
}

function companionWeek(engine, pets, records, start) {
  const prior = [], week = [];
  for (const run of records) {
    const time = Date.parse(run.startedAt);
    if (!run.applied || run.source === 'manual' || !Number.isFinite(time)) continue;
    if (time < start) prior.push(run);
    else if (time < start + 7 * DAY) week.push(run);
  }
  if (!week.some(run => countsWith(pets, run))) return { share: 0, legacy: 0 };
  week.sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt) || a.id.localeCompare(b.id));
  const cutoff = week.reduce((end, run) => Math.max(end, Date.parse(run.startedAt) + Math.max(0, run.durationSec) * 1000), start);
  const options = { now: new Date(cutoff).toISOString() };
  let sweat = 0, legacy = 0, load = 0, together = 0;
  const complete = [...prior, ...week];
  for (const run of week) {
    const full = engine.applyRun(null, run, complete.filter(record => record.id !== run.id), options);
    if (full.capped.duplicate) continue;
    // 한 주를 날짜순으로 정산한 뒤, 주간 한도가 적용된 부하를 비율로 쓴다.
    const earned = engine.applyRun(null, run, prior, options).rewards.sweat;
    prior.push(run);
    sweat += earned;
    load += full.recognized.load;
    if (countsWith(pets, run)) {
      together += full.recognized.load;
      legacy += earned;
    }
  }
  return { share: load > 0 ? Math.round(sweat * together / load * 100) / 100 : 0, legacy };
}

export function addTogether(store, run, sweat, engine) {
  const p = read(store);
  const start = koreaWeek(Date.parse(p?.companionSince));
  if (!Number.isFinite(start) || run.source === 'manual') return;
  const later = Date.parse(run.startedAt) >= start + 7 * DAY;
  if (later && p.companionWeekSweat !== undefined && !(sweat > 0)) return;
  const records = !later || p.companionWeekSweat === undefined ? store.get('runs', []) : [];
  const previous = p.companionWeekSweat ?? companionWeek(engine, p, records.filter(r => r.id !== run.id), start).legacy;
  const share = records.length ? companionWeek(engine, p, records, start).share : previous;
  const otherWeeks = Math.max(0, (p.togetherSweat || 0) - previous) + (later && countsWith(p, run) ? sweat : 0);
  store.set('pets', { ...p, companionWeekSweat: share, togetherSweat: Math.round((otherWeeks + share) * 100) / 100 });
}
