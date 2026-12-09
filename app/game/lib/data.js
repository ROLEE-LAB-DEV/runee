import * as ladderSeen from '../../core/ladder-seen.js';
import { growthInputs, runHistoryForGrowth } from '../../core/growth-profile.js';
import { joinDayStart } from '../../core/past-runs.js';
import { make as makeWallet, SWEAT_CAP } from '../../core/wallet.js';
import { competition as copy } from '../../copy/competition.js';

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
    const visual = id === draft.rival?.id ? seedOf(id) % 10 : index;
    const preset = presets[visual % presets.length];
    const look = preset ? { ...preset, name, stage: [1, 2, 4, 6, 9][(2 + Math.floor(visual / presets.length)) % 5] } : null;
    return [id, { look, sample: visual + 1 }];
  })]);
}

export function playerData(ctx) {
  const { store, engine } = ctx;
  const body = store.get('body') ?? engine.newBody();
  const saved = store.get('character') ?? {};
  const actualLook = {
    ...saved,
    stage: ctx.stageNow?.() ?? engine.stageOf(body),
    bodyChangeVisible: store.get('settings')?.bodyChangeVisible,
  };
  const look = ctx.shownCharacter ? ctx.shownCharacter(actualLook) : actualLook;
  // 가진 아이템 목록에 빈 칸·잘못된 항목이 섞여 있어도 멈추지 않게 거른다.
  const owned = (ctx.ownedItems?.() ?? store.get('inventory') ?? []).filter((item) => item && typeof item === 'object' && item.id);
  const gear = [...new Set(Object.values(saved.equipped ?? {}))]
    .map((id) => id && owned.find((item) => item.id === id)).filter(Boolean);
  const me = {
    id: saved.id || 'me', name: saved.name || '내 캐릭터', stats: engine.displayStats(body),
    gear, strategy: 'even', isMe: true,
  };
  const cell = body.cell ?? engine.cellOf(engine.power(me.stats));
  const peakCell = body.peakPower == null ? cell : engine.cellOf(body.peakPower);
  // stage: 진짜 외형 단계(단계 바닥 포함). 내 모습 고정은 그림만 바꾸므로 글자는 진짜 단계를 쓴다
  return { look, me, cell, peakCell, bonus: engine.gearBonus(gear), stage: ctx.stageNow?.() ?? engine.stageOf(body) };
}

export function battleField(engine, { me, cell, course, seed, official, store }) {
  const standing = engine.cellStanding(me, cell, course);
  const rival = official ? fixedRival(store, me.id, cell, standing) : null;
  const opponents = official ? engine.pickLineup({ cell, seed, rivalId: rival?.id })
    : engine.makeOpponents({ me, course, seed, count: 7 });
  return { entrants: [me, ...opponents], rival, standing: {
    ...standing, rank: standing.of - standing.ahead + 1,
  } };
}

function fixedRival(store, meId, cell, standing) {
  const ladder = store?.get('ladder') ?? {};
  const rivals = ladder.rivals ?? {};
  const key = JSON.stringify([meId, cell]);
  const saved = standing.runners.find(runner => runner.id === rivals[key]);
  if (saved) return saved;
  // 이미 모두 앞섰다면 가장 빠른 상대를 고른다.
  const rival = standing.next ?? standing.runners[0];
  if (rival && store) store.set('ladder', { ...ladder, rivals: { ...rivals, [key]: rival.id } });
  return rival ?? null;
}

export function rivalTrend(log, rivalId, courseId, limit = 3) {
  return log.filter(entry => entry.rewardEligible && entry.courseId === courseId && entry.result?.rival?.id === rivalId
    && Number.isFinite(entry.result.rival.gapSec))
    .sort((a, b) => Date.parse(a.endedAt) - Date.parse(b.endedAt))
    .slice(-limit).map(entry => entry.result.rival.gapSec);
}

const FOUR_WEEKS = 28 * 86_400_000;

