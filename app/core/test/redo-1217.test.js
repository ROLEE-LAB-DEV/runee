import { createHash } from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as engine from '../../../engine/index.js';
import { readRun } from '../../../engine/lib/runs.js';
import { applyRunToStore, refreshBody } from '../app.js';
import { makeBackup, readBackup, restoreBackup } from '../backup.js';
import { migrate, STORE_VERSION } from '../migrate.js';
import { grantGifts } from '../gift-grant.js';
import { make as makeGoals, TARGET_CHOICES } from '../goals.js';
import { bodyInputKey, builtStageWithFloor, lookProgressShown, rebuildFromRuns, rebuildStoredBody,
  stageWithLookFloor } from '../growth-profile.js';
import { deleteRun } from '../run-delete.js';
import { growthRun, replayGrowthRun } from '../run-growth-replay.js';
import { FAST_RULE } from '../../run/lib/fast-segments.js';
import { checkRunQuietly } from '../../run/lib/notices.js';
import { growthSummary } from '../../run/lib/growth-summary.js';
import { growthMoment } from '../../run/lib/growth-moment.js';

const first = '2026-12-07', second = '2026-12-14';
const at = (day, time = '21:00') => new Date(day + 'T' + time + ':00+09:00');
const close = at('2026-12-22', '12:00');
const dayMs = 86400000;
const run = (id, date, min = 10, extra) => ({ id, startedAt: date + ':00+09:00',
  durationSec: 60 * min, distanceM: 150 * min, applied: true, ...extra });
const waiting = r => ({ ...r, applied: false, pending: true });
const wed = run('수', '2026-12-09T18:00');
const fri = run('금', '2026-12-11T18:00');
const walk = run('걷기', '2026-12-13T23:50', 10, { activity: 'walk' });
const mon = run('월', '2026-12-14T00:05');
const later = run('월둘', '2026-12-14T00:25');
const tue = run('화', '2026-12-15T18:00');
const minuteGoal = { type: 'minutes', n: 60 };

function account(runs = [], target = TARGET_CHOICES[0], day = first) {
  const joinedAt = at(day, '09:00').toISOString();
  const data = { app: { onboarded: true, storeVersion: STORE_VERSION }, runs,
    profile: { joinedAt, userId: 'runner' }, character: { name: '새벽', stage: 1 },
    gifts: { since: joinedAt, entries: [] } };
  const s = {
    get: (k, fb) => structuredClone(data[k] ?? fb),
    set(k, v) { if (v === undefined) delete data[k]; else data[k] = structuredClone(v); },
    keys: () => Object.keys(data),
    transaction(fn) { return fn(this); },
    clearAll() { for (const k of this.keys()) this.set(k, undefined); },
  };
  makeGoals(s).setTarget(target, new Date(joinedAt));
  return s;
}
function restore(backup, now = close) {
  const s = account();
  restoreBackup(s, engine, readBackup(JSON.stringify(backup)), { now });
  return s;
}
function oldBackup(s) {
  const backup = makeBackup(s, { includeRoute: true });
  for (const r of backup.data.runs) { r.route = null; delete r.pace; }
  return backup;
}
const point = (t, m, extra) => ({ lat: m * 180 / (Math.PI * 6371000), lon: 127, t, ...extra });
const split = (i, total = 6000, half = 4200) => ({
  id: '기록' + i, startedAt: new Date(+at('2026-01-01', '19:00') + 2 * i * dayMs).toISOString(),
  durationSec: 2700, distanceM: total, applied: true,
  route: [point(0, 0), point(1350, half), point(2700, total)],
});
const apply = (s, r, now = close) => applyRunToStore(s, engine, r.id, { now });
const append = (s, ...runs) => s.set('runs', [...s.get('runs'), ...runs]);

