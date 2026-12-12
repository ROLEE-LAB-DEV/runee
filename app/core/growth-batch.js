// 지난 기록을 여러 개 한꺼번에 성장에 반영할 때 쓰는 "한 장 요약"의 계산(화면 없음, node에서도 불러짐).
// 기록 하나만 반영할 때는 쓰지 않는다(홈의 기존 창 그대로).
import { LIMITS, SAVED } from '../copy/ko.js';

const DAY_MS = 86400000;
const round1 = n => Math.round(n * 10) / 10;

/** 반영 결과가 "성장에 쓰지 않은 기록"인가(손 입력 등) */
const isManual = run => run?.source === 'manual' || run?.recordingMethod === 'manual';

/**
 * 반영한 결과 여러 개를 한 장으로 합친다.
 * results: applyRun이 돌려준 값들(오래된 기록부터) · runs: 같은 순서의 기록
 * parts: { before, after } engine.statParts(body) 앞뒤(없으면 null)
 * → { count, from, to, gains(합계), total, form: {base, form}|null, stageUp|null, leagueUp, manual, merged, capped, sweat, newItems, collection, capLine }
 */
export function summarizeBatch(results, runs, { parts = null, checked = null, statKeys = ['cardio', 'tempo', 'endurance', 'sprint', 'legs'] } = {}) {
  const gains = Object.fromEntries(statKeys.map(key => [key, 0]));
  let sweat = 0, capped = 0, leagueUp = false, stageUp = null;
  const newItems = [], collection = [];
  for (const result of results) {
    for (const key of statKeys) gains[key] += Math.max(0, result.gains?.[key] ?? 0);
    sweat += result.sweat ?? 0;
    if (result.capped?.day || result.capped?.week || result.capped?.distance || result.curve?.dayCapHit) capped++;
    if (result.ladder?.leagueUp) leagueUp = true;
    if (result.stageUp) stageUp = { from: stageUp?.from ?? result.stageUp.from, to: result.stageUp.to, ...((stageUp ? stageUp.back : true) && result.stageUp.back ? { back: true } : {}) };   // back: 모두 쉼에서 돌아온 오름일 때만
    newItems.push(...(result.newItems ?? []));
    collection.push(...(result.collection ?? []));
  }
  for (const key of statKeys) gains[key] = round1(gains[key]);
  const times = runs.map(run => Date.parse(run?.startedAt)).filter(Number.isFinite).sort((a, b) => a - b);
  let form = null;
  if (parts?.before && parts?.after) {
    const sum = (p, field) => statKeys.reduce((acc, key) => acc + (p[key]?.[field] ?? 0), 0);
    form = { base: round1(sum(parts.after, 'base') - sum(parts.before, 'base')), form: round1(sum(parts.after, 'form') - sum(parts.before, 'form')) };
  }
  // "N개 확인 · 성장 대상 M개 · 제외 K개": checked는 확인한 전체 기록 수(모르면 반영한 기록 수)
  const target = results.length;
  const total = Math.max(target, Number.isFinite(checked) ? checked : runs.length);
  return {
    count: results.length,
    checked: total, target, excluded: total - target,
    from: times.length ? new Date(times[0]).toISOString() : null,
    to: times.length ? new Date(times.at(-1)).toISOString() : null,
    days: times.length ? Math.round((times.at(-1) - times[0]) / DAY_MS) + 1 : 0,
    gains, total: round1(statKeys.reduce((acc, key) => acc + gains[key], 0)),
    form, stageUp, leagueUp,
    manual: runs.filter(isManual).length,
    merged: runs.filter(run => run?.mergedFrom?.length).length,
    capped, sweat, newItems, collection,
    capLine: capped ? `하루·주간 한도에 닿은 날이 있어요. ${SAVED}` : null,
  };
}

/**
 * 한 번 달린 기록으로 오른 능력치를 한 줄로("심폐 +1.2 · 근지구력 +0.4"). 오른 게 없으면 빈 글.
 * 값은 반영할 때 이미 계산해 둔 gains 그대로이고, 표시 방식은 반영 직후 결과 목록(growthSummary)과 같다.
 */
export function gainsLine(gains, stats) {
  return Object.entries(gains ?? {})
    .filter(([stat, gain]) => stats?.[stat] && Number.isFinite(gain) && gain > 0)
    .map(([stat, gain]) => `${stats[stat].name} +${gain.toFixed(1)}`).join(' · ');
}

/** 가장 크게 오른 능력치 */
export function biggest(gains) {
  let best = null;
  for (const [stat, value] of Object.entries(gains ?? {})) if (value > (best?.value ?? 0)) best = { stat, value };
  return best;
}

export const BATCH_COPY = {
  // 요약 제목: 요약 값(summarizeBatch 결과)을 주면 "N개 확인 · 성장 대상 M개 · 제외 K개", 숫자만 주면 옛 문장
  // 2026-12-12 화면 말 다듬기: 이름표 나열 대신 문장. 뺀 기록이 없으면 그 말도 없다
  title: arg => (typeof arg === 'object' && arg
    ? (arg.excluded ? `기록 ${arg.checked}개 가운데 ${arg.target}개를 성장에 반영했어요. ${arg.excluded}개는 넣지 않았어요.` : `기록 ${arg.target}개를 성장에 반영했어요`)
    : `기록 ${arg}개를 성장에 반영했어요`),
  period: (from, to, days) => (days > 1 ? `${from}부터 ${to}까지 ${days}일 동안 달린 기록이에요` : `${from}에 달린 기록이에요`),
  formLine: ({ base, form }) => (base >= 0 && form >= 0 ? `기본기가 ${base.toFixed(1)}, 폼이 ${form.toFixed(1)} 올랐어요` : `기본기는 ${base >= 0 ? '+' : ''}${base.toFixed(1)}, 폼은 ${form >= 0 ? '+' : ''}${form.toFixed(1)}만큼 바뀌었어요`),
  manual: n => `직접 입력한 기록 ${n}개는 뺐어요.`,
  merged: n => `겹치는 기록 ${n}개는 하나로 셌어요.`,
  // "지난 기록"은 가입 전 기록(기준으로만 쓰는 것)을 가리키는 말이 됐다. 여기는 가입 뒤에 달리고 아직 반영하지 않은 기록이다
  button: n => `달린 기록 ${n}개 성장에 반영하기`,
  limit: LIMITS,
};
