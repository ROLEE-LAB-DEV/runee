/** @typedef {import('./race.js').Entrant} Entrant */
/** @typedef {import('./race.js').Checkpoint} Checkpoint */
/** @typedef {import('./race.js').RaceEvent} RaceEvent */
/** @typedef {import('./race.js').StepDetail} StepDetail */
/** @typedef {import('./constants.js').Course} Course */

import { commentaryFor } from './commentary.js';

const SEGMENTS = ['start', 'early', 'middle', 'late', 'final'];
const SEGMENT_LABELS = ['첫 구간', '두 번째 구간', '가운데 구간', '네 번째 구간', '마지막 구간'];

/** @param {Entrant[]} entrants @param {Course} course @param {Checkpoint[]} checkpoints @param {RaceEvent[]} events @param {number} seed */
export function makeReplay(entrants, course, checkpoints, events, seed) {
  const distance = course.distanceM;
  const last = checkpoints.at(-1);
  const elapsed = Math.max(...last.times);
  const current = entrants.map(() => 0);
  const frames = Array.from({ length: 121 }, (_, frame) => {
    const t = frame / 120;
    const time = t * elapsed;
    const tank = [];
    const distM = entrants.map((_, index) => {
      let step = current[index];
      while (step + 1 < checkpoints.length && checkpoints[step + 1].times[index] <= time) step++;
      current[index] = step;
      const left = checkpoints[step];
      const right = checkpoints[step + 1];
      if (!right) {
        tank[index] = left.tank[index];
        return distance;
      }
      const fraction = (time - left.times[index]) / (right.times[index] - left.times[index]);
      tank[index] = left.tank[index] + fraction * (right.tank[index] - left.tank[index]);
      return (step + fraction) * (distance / (checkpoints.length - 1));
    });
    const order = [...entrants.keys()].sort((a, b) => distM[b] - distM[a] || last.times[a] - last.times[b] || a - b);
    return { t, distM, order: (frame === 0 ? checkpoints[0].order : order).map((i) => entrants[i].id), tank };
  });
  const orderedEvents = events.map((event) => {
    const checkpoint = event.step + (event.end ? 1 : 0);
    return { event, checkpoint, at: checkpoints[checkpoint].times[event.index] / elapsed };
  }).sort((a, b) => a.at - b.at);
  const sortedEvents = orderedEvents.map(({ event, checkpoint, at }, sequence) => {
    const entrant = entrants[event.index];
    const { type, n } = event;
    const progress = checkpoint / (checkpoints.length - 1);
    return { at, id: entrant.id, type, ...(n === undefined ? {} : { n }),
      text: commentaryFor({ event, entrant, course, progress, seed, sequence }) };
  });
  return { durationSec: 45, frames, events: sortedEvents,
    closeFinish: closeFinish(entrants, checkpoints, elapsed) };
}

/** @param {Entrant[]} entrants @param {Checkpoint[]} checkpoints @param {number} elapsed */
function closeFinish(entrants, checkpoints, elapsed) {
  const entry = checkpoints[Math.round((checkpoints.length - 1) * 0.9)];
  const finish = checkpoints.at(-1);
  const gap = ([first, second]) => Math.abs(finish.times[first] - finish.times[second]);
  const leaders = entry.order.slice(0, 2);
  let pair = leaders;
  const player = entrants.findIndex(({ isMe }) => isMe);
  if (gap(leaders) > 1.5 && player >= 0) {
    pair = neighbors(entry, player).map((rival) => [player, rival]).sort((a, b) => gap(a) - gap(b))[0];
  }
  const gapSec = gap(pair);
  if (gapSec > 1.5) return { close: false, ids: [], gapSec: null, fromT: null };
  pair.sort((a, b) => entry.times[a] - entry.times[b] || a - b);
  return { close: true, ids: pair.map((index) => entrants[index].id), gapSec, fromT: entry.times[pair[0]] / elapsed };
}

/** @param {Checkpoint} point @param {number} index */
function neighbors(point, index) {
  const rank = point.order.indexOf(index);
  return [point.order[rank - 1], point.order[rank + 1]].filter((neighbor) => neighbor !== undefined);
}

