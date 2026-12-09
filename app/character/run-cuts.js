// 달리기 컷 목록 (개발 방, 2026-11-27). 첫 컷(<id>-run) 말고 가운데 자세(<id>-run-mid)·반대 걸음(<id>-run2) 그림이 있는 id.
//   자료는 whole-runcuts.js(tools/smoke/run-cuts-import.mjs 가 만든다). 어떤 컷을 언제 보이는지는 run-motion.js cutAt.
import { IDS, DY } from './whole-runcuts.js';

// 9단계 그림(2026-12-09 본기지 결정): 사이 단계 L2~L8의 반대 걸음 컷(run2)은 계산한 그림에 팔 잔상이 있어 쓰지 않는다.
//   그 단계는 첫 컷·가운데 컷(run·run-mid)으로만 달린다. L1·L9는 원본 그림이라 그대로 쓴다. run2를 다시 그리면 이 줄을 지운다.
//   달리기 화면·인증 카드·영상·대결 화면이 모두 이 목록(hasCutId → runCutsOf·runFrames)을 거친다.
export const RUN2_OFF = /-L[2-8]-run2$/;
const ids = new Set(IDS.filter(id => !RUN2_OFF.test(id)));
export const hasCutId = id => ids.has(id);
export const cutDy = id => DY[id] || 0;   // 1080 틀 기준 세로 보정(px, +면 아래)
// 시험·개발 확인용: 목록을 바꾼다. 돌려받은 함수로 되돌린다.
export function setCutIds(list) {
  const before = [...ids];
  ids.clear(); for (const id of list || []) ids.add(id);
  return () => setCutIds(before);
}
