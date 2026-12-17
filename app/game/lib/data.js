import * as ladderSeen from '../../core/ladder-seen.js';
import { growthInputs, runHistoryForGrowth } from '../../core/growth-profile.js';
import { joinDayStart } from '../../core/past-runs.js';
import { make as makeWallet } from '../../core/wallet.js';
import { competition as copy } from '../../copy/competition.js';
import { noteOfficialBattle } from '../../core/trial-stats.js';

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

const DAY_MS = 86_400_000;
/** 한국 날짜('YYYY-MM-DD')가 든 주의 월요일. 대결 땀방울은 한국 시간 월~일로 센다 */
export function weekOf(day) {
  const time = Date.parse(day + 'T00:00:00Z');
  if (!Number.isFinite(time)) return '';
  return new Date(time - ((new Date(time).getUTCDay() + 6) % 7) * DAY_MS).toISOString().slice(0, 10);
}

/** 오늘을 넣어 최근 7일 안에 도장 날(하루 10분 이상 달린 날)이 있는가. 엔진의 officialEntry를 그대로 쓴다 */
export function ranRecently(ctx, at) {
  const { engine, store } = ctx;
  if (!engine?.officialEntry) return true;
  const runs = (store.get('runs') ?? []).filter(run => run && run.applied);
  try {
    const input = growthInputs(runs, { ...(ctx.engineOptions?.(at) ?? {}), now: at });
    return engine.officialEntry(input.runs, input.options).open;
  } catch (error) {
    console.warn('[runee] 최근 달린 날 확인 오류', error);
    return true;
  }
}

/**
 * 대결 땀방울(2026-12-12 사용자 결정): 이번 주에 치른 공식 판 수와 최근 7일 달린 날.
 * 땀방울은 그 주 첫 공식 세 판에만 붙는다. 안 달린 채 치른 판도 세 판에 든다(2026-12-17 대표 결정 ㉯).
 * 출전 화면, 출발할 때의 보상 계산, 결과 저장이 모두 이 값 하나를 쓴다. 주간 횟수는 경기 목록(최근 200개)과 따로
 * store 'battleWeek' = { week, paid, played }에도 남겨, 연습 판이 많아 옛 공식 판이 목록에서 밀려나도 줄지 않게 한다.
 * paid = 땀방울을 받은 판, played = 치른 공식 판. played가 없는 옛 저장은 paid를 아랫값으로 쓴다.
 */
