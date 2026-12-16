import { firstRunByPart } from '../../engine/lib/runs.js';
import { recordDay } from './kst.js';
import { engineRuns, isAppliedRun } from './run-eligibility.js';

// 소수 초를 합칠 때 생기는 오차만 허용한다.
export const isStampTime = seconds => seconds >= 600 - 1e-6;

const canGroup = run => run.id && run.source !== 'manual' && run.recordingMethod !== 'manual' &&
  Number.isFinite(run.durationSec) && Number.isFinite(run.distanceM);

// 홈과 인증의 이어 달린 주에는 반영된 달리기만 넣고, 앞서 걸었거나 지운 조각은 따로 넘긴다.
export function streakLinks(history) {
  return history.filter(r => r?.applied && !r.past && !isAppliedRun(r) && canGroup(r));
}

// 걷기는 묶음에 남기고 삭제 기록은 첫날을 잇는 데만 쓴다. 합산 대상은 각 화면에서 가린다.
// 가입 전 기록은 앱이 가입일 0시를 기준으로 past 표시를 해 두므로 따로 묶는다.
export function countedDayFor(runs, settings, baseDay = recordDay) {
  const live = [], past = [];
  for (const run of engineRuns(runs, settings)) {
    if (!canGroup(run)) continue;
    if (run.past) past.push(run);
    else live.push(run);
  }
  const firstParts = new Map();
  for (let group of [live, past]) {
    if (group.length < 2) continue;
    let counted;
    try {
      counted = firstRunByPart(group);
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      // 읽을 수 없는 옛 기록 하나가 다른 기록의 날짜까지 바꾸지 않게 한다.
      group = group.filter(run => {
        try { firstRunByPart([run]); return true; } catch { return false; }
      });
      counted = firstRunByPart(group);
    }
    for (const [run, first] of counted) if (first !== run) firstParts.set(run, first);
  }
  if (!firstParts.size) return run => baseDay(run);
  // 탈락한 원본과 사본을 구분하고, 사본일 때만 같은 기록을 찾는다.
  const originals = new Set(runs);
  return run => {
    let first = firstParts.get(run);
    if (!first && run && !originals.has(run)) {
      const original = runs.find(r => r?.id === run.id && r.startedAt === run.startedAt);
      first = firstParts.get(original);
    }
    return baseDay(first ?? run);
  };
}
