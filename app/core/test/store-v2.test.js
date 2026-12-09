// 개발 5차 가(2026-11-20): 저장 형식 2판 옮기기, 시작 몫, 컨디션 빼기, 완주 선물 원장, 견본 기록.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as engine from '../../../engine/index.js';
import { applyRunToStore, refreshBody } from '../app.js';
import { migrate, STORE_VERSION, versionOf } from '../migrate.js';
import { startStats, engineProfile, engineOptions, withGrowthStart, cleanBody, isBodyV2 } from '../growth-profile.js';
import * as gifts from '../gifts.js';
import { buildProfile } from '../onboarding-data.js';
import { EMPTY_STATE, activeState } from '../sample.js';

/** store와 같은 모양(get·set·transaction)의 메모리 저장소. transaction은 실패하면 아무것도 바꾸지 않는다. */
function memoryStore(init = {}) {
  let values = structuredClone(init);
  const api = {
    get: (k, fb = null) => (values[k] === undefined ? fb : structuredClone(values[k])),
    set: (k, v) => { values[k] = structuredClone(v); return v; },
    has: k => values[k] !== undefined,
    transaction(fn) {
      const draft = structuredClone(values);
      const result = fn({ get: (k, fb = null) => (draft[k] === undefined ? fb : structuredClone(draft[k])), set: (k, v) => { draft[k] = structuredClone(v); return v; } });
      values = draft;
      return result;
    },
    dump: () => structuredClone(values),
  };
  return api;
}

const at = (day, h = 7) => `2026-11-${String(day).padStart(2, '0')}T${String(h).padStart(2, '0')}:00:00+09:00`;
const run = (day, extra = {}) => ({ id: `r${day}`, startedAt: at(day), durationSec: 1800, distanceM: 5000, source: 'health', applied: true, ...extra });
const NOW = new Date('2026-11-20T12:00:00+09:00');
const sum = o => Object.values(o).reduce((s, x) => s + x, 0);

// 엔진 1.x 때의 저장 자료(옛 몸 + 컨디션)
function oldState(extra = {}) {
  return {
    app: { onboarded: true, sample: 'empty' },
    character: { id: 'me', name: '옛러너', bodyType: 'round', stage: 3, equipped: {} },
    body: { mastery: { cardio: 8.2, tempo: 15.4, endurance: 12, sprint: 7.1, legs: 9.8 }, training: { cardio: 2.6, tempo: 4.1, endurance: 3, sprint: 1.7, legs: 2.2 }, condition: 62 },
    runs: [run(10), run(12), run(14), run(16, { applied: false })],
    profile: { starterGrant: { id: 'sg_x', at: '2026-11-09T10:00:00.000Z' },
      onboarding: buildProfile({ answers: { likes: 'fast', tiresFirst: 'legs' }, bodyPick: 'slim', now: new Date('2026-11-09T10:00:00Z') }) },
    ...extra,
  };
}

test('시작 몫: 성향 lean을 합 5점, 0.1점 단위로 나눈다(A4 5장)', () => {
  assert.deepEqual(startStats({ cardio: 0.2, tempo: 0.2, endurance: 0.2, sprint: 0.2, legs: 0.2 }), { cardio: 1, tempo: 1, endurance: 1, sprint: 1, legs: 1 });
  for (const answers of [{ likes: 'long', tiresFirst: 'breath' }, { likes: 'fast', tiresFirst: 'late' }, { likes: 'hill' }, {}]) {
    const start = startStats(buildProfile({ answers }).lean);
    assert.ok(Math.abs(sum(start) - 5) < 1e-9, JSON.stringify(start));
    for (const v of Object.values(start)) { assert.ok(v >= 0 && v <= 3 + 1e-9); assert.equal(Math.round(v * 10) / 10, v); }
  }
  const fast = startStats(buildProfile({ answers: { likes: 'fast', tiresFirst: 'late' } }).lean);
  assert.ok(fast.sprint > fast.legs && fast.cardio > fast.endurance);
  assert.equal(startStats(null), null);
  assert.equal(startStats({ cardio: 'x' }), null);
});

