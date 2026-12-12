// 2026-12-12 3달째 이후(61~180일) 경험(briefs/개발-3달째이후-경험.md)
// 다음에 쫓을 것(이미 있는 배지·수집 단계·펫·이정표) · 9단계 뒤 유지 문구 · 기록 탭 달 묶음과 더 보기
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { longGoals, myRecords, nextMark, paceText, KM_MARKS, DAY_MARKS } from '../long-goals.js';
import { LONG_GOALS } from '../../copy/long-goals.js';
import { LOOK } from '../../copy/ko.js';
import { byMonth, monthLabel, monthOf } from '../../screens/records.js';

const memoryStore = values => ({ get: (key, fallback) => structuredClone(values[key] ?? fallback), set(key, value) { values[key] = structuredClone(value); } });
// 월요일부터 days일 동안 요일 picks에 5km(30분)씩 달린 기록
const runsFor = (weeks, picks, km = 5) => {
  const out = [];
  for (let w = 0; w < weeks; w++) for (const d of picks) {
    const at = new Date(Date.UTC(2027, 1, 8 + w * 7 + d, 11)).toISOString();
    out.push({ id: `r${w}-${d}`, startedAt: at, durationSec: km * 360, distanceM: km * 1000, source: 'health', applied: true });
  }
  return out;
};
const engine = {
  badgeCollection: count => { const tiers = [{ count: 3, title: '배지 수집가' }, { count: 6, title: '배지 애호가' }, { count: 10, title: '배지 명인' }]; const next = tiers.find(t => count < t.count) ?? null; return { reached: [], next, left: next ? next.count - count : 0 }; },
  petBond: sweat => { const stages = [{ id: 'new', label: '새 친구', at: 0 }, { id: 'close', label: '친한 친구', at: 220 }, { id: 'buddy', label: '단짝', at: 1000 }]; const i = stages.findLastIndex(s => sweat >= s.at); return { ...stages[i], next: stages[i + 1] ?? null, left: stages[i + 1] ? stages[i + 1].at - sweat : 0 }; },
};

test('이정표: 다음 문턱, 끝에 닿으면 정한 간격마다', () => {
  assert.equal(nextMark(KM_MARKS, 120, 1000), 200);
  assert.equal(nextMark(KM_MARKS, 5000, 1000), 6000);
  assert.equal(nextMark(DAY_MARKS, 100, 100), 150);
  assert.equal(nextMark(DAY_MARKS, 1000, 100), 1100);
});

test('다음에 쫓을 것: 못 받은 배지·수집 단계·펫을 남은 비율 순으로 셋까지, 숨은 배지는 이름 대신 개수', () => {
  const runs = runsFor(10, [0, 2, 4]);   // 30번, 150km, 달린 날 30일
  const store = memoryStore({ runs, wallet: { runSweatEarned: 900 }, badges: { earned: { 'badge-steady-1': {}, 'badge-week-4': {}, 'badge-km-50': {}, 'badge-volume-1': {} } }, inventory: [] });
  const { goals, hiddenLeft } = longGoals(store, engine, { pet: { name: '보리', sweat: 150 } });
  assert.equal(goals.length, 3);
  for (let i = 1; i < goals.length; i++) assert.ok(goals[i - 1].left / goals[i - 1].goal <= goals[i].left / goals[i].goal);
  assert.ok(goals.every(goal => goal.left > 0));
  assert.ok(goals.some(goal => goal.kind === 'badge'));
  assert.ok(!goals.some(goal => /일곱 요일|약속한 한 주/.test(goal.title)), '숨은 배지 이름을 드러내지 않는다');
  assert.ok(hiddenLeft >= 1);
  const all = longGoals(store, engine, { pet: { name: '보리', sweat: 150 }, max: 9 }).goals;
  assert.ok(all.some(goal => goal.kind === 'collection' && /배지 6개/.test(goal.title)));
  assert.ok(all.some(goal => goal.kind === 'pet' && goal.title === '보리와 친한 친구 사이'));
  assert.ok(all.some(goal => goal.kind === 'km' && goal.goal === 200), '누적 50km 배지를 받은 뒤에는 거리 이정표');
  assert.ok(!all.some(goal => goal.kind === 'days'), '100일 배지 전에는 달린 날 이정표를 두지 않는다(배지가 맡음)');
});