export function battleSweatState(ctx, at, meId) {
  const { store, engine } = ctx;
  const week = weekOf(dayOf(at));
  const saved = store.get('battleWeek');
  const thisWeek = saved?.week === week;
  const savedPaid = thisWeek && Number.isSafeInteger(saved.paid) && saved.paid >= 0 ? saved.paid : 0;
  const savedPlayed = thisWeek && Number.isSafeInteger(saved.played) && saved.played >= 0 ? saved.played : 0;
  const mine = (store.get('battles') ?? []).filter(record => record?.rewards?.official
    && (!record.meId || record.meId === meId) && weekOf(dayOf(record.at)) === week);
  const weekPaid = Math.max(savedPaid, mine.filter(record => record.rewards.sweat > 0).length);
  // 옛 저장(played 없음)에서 공식 판이 목록(최근 200개)에서 밀려났을 수 있어, 1월 시험 숫자(주당 공식 판 수)도 아랫값으로 쓴다(반박 검사 ④)
  const noted = store.get('trialStats')?.officialWeeks?.[week];
  const weekOfficial = Math.max(savedPlayed, weekPaid, mine.length, Number.isSafeInteger(noted) && noted > 0 ? noted : 0);
  const recent = ranRecently(ctx, at);
  const perWeek = engine.BATTLE_SWEAT?.perWeek ?? 3;
  return { week, weekPaid, weekOfficial, ranRecently: recent, perWeek, perBattle: engine.BATTLE_SWEAT?.perBattle ?? 5,
    left: recent ? Math.max(0, perWeek - weekOfficial) : 0 };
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

/** 홈·출전·출발에서 같은 한국 날짜와 공식 판 수를 쓴다. */
export function currentSlot(at, meId, history) {
  const day = dayOf(at);
  const count = officialCount(history, day, meId);
  const remaining = Math.max(0, DAILY_LIMIT - count);
  return { day, count, remaining, official: remaining > 0 };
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
  // 승급 직후 첫 몇 경기는 새 칸 아래쪽 + 바로 아래 칸 위쪽 러너와 달린다(2026-12-12, engine SETTLING)
  // 칸의 아래쪽 절반에 서 있을 때만(오래 대결을 쉬다 칸 가운데 위로 올라온 사람은 보통 상대와 달린다)
  const settling = official && lowerHalf(engine, me, cell) && settlingFor(store?.get('battles') ?? [], me.id, cell, engine.SETTLING?.battles);
  const opponents = official ? engine.pickLineup({ cell, seed, rivalId: rival?.id, ...(settling ? { settling: true } : {}) })
    : engine.makeOpponents({ me, course, seed, count: 7 });
  return { entrants: [me, ...opponents], rival, settling, luck: engine.LUCK?.league, standing: {
    ...standing, rank: standing.of - standing.ahead + 1,
  } };
}

function lowerHalf(engine, me, cell) {
  if (!engine.SETTLING || !engine.power || !engine.leagueOf) return false;
  const { low, high } = engine.leagueOf(cell);
  return engine.power(me.stats) < (low + high) / 2;
}

/**
 * 지금 칸으로 막 올라왔는지: 공식 경기 기록에 지금보다 낮은 칸이 있고, 그 마지막 경기 뒤로 지금 칸에서 치른 공식 경기가 limit보다 적다.
 * 처음 대결하는 사람(아래 칸 기록 없음)과 칸 0은 아니다.
 */
export function settlingFor(records, meId, cell, limit = 3) {
  if (!Number.isInteger(cell) || cell <= 0 || !Number.isInteger(limit) || limit <= 0) return false;
  const official = (Array.isArray(records) ? records : []).filter(record => record && record.official !== false
    && (!record.meId || record.meId === meId) && Number.isInteger(record.standing?.cell))
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  let lastLower = -1;
  official.forEach((record, index) => { if (record.standing.cell < cell) lastLower = index; });
  if (lastLower < 0) return false;
  return official.slice(lastLower + 1).filter(record => record.standing.cell === cell).length < limit;
}

/** 지난 결과들의 "다음 작전" 종류(오래된 것부터). 같은 말이 세 번 이어지지 않게 nextTip에 넘긴다 */
export function recentTips(records, meId, limit = 2) {
  return (Array.isArray(records) ? records : []).filter(record => record && (!record.meId || record.meId === meId) && 'tipKey' in record)
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).slice(-limit).map(record => record.tipKey ?? null);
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

// 장비 한 칸이 없었다면: 빼면 순위가 실제로 나빠지는 날에만 보인다(빼는 쪽이 더 좋거나 같으면 말하지 않는다. 장비 때문에 졌다고 느끼지 않게)
// 2026-12-12 경제 정리 1차: 메달·신발 두 칸만 보던 것을 모든 칸(신발·의류·액세서리·배지 둘·메달·펫)으로. 순위 차이가 가장 큰 칸 하나를 말한다.
export const GEAR_COMPARE_SLOTS = [['shoes', '이 신발'], ['top', '이 옷'], ['accessory', '이 소품'], ['charm', '이 메달'],
  ['medal', '이 배지'], ['tattoo', '이 배지'], ['pet', '함께 달린 친구']];
export function gearComparison(engine, input, rank) {
  const gear = input.entrants.find((runner) => runner.isMe)?.gear ?? [];
  let best = null;
  for (const [slot, label] of GEAR_COMPARE_SLOTS) {
    const key = slot === 'charm' ? (engine.MEDAL_SLOT ?? 'charm') : slot;
    const without = gear.filter((item) => item.slot !== key);
    if (without.length === gear.length) continue;
    const prior = engine.battleWhatIf(input, { gear: without });
    if (prior.rank > rank && (!best || prior.rank > best.rank)) best = { rank: prior.rank, label };
  }
  if (!best) return null;
  return best.label + josaI(best.label) + ' 없었다면 ' + best.rank + '위였을 거예요.';
}
const josaI = (word) => { const code = word.charCodeAt(word.length - 1) - 0xac00; return code >= 0 && code % 28 ? '이' : '가'; };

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
}

