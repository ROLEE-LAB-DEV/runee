import { engineRuns, growthCategory } from './run-eligibility.js';
import { markPastRuns } from './past-runs.js';
// 엔진 2.x에 넘기는 처음 설정의 시작 몫과, 기록으로 몸을 다시 만드는 일(개발 5차 가, 2026-11-20).
// 순수 함수만 있어 node에서도 시험할 수 있다. 계산 규칙은 design/A4-성장모델.md 5장.
//   시작 능력치 = 10 + 5 × (lean − 0.15) / 0.25, 0.1점 단위, 남은 몫은 lean이 큰 칸부터. 합계 5.
// 시작 몫은 store 'profile'.growth.start 한 곳에 둔다. 설문을 거치지 않은 사람(profile.onboarding 없음)도 고른 몫(각 1점)을 받는다(본기지 결정 11-20, A4 5장 "모두에게 5점").
const KEYS = ['cardio', 'tempo', 'endurance', 'sprint', 'legs'];
const TOTAL_TENTHS = 50; // 시작 몫 5점 = 0.1점 50개
const LO = 0.15, HI = 0.3;
const SPAN = 1 - LO * KEYS.length; // lean에서 0.15씩 뺀 나머지의 합 = 0.25

/** 설문 성향 lean(합 1, 각 0.15~0.3) → 다섯 능력치의 시작 몫(합 5, 0.1점 단위). lean이 이상하면 null. */
export function startStats(lean) {
  if (!lean || typeof lean !== 'object') return null;
  const v = KEYS.map(k => Number(lean[k]));
  if (!v.every(Number.isFinite)) return null;
  const clamped = v.map(x => Math.min(HI, Math.max(LO, x)));
  const raw = clamped.map(x => (x - LO) / SPAN * TOTAL_TENTHS); // (lean−0.15)/0.25 × 5점 → 0.1점 단위
  const tenths = raw.map(x => Math.floor(x + 1e-9));
  let left = TOTAL_TENTHS - tenths.reduce((s, x) => s + x, 0);
  const order = KEYS.map((_, i) => i).sort((a, b) => clamped[b] - clamped[a] || a - b);
  for (let i = 0; left > 0 && i < 50; i++, left--) tenths[order[i % order.length]]++;
  while (left < 0) { // lean의 합이 1보다 컸던 경우: 작은 칸부터 덜어 낸다
    const j = [...order].reverse().find(k => tenths[k] > 0);
    if (j === undefined) break;
    tenths[j]--; left++;
  }
  return Object.fromEntries(KEYS.map((k, i) => [k, tenths[i] / 10]));
}

function validStart(start) {
  if (!start || typeof start !== 'object') return false;
  const v = KEYS.map(k => start[k] ?? 0);
  return v.every(x => Number.isFinite(x) && x >= 0) && v.reduce((s, x) => s + x, 0) <= 5 + 1e-9;
}

/** 설문 답이 없을 때의 시작 몫: 다섯 칸에 1점씩(설문에서 모두 "잘 모르겠어요"를 고른 것과 같다) */
export const EVEN_START = Object.freeze(Object.fromEntries(KEYS.map(k => [k, 1])));

/** store 'profile'에 growth.start를 채운 새 값. 설문 답(lean)이 없으면 고른 몫(각 1점). */
export function withGrowthStart(profile) {
  const p = profile && typeof profile === 'object' ? profile : {};
  if (validStart(p.growth?.start)) return p;
  const start = startStats(p.onboarding?.lean) || { ...EVEN_START };
  return { ...p, growth: { ...(p.growth || {}), start } };
}

/** 엔진의 options.profile에 넣을 값. 누구나 시작 몫이 있다. */
export function engineProfile(profile) {
  const out = { growth: { start: withGrowthStart(profile).growth.start } };
  // 가입 시각: 그 앞에 시작한 달리기는 계산 모듈이 성장에서 빼고 내 기준으로만 쓴다(엔진 2.9)
  const joined = engineJoinedAt(profile?.joinedAt);
  if (joined) out.joinedAt = joined;
  return out;
}