// ㉱ 자정·끊김·차량·걷기·가입 전·삭제·고도도 성장 입력이 같아야 몸과 바닥이 그대로다.
test('B1 복원 뒤 성장과 바닥', () => {
  const car = run('차량', '2026-12-10T19:00', 20, { fastRule: FAST_RULE, fastSec: 200,
    fastSegments: [{ from: 600, to: 800 }], elapsedSec: 1400, distanceM: 3000,
    route: [point(0, 0), point(600, 1800), point(800, 4800), point(1400, 6000)] });
  const cut = run('끊김', '2026-12-08T19:00', 30, { climbM: 123, zones: [3, 7, 10, 5, 5],
    route: [point(0, 0), point(600, 1500), point(1200, 4000, { segBreak: true }), point(1800, 5250)] });
  const s = account([{ ...split(0), past: true, applied: false, startedAt: '2026-12-05T19:00:00+09:00' },
    cut, car, { ...cut, id: '삭제', startedAt: '2026-12-11T19:00:00+09:00' },
    { ...cut, id: '밤', startedAt: '2026-12-12T23:55:00+09:00' },
    { ...walk, route: [point(0, 0), point(600, 1300)] }, mon, { ...tue, runCadenceShare: 0.1 }]);
  deleteRun(s, '삭제', close);
  s.set('character', { name: '새벽', stage: 8 });
  rebuildStoredBody(s, engine, close);
  assert.ok(s.get('character').lookFloor);
  const backup = makeBackup(s);
  const saved = restore(backup);
  assert.deepEqual(saved.get('character'), s.get('character'));
  assert.deepEqual(saved.get('body'), s.get('body'));
  const runs = saved.get('runs');
  assert.equal(readRun(growthRun(runs[1])).edges[2].distance, 0);
  assert.equal(runs[2].pace.v, 2);
  assert.deepEqual(readRun(replayGrowthRun(runs[2])).edges, readRun(growthRun(car)).edges);
  assert.deepEqual(makeBackup(saved).data.runs, backup.data.runs);
  deleteRun(saved, cut.id, close);
  rebuildStoredBody(saved, engine, close);
  assert.deepEqual(saved.get('body'), s.get('body'));
});

// ㉱ 기본 백업에는 시간·거리만 남겨 지도나 인증에서 실제 길로 볼 수 없다.
test('B2 좌표 없는 백업', () => {
  const s = account([split(0)], undefined, '2026-01-01');
  const json = JSON.stringify(makeBackup(s));
  assert.doesNotMatch(json, /"(lat|lon)"\s*:/);
  assert.equal(restore(JSON.parse(json)).get('runs')[0].route, null);
  assert.deepEqual(makeBackup(s, { includeRoute: true }).data.runs, s.get('runs'));
});

// ㉱ 옛 파일은 구간이 없으므로 총 시간과 거리로 다시 센다.
test('B3 구간 없는 옛 파일', () => {
  const saved = restore(oldBackup(account([mon, tue])));
  assert.deepEqual(saved.get('body'), rebuildFromRuns(engine, [mon, tue], saved.get('profile'), close));
});

// ㉱ 시간은 차례대로 기록 안에 있고 거리는 첫 점 0부터 유한한 음이 아닌 수여야 한다.
test('B4 잘못된 구간 거절', () => {
  const b = makeBackup(account([mon]));
  for (const pace of [null, {}, [], [[0, 0]], [[0, 0], [1, -1]], [[0, 2], [1, 1]],
    [[0, 0], [601, 10]], [[2, 0], [1, 1]], [[0, 0], [1, 11]], [[0, 0], [1, 2, 3]]]) {
    b.data.runs[0].pace = pace;
    assert.throws(() => readBackup(JSON.stringify(b)), /읽지 못했어요/);
  }
});

// ㉱ 대기 기록도 반영할 때 원래 구간 속도를 써야 첫 성장량이 같다.
test('B5 복원한 대기 기록 반영', () => {
  const r = waiting(split(0, 3500, 2850));
  const s = account([r], undefined, '2026-01-01');
  const now = at('2026-01-01');
  const saved = restore(makeBackup(s), now);
  assert.deepEqual(apply(saved, r, now).gains, apply(s, r, now).gains);
  assert.deepEqual(saved.get('body'), s.get('body'));
});

const weekly = s => s.get('gifts').entries.filter(e => e.kind === 'weekly');
const keys = s => weekly(s).map(e => e.key);
const grant = (s, now = close) => grantGifts(s, engine, { now });
const settle = s => makeGoals(s).settle(s.get('runs'), close);

// (가·나) 두 조각은 하나라서 앞에 걷기가 붙어도 이미 받은 뒷주 선물만 남는다.
test('G1 10분과 20분 뒤 늦은 걷기', () => {
  const piece = run('뒤', '2026-12-14T00:15', 20);
  const s = account([wed, mon, piece, tue]);
  grant(s);
  const paid = weekly(s);
  append(s, waiting(walk));
  apply(s, walk);
  assert.deepEqual(keys(s), [second]);
  assert.deepEqual(weekly(s), paid);
  assert.deepEqual(new Set(paid[0].runIds), new Set([mon.id, piece.id, tue.id]));
});

