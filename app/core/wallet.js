// 땀방울 지갑. 두 칸으로 저장한다(B2 11-2):
//   sweatRun    달리기에서 번 땀방울(쓸 수 있는 몫)   runSweatEarned  달리기 땀방울 누적(문신 조건용, 줄지 않음)
//   sweatBattle 대결·주간 목표·완주 선물에서 번 땀방울(쓸 수 있는 몫. 달리기 땀방울 누적에는 넣지 않는다)
//   sweat       위 둘의 합(다른 화면과 다른 방이 읽는 값. 이 파일의 함수로만 고친다)
// 쓸 때는 합쳐서 쓴다(외형 전용). 보유 상한은 없다(2026-12-12 밤 사용자 결정, 옛 1,500·800). 소멸도 없다.
// SWEAT_SAFETY는 기기 조작이나 깨진 저장처럼 터무니없는 값만 막는 안전선이다(보통 이용자는 닿지 않는다).
export const SWEAT_SAFETY = 99_999;
const room = w => Math.max(0, SWEAT_SAFETY - (w.sweatRun + w.sweatBattle));
const credit = (w, n) => Math.min(Math.max(0, n), room(w));

export function normalize(w) {
  const x = { materials: {}, ...(w || {}) };
  if (x.sweatRun === undefined && x.sweatBattle === undefined) { x.sweatRun = Math.max(0, x.sweat || 0); x.sweatBattle = 0; }
  x.sweatRun = Math.max(0, x.sweatRun || 0);
  x.sweatBattle = Math.max(0, x.sweatBattle || 0);
  x.runSweatEarned = Math.max(x.runSweatEarned || 0, x.sweatRun);
  // 다른 방이 sweat만 직접 올렸다면 그 차이는 대결 몫으로 본다
  const total = x.sweatRun + x.sweatBattle;
  if ((x.sweat || 0) > total) x.sweatBattle += x.sweat - total;
  x.sweatRun = Math.min(SWEAT_SAFETY, x.sweatRun);
  x.sweatBattle = Math.min(SWEAT_SAFETY - x.sweatRun, x.sweatBattle);
  x.sweat = x.sweatRun + x.sweatBattle;
  return x;
}

export function make(store) {
  const read = () => normalize(store.get('wallet'));
  const write = w => { w.sweat = w.sweatRun + w.sweatBattle; store.set('wallet', w); return w; };
  const runRewards = w => Array.isArray(w.runRewardIds) ? w.runRewardIds : [];
  return {
    total: () => read().sweat,
    /** 달리기 땀방울을 더한다. 돌려주는 값: 실제로 쌓인 양(안전선에 닿을 때만 줄어든다) */
    earnRun(n, runId) {
      const w = read();
      if (runId && runRewards(w).includes(runId)) return 0;
      const add = credit(w, n);
      w.sweatRun += add;
      w.runSweatEarned += Math.max(0, n);
      if (runId) w.runRewardIds = [...runRewards(w), runId];
      write(w);
      return add;
    },
    hasRunReward(ids) { return runRewards(read()).some(id => ids.includes(id)); },
    rememberRunRewards(ids) {
      const w = store.get('wallet') ?? {};
      store.set('wallet', { ...w, runRewardIds: [...new Set([...runRewards(w), ...ids.filter(Boolean)])] });
    },
    earnBattle(n, rewardIds = []) {
      const w = read();
      const add = credit(w, n);
      w.sweatBattle += add;
      if (rewardIds.length) {
        w.battleSweat = (w.battleSweat ?? 0) + n;
        w.appliedRewardIds = rewardIds;
      }
      write(w);
      return add;
    },
    /** 완주 선물의 땀방울(대결 몫 칸에 더한다). 돌려주는 값: 실제로 쌓인 양(안전선 SWEAT_SAFETY) */
    earnGift(n) { const w = read(); const add = credit(w, n); w.sweatBattle += add; write(w); return add; },
    /** 합쳐서 쓴다(대결 몫부터). 모자라면 false */
    spend(n) {
      const w = read(); if (w.sweatRun + w.sweatBattle < n) return false;
      let left = n; const fromBattle = Math.min(w.sweatBattle, left); w.sweatBattle -= fromBattle; left -= fromBattle; w.sweatRun -= left;
      write(w); return true;
    },
    safety: SWEAT_SAFETY, isFull: () => room(read()) === 0,
    normalize: () => write(read()),
  };
}