/** 계산 모듈이 받는 모양(시간대가 붙은 ISO 시각)으로. 쓸 수 없으면 null */
export function engineJoinedAt(joinedAt) {
  const time = Date.parse(joinedAt);
  return typeof joinedAt === 'string' && Number.isFinite(time) ? new Date(time).toISOString() : null;
}

/** 엔진 옵션 { now?, profile } */
export function engineOptions(profile, now) {
  const opts = {};
  if (now) opts.now = now instanceof Date ? now.toISOString() : now;
  const p = engineProfile(profile);
  if (p) opts.profile = p;
  return opts;
}

/** 저장·화면에 내보내는 몸: 컨디션은 엔진 2.x에서 늘 50이라 뺀다. */
export function cleanBody(body) {
  if (!body || typeof body !== 'object') return body;
  const { condition, ...rest } = body;
  return rest;
}

/** 엔진 2.x 모양의 몸인가(옛 runee-body/1이나 버전 없는 몸은 false). */
export function isBodyV2(body) {
  return !!body && typeof body === 'object' && body.version === 'runee-body/2' && !!body.base && !!body.start;
}

/**
 * 보일 외형 단계: 엔진이 센 단계와 character.stageFloor(옮기기 때 지켜 둔 옛 단계) 가운데 높은 쪽.
 * 외형 단계는 쉬어도·다시 세도 내려가지 않는다(본기지 결정 11-20). "내 모습 고정"(appearance.lockStage)과는 따로다.
 */
export function stageWithFloor(engine, body, character) {
  const floor = Number.isInteger(character?.stageFloor) ? character.stageFloor : 1;
  return Math.min(5, Math.max(engine.stageOf(body), floor));
}

/** 성장에 반영한 기록(applied)으로 몸을 처음부터 다시 만든다. 기록이 없으면 시작 몫만 든 몸. */
export function rebuildFromRuns(engine, runs, profile, now = new Date()) {
  const records = engineRuns(runs);
  const options = engineOptions(profile, now);
  // 날짜만 받은 경우 엔진은 한국 시간으로 그날 끝까지 센다.
  const dateOnly = /^\d{4}-\d\d-\d\d$/.test(options.now);
  const cutoff = Date.parse(dateOnly ? options.now + 'T23:59:59.999+09:00' : options.now);
  const joined = Date.parse(options.profile.joinedAt);
  let latestEnd = cutoff;
  for (const run of records) {
    if (growthCategory(run) !== 'applied' || !Number.isFinite(run.durationSec) || run.durationSec <= 0) continue;
    if (Number.isFinite(run.runCadenceShare) && run.runCadenceShare < engine.RUN_CADENCE_MIN_SHARE) continue;
    const start = Date.parse(run.startedAt);
    const end = Math.ceil(start + run.durationSec * 1000);
    if (start >= (Number.isFinite(joined) ? joined : -Infinity) && Number.isFinite(end) && end > latestEnd) latestEnd = end;
  }
  if (latestEnd > cutoff) options.now = new Date(latestEnd).toISOString();
  return cleanBody(engine.rebuildBody(records, options));
}

/** 앱을 열거나 백업을 불러올 때 반영한 기록으로 몸과 단계를 다시 계산한다. */
export function rebuildStoredBody(store, engine, now = new Date()) {
  if (!store.get('app')?.onboarded) return;
  markPastRuns(store); // 가입 전 기록이 성장에 들어가 있던 자료를 바로잡는다(이미 준 땀방울·선물은 그대로)
  const body = rebuildFromRuns(engine, store.get('runs', []) || [], store.get('profile'), now);
  store.set('body', body);
  const character = store.get('character');
  if (character) {
    const stage = stageWithFloor(engine, body, character);
    if (character.stage !== stage) store.set('character', { ...character, stage });
  }
}
