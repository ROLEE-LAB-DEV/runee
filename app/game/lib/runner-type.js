// 러너 유형 이름은 core/runner-type.js 한 벌만 쓴다(D1 문구조사표 5-4). 이 파일은 ctx가 없을 때의 대체만 맡는다.
import { runnerType } from '../../core/runner-type.js';

export function fallbackRunnerType(stats) {
  return runnerType(stats).name;
}

export function runnerTypeName(ctx, stats) {
  const type = ctx.runnerType;
  const shared = typeof type === 'function' ? ctx.runnerType(stats)
    : typeof type?.of === 'function' ? type.of(stats) : type?.nameOf?.(stats);
  const name = typeof shared === 'string' ? shared : shared?.name;
  return name || fallbackRunnerType(stats);
}