test('시작 몫: 설문을 거치지 않은 사람도 고른 몫(각 1점, 합 5점)을 받는다(본기지 결정 11-20)', () => {
  const even = { cardio: 1, tempo: 1, endurance: 1, sprint: 1, legs: 1 };
  assert.deepEqual(engineProfile(null), { growth: { start: even } });
  assert.deepEqual(engineProfile({ starterGrant: { at: at(1) } }), { growth: { start: even } });
  assert.deepEqual(engineOptions({}, '2026-11-20T00:00:00Z'), { now: '2026-11-20T00:00:00Z', profile: { growth: { start: even } } });
  const p = withGrowthStart({ onboarding: buildProfile({ answers: {} }) });
  assert.deepEqual(engineOptions(p), { profile: { growth: { start: p.growth.start } } });
  assert.ok(!('condition' in cleanBody(engine.newBody())));
});

test('옮기기: 옛 몸을 버리고 반영한 기록과 시작 몫으로 다시 만든다. 컨디션은 남지 않는다', () => {
  const s = memoryStore(oldState());
  assert.equal(versionOf(s), 1);
  assert.equal(migrate(s, engine, { now: NOW }), true);
  const body = s.get('body');
  const profile = s.get('profile');
  assert.ok(isBodyV2(body));
  assert.ok(!('condition' in body));
  assert.deepEqual(profile.growth.start, startStats(profile.onboarding.lean));
  assert.equal(profile.joinedAt, '2026-11-09T10:00:00.000Z');
  const expected = engine.rebuildBody([run(10), run(12), run(14)], { now: NOW.toISOString(), profile: { growth: { start: profile.growth.start } } });
  const { condition, ...rest } = expected;
  assert.deepEqual(body, rest);
  assert.deepEqual(body.start, profile.growth.start);
  assert.equal(s.get('character').stage, Math.max(5, engine.stageOf(body))); // 옛 단계 3(문턱 10)은 9단계의 5(문턱 8)로 옮겨 바닥
  assert.deepEqual(s.get('gifts'), { since: NOW.toISOString(), entries: [] });
  assert.equal(s.get('app').storeVersion, STORE_VERSION);
  // 다시 열어도 다시 옮기지 않는다
  assert.equal(migrate(s, engine, { now: NOW }), false);
});

test('옮기기: 설문 전의 옛 이용자(profile 없음)도 시작 몫 각 1점, 가입일은 옮긴 날', () => {
  const s = memoryStore(oldState({ profile: undefined }));
  migrate(s, engine, { now: NOW });
  const even = { cardio: 1, tempo: 1, endurance: 1, sprint: 1, legs: 1 };
  assert.deepEqual(s.get('body').start, even);
  assert.deepEqual(s.get('profile').growth.start, even);
  assert.equal(s.get('profile').joinedAt, NOW.toISOString());
  assert.equal(engine.displayStats(s.get('body')).average >= 11, true);
});

test('옮기기: 외형 단계는 내려가지 않는다(옛 단계를 바닥으로, 내 모습 고정과 따로)', () => {
  const s = memoryStore(oldState({ character: { id: 'me', name: '옛러너', bodyType: 'round', stage: 4, equipped: {} } }));
  migrate(s, engine, { now: NOW });
  const ch = s.get('character');
  // 옛 4단계(문턱 20) → 9단계의 7단계(문턱 16)
  assert.ok(engine.stageOf(s.get('body')) < 7, '시험 자료는 새로 세면 7단계보다 낮아야 한다');
  assert.equal(ch.stageFloor, 7);
  assert.equal(ch.stage, 7);
  assert.equal(s.get('appearance'), null); // 내 모습 고정은 건드리지 않는다
  // 기록을 더 반영하거나 다시 열어도 바닥 아래로 내려가지 않는다
  applyRunToStore(s, engine, 'r16');
  assert.equal(s.get('character').stage, 7);
  refreshBody(s, engine, true, NOW);
  assert.equal(s.get('character').stage, 7);
  // 새로 센 단계가 옛 단계보다 높거나 같으면 바닥을 두지 않는다
  const low = memoryStore(oldState({ character: { id: 'me', stage: 1, equipped: {} } }));
  migrate(low, engine, { now: NOW });
  assert.equal(low.get('character').stageFloor, undefined);
  assert.equal(low.get('character').stage, engine.stageOf(low.get('body')));
});

