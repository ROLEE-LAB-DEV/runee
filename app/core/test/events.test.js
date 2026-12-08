// 행사 판정 (2026-12-08, design/A16 7-1 ① 경계 사례): 다섯 조건 × 한국 날짜 경계, 해외 기록, 견본·손 입력 제외, 주 4일 상한,
// 인증-기록 연결, 다시 셈해도 같은 값, 지워도 안 거둠, 시계 앞·뒤, 서버 시각 없음, 반영 시각, 문구만 바뀐 판, 어렵게·쉽게 바꾼 판,
// 옛 파일, 허용 목록 밖 보상·세트 구성품, 취소, 'all'과 가입일, 처음 설정 전.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as ev from '../events.js';
import * as inbox from '../inbox.js';
import { BUILT_IN_EVENTS } from '../../data/events.js';
import { ITEMS, SHOP, eventRewardOk, EVENT_REWARDS, acquireOf } from '../catalog.js';

function mem(initial = {}) {
  const m = new Map(Object.entries(initial));
  const s = { get: (k, d = null) => (m.has(k) ? structuredClone(m.get(k)) : d), set: (k, v) => (v === undefined ? m.delete(k) : m.set(k, structuredClone(v))), keys: () => [...m.keys()] };
  s.transaction = fn => fn(s);
  return s;
}
// 견본 행사: 2027-03-01(월) ~ 03-14(일), 2주
const base = { id: 'test-ev', rev: 1, kind: 'goal', runFrom: '2027-03-01', runTo: '2027-03-14', goal: { type: 'stampDays', n: 3 },
  reward: ['outfit-cherry-pink'], perf: false, text: { name: '시험 행사', desc: '세 번 달리기', how: '10분 이상 달린 날 3일', done: '세 번 달렸어요' } };
const make = over => { const r = ev.checkEvent({ ...base, ...over }); assert.ok(r.ok, JSON.stringify(r)); return r.event; };
let n = 0;
const run = (startedAt, over = {}) => ({ id: 'r' + (++n), startedAt, durationSec: 1800, distanceM: 5000, source: 'health', activity: 'run', applied: true, ...over });
const kst = (day, hm = '07:00') => `${day}T${hm}:00+09:00`;
const evalOf = (e, runs, extra = {}, now = new Date('2027-03-10T12:00:00+09:00')) => ev.evaluate(e, { runs, ...extra }, now);
const onboarded = extra => mem({ app: { onboarded: true }, profile: { joinedAt: '2027-01-01T00:00:00+09:00' }, inventory: [], ...extra });

test('앱에 넣은 출시 기념 「첫 세 번」: 3주·도장 날 3일·새벽 회청(행사 전용, 능력치 0), 잠정 D = 2027-02-08', () => {
  const [launch] = BUILT_IN_EVENTS;
  const r = ev.checkEvent(launch);
  assert.ok(r.ok, r.why);
  assert.equal(r.event.runFrom, '2027-02-08');
  assert.equal(ev.spanOf(r.event).days, 21);
  assert.equal(r.event.claimTo, '2027-03-14');
  assert.deepEqual(r.event.goal, { type: 'stampDays', n: 3 });
  assert.deepEqual(r.event.reward, ['outfit-dawn-slate']);
  assert.equal(r.event.text.done, '세 번 달렸어요');
});

test('비공개 시험 판에만 있는 시험 행사 「두 번 달리기」: 12-14 ~ 01-10, 도장 날 2일, 고마움 틀(본기지 결정 12-08)', async () => {
  const { TESTER_EDITION } = await import('../tester-edition.js');
  const tryEv = BUILT_IN_EVENTS.find(e => e.id === 'tester-try-2026');
  assert.equal(!!tryEv, TESTER_EDITION === true, '정식 판(TESTER_EDITION=false)에는 없다');
  if (!tryEv) return;
  const r = ev.checkEvent(tryEv);
  assert.ok(r.ok, r.why);
  assert.deepEqual([r.event.runFrom, r.event.runTo, r.event.goal, r.event.reward], ['2026-12-14', '2027-01-10', { type: 'stampDays', n: 2 }, ['frame-thanks']]);
  assert.equal(r.event.text.name, '시험 행사 — 두 번 달리기');
  const runs = [run(kst('2026-12-15')), run(kst('2026-12-20'))];
  assert.equal(ev.evaluate(r.event, { runs }, new Date('2026-12-21T12:00:00+09:00')).met, true);
});

