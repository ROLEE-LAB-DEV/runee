// 내 가방에서 같은 장비 묶기와 NEW 판단 (2026-12-12 2달째 화면 정리). 화면 없이 시험할 수 있게 따로 둔다.
// 같은 칸·같은 이름·같은 등급이면 한 묶음. 묶음 안은 작은 수치가 큰 것 → 품질 → 최근에 받은 것 순이고, 맨 앞이 대표다.
const QUALITY_RANK = { select: 2, fine: 1 };
export const powerOf = item => Object.values(item?.bonus ?? {}).reduce((sum, value) => sum + (Number(value) || 0), 0);
const betterFirst = (a, b) => powerOf(b) - powerOf(a) || (QUALITY_RANK[b.quality] ?? 0) - (QUALITY_RANK[a.quality] ?? 0) || Date.parse(b.got) - Date.parse(a.got);

/** @returns {{ key: string, members: object[] }[]} 입력 순서(최근 받은 순)에서 처음 나온 자리를 지킨다 */
export function bagGroups(list) {
  const map = new Map();
  for (const item of list) {
    const key = [item.slot, item.name, item.grade ?? 0].join('|');
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(item);
  }
  return [...map].map(([key, members]) => ({ key, members: members.sort(betterFirst) }));
}

/** 꾸미기(가방)를 마지막으로 본 때(since, 밀리초) 뒤에 받았고 처음 선물이 아니면 NEW */
export const isFresh = (item, since) => Date.parse(item.got) > (since ?? 0) && item.source !== 'start';