test('다음에 쫓을 것: 배지를 다 모은 180일 사람에게도 이정표가 비지 않는다', () => {
  const runs = runsFor(36, [0, 1, 3, 5]);   // 144번, 달린 날 144일, 720km
  const ids = ['badge-steady-1', 'badge-steady-2', 'badge-steady-3', 'badge-volume-1', 'badge-volume-2', 'badge-volume-3', 'badge-week-4', 'badge-km-50', 'hidden-seven-days', 'hidden-first-goal'];
  const store = memoryStore({ runs, wallet: { runSweatEarned: 5000 }, badges: { earned: Object.fromEntries(ids.map(id => [id, {}])) }, inventory: [] });
  const result = longGoals(store, engine, { pet: { name: '두부', sweat: 1500 } });
  assert.equal(result.badgesDone, true);
  const kinds = result.goals.map(goal => goal.kind);
  assert.ok(kinds.includes('days') && kinds.includes('km'));
  assert.equal(result.goals.find(goal => goal.kind === 'days').goal, 150);
  assert.equal(result.goals.find(goal => goal.kind === 'km').goal, 750);
  assert.ok(!kinds.includes('pet'), '단짝이면 펫 다음 단계가 없다');
});

test('내 기록: 가장 긴 달리기·5km 넘는 날 최고 페이스(초/km)·달린 날·누적', () => {
  const runs = [...runsFor(2, [0, 3]), { id: 'long', startedAt: '2027-03-01T00:00:00Z', durationSec: 5400, distanceM: 14500, source: 'health', applied: true },
    { id: 'manual', startedAt: '2027-03-02T00:00:00Z', durationSec: 600, distanceM: 30000, source: 'manual', applied: true }];
  const mine = myRecords(runs);
  assert.equal(mine.longestKm, 14.5, '직접 입력은 세지 않는다');
  assert.equal(Math.round(mine.best5kPace), 360);
  assert.equal(mine.days, 5);
  assert.equal(paceText(359.6), `6'00"`);
  assert.equal(paceText(312), `5'12"`);
});

test('문구: 지시하지 않고, 9단계는 "다 컸다"로 끝내지 않는다', () => {
  const all = [LONG_GOALS.left(13, '일'), LONG_GOALS.days(150), LONG_GOALS.km(500), LOOK.top, LONG_GOALS.best5k(`5'12"`), LONG_GOALS.allDone].join(' ');
  assert.doesNotMatch(all, /하세요|해야|도전하|측정|근력/);
  assert.match(LOOK.top, /이어져요/);
  const growth = readFileSync(new URL('../../screens/growth.js', import.meta.url), 'utf8');
  assert.match(growth, /BODY_LOOK\.top\), topSinceLine\(\)/);
  assert.match(growth, /longGoalsCard\(\)/);
  const home = readFileSync(new URL('../../screens/home.js', import.meta.url), 'utf8');
  assert.match(home, /LONG_GOALS\.homeLine\(topGoal\)/);
});

test('문구: 홈 한 줄과 선물 합친 장은 이름표·가운뎃점 없이 문장으로', () => {
  assert.equal(LONG_GOALS.homeLine({ kind: 'km', title: LONG_GOALS.km(500), left: 38, unit: 'km' }), '누적 500km까지 38km 남았어요');
  assert.equal(LONG_GOALS.homeLine({ kind: 'collection', title: LONG_GOALS.collection(6, '꾸준한 러너'), goal: 6, left: 1, unit: '개' }), '배지 6개까지 1개 남았어요');
  const lines = [LONG_GOALS.homeLine({ kind: 'days', title: LONG_GOALS.days(150), left: 3, unit: '일' }), LONG_GOALS.totals(120, 640), LONG_GOALS.longest(17.2),
    LONG_GOALS.hiddenLeft(2), LONG_GOALS.pet('보리', '단짝'), GIFT_SUMMARY.gear(5, '고급 2개, 보통 3개'), GIFT_SUMMARY.looks(['빨간 모자'], 0)];
  for (const line of lines) assert.doesNotMatch(line, / · |→|: /, line);
  assert.equal(LONG_GOALS.pet('보리', '단짝'), '보리와 단짝 사이');
});

