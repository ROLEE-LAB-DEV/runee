import { make as makeWallet, SWEAT_CAP } from '../../core/wallet.js';

export const DAILY_LIMIT = 3;
const koreaDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' });

export function dayOf(value) {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? koreaDate.format(date) : '';
}

export function courseFor(contestId) {
  if (contestId === 'hill-cup') return 'hill-5k';
  if (contestId === 'long-cup') return 'final-hill-10k';
  return 'river-5k';
}

export function officialCount(records, day, meId) {
  let officialRows = 0;
  let savedCount = 0;
  for (const record of records) {
    if (dayOf(record.at) !== day || (record.meId && record.meId !== meId)) continue;
    if (record.official !== false) officialRows++;
    savedCount = Math.max(savedCount, record.officialCountAfter ?? 0);
  }
  return Math.max(officialRows, savedCount);
}

export function seedOf(...parts) {
  // FNV-1a: the same Korean date, slot and player ID always give the same seed.
  let hash = 2166136261;
  for (const char of JSON.stringify(parts)) {
    hash = Math.imul(hash ^ char.codePointAt(0), 16777619);
  }
  return hash >>> 0;
}

export function runnerLooks(character, draft) {
  const presets = character?.options?.presets ?? [];
  const opponents = draft.entrants.filter(({ id }) => id !== draft.me.id)
    .map((entrant) => ({ ...entrant, key: seedOf(draft.seed, entrant.id) }))
    .sort((a, b) => a.key - b.key || (a.id < b.id ? -1 : 1));
  return new Map([[draft.me.id, { look: draft.look, sample: 0 }], ...opponents.map(({ id, name }, index) => {
    const preset = presets[index % presets.length];
    const look = preset ? { ...preset, name, stage: 1 + (2 + Math.floor(index / presets.length)) % 5 } : null;
    return [id, { look, sample: index + 1 }];
  })]);
}

export function playerData(ctx) {
  const { store, engine } = ctx;
  const body = store.get('body') ?? engine.newBody();
  const saved = store.get('character') ?? {};
  const actualLook = {
    ...saved,
    stage: engine.stageOf(body),
    bodyChangeVisible: store.get('settings')?.bodyChangeVisible,
  };
  const look = ctx.shownCharacter ? ctx.shownCharacter(actualLook) : actualLook;
  // 가진 아이템 목록에 빈 칸·잘못된 항목이 섞여 있어도 멈추지 않게 거른다.
  const owned = (ctx.ownedItems?.() ?? store.get('inventory') ?? []).filter((item) => item && typeof item === 'object' && item.id);
  const gear = [...new Set(Object.values(saved.equipped ?? {}))]
    .map((id) => id && owned.find((item) => item.id === id)).filter(Boolean);
  const me = {
    id: saved.id || 'me', name: saved.name || '내 러너', stats: engine.displayStats(body),
    gear, strategy: 'even', isMe: true,
  };
  const cell = body.cell ?? engine.cellOf(engine.power(me.stats));
  const peakCell = body.peakPower == null ? cell : engine.cellOf(body.peakPower);
  return { look, me, cell, peakCell, bonus: engine.gearBonus(gear) };
}

export function battleField(engine, { me, cell, course, seed, official }) {
  const opponents = official ? engine.pickLineup({ cell, seed })
    : engine.makeOpponents({ me, course, seed, count: 7 });
  const standing = engine.cellStanding(me, cell, course);
  return { entrants: [me, ...opponents], standing: {
    ...standing, rank: standing.of - standing.ahead + 1,
  } };
}

const FOUR_WEEKS = 28 * 86_400_000;

export function resultComparison(ctx, input, rank, at) {
  const { engine, store } = ctx;
  const now = new Date(Date.parse(at) - FOUR_WEEKS).toISOString();
  const cutoff = Date.parse(now);
  const runs = (store.get('runs') ?? []).filter((run) => run.applied);
  const joinedAt = Date.parse(store.get('profile')?.joinedAt);
  const hadRunner = Number.isFinite(joinedAt) ? joinedAt <= cutoff
    : runs.some((run) => Date.parse(run.startedAt) + run.durationSec * 1000 <= cutoff);
  if (hadRunner) {
    const past = engine.rebuildBody(runs, { ...ctx.engineOptions?.(now), now });
    const prior = engine.battleWhatIf(input, { stats: engine.displayStats(past) });
    if (prior.rank > rank) return '4주 전의 나였다면 ' + prior.rank + '위였어요.';
  }
  const { gear } = input.entrants.find((runner) => runner.isMe);
  const withoutShoes = gear.filter((item) => item.slot !== 'shoes');
  if (withoutShoes.length !== gear.length) {
    const prior = engine.battleWhatIf(input, { gear: withoutShoes });
    if (prior.rank !== rank) return '이 신발이 없었다면 ' + prior.rank + '위였어요.';
  }
  return null;
}