// (라) 정산 당시 월·화로 채웠으므로 월요일이 옮겨져도 뒷주 하나다.
test('G2 정산 뒤 지급 전 반영', () => {
  const s = account([walk, waiting(mon), later, tue]);
  assert.equal(settle(s), 1);
  apply(s, mon);
  grant(s);
  assert.deepEqual(keys(s), [second]);
});

// (다·라) 앞 주 수·금과 뒷주 월·화는 서로 다른 묶음이라 두 개다.
test('G3 각자 채운 두 주', () => {
  const s = account([tue, later, waiting(mon), walk, fri, wed]);
  assert.equal(settle(s), 2);
  const saved = restore(makeBackup(s));
  apply(saved, mon);
  grant(saved);
  assert.deepEqual(keys(saved), [first, second]);
  assert.deepEqual(new Set(weekly(saved)[0].runIds), new Set([wed.id, fri.id]));
});

// (가 우선) 00:15에 끝나고 00:25에 이은 10분·30분은 한 묶음이어서 두 주로 나누지 못한다.
test('G4 주 60분에 10분 부족, 한 묶음', () => {
  const s = account([run('수', '2026-12-09T18:00', 50), walk, mon,
    waiting(run('월둘', '2026-12-14T00:25', 30)), run('화', '2026-12-15T18:00', 30)], minuteGoal);
  assert.equal(settle(s), 2);
  apply(s, later);
  grant(s);
  assert.deepEqual(keys(s), [first]);
});

// (다) 16분 띄운 30분 기록은 따로 쓰므로 앞 주 50+10분, 뒷주 30+30분이다.
test('G5 주 60분에 10분 부족, 별도 묶음', () => {
  const s = account([run('수', '2026-12-09T18:00', 50), walk, mon,
    waiting(run('월둘', '2026-12-14T00:31', 30)), run('화', '2026-12-15T18:00', 30)], minuteGoal);
  assert.equal(settle(s), 2);
  apply(s, later);
  assert.deepEqual(keys(s), [first, second]);
});

// (라) 화·수 5분씩은 화요일 도장 하나로 유지돼 월요일과 함께 두 날이다.
test('G6 화요일 23시 55분과 수요일 0시 5분', () => {
  const s = account([walk, waiting(mon), run('앞', '2026-12-15T23:55', 5), run('뒤', '2026-12-16T00:05', 5)]);
  assert.equal(settle(s), 1);
  grant(s);
  assert.deepEqual(keys(s), []);
  apply(s, mon);
  assert.deepEqual(keys(s), [second]);
});

// (가·다) 번호 없는 3.2 원장은 원래 주에 지급한 경우만 막고 독립된 수·금은 인정한다.
test('G7 3.2 원장과 3.3 날짜 이동', () => {
  for (const paid of [false, true]) {
    const s = account([wed, walk, mon, tue]);
    if (paid) s.set('gifts', { ...s.get('gifts'), entries: [{ kind: 'weekly', key: second, items: [] }] });
    grant(s);
    assert.deepEqual(keys(s), [paid ? second : first]);
    append(s, fri);
    grant(s);
    assert.deepEqual(keys(s), paid ? [second, first] : [first]);
  }
});

// (가·다) 양쪽 월요일이 다 옮겨져도 수요일 하나로는 부족하고 목요일이 와야 앞 주를 준다.
test('G8 양쪽 주 경계와 합치기', () => {
  const s = account([run('전', '2026-12-06T23:50', 10, { activity: 'walk' }),
    run('첫월', '2026-12-07T00:05'), wed, mon, tue], undefined, '2026-12-01');
  grant(s);
  s.set('runs', s.get('runs').map(r => r.id === mon.id ? { ...mon, id: '합침', mergedFrom: [{ id: mon.id }] } : r));
  append(s, waiting(walk));
  apply(s, walk);
  assert.deepEqual(keys(s), [second]);
  append(s, run('목', '2026-12-10T18:00'));
  grant(s);
  assert.deepEqual(keys(s), [second, first]);
});

// (다) 15·16일로 이미 채운 뒤 들어온 월요일은 지급에 쓰지 않았으므로 앞 주에 쓴다.
test('G9 지급 뒤 새로 온 월요일', () => {
  const s = account([wed, tue, run('다음수', '2026-12-16T08:00')]);
  grant(s);
  append(s, walk, mon);
  grant(s);
  assert.deepEqual(keys(s), [second, first]);
});