test('행사 전용 세 벌·고마움 틀: source event, 성능 0, 상점 목록에 없다(뺌), 허용 목록이 정확히 이 넷', () => {
  const ids = ['outfit-cherry-pink', 'outfit-dawn-slate', 'outfit-forest', 'frame-thanks'];
  assert.deepEqual(EVENT_REWARDS().sort(), [...ids].sort());
  for (const id of ids) {
    const item = ITEMS.find(i => i.id === id);
    assert.equal(item.source, 'event', id); assert.equal(item.secret, true, id); assert.deepEqual(item.bonus, {}, id);
    assert.ok(![...SHOP.money, ...SHOP.sweat].some(p => p.id === id), id + ' 상점 목록에서 뺐다');
    assert.equal(acquireOf(item).kind, 'event', id);
  }
  // 허용 목록 밖: 상점 옷, 세트 구성품, 테스터 보상, 배지 보상, 성능 장비, 없는 아이디
  for (const id of ['outfit-city-mono', 'head-beanie-ivory', 'outfit-all-black', 'patch-first-test', 'frame-dawn', 'shoes-2', 'nope']) assert.equal(eventRewardOk(id), false, id);
});

test('행사 검사(3-3): 허용 목록 밖 보상·성능·기간·claimTo·날짜·조건 범위·글자 길이·id를 어기면 버린다', () => {
  const bad = over => ev.checkEvent({ ...base, ...over });
  assert.equal(bad({ reward: ['head-beanie-ivory'] }).why, 'reward', '세트 구성품');
  assert.equal(bad({ reward: ['outfit-city-mono'] }).why, 'reward', '상점 옷');
  assert.equal(bad({ reward: ['outfit-cherry-pink', 'outfit-cherry-pink'] }).why, 'reward');
  assert.equal(bad({ reward: ['outfit-cherry-pink', 'outfit-forest', 'outfit-dawn-slate', 'frame-thanks'] }).why, 'reward-count');
  assert.equal(bad({ perf: true }).why, 'perf');
  assert.equal(bad({ runTo: '2027-04-30' }).why, 'span', '60일 넘음');
  assert.ok(ev.checkEvent({ ...base, runTo: '2027-04-29', goal: { type: 'stampDays', n: 3 } }).ok, '60일 딱');
  assert.equal(bad({ runTo: '2027-02-28' }).why, 'date-order');
  assert.equal(bad({ runFrom: '2027-02-30' }).why, 'date', '없는 날');
  assert.equal(bad({ runFrom: '2027-3-01' }).why, 'date');
  assert.equal(bad({ claimTo: '2027-04-14' }).why, 'claim', 'runTo + 31일');
  assert.ok(ev.checkEvent({ ...base, claimTo: '2027-04-13' }).ok, 'runTo + 30일');
  assert.equal(bad({ claimTo: '2027-03-13' }).why, 'claim');
  assert.equal(make({}).claimTo, '2027-03-28', '없으면 runTo + 14일');
  assert.equal(bad({ id: 'A' }).why, 'id');
  assert.equal(bad({ id: 'x'.repeat(41) }).why, 'id');
  assert.equal(bad({ kind: 'lottery' }).why, 'kind');
  assert.equal(bad({ rev: 1.5 }).why, 'rev');
  assert.equal(bad({ goal: { type: 'speed', n: 1 } }).why, 'goal-type', '속도 조건 없음');
  assert.equal(bad({ goal: { type: 'stampDays', n: 2.5 } }).why, 'goal-n');
  // 2-2 허용 범위(2주): 도장 날 5일, 누적 25km, 인증 4일, 한 번에 5km. 달린 주는 3주 이상 기간만
  assert.ok(make({ goal: { type: 'stampDays', n: 5 } }));
  assert.equal(bad({ goal: { type: 'stampDays', n: 6 } }).why, 'goal-range');
  assert.ok(make({ goal: { type: 'totalKm', n: 25 } }));
  assert.equal(bad({ goal: { type: 'totalKm', n: 26 } }).why, 'goal-range');
  assert.ok(make({ goal: { type: 'shareDays', n: 4 } }));
  assert.equal(bad({ goal: { type: 'shareDays', n: 5 } }).why, 'goal-range');
  assert.ok(make({ goal: { type: 'longest', n: 5 } }));
  assert.equal(bad({ goal: { type: 'longest', n: 10 } }).why, 'goal-range', '10km 이상은 열지 않는다');
  assert.equal(bad({ goal: { type: 'weeks', n: 2 } }).why, 'goal-range', '2주 기간에는 달린 주 조건 없음');
  assert.ok(make({ runTo: '2027-03-28', goal: { type: 'weeks', n: 3 } }));
  assert.equal(bad({ runTo: '2027-03-28', goal: { type: 'weeks', n: 5 } }).why, 'goal-range');
  assert.equal(bad({ text: { name: '가'.repeat(21) } }).why, 'text');
  assert.equal(bad({ text: { name: '이름', desc: '가'.repeat(81) } }).why, 'text');
  assert.equal(bad({ minApp: 'latest' }).why, 'min-app');
  // 'all': 보상 하나, 조건 없음, 대상은 가입일만
  assert.ok(ev.checkEvent({ ...base, kind: 'all', goal: undefined, reward: ['frame-thanks'], joinedBefore: '2027-03-02' }).ok);
  assert.equal(ev.checkEvent({ ...base, kind: 'all', goal: undefined, reward: ['frame-thanks', 'outfit-forest'] }).why, 'reward-count');
  assert.equal(ev.checkEvent({ ...base, kind: 'all' }).why, 'goal-for-all');
  // 모르는 칸은 무시
  assert.ok(ev.checkEvent({ ...base, sponsor: '어딘가', url: 'https://example.com' }).ok);
});

