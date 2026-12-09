// 외형 9단계·첫 달리기 2단계·쉬면 되돌아감(2026-12-09, briefs/개발-몸9단계.md): 앱 쪽 옮기기·친구 코드·단계 계산·그림 대응.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as engine from '../../../engine/index.js';
import { applyRunToStore } from '../app.js';
import { migrate, STORE_VERSION } from '../migrate.js';
import { builtStageWithFloor, lookNext, stageWithFloor } from '../growth-profile.js';
import { makeCode, parseCode } from '../runner-code.js';
import * as milestones from '../milestones.js';
import { LOOK_FROM_OLD, OLD_LOOK_OF, STAGE_FROM_OLD, THRESHOLDS, lookFromOld, oldLookOf } from '../stage9.js';
import { STAGES } from '../../copy/terms.js';
import { artToken, ART_LEVELS } from '../../character/stage-art.js';
import * as character from '../../character/index.js';

function memoryStore(init = {}) {
  let values = structuredClone(init);
  return {
    get: (k, fb = null) => (values[k] === undefined ? fb : structuredClone(values[k])),
    set: (k, v) => { values[k] = structuredClone(v); return v; },
    has: k => values[k] !== undefined,
    transaction(fn) {
      const draft = structuredClone(values);
      const result = fn({ get: (k, fb = null) => (draft[k] === undefined ? fb : structuredClone(draft[k])), set: (k, v) => { draft[k] = structuredClone(v); return v; } });
      values = draft;
      return result;
    },
  };
}
const DAY = 86_400_000;
const T0 = Date.parse('2026-01-05T07:00:00+09:00');
const iso = day => new Date(T0 + day * DAY).toISOString();
const run = (day, minutes = 33, extra = {}) => ({ id: 'r' + day, startedAt: iso(day), durationSec: minutes * 60, distanceM: minutes * 150, source: 'health', ...extra });

test('문턱·단계 이름·옛 값 옮김 표가 엔진과 맞는다', () => {
  assert.deepEqual(THRESHOLDS, [...engine.STAGE_THRESHOLDS]);
  assert.equal(STAGES.length, 9);
  assert.deepEqual(STAGES.map(s => s.n), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  // 그림 옮김: 1→1, 5→9이고, 새 → 옛 → 새가 제자리로 돌아온다
  assert.deepEqual(LOOK_FROM_OLD, [1, 2, 4, 6, 9]);
  for (let old = 1; old <= 5; old++) assert.equal(oldLookOf(lookFromOld(old)), old);
  // 문턱 옮김: 옛 문턱(4·10·20·30) 이하에서 가장 높은 새 단계
  const oldThresholds = [0, 4, 10, 20, 30];
  STAGE_FROM_OLD.forEach((stage, i) => assert.equal(engine.stageAt(oldThresholds[i] + 1e-9), stage));
  // 9단계 그림이 오기 전에는 가장 닮은 옛 그림을 쓴다
  if (ART_LEVELS === 5) assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9].map(artToken), OLD_LOOK_OF.map(String));
  else assert.deepEqual([1, 9].map(artToken), ['L1', 'L9']);
  assert.ok(character.resolve({ look: { person: 'm' }, bodyType: 'round', stage: 9, equipped: {} }, 'stand').id.endsWith('-' + artToken(9) + '-stand'));
});