test('옮기기: 기록이 없는 사람도 오류 없이 새 몸, 임시 계산만 있으면 옮기지 않는다', () => {
  const s = memoryStore(oldState({ runs: [] }));
  assert.equal(migrate(s, {}, { now: NOW }), false);
  assert.equal(s.get('body').condition, 62);
  assert.equal(migrate(s, engine, { now: NOW }), true);
  assert.ok(isBodyV2(s.get('body')));
  assert.equal(engine.displayStats(s.get('body')).average, 11);
  // 처음 쓰는 사람(EMPTY_STATE)은 이미 2판
  assert.equal(EMPTY_STATE.app.storeVersion, STORE_VERSION);
  assert.ok(!('condition' in EMPTY_STATE.body));
});

test('옮긴 뒤 성장 반영: 시작 몫을 엔진에 넘기고 한 번에 저장한다(컨디션 없음)', () => {
  const s = memoryStore(oldState());
  migrate(s, engine, { now: NOW });
  const start = s.get('profile').growth.start;
  const res = applyRunToStore(s, engine, 'r16');
  assert.ok(res && !res.pending);
  const body = s.get('body');
  assert.deepEqual(body.start, start);
  assert.ok(!('condition' in body));
  for (const v of Object.values(res.gains)) assert.ok(v >= 0, '시작 몫을 빼먹으면 변화가 음수가 된다');
  assert.equal(s.get('runs').find(r => r.id === 'r16').applied, true);
  assert.equal(applyRunToStore(s, engine, 'r16'), null);
  // 앱을 다시 열 때의 다시 계산도 같은 시작 몫을 쓴다
  refreshBody(s, engine, true, NOW);
  assert.deepEqual(s.get('body').start, start);
  assert.ok(!('condition' in s.get('body')));
});

test('원장: 같은 kind + key는 한 번만, pity는 마지막 값, 가입일 앞은 없음, 늦게 온 기록은 날짜 순서로', () => {
  const joinedAt = '2026-11-10T01:00:00.000Z'; // 한국 시간 11-10
  let ledger = [];
  let pity = engine.newGiftPity();
  const days = ['2026-11-12', '2026-11-11', '2026-11-09', '2026-11-10'];
  const todo = gifts.pendingKeys(days, ledger, joinedAt);
  assert.deepEqual(todo, ['2026-11-10', '2026-11-11', '2026-11-12']); // 11-09는 가입일 앞
  for (const key of todo) {
    const g = engine.rollGift({ userId: 'me', kind: 'daily', key, grades: { shoes: 0, top: 0, accessory: 0 }, pity: gifts.lastPity(ledger) ?? pity });
    ({ ledger } = gifts.add(ledger, g, NOW));
    pity = g.pity;
  }
  assert.equal(ledger.length, 3);
  assert.deepEqual(gifts.lastPity(ledger), pity);
  for (const e of ledger) assert.deepEqual(Object.keys(e).sort(), ['items', 'key', 'kind', 'odds', 'openedAt', 'pity', 'version']);
  // 같은 날을 다시 넣어도 그대로
  const again = engine.rollGift({ userId: 'me', kind: 'daily', key: '2026-11-11', grades: { shoes: 0, top: 0, accessory: 0 }, pity });
  const r = gifts.add(ledger, again, NOW);
  assert.equal(r.added, false);
  assert.equal(r.ledger.length, 3);
  // 같은 날짜라도 종류가 다르면 따로(주간 선물의 key는 월요일)
  const weekly = engine.rollGift({ userId: 'me', kind: 'weekly', key: '2026-11-10', grades: { shoes: 0, top: 0, accessory: 0 }, pity });
  assert.equal(gifts.add(ledger, weekly, NOW).added, true);
  // 늦게 들어온 기록(11-13)만 새로 받는다
  assert.deepEqual(gifts.pendingKeys([...days, '2026-11-13'], ledger, joinedAt), ['2026-11-13']);
  // 가입일을 모르면 주지 않는다
  assert.deepEqual(gifts.pendingKeys(days, [], null), []);
  // 모양이 틀린 선물은 넣지 않는다, 겹친 저장 자료는 처음 것만
  assert.throws(() => gifts.add(ledger, { kind: 'daily', key: '11-13', items: [] }), RangeError);
  assert.equal(gifts.normalize([...ledger, ledger[0], { kind: 'x' }]).length, 3);
});