test('한국 날짜 경계: 첫날 0시(한국)부터 마지막 날 24시 전까지. 해외 기록도 한국 날짜로 센다', () => {
  const e = make({ goal: { type: 'stampDays', n: 1 } });
  const at = iso => evalOf(e, [run(iso)]).now;
  assert.equal(at('2027-02-28T15:00:00Z'), 1, '3월 1일 0시(한국)');
  assert.equal(at('2027-02-28T14:59:59Z'), 0, '2월 28일 23:59(한국)');
  assert.equal(at('2027-03-14T14:59:59Z'), 1, '3월 14일 23:59(한국)');
  assert.equal(at('2027-03-14T15:00:00Z'), 0, '3월 15일 0시(한국)');
  // 미국 서부(UTC-8)에서 현지 3월 14일 오후 9시 = 한국 3월 15일 오후 2시 → 기간 밖
  assert.equal(evalOf(e, [run('2027-03-15T05:00:00Z', { utcOffsetMinutes: -480 })]).now, 0);
  // 현지 2월 28일 오후 11시(UTC-8) = 한국 3월 1일 오후 4시 → 기간 안
  assert.equal(evalOf(e, [run('2027-03-01T07:00:00Z', { utcOffsetMinutes: -480 })]).now, 1);
});

test('행사에 세는 기록: 견본(반영됐어도)·손 입력·걸음·가입 전·지운 기록·아주 짧은 기록·반영 안 한 기록은 세지 않는다', () => {
  const e = make({ goal: { type: 'totalKm', n: 5 } });
  const day = kst('2027-03-02');
  const skip = [run(day, { source: 'sample' }), run(day, { source: 'manual' }), run(day, { recordingMethod: 'manual' }), run(day, { activity: 'walk' }),
    run(day, { past: true }), run(day, { deleted: true }), run(day, { applied: false })];
  assert.equal(ev.eventRuns(e, skip).length, 0);
  assert.equal(evalOf(e, [...skip, run(day)]).now, 5);
});

