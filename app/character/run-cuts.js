// 달리기 컷 목록 (개발 방, 2026-11-27). 첫 컷(<id>-run) 말고 가운데 자세(<id>-run-mid)·반대 걸음(<id>-run2) 그림이 있는 id.
//   자료는 whole-runcuts.js(tools/smoke/run-cuts-import.mjs 가 만든다). 어떤 컷을 언제 보이는지는 run-motion.js cutAt.
import { IDS, DY } from './whole-runcuts.js';

const ids = new Set(IDS);
export const hasCutId = id => ids.has(id);
export const cutDy = id => DY[id] || 0;   // 1080 틀 기준 세로 보정(px, +면 아래)
// 시험·개발 확인용: 목록을 바꾼다. 돌려받은 함수로 되돌린다.
export function setCutIds(list) {
  const before = [...ids];
  ids.clear(); for (const id of list || []) ids.add(id);
  return () => setCutIds(before);
}
