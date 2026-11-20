// 엔진 2.x에 넘기는 처음 설정의 시작 몫과, 기록으로 몸을 다시 만드는 일(개발 5차 가, 2026-11-20).
// 순수 함수만 있어 node에서도 시험할 수 있다. 계산 규칙은 design/A4-성장모델.md 5장.
//   시작 능력치 = 10 + 5 × (lean − 0.15) / 0.25, 0.1점 단위, 남은 몫은 lean이 큰 칸부터. 합계 5.
// 시작 몫은 store 'profile'.growth.start 한 곳에 둔다. 설문을 거치지 않은 사람(profile.onboarding 없음)은 넘기지 않는다(0).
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

/** store 'profile'에 growth.start를 채운 새 값. 설문 답(lean)이 없으면 growth를 넣지 않는다. */
export function withGrowthStart(profile) {
  if (!profile || typeof profile !== 'object') return profile;
  if (validStart(profile.growth?.start)) return profile;
  const start = startStats(profile.onboarding?.lean);
  if (!start) return profile;
  return { ...profile, growth: { ...(profile.growth || {}), start } };
}

/** 엔진의 options.profile에 넣을 값. 시작 몫이 없으면 undefined(넘기지 않는다). */
export function engineProfile(profile) {
  const start = withGrowthStart(profile)?.growth?.start;
  return validStart(start) ? { growth: { start } } : undefined;
}

/** 엔진 옵션 { now?, profile? } — profile이 없으면 키도 넣지 않는다. */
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

/** 성장에 반영한 기록(applied)으로 몸을 처음부터 다시 만든다. 기록이 없으면 시작 몫만 든 몸. */
export function rebuildFromRuns(engine, runs, profile, now = new Date()) {
  const applied = (Array.isArray(runs) ? runs : []).filter(r => r && r.applied);
  return cleanBody(engine.rebuildBody(applied, engineOptions(profile, now)));
}