test('도장 날: 그날 합 10분 이상, 같은 날 여러 번은 하루, 한 주 4일까지만 센다', () => {
  const e = make({ goal: { type: 'stampDays', n: 5 } });
  const week1 = ['01', '02', '03', '04', '05', '06'].map(d => run(kst('2027-03-' + d)));   // 한 주에 6일
  assert.equal(evalOf(e, week1).now, 4, '주 4일 상한');
  const short = [run(kst('2027-03-08'), { durationSec: 300 }), run(kst('2027-03-08', '19:00'), { durationSec: 300 })];
  assert.equal(evalOf(e, short).now, 1, '5분 + 5분 = 그날 10분');
  assert.equal(evalOf(e, [run(kst('2027-03-09'), { durationSec: 599 })]).now, 0, '10분 미만');
  const r = evalOf(e, [...week1, ...short]);
  assert.deepEqual([r.now, r.met], [5, true]);
});

test('누적 거리·한 번에 N km·달린 주(이어지지 않아도 됨)', () => {
  const km = make({ goal: { type: 'totalKm', n: 12 } });
  assert.equal(evalOf(km, [run(kst('2027-03-02'), { distanceM: 6040 }), run(kst('2027-03-09'), { distanceM: 5980 })]).met, true, '12.02km');
  assert.equal(evalOf(km, [run(kst('2027-03-02'), { distanceM: 6000 }), run(kst('2027-03-09'), { distanceM: 5990 })]).met, false, '11.99km');
  const long = make({ goal: { type: 'longest', n: 5 } });
  assert.equal(evalOf(long, [run(kst('2027-03-02'), { distanceM: 4999 })]).met, false);
  assert.equal(evalOf(long, [run(kst('2027-03-02'), { distanceM: 4000 }), run(kst('2027-03-03'), { distanceM: 5000 })]).met, true, '합이 아니라 한 번');
  const weeks = make({ runTo: '2027-03-28', goal: { type: 'weeks', n: 3 } });   // 4주
  const r = evalOf(weeks, [run(kst('2027-03-01')), run(kst('2027-03-07')), run(kst('2027-03-16')), run(kst('2027-03-28'))], {}, new Date('2027-03-29T09:00:00+09:00'));
  assert.deepEqual([r.now, r.of, r.met], [3, 4, true], '둘째 주를 쉬어도 됨(1·3·4주)');
});

test('인증 저장 N일: 연결된 기록이 행사 기록인 인증만, 저장한 한국 날짜가 서로 다른 날. SNS 올리기는 보지 않는다', () => {
  const e = make({ goal: { type: 'shareDays', n: 2 } });
  const inside = run(kst('2027-03-02')), sample = run(kst('2027-03-02'), { source: 'sample' }), before = run(kst('2027-02-20'));
  const certs = [
    { id: 'c1', runId: inside.id, at: kst('2027-03-02', '08:00') },
    { id: 'c2', runId: inside.id, at: kst('2027-03-02', '21:00') },   // 같은 날 두 번은 하루
    { id: 'c3', runId: sample.id, at: kst('2027-03-03') },             // 견본 기록의 인증은 세지 않는다
    { id: 'c4', runId: before.id, at: kst('2027-03-04') },             // 기간 전 기록의 인증은 세지 않는다
    { id: 'c5', at: kst('2027-03-05') },                                // 기록과 이어지지 않은 인증
  ];
  assert.equal(evalOf(e, [inside, sample, before], { certs }).now, 1);
  const more = [...certs, { id: 'c6', runId: inside.id, at: kst('2027-03-06') }];
  assert.equal(evalOf(e, [inside, sample, before], { certs: more }).met, true);
  // 합쳐진 기록의 옛 아이디로 저장된 인증도 센다
  const merged = run(kst('2027-03-02'), { mergedFrom: [{ id: 'old-1' }] });
  assert.equal(evalOf(e, [merged], { certs: [{ id: 'm', runId: 'old-1', at: kst('2027-03-03') }] }).now, 1);
});

test('판정은 순수 함수: 같은 자료·같은 지금이면 같은 답, 기록 순서가 바뀌어도 같다', () => {
  const e = make({});
  const runs = ['02', '04', '09'].map(d => run(kst('2027-03-' + d)));
  const a = evalOf(e, runs), b = evalOf(e, [...runs].reverse());
  assert.deepEqual(a, b);
  assert.deepEqual(a, evalOf(e, structuredClone(runs)));
});

