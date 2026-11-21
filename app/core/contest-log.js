// 내 대회 기록장 (B3 4-6). 캐릭터 대결 판마다 한 줄을 store 'contestLog'에 남긴다. 지우지 않는다(이용자가 자료 지우기를 할 때만).
// 게임 방의 store 'battles'는 최근 200판만 남으므로, 여기서 따로 오래 보관한다. 판 번호(raceId)가 같으면 다시 넣지 않는다.
// 메달·요약은 저장하지 않고 늘 기록장에서 다시 센다(하루 공식 3판 안의 판 = rewardEligible만).
// 화면에는 전체 순위를 두지 않는다: 순위 옆에는 늘 "8명 중"처럼 판의 크기를 함께 적는다(B3 7장, 새 순위 화면은 만들지 않는다).

const dayKeyOf = iso => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** battles 기록 하나 → 기록장 한 줄 */
export function toLogEntry(b) {
  const noGear = Array.isArray(b.withoutGear?.places) ? b.withoutGear.places.find(p => p.id === (b.meId || 'me'))?.rank : null;
  const timeSec = Array.isArray(b.places) ? b.places.find(p => p.id === (b.meId || 'me'))?.timeSec : null;
  return {
    raceId: b.id, rewardIds: b.rewardId ? [b.rewardId] : [], kind: 'battle', contestId: b.contestId, seasonId: null,
    courseId: b.course?.id ?? null, endedAt: b.at, dayKey: dayKeyOf(b.at), daySeq: b.officialCountAfter ?? null,
    rewardEligible: b.official !== false, status: 'device', opponents: 'practice', division: null,
    rank: b.place, field: b.of, medals: [], titles: b.rewards?.title ? [b.rewards.title] : [],
    result: { noGearRank: noGear ?? null,
      timeSec: b.official !== false && Number.isFinite(timeSec) && timeSec > 0 ? timeSec : null,
      standing: b.standing ?? null, rival: b.official !== false ? b.rival ?? null : null }, strategy: b.strategy ?? null,
    gearSummary: b.gearSummary ?? null, gearCapturedAtEntry: b.gearSummary != null,
    replay: b.seed != null ? { seed: b.seed, engineVersion: b.engine ?? null } : null, recordRef: null, verify: null,
  };
}

/** 새 판을 기록장에 더한다(이미 있는 raceId는 건너뜀). 더한 개수를 돌려준다. */
export function sync(store) {
  const battles = store.get('battles', []) || [];
  const saved = store.get('contestLog', []) || [];
  const byId = new Map();
  let changed = false;
  for (const entry of saved) {
    if (byId.has(entry.raceId)) { changed = true; continue; }
    // 옛 구현은 동기화 시점의 장비를 붙였다. 그 값은 출전 장비로 쓸 수 없다.
    if (entry.kind === 'battle' && entry.gearSummary != null && !entry.gearCapturedAtEntry) {
      byId.set(entry.raceId, { ...entry, gearSummary: null });
      changed = true;
    } else byId.set(entry.raceId, entry);
  }
  let added = 0;
  for (const battle of battles) {
    if (!battle.id || !battle.place) continue;
    const entry = byId.get(battle.id);
    if (!entry) {
      byId.set(battle.id, toLogEntry(battle));
      added++;
    } else if (entry.kind === 'battle') {
      let next = entry;
      if (!entry.gearCapturedAtEntry && battle.gearSummary != null) {
        next = { ...entry, gearSummary: battle.gearSummary, gearCapturedAtEntry: true };
      }
      const { result } = toLogEntry(battle);
      for (const key of ['timeSec', 'standing', 'rival']) {
        if (entry.result?.[key] == null && result[key] != null) {
          next = { ...next, result: { ...next.result, [key]: result[key] } };
        }
      }
      if (next !== entry) { byId.set(battle.id, next); changed = true; }
    }
  }
  if (added || changed) store.set('contestLog', [...byId.values()].sort((a, b) => Date.parse(a.endedAt) - Date.parse(b.endedAt)));
  return added;
}

export const MEDALS = {
  'first-podium': { name: '첫 시상대 메달', how: '공식 경기에서 처음 1~3위' },
  'first-win': { name: '첫 우승 메달', how: '공식 경기에서 처음 1위' },
  'course-master': { name: '코스의 주인 메달', how: '같은 코스 공식 경기 1위 5번' },
};

/** 기록장에서 다시 센 요약(저장하지 않음). rewardEligible 판만 센다. */
export function summarize(log, courseName = id => id) {
  const eligible = (log || []).filter(e => e.rewardEligible).sort((a, b) => Date.parse(a.endedAt) - Date.parse(b.endedAt));
  const byCourse = {};
  const medals = [];
  let firstPodium = null, firstWin = null;
  let podiums = 0, wins = 0;
  for (const e of eligible) {
    const key = e.courseId || e.contestId;
    const c = (byCourse[key] ??= { races: 0, best: Infinity, bestTimeSec: null, wins: 0, podiums: 0 });
    c.races++; c.best = Math.min(c.best, e.rank);
    const time = e.result?.timeSec;
    if (Number.isFinite(time) && time > 0) c.bestTimeSec = Math.min(c.bestTimeSec ?? Infinity, time);
    if (e.rank <= 3) { podiums++; c.podiums++; if (!firstPodium) firstPodium = e; }
    if (e.rank === 1) { wins++; c.wins++; if (!firstWin) firstWin = e; if (c.wins === 5) medals.push({ id: 'course-master', courseId: key, at: e.endedAt, raceId: e.raceId }); }
  }
  if (firstPodium) medals.unshift({ id: 'first-podium', at: firstPodium.endedAt, raceId: firstPodium.raceId });
  if (firstWin) medals.splice(firstPodium ? 1 : 0, 0, { id: 'first-win', at: firstWin.endedAt, raceId: firstWin.raceId });
  return {
    races: eligible.length, wins, podiums,
    all: (log || []).length,
    byCourse: Object.fromEntries(Object.entries(byCourse).map(([k, v]) => [k, { ...v, best: v.best === Infinity ? null : v.best, name: courseName(k) }])),
    medals,
  };
}

/** "8명 중 2위" — 판의 크기를 늘 함께 적는다 */
export const rankText = e => `${e.field}명 중 ${e.rank}위`;