// (마) 앞 주가 끝나고 28일이 지나면 새 지급은 없고 직전까지는 준다.
test('G10 늦은 지급 마감', () => {
  const end = +at('2027-01-11', '00:00');
  for (const delta of [-1, 0]) {
    const s = account([wed, fri]);
    settle(s);
    grant(s, new Date(end + delta));
    assert.deepEqual(keys(s), delta ? [first] : []);
  }
});

// (다) 경계 이동 없는 주 2~4회는 변경 전 HEAD 4f3b486b와 일일·주간 지급 수가 모두 같다.
test('G11 보통 기록 360가지', () => {
  let seed = 1217;
  const roll = n => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) >>> 8) % n;
  const counts = [];
  for (let i = 0; i < 360; i++) {
    const runs = [];
    for (let week = 0; week < 2; week++) {
      const days = new Set(), n = 2 + roll(3);
      while (days.size < n) days.add(roll(7));
      for (const d of days) {
        const min = 18 + roll(48);
        runs.push({ id: String(runs.length), applied: true, durationSec: min * 60, distanceM: min * 150,
          startedAt: new Date(+at(first, '19:00') + (week * 7 + d) * dayMs).toISOString() });
      }
    }
    const s = account(runs, TARGET_CHOICES[i % 6]);
    const all = grant(s);
    counts.push((all.length - weekly(s).length) * 10 + weekly(s).length);
  }
  assert.equal(createHash('sha256').update(counts.join('')).digest('hex'), 'f79733e2c9b7881204ed26dda6e29c8d2516956804708e8820622d790b66a0d9');
});

function tester(runs, floor, stage = floor, extra) {
  const s = account(runs, undefined, '2026-01-01');
  s.set('character', { name: '새벽', stage, stageFloor: floor, stageEngine: engine.VERSION, ...extra });
  return s;
}
const stages = s => [s.get('character').stage, builtStageWithFloor(engine, s.get('body'), s.get('character'))];
const training = n => Array.from({ length: n }, (_, i) => split(i));
const start = at('2026-01-01');

// 옛 바닥은 계산과 같아도 지켜야 하므로 35회 뒤 두 백업 모두 외형·기념품 7이다.
test('F1 계산과 같은 바닥', () => {
  const s = tester(training(35), 7);
  const now = at('2026-03-10');
  rebuildStoredBody(s, engine, now);
  assert.equal(engine.stageOf(s.get('body')), 7);
  for (const b of [makeBackup(s), oldBackup(s)]) assert.deepEqual(stages(restore(b, now)), [7, 7]);
  assert.deepEqual(restore(makeBackup(s), now).get('body'), s.get('body'));
});

// 옛 바닥은 계산보다 낮아도 보존돼 구간 없는 파일로 4가 1로 다시 계산돼도 최소 3이다.
test('F2 계산보다 낮은 바닥', () => {
  const s = tester(Array.from({ length: 16 }, (_, i) => split(i, 3500, 2850)), 3, 4);
  const now = at('2026-01-31');
  rebuildStoredBody(s, engine, now);
  assert.equal(engine.stageOf(s.get('body')), 4);
  assert.deepEqual(stages(restore(oldBackup(s), now)), [3, 3]);
});

// 12월 9일 결정대로 도장 뒤 28일과 그 뒤 20일은 유지하고 49일째 하락, 첫 복귀에 한 단계다.
test('F3 7단계에서 쉬고 돌아오기', () => {
  const s = tester(training(35), 7);
  const last = at('2026-03-10');
  for (const [days, expected] of [[0, 7], [28, 7], [48, 7], [49, 6]]) {
    rebuildStoredBody(s, engine, new Date(+last + days * dayMs));
    assert.deepEqual(stages(s), [expected, 7]);
  }
  const back = waiting(run('복귀', '2026-04-29T19:00', 30));
  append(s, back);
  apply(s, back, at('2026-04-29'));
  assert.deepEqual(stages(s), [7, 7]);
});

// 계산 단계가 바닥보다 낮아도 복귀 첫 도장에 6에서 7로 되찾는다.
test('F4 15회 뒤 3월 21일 복귀', () => {
  const s = tester(training(15), 7);
  refreshBody(s, engine, true, at('2026-03-20'));
  assert.deepEqual(stages(s), [6, 7]);
  const back = waiting(run('복귀', '2026-03-21T19:00', 30));
  append(s, back);
  apply(s, back, at('2026-03-21'));
  assert.deepEqual(stages(s), [7, 7]);
});