test('상태: hidden → soon → open → judging → closed, 받은 뒤에는 got', () => {
  const e = make({ showFrom: '2027-02-26' });
  const at = d => ev.evaluate(e, {}, new Date(d + 'T12:00:00+09:00')).state;
  assert.deepEqual(['2027-02-25', '2027-02-26', '2027-03-01', '2027-03-14', '2027-03-15', '2027-03-28', '2027-03-29'].map(at),
    ['hidden', 'soon', 'open', 'open', 'judging', 'judging', 'closed']);
  assert.equal(ev.evaluate(e, { entries: [{ id: 'event:test-ev' }] }, new Date('2027-04-30T12:00:00+09:00')).state, 'got');
  assert.equal(ev.evaluate({ ...e, cancelled: true }, {}, new Date('2027-03-05T12:00:00+09:00')).state, 'closed');
});

test('sync: 채우면 선물함에 한 번만 넣고, 기록을 지워도 거두지 않는다. 처음 설정 전에는 넣지 않는다', () => {
  const e = { ...base, id: 'sync-ev' };
  const runs = ['02', '04', '09'].map(d => run(kst('2027-03-' + d)));
  const now = new Date('2027-03-10T12:00:00+09:00');
  const fresh = mem({ runs, app: { onboarded: false } });
  assert.equal(ev.sync(fresh, { now, builtIn: [e] }).added.length, 0);
  const s = onboarded({ runs: runs.slice(0, 2) });
  assert.equal(ev.sync(s, { now, builtIn: [e] }).added.length, 0, '두 번은 아직');
  s.set('runs', runs);
  const { added } = ev.sync(s, { now, builtIn: [e] });
  assert.deepEqual(added.map(x => [x.id, x.from, x.items, x.reason]), [['event:sync-ev', 'event', ['outfit-cherry-pink'], '세 번 달렸어요']]);
  assert.equal(ev.sync(s, { now, builtIn: [e] }).added.length, 0, '여러 번 불러도 한 번');
  s.set('runs', []);
  ev.sync(s, { now, builtIn: [e] });
  assert.equal(inbox.read(s).entries.length, 1, '지워도 거두지 않는다');
  assert.equal(ev.evaluate(ev.checkEvent(e).event, { entries: inbox.read(s).entries }, now).state, 'got');
});

test('늦게 들어온 기록: 기간 안에 달린 기록이 judging 구간에 반영되면 받는다. 반영 시각이 claimTo + 1일을 넘으면 세지 않는다. appliedAt 없는 옛 기록은 센다', () => {
  const e = { ...base, id: 'late-ev', goal: { type: 'stampDays', n: 1 } };   // claimTo 2027-03-28
  const late = d => run(kst('2027-03-05'), { appliedAt: d });
  const s1 = onboarded({ runs: [late('2027-03-20T10:00:00+09:00')] });
  assert.equal(ev.sync(s1, { now: new Date('2027-03-20T10:00:00+09:00'), builtIn: [e] }).added.length, 1, 'judging 구간');
  const evt = ev.checkEvent(e).event;
  assert.equal(ev.eventRuns(evt, [late('2027-03-29T23:59:00+09:00')]).length, 1, 'claimTo + 1일(자정 넘긴 반영의 여유)');
  assert.equal(ev.eventRuns(evt, [late('2027-03-30T00:01:00+09:00')]).length, 0, 'claimTo + 2일');
  assert.equal(ev.eventRuns(evt, [run(kst('2027-03-05'))]).length, 1, 'appliedAt 없는 옛 기록');
  const s2 = onboarded({ runs: [late('2027-03-29T09:00:00+09:00')] });
  assert.equal(ev.sync(s2, { now: new Date('2027-03-29T09:00:00+09:00'), builtIn: [e] }).added.length, 0, 'claimTo 뒤에는 판정하지 않는다');
});