// 사건(지침·막힘·막판 스퍼트·오르막·선두 다툼·힘)이 없으면, 그 구간을 맡는 능력치를 견준다(2026-12-13 상성): 앞(0~40%)은 심폐력,
// 가운데(40~60%)는 지속력, 네 번째(60~80%)는 지구력, 마지막(80~100%)은 스퍼트. 앞 선수가 STAT_GAP점 넘게 높을 때만 말한다.
const STAT_GAP = 2;
function statReason(me, other, from, steps) {
  if (!me || !other) return null;
  const at = from / steps;
  if (at < 0.4) return other.early - me.early > STAT_GAP ? '앞 선수가 심폐력이 좋아 초반에 더 빨랐어요.' : null;
  if (at < 0.6) return other.tempo - me.tempo > STAT_GAP ? '앞 선수가 지속력이 좋아 같은 속도를 더 길게 이어 갔어요.' : null;
  if (at < 0.8) return other.late - me.late > STAT_GAP ? '앞 선수가 지구력이 좋아 후반에도 속도를 지켰어요.' : null;
  return other.final - me.final > STAT_GAP ? '앞 선수가 스퍼트가 좋아 막판에 더 빨랐어요.' : null;
}

function lossReason(index, rival, checkpoints, details, from, to, runners) {
  const reasons = [
    '힘이 다해 속도를 줄였어요.',
    '앞선 선수들 사이에서 속도를 올리기 어려웠어요.',
    '앞 선수가 막판에 속도를 올렸어요.',
    '오르막에서 앞 선수보다 각력이 낮았어요.',
    '선두를 다투느라 힘을 더 썼어요.',
    '앞 선수보다 남은 힘이 적었어요.',
  ];
  const scores = reasons.map(() => 0);
  for (let step = from; step < to; step++) {
    const me = details[step][index];
    const other = details[step][rival];
    const before = checkpoints[step];
    const after = checkpoints[step + 1];
    const lost = (after.times[index] - after.times[rival]) - (before.times[index] - before.times[rival]);
    if (lost <= 0) continue;
    const evidence = [me.tired && !other.tired, me.blocked && !other.blocked,
      other.kick && !me.kick, me.grade > 0 && me.legRelative < other.legRelative,
      me.war && !other.war, from > 0 && before.tank[index] < 20 && before.tank[index] < before.tank[rival]];
    const reason = evidence.indexOf(true);
    if (reason >= 0) scores[reason] += lost;
  }
  const strongest = Math.max(...scores);
  if (strongest > 0) return reasons[scores.indexOf(strongest)];
  return statReason(runners?.[index], runners?.[rival], from, checkpoints.length - 1)
    ?? (from === 0 ? '앞 선수보다 초반 속도가 느렸어요.' : '앞 선수가 이 구간을 더 빠르게 지났어요.');
}

function lossSegment(index, rival, course, checkpoints, details, segmentSize, runners) {
  const gap = (step) => checkpoints[step].times[index] - checkpoints[step].times[rival];
  let segment = 0;
  let increase = -Infinity;
  for (let i = 0; i < SEGMENTS.length; i++) {
    const change = gap((i + 1) * segmentSize) - gap(i * segmentSize);
    if (change > increase) {
      segment = i;
      increase = change;
    }
  }
  const from = segment * segmentSize;
  const to = from + segmentSize;
  const fromM = course.distanceM * from / (checkpoints.length - 1);
  const toM = course.distanceM * to / (checkpoints.length - 1);
  const range = (fromM / 1000) + '~' + (toM / 1000) + 'km 구간에서';
  const amount = increase < 1 ? '1초 미만으로' : Math.round(increase) + '초';
  const text = increase > 1e-9
    ? range + ' 앞 선수와 ' + amount + ' 벌어졌어요. ' + lossReason(index, rival, checkpoints, details, from, to, runners)
    : range + ' 앞 선수와의 시간 차이가 거의 없었어요.';
  return { segment: SEGMENTS[segment], fromM, toM, text };
}

