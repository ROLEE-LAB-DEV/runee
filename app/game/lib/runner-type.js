import { STAT_KEYS } from '../../../engine/index.js';

const balanced = '고른 균형형';
const names = {
  'cardio:tempo': '앞장서는 페이스형',
  'cardio:endurance': '지치지 않는 엔진형',
  'cardio:sprint': '막판 질주형',
  'cardio:legs': '언덕 돌파형',
  'tempo:endurance': '한결같은 장거리형',
  'tempo:sprint': '버티다 치고 나가는형',
  'tempo:legs': '단단한 리듬형',
  'endurance:sprint': '끝까지 남는 역전형',
  'endurance:legs': '오르막 장거리형',
  'sprint:legs': '힘찬 스퍼트형',
};

export function fallbackRunnerType(stats) {
  const ranked = STAT_KEYS.toSorted((a, b) => stats[b] - stats[a]);
  if (stats[ranked[0]] - stats[ranked.at(-1)] < 2) return balanced;
  const pair = STAT_KEYS.filter((key) => key === ranked[0] || key === ranked[1]);
  return names[pair.join(':')];
}

export function runnerTypeName(ctx, stats) {
  const type = ctx.runnerType;
  const shared = typeof type === 'function' ? ctx.runnerType(stats)
    : typeof type?.of === 'function' ? type.of(stats) : type?.nameOf?.(stats);
  const name = typeof shared === 'string' ? shared : shared?.name;
  return name || fallbackRunnerType(stats);
}