test('시계: highWater는 서버 시각으로만 오른다. 뒤로 돌린 시계·앞서 있던 시계는 판정을 멈추고, 서버 시각이 없으면 폰 시계를 믿는다', () => {
  const e = { ...base, id: 'clock-ev', goal: { type: 'stampDays', n: 1 } };
  const runs = [run(kst('2027-03-05'))];
  // 서버 시각 없음: 폰 시계 그대로
  const s = onboarded({ runs });
  assert.equal(ev.clockOff(inbox.read(s), new Date('2020-01-01')), false);
  // 서버가 4월 10일이라고 말함(행사 끝) → 폰을 3월 10일로 돌려도 지금은 4월 10일로 본다 + 하루 넘게 어긋나 멈춘다
  ev.noteServerTime(s, new Date('2027-04-10T12:00:00+09:00'), new Date('2027-04-10T12:00:00+09:00'));
  const back = new Date('2027-03-10T12:00:00+09:00');
  assert.equal(ev.effectiveNow(inbox.read(s), back).toISOString(), new Date('2027-04-10T12:00:00+09:00').toISOString());
  const r = ev.sync(s, { now: back, builtIn: [e] });
  assert.deepEqual([r.paused, r.added.length], [true, 0]);
  // 반영 시각도 highWater 기준(뒤로 돌려도 작아지지 않음)
  assert.equal(ev.appliedStamp(s, back), new Date('2027-04-10T12:00:00+09:00').toISOString());
  // 더 이른 서버 시각은 highWater를 내리지 않는다
  ev.noteServerTime(s, new Date('2027-03-01T00:00:00+09:00'), new Date('2027-03-01T00:00:00+09:00'));
  assert.equal(inbox.read(s).highWater, new Date('2027-04-10T12:00:00+09:00').toISOString());
  // 앞서 있던 시계: 받을 때 폰이 서버보다 이틀 앞
  const ahead = onboarded({ runs });
  ev.noteServerTime(ahead, new Date('2027-03-05T12:00:00+09:00'), new Date('2027-03-07T12:00:00+09:00'));
  assert.equal(ev.sync(ahead, { now: new Date('2027-03-07T12:00:00+09:00'), builtIn: [e] }).paused, true);
  // 시계가 돌아오면 이어서 센다
  ev.noteServerTime(ahead, new Date('2027-03-08T12:00:00+09:00'), new Date('2027-03-08T12:00:10+09:00'));
  const ok = ev.sync(ahead, { now: new Date('2027-03-08T12:00:10+09:00'), builtIn: [e] });
  assert.deepEqual([ok.paused, ok.added.length], [false, 1]);
  // 하루 안쪽 어긋남은 그대로 센다
  assert.equal(ev.clockOff({ highWater: '2027-03-08T03:00:00Z', clock: { server: '2027-03-08T03:00:00Z', phone: '2027-03-08T15:00:00Z' } }, new Date('2027-03-08T15:00:00Z')), false);
});

const feedOf = (events, updated = '2027-03-01T09:00:00+09:00', notices = []) => ({ format: 1, updated, events, notices });

test('원격 목록: format·옛 파일·줄 단위 버리기·10개 상한', () => {
  const s = onboarded();
  assert.equal(ev.acceptFeed(s, { format: 2, updated: '2027-03-01', events: [] }).ok, false);
  assert.equal(ev.acceptFeed(s, { format: 1, events: [] }).ok, false, 'updated 없음');
  const res = ev.acceptFeed(s, feedOf([{ ...base, id: 'good' }, { ...base, id: 'bad', reward: ['head-beanie-ivory'] }, { ...base, id: 'bad2', perf: true }]),
    { now: new Date('2027-03-01T10:00:00+09:00') });
  assert.equal(res.ok, true);
  assert.deepEqual(res.dropped.map(d => [d.id, d.why]), [['bad', 'reward'], ['bad2', 'perf']]);
  assert.deepEqual(inbox.read(s).feed.data.events.map(e => e.id), ['good']);
  assert.equal(ev.acceptFeed(s, feedOf([], '2027-02-20T09:00:00+09:00')).why, 'older', '옛 파일 다시 쓰기 막기');
  assert.deepEqual(inbox.read(s).feed.data.events.map(e => e.id), ['good']);
  const many = Array.from({ length: 12 }, (_, i) => ({ ...base, id: 'e' + i }));
  assert.equal(ev.checkFeed(feedOf(many)).events.length, 10);
  // 공지: 바깥 링크·상점으로 가기 막기, 300자
  const notices = ev.checkFeed(feedOf([], undefined, [
    { id: 'n1', from: '2027-03-01', to: '2027-03-03', level: 'sheet', title: '점검', body: '새벽 2시~4시', go: 'contests' },
    { id: 'n2', from: '2027-03-01', to: '2027-03-03', level: 'list', title: '할인', body: '코디 세트', go: 'shop' },
    { id: 'n3', from: '2027-03-01', to: '2027-03-03', level: 'list', title: '링크', body: 'x', go: 'https://example.com' },
    { id: 'n4', from: '2027-03-01', to: '2027-03-03', level: 'list', title: '긴 글', body: '가'.repeat(301) },
  ])).notices;
  assert.deepEqual(notices.map(x => x.id), ['n1']);
  ev.clearFeed(s);
  assert.equal(inbox.read(s).feed, null, '끄면 사본을 지운다');
  assert.equal(inbox.read(s).feedUpdated, '2027-03-01T00:00:00.000Z', '옛 파일 막기 기준은 남긴다');
});