/** @param {number} index @param {Course} course @param {Checkpoint[]} checkpoints @param {StepDetail[][]} details @param {RaceEvent[]} events */
/** runners(선택): 러너마다 구간 능력치 {early, tempo, late, final}. 주면 진 이유에 능력치 차이를 말할 수 있다. */
export function decisiveSegment(index, course, checkpoints, details, events, runners) {
  const segmentSize = (checkpoints.length - 1) / SEGMENTS.length;
  const finishOrder = checkpoints.at(-1).order;
  const finishRank = finishOrder.indexOf(index);
  if (finishRank > 0) return lossSegment(index, finishOrder[finishRank - 1], course, checkpoints, details, segmentSize, runners);

  let best = { segment: 0, rankChange: -Infinity, gapChange: -Infinity, rival: undefined };
  for (let segment = 0; segment < SEGMENTS.length; segment++) {
    const start = segment * segmentSize;
    // Everyone is tied on the starting line. Use the first timed checkpoint for comparisons.
    const before = checkpoints[Math.max(1, start)];
    const after = checkpoints[start + segmentSize];
    const rankChange = before.order.indexOf(index) - after.order.indexOf(index);
    const candidates = new Set([...neighbors(before, index), ...neighbors(after, index)]);
    let gapChange = -Infinity;
    let rival;
    for (const other of candidates) {
      const oldGap = checkpoints[start].times[index] - checkpoints[start].times[other];
      const newGap = after.times[index] - after.times[other];
      const change = oldGap - newGap;
      if (change > gapChange) {
        gapChange = change;
        rival = other;
      }
    }
    if (rankChange > best.rankChange || (rankChange === best.rankChange && gapChange >= best.gapChange)) {
      best = { segment, rankChange, gapChange, rival };
    }
  }

  const { segment, rival } = best;
  const from = segment * segmentSize;
  const to = from + segmentSize;
  const mine = details.slice(from, to).map((row) => row[index]);
  const first = checkpoints[Math.max(1, from)];
  const last = checkpoints[to];
  const gained = first.order.indexOf(index) - last.order.indexOf(index);
  const closedGap = best.gapChange > 1e-9;
  const kickedPass = events.some((e) => e.index === index && e.type === 'pass' && e.step >= from &&
    e.step < to && details[e.step][index].kick);
  let reason;
  if (kickedPass) {
    reason = gained > 0 ? '막판에 속도를 올려 ' + gained + '명을 앞섰어요.' : '막판에 속도를 올려 앞선 선수를 제쳤어요.';
  } else if (mine.some((step) => step.tired)) {
    reason = '힘이 다해 속도를 줄였어요.';
  } else if (mine.some((step) => step.blocked)) {
    reason = '앞선 선수들 사이에서 속도를 올리기 어려웠어요.';
  } else if (mine.some((step, i) => step.grade > 0 && closedGap && step.legRelative > details[from + i][rival].legRelative)) {
    reason = '오르막에서 각력 덕분에 가까운 선수보다 속도를 덜 줄였어요.';
  } else if (mine.some((step) => step.war)) {
    reason = '선두를 다투느라 힘을 더 썼어요.';
  } else if (mine.some((step) => step.draft)) {
    reason = '앞선 선수 뒤에서 힘을 아꼈어요.';
  } else if (gained > 0) {
    reason = gained + '명을 앞섰어요.';
  } else if (gained < 0) {
    reason = -gained + '명이 앞서 갔어요.';
  } else if (best.gapChange <= 1e-9) {
    reason = '가까운 선수와 거의 같은 속도로 달렸어요.';
  } else {
    reason = closedGap ? '가까운 선수보다 빠르게 이 구간을 지났어요.' : '가까운 선수가 이 구간을 더 빠르게 지났어요.';
  }
  return { segment: SEGMENTS[segment], fromM: course.distanceM * from / 100, toM: course.distanceM * to / 100,
    text: SEGMENT_LABELS[segment] + '에서 ' + reason };
}