test('친구 코드: 새 코드는 옛 판이 읽는 g(옛 그림)와 9단계 l을 함께 싣고, 옛 코드(g만)는 닮은 9단계로 읽는다', () => {
  const NOW = new Date('2026-12-09T12:00:00+09:00');
  const input = stage => ({ kind: 'l', name: '시험', look: { person: 'm' }, outfit: 'basic', bodyType: 'round', stage });
  for (let stage = 1; stage <= 9; stage++) {
    const text = makeCode(input(stage), NOW);
    const body = JSON.parse(Buffer.from(text.split('-')[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
    assert.equal(body.g, oldLookOf(stage));
    assert.ok(body.g >= 1 && body.g <= 5);           // 옛 판 앱의 범위 안
    assert.equal(body.l, stage);
    assert.equal(parseCode(text).data.stage, stage);
  }
  // 옛 판 앱이 만든 코드(l 없음): 같은 바탕 글로 만들어 본다
  const old = makeCode(input(1), NOW);
  const json = Buffer.from(old.split('-')[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
  for (let g = 1; g <= 5; g++) {
    const data = { ...JSON.parse(json), g };
    delete data.l;
    const text = JSON.stringify(data);
    let hash = 2166136261;
    for (const ch of text + 'runee-rc-1') hash = Math.imul(hash ^ ch.codePointAt(0), 16777619);
    const code = 'RC1-' + Buffer.from(text).toString('base64url') + '-' + (hash >>> 0).toString(36).padStart(6, '0').slice(-6);
    assert.equal(parseCode(code).data.stage, lookFromOld(g));
  }
});

test('저장 3판 옮기기: 단계는 같은 문턱으로, 내 모습 고정·친구 사본은 닮은 그림으로, 단계 오름 기록도 옮긴다. 내려가는 사람은 없다', () => {
  const NOW = new Date('2026-01-20T12:00:00+09:00');
  for (let old = 1; old <= 5; old++) {
    const s = memoryStore({
      app: { onboarded: true, storeVersion: 2 },
      profile: { joinedAt: iso(-1), growth: { start: { cardio: 1, tempo: 1, endurance: 1, sprint: 1, legs: 1 } } },
      character: { id: 'me', name: '옛', bodyType: 'round', stage: old, equipped: {} },
      runs: [run(1, 33, { applied: true }), run(3, 33, { applied: true })],
      appearance: { lockStage: old, skin: {} },
      friends: { list: [{ id: 'f1', name: '친구', stage: old }], record: {} },
      history: [{ at: iso(1), runId: 'r1', stageUp: { from: 1, to: old === 1 ? 2 : old } }],
    });
    assert.equal(migrate(s, engine, { now: NOW }), true);
    const ch = s.get('character');
    assert.ok(ch.stage >= STAGE_FROM_OLD[old - 1], `옛 ${old}단계 → ${ch.stage}`);
    assert.ok(ch.stage >= lookFromOld(old));            // 그림으로 봐도 내려가지 않는다
    assert.equal(s.get('appearance').lockStage, lookFromOld(old));
    assert.equal(s.get('friends').list[0].stage, lookFromOld(old));
    assert.deepEqual(s.get('history')[0].stageUp, { from: 1, to: STAGE_FROM_OLD[(old === 1 ? 2 : old) - 1] });
    assert.equal(s.get('app').storeVersion, STORE_VERSION);
    assert.equal(migrate(s, engine, { now: NOW }), false);   // 두 번 옮기지 않는다
  }
});

test('첫 달리기: 앱 반영 결과에 처음 2단계(first)와 다음 모습까지 어림이 온다. 기념품은 쌓은 단계로 준다', () => {
  const s = memoryStore({
    app: { onboarded: true, storeVersion: STORE_VERSION },
    profile: { joinedAt: iso(-1), growth: { start: { cardio: 1, tempo: 1, endurance: 1, sprint: 1, legs: 1 } } },
    character: { id: 'me', name: '첫', bodyType: 'round', stage: 1, equipped: {} },
    body: engine.newBody(), runs: [run(0)], wallet: { sweat: 0 }, inventory: [],
  });
  const result = applyRunToStore(s, engine, 'r0');
  assert.deepEqual(result.stageUp, { from: 1, to: 2, first: true });
  assert.equal(s.get('character').stage, 2);
  assert.equal(result.look.stage, 2);
  assert.equal(result.look.next, 3);
  assert.ok(Number.isInteger(result.look.runs) && result.look.runs >= 1 && result.look.runs <= 12, '다음 모습까지 약 ' + result.look.runs + '번');
  assert.equal(result.look.resting, false);
  // 레이스 킷(7)·레이스 기념 패치(9)는 아직
  assert.ok(!milestones.grant(s, { stage: 2 }).some(id => id === 'outfit-race' || id === 'patch-race-day'));
});

test('쉬면 보이는 단계만 내려가고(쌓은 단계·바닥은 그대로), 다시 달린 날 한 단계 돌아오며 back으로 알린다', () => {
  const runs = Array.from({ length: 30 }, (_, w) => [1, 3, 5].map(d => run(w * 7 + d, 33, { id: `w${w}d${d}` }))).flat();
  const last = 29 * 7 + 5;
  const profile = { growth: { start: { cardio: 1, tempo: 1, endurance: 1, sprint: 1, legs: 1 } } };
  const body = engine.rebuildBody(runs, { now: iso(last + 75), profile });
  const ch = { stage: 1 };
  assert.equal(builtStageWithFloor(engine, body, ch), 8);
  assert.equal(stageWithFloor(engine, body, ch), 6);
  // 옛 판에서 옮겨 온 바닥(stageFloor)이 있어도 쉼으로 내려간 칸 수만큼 뺀다
  assert.equal(stageWithFloor(engine, body, { stageFloor: 9 }), 7);
  assert.equal(builtStageWithFloor(engine, body, { stageFloor: 9 }), 9);
  // 앱 반영: 돌아온 첫 달리기
  const back = last + 75;
  const s = memoryStore({
    app: { onboarded: true, storeVersion: STORE_VERSION }, profile,
    character: { id: 'me', name: '쉼', bodyType: 'slim', stage: 6, equipped: {} },
    body, runs: [...runs.map(r => ({ ...r, applied: true })), run(back, 33, { id: 'back' })], wallet: { sweat: 0 }, inventory: [],
  });
  const result = applyRunToStore(s, engine, 'back');
  assert.deepEqual(result.stageUp, { from: 6, to: 7, back: true });
  assert.equal(result.look.resting, true);
  assert.equal(result.look.rate, 3);
  const next = lookNext(engine, body, s.get('body'));
  assert.equal(next.stage, 7);
});

test('10분이 안 된 첫 달리기: 결과 창에 "10분 넘게 달린 날, 처음으로 모습이 바뀌어요" 한 줄, 2단계 이상이면 없음(2026-12-09)', async () => {
  const { needsFirstLookLine } = await import('../../run/lib/look-compare.js');
  const { LOOK } = await import('../../copy/ko.js');
  assert.equal(LOOK.firstLater, '10분 넘게 달린 날, 처음으로 모습이 바뀌어요');
  const profile = { joinedAt: iso(-1), growth: { start: { cardio: 1, tempo: 1, endurance: 1, sprint: 1, legs: 1 } } };
  const mk = minutes => memoryStore({
    app: { onboarded: true, storeVersion: STORE_VERSION }, profile,
    character: { id: 'me', name: '짧', bodyType: 'round', stage: 1, equipped: {} },
    body: engine.newBody(), runs: [run(0, minutes)], wallet: { sweat: 0 }, inventory: [],
  });
  // 3분: 기본기는 쌓이지만 1단계 그대로 → 한 줄을 보인다
  const short = mk(3);
  const r = applyRunToStore(short, engine, 'r0');
  assert.equal(r.stageUp, null);
  assert.equal(short.get('body').stamped, false);
  assert.equal(short.get('character').stage, 1);
  assert.equal(needsFirstLookLine(short.get('body'), engine), true);
  // 몸 변화 끄기·내 모습 고정이면 보이지 않는다
  assert.equal(needsFirstLookLine(short.get('body'), engine, { settings: { bodyChangeVisible: false } }), false);
  assert.equal(needsFirstLookLine(short.get('body'), engine, { appearance: { lockStage: 1 } }), false);
  // 33분: 2단계가 되니 한 줄은 없다(대신 처음 ↔ 지금 비교)
  const long = mk(33);
  assert.deepEqual(applyRunToStore(long, engine, 'r0').stageUp, { from: 1, to: 2, first: true });
  assert.equal(needsFirstLookLine(long.get('body'), engine), false);
  // 예전 몸 자료(stamped 없음)는 묻지 않는다
  assert.equal(needsFirstLookLine({ ...engine.newBody(), stamped: undefined }, engine), false);
});