/**
 * 대결 기록 줄여 적기(2026-12-13 경제 정리 2차). 한 판 약 3.6K자 → 약 0.8K자.
 * 남기는 것: 화면(지난 대결·홈)·기록장(contest-log)·보상 계산(엔진 battleReward의 history)·승급 직후 판정·다음 작전이 읽는 값.
 * 빼는 것: 다른 일곱 러너의 능력치·장비 합(entrants, 판 번호(seed)와 칸으로 다시 만들 수 있다), 다른 러너들의 순위 줄(places는 내 줄만),
 * 승부처 설명 글(decisive, 결과 화면에서만 씀), 코스의 거리·종류(이름과 id만). 보상 칸(rewards)은 지갑 다시 정산이 읽어 그대로 둔다.
 * 내 능력치(myStats)는 나중에 다시 달려 보기를 위해 남긴다. 옛 기록(줄이기 전)도 그대로 읽히고, 다음 저장 때 같은 방식으로 줄어든다.
 */
export function compactBattle(record) {
  if (!record || typeof record !== 'object' || record.compact === 1) return record;
  const meId = record.meId || 'me';
  const { entrants, decisive, places, course, ...rest } = record;
  const mine = Array.isArray(places) ? places.find(place => place?.id === meId) : null;
  const myEntrant = Array.isArray(entrants) ? entrants.find(entrant => entrant?.id === meId) : null;
  const out = { ...rest, compact: 1 };
  if (course && typeof course === 'object') out.course = { id: course.id, name: course.name };
  else if (course !== undefined) out.course = course;
  if (Array.isArray(places)) {
    out.places = mine ? [{ id: mine.id, rank: mine.rank, timeSec: mine.timeSec, ...(mine.gapSec !== undefined ? { gapSec: mine.gapSec } : {}) }] : [];
    if (!Number.isInteger(out.of)) out.of = places.length;
  }
  if (myEntrant?.stats && !out.myStats) out.myStats = myEntrant.stats;
  return out;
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
    // 경기 전 예상 순위(forecast)는 2026-12-16부터 적지 않는다. 옛 기록에 남은 값은 화면이 읽지 않는다
    standing: draft.standing ? { cell: draft.cell, ahead: draft.standing.ahead, of: draft.standing.of } : null,
    ...(draft.settling ? { settling: true } : {}),
    ...(draft.luck !== undefined ? { luck: draft.luck } : {}),
    ...(draft.tip !== undefined ? { tipKey: draft.tip?.key ?? null } : {}),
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
    reward: [rewards.sweat ? '땀방울 +' + rewards.sweat : rewards.official ? null : '보상 없음', rewards.title].filter(Boolean).join(' · ')
      || copy.officialRecord,
  };
  const records = [...history, record].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  store.set('battles', records.slice(-200).map(compactBattle));   // 옛 기록도 이때 함께 줄여 적는다(2026-12-13)
  reconcileBattleRewards(store);
  // 주간 대결 땀방울 횟수와 1월 시험 숫자는 지갑 입금 뒤에 남긴다(입금이 끊겨도 경기 목록으로 다시 셀 수 있다)
  if (rewards.official) {
    const week = weekOf(dayOf(at));
    const saved = store.get('battleWeek');
    const before = saved?.week === week ? saved : {};
    const paid = Math.max(Number.isSafeInteger(before.paid) ? before.paid : 0, rewards.sweat > 0 ? rewards.weekPaid ?? 1 : 0);
    const played = Math.max(Number.isSafeInteger(before.played) ? before.played : 0, rewards.weekOfficial ?? paid);
    store.set('battleWeek', { week, paid, played });
  }
  if (rewards.official) noteOfficialBattle(store, weekOf(dayOf(at)));
  return { newTitle, raceId: record.id };
}