export function comparisonRuns(store, at) {
  // 가입 전 기록(past)도 함께 넘긴다: 계산 모듈이 성장에서는 빼고 내 기준으로만 쓴다
  const runs = runHistoryForGrowth(store).filter(run => run?.applied || run?.past === true);
  const now = new Date(Date.parse(at) - FOUR_WEEKS).toISOString();
  const cutoff = Date.parse(now);
  const pastRuns = runs.filter(run => Date.parse(run.startedAt) + run.durationSec * 1000 <= cutoff);
  const joinStart = Date.parse(joinDayStart(store.get('profile')?.joinedAt));
  const hadRunner = Number.isFinite(joinStart) ? joinStart <= cutoff : pastRuns.length > 0;
  return { runs, pastRuns, now, hadRunner };
}

export function resultComparison(ctx, input, me, at) {
  const { engine } = ctx;
  const { rank, timeSec } = me;
  // 2026-12-07(A15 2장): 장비가 순위를 지켜 준 날에는 그 사실을 앞에 두고, "4주 전의 나" 비교는 그 뒤에 이어 붙인다.
  // 예전에는 4주 전 비교가 먼저 끝나서 장비 문구가 거의 나오지 않았다.
  const gearLine = gearComparison(engine, input, rank);
  const pastLine = pastComparison(ctx, input, rank, timeSec, at);
  return [gearLine, pastLine].filter(Boolean).join(' ') || null;
}

function pastComparison(ctx, input, rank, timeSec, at) {
  const { engine, store } = ctx;
  const { pastRuns, now, hadRunner } = comparisonRuns(store, at);
  if (!hadRunner) return null;
  const inputAtPast = growthInputs(pastRuns, { ...ctx.engineOptions?.(now), now });
  const past = engine.rebuildBody(inputAtPast.runs, inputAtPast.options);
  const prior = engine.battleWhatIf(input, { stats: engine.displayStats(past) });
  if (prior.rank > rank) return copy.pastRank(prior.rank);
  const seconds = Math.round((prior.timeSec - timeSec) * 10) / 10;
  if (prior.rank === rank && seconds > 0) return copy.pastTime(seconds);
  return null;
}

// 메달 칸의 메달·신발이 없었다면: 빼면 순위가 실제로 나빠지는 날에만 보인다(빼는 쪽이 더 좋거나 같으면 말하지 않는다. 메달 능력치 때문에 졌다고 느끼지 않게)
function gearComparison(engine, input, rank) {
  const gear = input.entrants.find((runner) => runner.isMe)?.gear ?? [];
  const slots = [[engine.MEDAL_SLOT ?? 'charm', '이 메달'], ['shoes', '이 신발']];
  for (const [slot, label] of slots) {
    const without = gear.filter((item) => item.slot !== slot);
    if (without.length === gear.length) continue;
    const prior = engine.battleWhatIf(input, { gear: without });
    if (prior.rank > rank) return label + '이 없었다면 ' + prior.rank + '위였을 거예요.';
  }
  return null;
}

/**
 * 아직 보여 주지 않은 승급을 한 번 꺼낸다(core/ladder-seen.js, 본기지 결정 11-20).
 * 달리기를 여러 건 반영한 뒤 열어도 마지막으로 축하한 칸부터 지금 칸까지를 한 번에 돌려주고, 꺼내면 확인 처리한다.
 * → { from, to, league: to, leagueUp, steps } | null
 */
export function takePromotion(ctx) {
  const { engine, store } = ctx;
  const take = (draft) => {
    const promotion = ladderSeen.pending(draft, engine);
    if (promotion) ladderSeen.acknowledge(draft, engine);
    return promotion;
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
  const rivalPlace = draft.rival && places.find(({ id }) => id === draft.rival.id);
  const myPlace = places.find(({ id }) => id === meId);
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
    standing: draft.standing ? { cell: draft.cell, ahead: draft.standing.ahead, of: draft.standing.of } : null,
    rival: rewards.official && rivalPlace
      ? { id: rivalPlace.id, name: rivalPlace.name, gapSec: myPlace.timeSec - rivalPlace.timeSec }
      : null,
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
    place: myPlace.rank,
    of: places.length,
    reward: [rewards.sweat ? '땀방울 +' + rewards.sweat : '보상 없음', rewards.title].filter(Boolean).join(' · '),
  };
  const records = [...history, record].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  store.set('battles', records.slice(-200));
  reconcileBattleRewards(store);
  return newTitle;
}