// 계산값이 1까지 내려가도 옛 바닥은 21일마다 계속 낮아지고, 첫 도장에는 한 칸만 되찾는다.
test('F5 긴 쉼과 앱 시작', t => {
  const s = tester(training(1), 7);
  const now = new Date(+start + 91 * dayMs);
  s.set('body', rebuildFromRuns(engine, s.get('runs'), s.get('profile'), now));
  const key = bodyInputKey(s, engine, now);
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => key, setItem() {} } });
  t.after(() => { if (old) Object.defineProperty(globalThis, 'localStorage', old); else delete globalThis.localStorage; });
  refreshBody(s, engine, true, now);
  assert.deepEqual(stages(s), [4, 7]);
  assert.equal(stageWithLookFloor(engine, s.get('body'), s.get('character'), s.get('runs'), s.get('profile'), now), 4);
  const back = waiting(run('복귀', '2026-04-03T19:00', 30));
  append(s, back);
  apply(s, back, at('2026-04-03'));
  assert.deepEqual(stages(s), [5, 7]);
  assert.deepEqual(stages(restore(makeBackup(s), at('2026-04-03'))), [5, 7]);
});

// 2판 4단계는 7로 옮기고 70일 쉰 외형만 5로 낮춰야 직접 옮기기와 복원이 같다.
test('F6 옛 저장 옮기기와 복원', () => {
  const s = tester(training(1), 4);
  s.set('app', { onboarded: true, storeVersion: 2 });
  const now = new Date(+start + 70 * dayMs);
  const b = makeBackup(s);
  assert.ok(migrate(s, engine, { now }));
  assert.deepEqual(stages(s), [5, 7]);
  assert.deepEqual(stages(restore(b, now)), [5, 7]);
});

// 같은 바닥을 한 번만 적용해 다음 모습·고정·기념품은 높은 쪽, 대결 몸은 계산값이다.
test('F7 두 바닥과 화면 기준', () => {
  for (const [old, updated] of [[7, 5], [5, 7]]) {
    const s = tester(training(1), old, 7, { lookFloor: { stage: updated, day: '2026-01-01' } });
    rebuildStoredBody(s, engine, start);
    assert.deepEqual(stages(s), [7, 7]);
    const progress = lookProgressShown(engine, s.get('body'), s.get('character'));
    assert.equal(progress.stage, 7);
    assert.equal(progress.next, engine.STAGE_THRESHOLDS[6]);
    const now = new Date(+start + 70 * dayMs);
    rebuildStoredBody(s, engine, now);
    assert.deepEqual(stages(s), [5, 7]);
    assert.deepEqual(s.get('body'), rebuildFromRuns(engine, s.get('runs'), s.get('profile'), now));
  }
});

// 같은 판에서 다시 세도 바닥이 없으면 저장된 단계에 끌리지 않고 엔진을 따른다.
test('F8 바닥 없는 같은 판', () => {
  const s = tester(training(1), undefined, 7);
  for (let i = 0; i < 2; i++) {
    rebuildStoredBody(s, engine, start);
    assert.deepEqual(stages(s), [2, 2]);
    assert.deepEqual(lookProgressShown(engine, s.get('body'), s.get('character')), engine.lookProgress(s.get('body')));
  }
});

const hasFirst = result => result.notices.some(n => n.code === 'first-record');
const a = waiting(run('먼저', '2026-12-14T19:00', 20));
const b = waiting(run('뒤', '2026-12-14T19:19', 30));
function alerts(runs) {
  const s = account(runs);
  return runs.map(r => hasFirst(apply(s, r)));
}

// 인정 0인 느린 기록은 첫 성장 자리를 쓰지 않으므로 다음 기록에서 한 번이다.
test('N1 걷기 뒤 첫 성장', () => {
  assert.deepEqual(alerts([{ ...a, distanceM: 1000 }, waiting(tue)]), [false, true]);
});

// 겹침으로 첫 기록이 엔진에서 밀려도 이미 얻은 성장이 있어 한 번이다.
test('N2 1분 겹침', () => {
  assert.deepEqual(alerts([a, b]), [true, false]);
});

