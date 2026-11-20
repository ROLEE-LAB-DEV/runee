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
