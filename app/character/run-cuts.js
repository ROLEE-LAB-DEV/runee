// 달리기 컷 목록 (개발 방, 2026-11-27). 첫 컷(<id>-run) 말고 가운데 자세(<id>-run-mid)·반대 걸음(<id>-run2) 그림이 있는 id.
//   자료는 whole-runcuts.js(tools/smoke/run-cuts-import.mjs 가 만든다). 어떤 컷을 언제 보이는지는 run-motion.js cutAt.
import { IDS, DY } from './whole-runcuts.js';

// 9단계 그림: 사이 단계 L2~L8의 반대 걸음 컷(run2)은 2026-12-10 그림 방이 팔 자세 묶음 안에서 다시 계산해(briefs/그림-run2-다시-결과.md) 앱에 넣었다.
//   그래서 모든 단계(L1~L9)가 세 컷(첫 → 가운데 → 둘째 → 가운데)으로 달린다. (12-09에는 팔 잔상 때문에 L2~L8의 run2를 이 목록에서 뺐다.)
//   달리기 화면·인증 카드·영상·대결 화면이 모두 이 목록(hasCutId → runCutsOf·runFrames)을 거친다.
const ids = new Set(IDS);
export const hasCutId = id => ids.has(id);
export const cutDy = id => DY[id] || 0;   // 1080 틀 기준 세로 보정(px, +면 아래)
// 시험·개발 확인용: 목록을 바꾼다. 돌려받은 함수로 되돌린다.
export function setCutIds(list) {
  const before = [...ids];
  ids.clear(); for (const id of list || []) ids.add(id);
  return () => setCutIds(before);
}