test('원장: store에 잠그면 껐다 켜도 같은 내용(같은 날 두 번 안 줌)', () => {
  const s = memoryStore({ gifts: [] });
  const g = engine.rollGift({ userId: 'me', kind: 'daily', key: '2026-11-18', grades: { shoes: 1, top: 0, accessory: 0 }, pity: engine.newGiftPity() });
  assert.equal(gifts.lock(s, g, NOW), true);
  assert.equal(gifts.lock(s, g, NOW), false);
  const saved = JSON.parse(JSON.stringify(s.dump()));
  const reopened = memoryStore(saved);
  assert.deepEqual(gifts.read(reopened), gifts.read(s));
  assert.equal(gifts.read(reopened).length, 1);
  assert.equal(gifts.dayKey('2026-11-17T15:30:00Z'), '2026-11-18'); // 한국 자정 뒤
  assert.ok(gifts.readSince(s)); // 처음 잠글 때 시작일이 적힌다
});

test('원장 시작일: 가입일이 더 일러도 원장을 처음 만든 날 앞의 달린 날은 몰아 주지 않는다', () => {
  const s = memoryStore({ gifts: [] }); // 옛 목록 모양
  const since = gifts.ensureSince(s, new Date('2026-11-20T03:00:00Z'));
  assert.equal(since, '2026-11-20T03:00:00.000Z');
  assert.deepEqual(s.get('gifts'), { since, entries: [] });
  assert.equal(gifts.ensureSince(s, new Date('2026-12-01T00:00:00Z')), since); // 한 번 적으면 그대로
  const from = gifts.startAt('2026-10-01T00:00:00.000Z', since);
  assert.equal(from, since);
  assert.deepEqual(gifts.pendingKeys(['2026-11-12', '2026-11-19', '2026-11-20', '2026-11-21'], gifts.read(s), from), ['2026-11-20', '2026-11-21']);
  assert.equal(gifts.startAt('2026-11-25T00:00:00.000Z', since), '2026-11-25T00:00:00.000Z'); // 가입이 늦으면 가입일부터
  assert.equal(gifts.startAt(null, since), null);
});

test('견본: 손 입력 표시가 없고, 새 몸 모양에 시작 몫과 성장이 들어 있다', () => {
  const s = activeState(engine);
  assert.ok(s.runs.every(r => r.recordingMethod !== 'manual' && r.source !== 'manual'));
  assert.ok(isBodyV2(s.body));
  assert.ok(!('condition' in s.body));
  assert.deepEqual(s.body.start, s.profile.growth.start);
  assert.ok(engine.displayStats(s.body).average > 11);
  assert.equal(s.app.storeVersion, STORE_VERSION);
  assert.ok(s.profile.joinedAt);
  assert.deepEqual(s.gifts.entries, []);
  assert.ok(gifts.sinceOf(s.gifts));
  assert.ok(s.history.length > 0);
});

test('기록 판정(run-eligibility): 엔진이 성장에서 빼는 기록과 같고, 값이 없는 옛 기록은 달리기로 본다', async () => {
  const { isRecordedRun } = await import('../run-eligibility.js');
  const base = { id: 'e1', startedAt: at(18), durationSec: 1800, distanceM: 5000, source: 'health' };
  const cases = [
    [{}, true], [{ activity: 'run' }, true], [{ activity: 'treadmill' }, true], [{ recordingMethod: 'active' }, true],
    [{ recordingMethod: 'auto' }, true], [{ recordingMethod: 'unknown' }, true],
    [{ source: 'manual' }, false], [{ recordingMethod: 'manual' }, false], [{ activity: 'walk' }, false], [{ activity: 'other' }, false],
  ];
  for (const [extra, expected] of cases) {
    const r = { ...base, ...extra };
    assert.equal(isRecordedRun(r), expected, JSON.stringify(extra));
    const grew = Object.values(engine.applyRun(null, r, []).gains).some(v => v > 0);
    assert.equal(grew, expected, '엔진 판정과 어긋남: ' + JSON.stringify(extra));
  }
  assert.equal(isRecordedRun(null), false);
});