test('2-5: 처음 본 규칙 고정. 문구만 바뀐 판은 다시 들어오지 않고, 어렵게 바꾼 값·보상 바꾸기는 무시, 쉽게·늘리기만 받는다', () => {
  const s = onboarded({ runs: ['02', '04'].map(d => run(kst('2027-03-' + d))) });
  const now = new Date('2027-03-05T12:00:00+09:00');
  ev.acceptFeed(s, feedOf([{ ...base, id: 'rule-ev' }]), { now });
  ev.sync(s, { now, builtIn: [] });
  assert.deepEqual(inbox.read(s).rules['rule-ev'].goal, { type: 'stampDays', n: 3 });
  // 어렵게(n 4)·보상 바꾸기·기간 줄이기 → 무시
  ev.acceptFeed(s, feedOf([{ ...base, id: 'rule-ev', rev: 2, goal: { type: 'stampDays', n: 4 }, reward: ['outfit-forest'], runTo: '2027-03-10', text: { ...base.text, name: '새 이름' } }], '2027-03-05T09:00:00+09:00'), { now });
  ev.sync(s, { now, builtIn: [] });
  let list = ev.eventList(inbox.read(s), { builtIn: [], now });
  assert.deepEqual([list[0].goal.n, list[0].reward[0], list[0].runTo, list[0].text.name], [3, 'outfit-cherry-pink', '2027-03-14', '새 이름'], '문구는 새 것');
  // 쉽게(n 2) + 늘리기(runTo 3-21) → 받는다
  ev.acceptFeed(s, feedOf([{ ...base, id: 'rule-ev', rev: 3, goal: { type: 'stampDays', n: 2 }, runTo: '2027-03-21', claimTo: '2027-04-04' }], '2027-03-06T09:00:00+09:00'), { now });
  const { added } = ev.sync(s, { now, builtIn: [] });
  list = ev.eventList(inbox.read(s), { builtIn: [], now });
  assert.deepEqual([list[0].goal.n, list[0].runTo, list[0].claimTo], [2, '2027-03-21', '2027-04-04']);
  assert.equal(added.length, 1, '쉬워진 조건으로 채움');
  // 문구만 바꾼 판(rev 4): 같은 id라 다시 들어오지 않는다
  ev.acceptFeed(s, feedOf([{ ...base, id: 'rule-ev', rev: 4, goal: { type: 'stampDays', n: 2 }, runTo: '2027-03-21', text: { ...base.text, done: '두 번 달렸어요' } }], '2027-03-07T09:00:00+09:00'), { now });
  assert.equal(ev.sync(s, { now, builtIn: [] }).added.length, 0);
  assert.equal(inbox.read(s).entries.length, 1);
});

