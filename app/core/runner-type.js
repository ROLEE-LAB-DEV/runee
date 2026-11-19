// 러너 유형 칭호 9종: 화면에 보이는 능력치(10 + 숙련 + 단련) 가운데 상위 두 개로 이름을 붙인다.
// 순수 계산 모듈(화면·브라우저 기능 없음)이라 node에서도 불러 쓸 수 있다. 다른 방은 `ctx.runnerType(...)`으로 부른다.
// 몸·체형을 판단하는 말이 아니라 "키운 방식"의 이름이다. 의학적 표현을 쓰지 않는다.
const KEYS = ['cardio', 'tempo', 'endurance', 'sprint', 'legs'];

export const TYPES = [
  { id: 'balanced',  name: '고르게 자라는 균형형', pair: null },
  { id: 'breath',    name: '깊은 숨 꾸준형',       pair: [['cardio', 'tempo'], ['cardio', 'endurance']] },
  { id: 'kick',      name: '막판 질주형',          pair: [['cardio', 'sprint']] },
  { id: 'hill-light', name: '가벼운 오르막형',     pair: [['cardio', 'legs']] },
  { id: 'steady',    name: '한결같은 장거리형',    pair: [['tempo', 'endurance']] },
  { id: 'rhythm',    name: '리듬 가속형',          pair: [['tempo', 'sprint']] },
  { id: 'hill',      name: '든든한 오르막형',      pair: [['tempo', 'legs'], ['endurance', 'legs']] },
  { id: 'finish',    name: '끝까지 가속형',        pair: [['endurance', 'sprint']] },
  { id: 'leap',      name: '힘찬 도약형',          pair: [['sprint', 'legs']] },
];

const same = (a, b) => (a[0] === b[0] && a[1] === b[1]) || (a[0] === b[1] && a[1] === b[0]);

/**
 * runnerType(stats) → { id, name, top: [키, 키], balanced }
 *   stats: 화면 능력치 { cardio, tempo, endurance, sprint, legs } (engine.displayStats의 결과). 숫자 모음이 아니면 균형형.
 * 상위 두 개의 차이가 모든 능력치 차이에 견줘 작거나(가장 높은 값과 가장 낮은 값의 차이 < 2) 같은 값이 많아 가를 수 없으면 균형형이다.
 * 같은 값은 능력치 순서(심폐력, 지속력, 지구력, 스퍼트, 각력)로 가른다.
 */
export function runnerType(stats) {
  const s = stats || {};
  const vals = KEYS.map(k => Number(s[k]));
  if (vals.some(v => !Number.isFinite(v))) return { ...pick('balanced'), top: [], balanced: true };
  const order = KEYS.map((k, i) => ({ k, v: vals[i], i })).sort((a, b) => b.v - a.v || a.i - b.i);
  const spread = order[0].v - order[4].v;
  const top = [order[0].k, order[1].k];
  if (spread < 2) return { ...pick('balanced'), top, balanced: true };
  const t = TYPES.find(x => x.pair && x.pair.some(p => same(p, top))) || TYPES[0];
  return { id: t.id, name: t.name, top, balanced: t.id === 'balanced' };
}
const pick = id => { const t = TYPES.find(x => x.id === id); return { id: t.id, name: t.name }; };
