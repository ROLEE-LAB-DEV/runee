// 지난 기록 여러 개를 한 장으로 요약하는 계산, 웹 빌드 정보(404 없이 "웹 판").
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { summarizeBatch, biggest } from '../growth-batch.js';
import { readBuildInfo, buildLabel, _resetBuildInfoCache } from '../build-info.js';

const KEYS = ['cardio', 'tempo', 'endurance', 'sprint', 'legs'];
const run = (id, at, extra = {}) => ({ id, startedAt: at, ...extra });

test('능력치별 오른 양을 더하고, 기간·손 입력·합친 기록·한도를 센다', () => {
  const results = [
    { gains: { cardio: 0.4, tempo: 0.2 }, sweat: 10 },
    { gains: { cardio: 0.3, sprint: 0.5 }, sweat: 12, capped: { day: true } },
    { gains: {}, sweat: 0 },
  ];
  const runs = [
    run('a', '2026-10-01T06:00:00+09:00'),
    run('b', '2026-10-15T06:00:00+09:00', { mergedFrom: [{ id: 'x' }] }),
    run('c', '2026-11-10T06:00:00+09:00', { recordingMethod: 'manual' }),
  ];
  const sum = summarizeBatch(results, runs, { statKeys: KEYS, parts: {
    before: { cardio: { base: 1, form: 0 } }, after: { cardio: { base: 1.5, form: 0.7 } } } });
  assert.equal(sum.count, 3);
  assert.equal(sum.gains.cardio, 0.7);
  assert.equal(sum.gains.sprint, 0.5);
  assert.equal(sum.total, 1.4);
  assert.equal(sum.sweat, 22);
  assert.equal(sum.manual, 1);
  assert.equal(sum.merged, 1);
  assert.equal(sum.capped, 1);
  assert.match(sum.capLine, /기록과 인증은 그대로 저장돼요/);
  assert.doesNotMatch(sum.capLine, /상점|결제|구매/);
  assert.deepEqual(sum.form, { base: 0.5, form: 0.7 });
  assert.equal(sum.days, 41);
  assert.deepEqual(biggest(sum.gains), { stat: 'cardio', value: 0.7 });
});

test('단계가 오른 것은 처음 단계에서 마지막 단계로, 한도 없으면 안내 줄도 없다', () => {
  const sum = summarizeBatch([
    { gains: { cardio: 1 }, stageUp: { from: 1, to: 2 }, ladder: { leagueUp: true } },
    { gains: { cardio: 1 }, stageUp: { from: 2, to: 3 } },
  ], [run('a', '2026-11-01T06:00:00+09:00'), run('b', '2026-11-02T06:00:00+09:00')], { statKeys: KEYS });
  assert.deepEqual(sum.stageUp, { from: 1, to: 3 });
  assert.equal(sum.leagueUp, true);
  assert.equal(sum.capLine, null);
  assert.equal(sum.form, null);
});

test('웹에서는 빌드 정보가 없어 "웹 판"이고, 파일 요청도 하지 않는다', async () => {
  _resetBuildInfoCache();
  const info = await readBuildInfo();
  assert.equal(info, null);
  assert.equal(buildLabel(info), '웹 판');
});