test('취소된 행사는 새 진행을 세지 않고, 이미 들어온 선물은 그대로 둔다. 앱 행사와 같은 id면 조건·보상은 앱 쪽, 문구는 원격', () => {
  const s = onboarded({ runs: ['02', '04', '09'].map(d => run(kst('2027-03-' + d))) });
  const now = new Date('2027-03-10T12:00:00+09:00');
  ev.acceptFeed(s, feedOf([{ ...base, id: 'cancel-ev', cancelled: true }]), { now });
  assert.equal(ev.sync(s, { now, builtIn: [] }).added.length, 0);
  assert.equal(ev.board(s, { now, builtIn: [] }).list.length, 0, '행사 칸에서 내린다');
  const local = { ...base, id: 'mine' };
  ev.acceptFeed(s, feedOf([{ ...base, id: 'mine', goal: { type: 'stampDays', n: 1 }, reward: ['outfit-forest'], text: { ...base.text, name: '원격 이름' } }], '2027-03-02T09:00:00+09:00'), { now });
  const [mine] = ev.eventList(inbox.read(s), { builtIn: [local], now });
  assert.deepEqual([mine.goal.n, mine.reward[0], mine.text.name], [3, 'outfit-cherry-pink', '원격 이름']);
  ev.sync(s, { now, builtIn: [local] });
  ev.acceptFeed(s, feedOf([{ ...base, id: 'mine', cancelled: true }], '2027-03-03T09:00:00+09:00'), { now });
  ev.sync(s, { now, builtIn: [local] });
  assert.ok(inbox.read(s).entries.some(e => e.id === 'event:mine'), '받은 것은 남는다');
});

test("'all' 모두에게 선물: 기간 안에 앱을 열면 들어오고, joinedBefore 전에 처음 설정을 마친 사람만", () => {
  const sorry = { id: 'sorry-2027-03-02', rev: 1, kind: 'all', runFrom: '2027-03-02', runTo: '2027-03-31', joinedBefore: '2027-03-02', reward: ['frame-thanks'], perf: false,
    text: { name: '기다려 주셔서 고마워요', desc: '점검으로 불편을 드렸어요.', done: '3월 2일 점검 때 함께해 주셨어요' } };
  const now = new Date('2027-03-05T12:00:00+09:00');
  const old = onboarded();
  const { added } = ev.sync(old, { now, builtIn: [sorry] });
  assert.deepEqual(added.map(e => [e.from, e.items[0], e.note]), [['all', 'frame-thanks', '모두에게 드리는 선물']]);
  const late = onboarded({ profile: { joinedAt: '2027-03-03T09:00:00+09:00' } });
  assert.equal(ev.sync(late, { now, builtIn: [sorry] }).added.length, 0, '점검 뒤에 가입한 사람');
  assert.equal(ev.sync(onboarded(), { now: new Date('2027-04-01T12:00:00+09:00'), builtIn: [sorry] }).added.length, 0, 'runTo 뒤에는 들어오지 않는다');
});

test('공지: 날짜 안·판 범위 안만 보이고, 14일 넘은 사본은 쓰지 않는다', () => {
  const s = onboarded();
  ev.acceptFeed(s, feedOf([], '2027-03-01T09:00:00+09:00', [
    { id: 'n1', from: '2027-03-01', to: '2027-03-03', level: 'sheet', title: '점검', body: '새벽 점검' },
    { id: 'old-app', from: '2027-03-01', to: '2027-03-03', level: 'list', title: '업데이트', body: '새 판', maxApp: 'v0' },
  ]), { now: new Date('2027-03-01T10:00:00+09:00') });
  const box = inbox.read(s);
  assert.deepEqual(ev.activeNotices(box, new Date('2027-03-02T10:00:00+09:00')).map(n => n.id), ['n1']);
  assert.deepEqual(ev.activeNotices(box, new Date('2027-03-04T10:00:00+09:00')), []);
});

test('받기를 끄면(clearFeed) 어긋난 서버·폰 시각 짝을 비워 판정이 다시 돈다. highWater는 남아 뒤로 돌린 시계는 계속 막는다', () => {
  const s = onboarded();
  ev.noteServerTime(s, new Date('2027-03-01T00:00:00Z'), new Date('2027-03-05T00:00:00Z'));   // 폰이 4일 앞
  assert.equal(ev.clockOff(inbox.read(s), new Date('2027-03-05T00:00:00Z')), true);
  ev.clearFeed(s);
  assert.equal(ev.clockOff(inbox.read(s), new Date('2027-03-05T00:00:00Z')), false);
  assert.equal(ev.clockOff(inbox.read(s), new Date('2027-02-20T00:00:00Z')), true, '뒤로 돌린 시계');
});