// 반영 결과의 빈 알림도 확정값이므로 미리 계산한 첫 기록을 결과 제목에 되살리지 않는다.
test('N3 달리기 탭 결과 제목', () => {
  const s = account([a, b]);
  apply(s, a);
  const recent = s.get('runs').filter(r => r.applied);
  const preview = checkRunQuietly({ store: s, engine }, b, recent);
  const result = apply(s, b);
  const summary = growthSummary(result, { preview, run: b });
  const moment = growthMoment(result, { distanceM: b.distanceM, firstRecord: hasFirst(summary) });
  assert.doesNotMatch(moment.title, /첫 기록/);
  assert.equal(hasFirst(summary), false);
});

// 1·3일의 성장 내역이 남아 5일에는 구간 없는 옛 파일에서도 처음이 아니다.
test('N4 옛 파일 뒤 알림', () => {
  const runs = [waiting(split(0, 2500, 2050)), waiting(split(1, 3500, 2850))];
  const s = account(runs, undefined, '2026-01-01');
  assert.ok(hasFirst(apply(s, runs[0], start)));
  apply(s, runs[1], at('2026-01-03'));
  const saved = restore(oldBackup(s), at('2026-01-03'));
  const next = waiting(run('새로', '2026-01-05T19:00', 30));
  append(saved, next);
  assert.equal(hasFirst(apply(saved, next, at('2026-01-05'))), false);
});

// 1-2 뒤늦은 옛 기록과 3-12 첫날 이어 달린 둘째 조각은 이미 첫 성장이 있어 알리지 않는다.
test('N5 뒤늦은 기록과 이어 달리기', () => {
  assert.deepEqual(alerts([waiting(tue), a]), [true, false]);
  assert.deepEqual(alerts([a, waiting(run('이어', '2026-12-14T19:25', 15))]), [true, false]);
});

// 계정을 비우면 예전 성장 내역도 없어 새 첫 기록에서 다시 한 번이다.
test('N6 계정 초기화', () => {
  const s = account([a]);
  assert.ok(hasFirst(apply(s, a)));
  s.clearAll();
  const fresh = account([b]);
  for (const k of fresh.keys()) s.set(k, fresh.get(k));
  assert.ok(hasFirst(apply(s, b)));
});

// (라) 정산 때 21일을 20일로 센 사실도 보존해야 양 끝 월요일이 모두 앞날로 가도 두 날이다.
test('G12 정산한 주의 양 끝 월요일', () => {
  const s = account([walk, waiting(mon), later,
    run('다음일', '2026-12-20T23:50', 10, { activity: 'walk' }), run('다음월', '2026-12-21T00:05')]);
  assert.equal(settle(s), 1);
  apply(s, mon);
  assert.deepEqual(keys(s), [second]);
});

// (라·가) 처음에는 뒷주만 확정됐으므로 뒤늦게 채운 앞 주가 같은 묶음을 먼저 가져갈 수 없다.
test('G13 먼저 확정된 주 우선', () => {
  const s = account([wed, walk, waiting(mon), later, tue]);
  assert.equal(settle(s), 1);
  apply(s, mon);
  assert.deepEqual(keys(s), [second]);
});

// (라) 날짜를 따로 남기기 전 저장도 옮겨진 월요일을 제자리로 돌리면 두 날이다.
test('G14 날짜 목록 없는 옛 정산', () => {
  const s = account([walk, mon, tue]);
  s.set('goals', { ...s.get('goals'), achievedWeeks: [second], settled: [first, second], achieved: 1 });
  grant(s);
  assert.deepEqual(keys(s), [second]);
});

// 지운 달리기도 성장 계산에 남으므로 첫 알림은 다음 달리기에 다시 나오지 않는다.
test('N7 첫 달리기 삭제', () => {
  const s = account([a, waiting(tue)]);
  assert.ok(hasFirst(apply(s, a)));
  deleteRun(s, a.id, close);
  assert.equal(hasFirst(apply(s, tue)), false);
});

// 구간이 사라져 도장도 없어진 옛 파일은 첫 복귀에 쉼 전체를 잊지 않고 4에서 5로 돌아온다.
test('F9 도장이 사라진 옛 파일에서 복귀', () => {
  const s = restore(oldBackup(tester([split(0, 3500, 2850)], 7)), at('2026-04-02'));
  assert.deepEqual(stages(s), [4, 7]);
  const back = waiting(run('복귀', '2026-04-03T19:00'));
  append(s, back);
  const result = apply(s, back, at('2026-04-03'));
  assert.deepEqual(stages(s), [5, 7]);
  assert.equal(result.stageUp.back, true);
  assert.equal(result.look.stage, 5);
  assert.equal(result.look.next, 6);
});
