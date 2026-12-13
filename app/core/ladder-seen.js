// 아직 보여 주지 않은 승급(본기지 결정 2026-11-20): 달리기를 여러 건 반영해도 승급을 놓치지 않고 한 번에 모아 보여 준다.
// store 'ladder' = { seen: { cell, league } } — 마지막으로 축하를 보여 준 "내 리그" 칸(engine.cellOf(body.peakPower), 내려가지 않음).
//   - 기록을 반영할 때는 seen을 덮어쓰지 않는다. 처음 한 번(seen이 없을 때)만 반영 전 칸으로 적어 둔다.
//   - 화면이 축하를 보여 준 뒤에만 acknowledge로 seen을 지금 칸으로 올린다.
// store는 store 또는 transaction의 draft(get·set).
const cellNow = (engine, body) => (body && Number.isFinite(body.peakPower) ? engine.cellOf(body.peakPower) : null);
const mark = (engine, cell) => ({ cell, league: engine.leagueOf(cell).league });

export const readSeen = store => {
  const seen = store.get('ladder')?.seen;
  return seen && Number.isInteger(seen.cell) && seen.cell >= 0 ? seen : null;
};

/** seen이 없으면 주어진 몸(없으면 지금 몸)의 칸으로 적어 둔다. 이미 있으면 그대로. */
export function ensureSeen(store, engine, body = store.get('body')) {
  if (readSeen(store) || !engine?.cellOf || !engine.leagueOf) return readSeen(store);
  const cell = cellNow(engine, body);
  if (cell === null) return null;
  const seen = mark(engine, cell);
  store.set('ladder', { ...(store.get('ladder') || {}), seen });
  return seen;
}

/**
 * 아직 보여 주지 않은 승급. 없으면 null.
 * → { from: leagueOf(seen.cell), to: leagueOf(지금 칸), league: to, leagueUp, steps }
 */
export function pending(store, engine) {
  if (!engine?.cellOf || !engine.leagueOf) return null;
  const seen = readSeen(store);
  const cell = cellNow(engine, store.get('body'));
  if (!seen || cell === null || cell <= seen.cell) return null;
  const from = engine.leagueOf(seen.cell), to = engine.leagueOf(cell);
  return { from, to, league: to, leagueUp: to.league !== from.league || !!to.summit !== !!from.summit, steps: cell - seen.cell };
}

/** 축하를 보여 준 뒤 부른다: seen을 지금 칸으로 올린다(내려가지는 않는다). */
export function acknowledge(store, engine) {
  const cell = cellNow(engine, store.get('body'));
  const seen = readSeen(store);
  if (cell === null || (seen && seen.cell >= cell)) return seen;
  const next = mark(engine, cell);
  store.set('ladder', { ...(store.get('ladder') || {}), seen: next });
  return next;
}

/**
 * 계산 규칙이 바뀐 날(엔진 판이 달라짐) 같은 기록으로 다시 센 힘이 조금 달라져 "내 리그" 칸이 움직이지 않게 한다(2026-12-13 상성 다시 맞추기).
 * 무작위 몸 3,000명으로 재 보니 힘은 평균 0.05점, 많아야 0.3점 움직였고 0.8%가 한 칸 내려가고 1.7%가 한 칸 올라갔다.
 *   - 내려간 사람: 판이 바뀌기 전 칸의 아래 경계를 바닥(ladder.floor)으로 지킨다. 그 뒤로도 그 칸 밑으로 내려가 보이지 않는다.
 *   - 올라간 사람: 아직 보여 주지 않은 승급이 없었다면(seen이 그 전 칸) 축하 없이 seen을 새 칸으로 옮긴다(달리지 않았는데 "올라갔어요"가 뜨지 않게).
 * 처음 부를 때(ladder.engine이 없을 때)도 판이 바뀐 것으로 본다. 몸을 저장하기 직전에 부르고, 돌려준 몸을 저장한다.
 * 기록 반영 중에는 moveSeen: false로 부른다(그 기록으로 진짜 오른 칸의 축하를 삼키지 않게. 보통은 앱을 열 때 이미 처리됨).
 */
export function keepAcrossRules(store, engine, body, { moveSeen = true } = {}) {
  if (!body || !Number.isFinite(body.peakPower) || !engine?.cellOf || !engine.cellLow || !engine.VERSION) return body;
  const ladder = store.get('ladder') || {};
  let floor = Number.isFinite(ladder.floor) ? ladder.floor : null;
  if (ladder.engine !== engine.VERSION) {
    const before = store.get('body');
    const prevCell = before && Number.isFinite(before.peakPower) ? engine.cellOf(before.peakPower) : null;
    const nextCell = engine.cellOf(body.peakPower);
    let seen = readSeen(store);
    if (prevCell !== null && nextCell < prevCell) floor = Math.max(floor ?? 0, engine.cellLow(prevCell));
    if (moveSeen && prevCell !== null && nextCell > prevCell && seen && seen.cell >= prevCell) seen = mark(engine, nextCell);
    store.set('ladder', { ...ladder, engine: engine.VERSION, ...(floor !== null ? { floor } : {}), ...(seen ? { seen } : {}) });
  }
  return floor !== null && body.peakPower < floor ? { ...body, peakPower: floor } : body;
}