test('기록 탭: 달마다 묶고, 지난 인증·지난 대결도 열 개씩 더 보기', () => {
  assert.equal(monthOf('2027-05-08'), '2027-05');
  assert.equal(monthOf(null), null);
  assert.equal(monthLabel('2027-05'), '2027년 5월');
  const groups = byMonth([{ d: '2027-05-03' }, { d: '2027-05-01' }, { d: '2027-04-30' }], item => monthOf(item.d));
  assert.deepEqual(groups.map(g => [g.key, g.items.length]), [['2027-05', 2], ['2027-04', 1]]);
  const src = readFileSync(new URL('../../screens/records.js', import.meta.url), 'utf8');
  assert.match(src, /certs\.slice\(0, limit\)/);
  assert.match(src, /battles\.slice\(0, limit\)/);
  assert.match(src, /moreButton\(certs\.length/);
});

// ── 기록이 쌓여도 느려지지 않게: 엔진 계산 기억(core/engine-memo.js)과 몸 다시 세기 지문(growth-profile.js bodyInputKey) ──
import { memoEngine, optionsKey, runsKey } from '../engine-memo.js';
import * as realEngine from '../../../engine/index.js';
import { bodyInputKey, rebuildFromRuns } from '../growth-profile.js';

test('엔진 기억: 같은 기록·같은 날이면 다시 세지 않고, 결과는 엔진과 같고 사본이다', () => {
  let calls = 0;
  const fake = { growthBattery: (runs, options) => { calls++; return { left: runs.length, at: options.now }; }, other: () => 'x', VERSION: '9' };
  const memo = memoEngine(fake);
  const runs = runsFor(2, [0, 3]);
  const a = memo.growthBattery(runs, { now: '2027-03-01T10:00:00.000Z' });
  a.left = 99;   // 받은 쪽이 고쳐도
  const b = memo.growthBattery(structuredClone(runs), { now: '2027-03-01T10:05:00.000Z' });   // 같은 날 5분 뒤 · 새 사본
  assert.equal(calls, 1);
  assert.equal(b.left, 4, '기억은 그대로');
  memo.growthBattery(runs, { now: '2027-03-02T10:00:00.000Z' });   // 다음 날
  memo.growthBattery([...runs, { ...runs[0], id: 'new', startedAt: '2027-03-01T09:00:00.000Z' }], { now: '2027-03-02T10:00:00.000Z' });   // 기록이 늘면
  assert.equal(calls, 3);
  assert.equal(memo.other(), 'x');
  assert.equal(memo.VERSION, '9');
  assert.equal(memoEngine(memo), memo, '두 번 씌우지 않는다');
});

test('엔진 기억: 끝나지 않은 기록이 있으면 시각을 줄이지 않고, 달린 길은 점 개수·끝 점으로 센다', () => {
  const run = { id: 'a', startedAt: '2027-03-01T09:50:00.000Z', durationSec: 1800, distanceM: 5000 };
  assert.notEqual(optionsKey([run], { now: '2027-03-01T10:00:00.000Z' }), optionsKey([run], { now: '2027-03-01T10:05:00.000Z' }));
  assert.equal(optionsKey([run], { now: '2027-03-01T11:00:00.000Z' }), optionsKey([run], { now: '2027-03-01T12:00:00.000Z' }));
  // 한국 자정 앞뒤는 다른 날
  assert.notEqual(optionsKey([run], { now: '2027-03-01T14:59:00.000Z' }), optionsKey([run], { now: '2027-03-01T15:01:00.000Z' }));
  const route = [{ lat: 1, lon: 2, t: 0 }, { lat: 1.1, lon: 2.1, t: 10 }, { lat: 1.2, lon: 2.2, t: 20 }];
  assert.equal(runsKey([{ ...run, route }]), runsKey([{ ...run, route: [route[0], { lat: 9, lon: 9, t: 9 }, route[2]] }]));
  assert.notEqual(runsKey([{ ...run, route }]), runsKey([{ ...run, route: route.slice(0, 2) }]));
});

test('엔진 기억: 진짜 엔진의 몸 다시 세기·성장 여유·이어 달리기·선물 날짜가 기억 없이 센 값과 같다', () => {
  const memo = memoEngine({ ...realEngine });
  const runs = runsFor(6, [0, 2, 4]).map(r => ({ ...r, utcOffsetMinutes: 540 }));
  const options = { now: '2027-03-25T12:00:00.000Z' };
  for (const name of ['rebuildBody', 'growthBattery', 'weeklyStreak', 'giftDays']) {
    const plain = realEngine[name](runs, options);
    assert.deepEqual(memo[name](runs, options), plain, name);
    assert.deepEqual(memo[name](runs, { now: '2027-03-25T13:00:00.000Z' }), realEngine[name](runs, { now: '2027-03-25T13:00:00.000Z' }), name + ' 같은 날 다른 시각');
  }
  assert.ok(memo.__memo.hit >= 4);
});

test('몸 다시 세기 지문: 같은 날 다시 열면 같고, 기록·몸·날이 바뀌면 달라진다', () => {
  const values = { app: { onboarded: true }, profile: { joinedAt: '2027-02-08T00:00:00+09:00' }, runs: runsFor(3, [0, 3]).map(r => ({ ...r, utcOffsetMinutes: 540 })) };
  const store = memoryStore(values);
  values.body = rebuildFromRuns(realEngine, values.runs, values.profile, new Date('2027-03-10T12:00:00Z'));
  const k1 = bodyInputKey(store, realEngine, new Date('2027-03-10T12:00:00Z'));
  assert.equal(bodyInputKey(store, realEngine, new Date('2027-03-10T13:30:00Z')), k1);
  assert.notEqual(bodyInputKey(store, realEngine, new Date('2027-03-11T12:00:00Z')), k1, '다음 날(쉼 계산이 바뀐다)');
  values.body = { ...values.body, power: 1 };
  assert.notEqual(bodyInputKey(store, realEngine, new Date('2027-03-10T12:00:00Z')), k1, '몸이 다른 곳에서 바뀌면');
  const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  assert.match(app, /readBodyKey\(\) === key\) return/);
});