export function takePromotion(ctx) {
  const { engine, store } = ctx;
  const take = (draft) => {
    const lastRun = draft.get('app')?.lastRun;
    if (!lastRun?.runId || draft.get('battlePromotionSeen') === lastRun.runId) return null;
    let ladder = lastRun.ladder;
    if (!ladder) {
      // Store v2 keeps the last applied run ID. Ask the engine with the same records
      // and options as core/app.js, including its default clock (the run's end).
      const applied = (draft.get('runs') ?? []).filter((run) => run.applied);
      const run = applied.find(({ id }) => id === lastRun.runId);
      if (!run) return null;
      const recent = applied.filter(({ id }) => id !== lastRun.runId);
      ladder = engine.applyRun(draft.get('body'), run, recent, ctx.engineOptions?.()).ladder;
    }
    draft.set('battlePromotionSeen', lastRun.runId);
    if (!(ladder?.promoted || ladder?.leagueUp) || !Number.isInteger(ladder.cell) || ladder.cell < 0) return null;
    return { league: engine.leagueOf(ladder.cell), leagueUp: ladder.leagueUp };
  };
  return store.transaction ? store.transaction(take) : take(store);
}

export function rewardHistory(records, meId, courses) {
  return records.flatMap((record) => {
    if (record.official === false || (record.meId && record.meId !== meId)) return [];
    if (record.course?.id && Array.isArray(record.places)) return [record];
    const course = courses.find(({ id }) => id === courseFor(record.contestId));
    return course && Number.isInteger(record.place) && record.place > 0
      ? [{ course, places: [{ id: meId, rank: record.place }] }] : [];
  });
}

export function reconcileBattleRewards(store) {
  const wallet = store.get('wallet') ?? {};
  const applied = new Set(wallet.appliedRewardIds ?? []);
  const previouslyApplied = applied.size;
  let sweat = 0;
  for (const { rewardId, rewards } of store.get('battles') ?? []) {
    if (!rewardId || !rewards?.official || applied.has(rewardId)) continue;
    applied.add(rewardId);
    if (Number.isFinite(rewards.sweat)) sweat += Math.max(0, rewards.sweat);
  }
  const save = makeWallet(store);
  if (applied.size !== previouslyApplied) save.earnBattle(sweat, [...applied].slice(-300));
  else if (wallet.sweat > SWEAT_CAP) save.normalize();
}

export function recordBattle({ store, engine, draft, result, rewards, history, at, contestId, strategy, todayCount }) {
  const meId = draft.me.id;
  const { places, decisive, course, withoutGear } = result;
  const rewardId = rewards.official ? JSON.stringify([dayOf(at), todayCount + 1, meId]) : null;
  // 최근 기록을 정리한 뒤에도 이미 받은 칭호가 다시 반짝이지 않게 한다.
  const earnedTitles = new Set();
  for (const record of history) {
    if (record.meId && record.meId !== meId) continue;
    for (const title of record.earnedTitles ?? []) earnedTitles.add(title);
    if (record.official === false) continue;
    if (record.rewards?.title) earnedTitles.add(record.rewards.title);
    if (rewards.title && String(record.reward ?? '').split(' · ').includes(rewards.title)) earnedTitles.add(rewards.title);
  }
  const newTitle = !!rewards.title && !earnedTitles.has(rewards.title);
  if (rewards.title) earnedTitles.add(rewards.title);
  const record = {
    id: 'battle-' + at + '-' + draft.seed + '-' + history.length,
    at, contestId, course, seed: draft.seed, official: rewards.official, strategy, meId,
    gearSummary: Object.fromEntries(['shoes', 'top', 'accessory'].map(slot =>
      [slot, draft.me.gear.find(item => item.slot === slot)?.id ?? null])),
    // Practice records carry the quota even when old official records leave the latest 200.
    officialCountAfter: todayCount + Number(rewards.official),
    entrants: draft.entrants.map(({ id, name, stats, gear, strategy: plan }) => ({
      id, name, stats, strategy: id === meId ? strategy : plan,
      gearTotal: engine.gearBonus(gear).total,
    })),
    places, decisive, withoutGear, rewardId, rewards, earnedTitles: [...earnedTitles], engine: engine.VERSION,
    // Existing Home and Records screens still read these three fields.
    place: places.find(({ id }) => id === meId).rank,
    of: places.length,
    reward: [rewards.sweat ? '땀방울 +' + rewards.sweat : '보상 없음', rewards.title].filter(Boolean).join(' · '),
  };
  const records = [...history, record].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  store.set('battles', records.slice(-200));
  reconcileBattleRewards(store);
  return newTitle;
}