// ── 같은 말 반복 줄이기 ──
import { leagueWhyOnce, LEAGUE_WHY_TIMES } from '../../run/lib/growth-moment.js';
import { VOICE } from '../../copy/voice.js';

test('승급 까닭 줄은 처음 세 번만, 달린 날 홈 인사는 날짜로 다섯 갈래', () => {
  const store = memoryStore({ app: { onboarded: true } });
  const shown = Array.from({ length: 6 }, () => leagueWhyOnce(store));
  assert.deepEqual(shown, [true, true, true, false, false, false]);
  assert.equal(LEAGUE_WHY_TIMES, 3);
  assert.equal(store.get('app').onboarded, true, '다른 값은 그대로');
  for (const style of ['sport', 'cozy']) {
    const lines = new Set(Array.from({ length: 10 }, (_, i) => VOICE[style].ranToday(20500 + i)));
    assert.equal(lines.size, 5, style);
    for (const line of lines) assert.doesNotMatch(line, /하세요|해야|측정/);
  }
});

// ── 쌓인 완주 선물 한꺼번에 열기: 일곱 개 넘으면 합친 한 장 ──
import { giftTotals } from '../../screens/gift-sheet.js';
import { GIFT_SUMMARY } from '../../copy/long-goals.js';

test('쌓인 선물 합친 한 장: 땀방울 합계·장비 품질별 개수·새 겉모습, 확률 보기는 하나씩 보기 안에 그대로', () => {
  const entries = [
    { kind: 'daily', key: '2027-02-09', items: [{ type: 'sweat', added: 14, amount: 14 }] },
    { kind: 'weekly', key: '2027-02-08', items: [{ type: 'gear', quality: 'fine', name: '헤어밴드' }, { type: 'look', name: '자두색 액세서리', rarity: 'common' }] },
    { kind: 'daily', key: '2027-02-16', items: [{ type: 'gear', quality: 'plain', name: '헤어밴드' }, { type: 'look', converted: true, added: 5, rarity: 'common' }] },
  ];
  const t = giftTotals(entries);
  assert.equal(t.sweat, 19);
  assert.equal(t.gearCount, 2);
  assert.deepEqual(t.gear, { select: 0, fine: 1, plain: 1 });
  assert.deepEqual(t.looks, ['자두색 액세서리']);
  assert.equal(GIFT_SUMMARY.from, 7);
  const src = readFileSync(new URL('../../screens/gift-sheet.js', import.meta.url), 'utf8');
  assert.match(src, /entries\.length > GIFT_SUMMARY\.from/);
  assert.match(src, /TEXT\.oddsButton/, '선물마다 확률 보기는 남는다');
});

test('결과 장면 말: 이름표·화살표·가운뎃점 없이 문장으로(2026-12-12 화면 말 다듬기)', async () => {
  const { BATCH_COPY } = await import('../growth-batch.js');
  const { GROWTH, REST, GIFT } = await import('../../copy/ko.js');
  assert.equal(BATCH_COPY.title({ checked: 3, target: 3, excluded: 0 }), '기록 3개를 성장에 반영했어요');
  assert.equal(BATCH_COPY.period('2월 9일 (화)', '2월 13일 (토)', 5), '2월 9일 (화)부터 2월 13일 (토)까지 5일 동안 달린 기록이에요');
  assert.equal(BATCH_COPY.formLine({ base: 5.2, form: 5.5 }), '기본기가 5.2, 폼이 5.5 올랐어요');
  assert.equal(GROWTH.newItems(['넥워머 하프집']), '기록 기념으로 넥워머 하프집을 받았어요');
  assert.equal(GROWTH.stageUp(2, '첫 발 뗀 러너'), '2단계로 성장했어요. 이제 첫 발 뗀 러너예요');
  const lines = [BATCH_COPY.title({ checked: 5, target: 2, excluded: 3 }), BATCH_COPY.formLine({ base: -0.2, form: 1 }), GROWTH.biggestGain('지속력', 2.7),
    GROWTH.leagueUp('공원 리그 4', '강변 리그 1'), GROWTH.battery(100, 72), GROWTH.timeReward(30, 0, '0.8'), REST.regained(1.6, 0.4), GIFT.allTitle(106)];
  for (const line of lines) assert.doesNotMatch(line, / · |→|확인 |대상 |되찾음/, line);
});
