import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { applyRun, battle, checkRun, rebuildBody, stageAt, STAT_KEYS } from '../index.js';
import { bend, formOf } from '../lib/body.js';

// 파이썬·sim 사례의 stage는 옛 5단계(문턱 4·10·20·30)로 적혀 있다. 그 값은 옛 문턱으로, 엔진 값은 새 9단계 문턱으로 견준다(2026-12-09).
const legacyStage = (body) => 1 + [4, 10, 20, 30].filter((t) => STAT_KEYS.reduce((s, k) => s + body.mastery[k], 0) / 5 >= t).length;
// 3.0: 2단계부터는 10분 이상 달린 날(도장 날)이 있어야 한다(body.stamped)
const newStage = (body) => body.stamped === false ? 1 : stageAt(STAT_KEYS.reduce((s, k) => s + body.mastery[k], 0) / 5);

const growthFixture = new URL('../../sim/v05/fixtures/growth.json', import.meta.url);
const battleFixture = new URL('../../sim/v04/fixtures/battle.json', import.meta.url);
function approximate(value, expected, label) {
  assert.ok(Math.abs(value - expected) <= 1e-6, label + ': ' + value + ' vs ' + expected);
}

test('Python v05 growth fixtures', { skip: !existsSync(growthFixture) }, async (t) => {
  const { zoneUnit, cases } = JSON.parse(readFileSync(growthFixture, 'utf8'));
  assert.equal(zoneUnit, 'minutes');
  assert.ok(cases.length > 0);
  for (const { id, runs, now, expected } of cases) await t.test(id, () => {
    const actual = rebuildBody(runs, { now });
    assert.deepEqual(rebuildBody(runs.toReversed(), { now }), actual);
    // 파이썬 사례는 A3까지의 식(숙련 13·(…)^0.4, 단련 최대 8, 컨디션)으로 만든 것이다.
    // A4에서 바뀐 것만 옮겨 견준다: 쌓은 기본기 = 곡선 끝을 눕힌 숙련, 폼 = 같은 평균을 새 크기로, 컨디션은 없앰.
    // 하루 경험치까지의 계산(A3)은 그대로이므로 이 대조가 그것을 지킨다. 줄어드는 규칙은 a4-model.test.js 가 본다.
    for (const key of STAT_KEYS) {
      approximate(actual.mastery[key], bend(expected.mastery[key]), 'mastery.' + key);
      const average = 40 * expected.training[key] / (7 * (8 - expected.training[key]));
      approximate(actual.training[key], formOf(average), 'training.' + key);
      assert.ok(actual.base[key] <= actual.mastery[key] + 1e-12, 'base.' + key);
    }
    assert.equal(actual.condition, 50);
    assert.equal(legacyStage(actual), expected.stage);
    assert.equal(actual.stage, newStage(actual));

    // Find the last completed accepted fixture record, which owns the Python notice list.
    const candidates = runs.filter((run) => run.source !== 'manual' &&
      Date.parse(run.startedAt) + run.durationSec * 1000 <= Date.parse(now));
    const ordered = candidates.toSorted((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
    for (const current of ordered) {
      const history = runs.filter((run) => run.id !== current.id);
      const result = applyRun(null, current, history, { now });
      if (result.capped.duplicate) continue;
      assert.deepEqual(result.body, actual);
      assert.equal(result.curve.usualMinutes, expected.usual);
      assert.equal(result.rewards.sweat, expected.sweat);
      if (expected.load !== undefined) approximate(result.recognized.load, expected.load, 'load');
      assert.deepEqual(checkRun(current, history, { now }), { notices: result.notices, curve: result.curve });
      // v05는 자정을 넘겨 이은 둘째 기록에도 첫 알림을 넣었다. 나머지 알림은 원문 그대로 비교한다.
      const notices = id === 'sunday_15_minutes' || id === 'midnight_split'
        ? expected.notices.filter(n => n.code !== 'first-record') : expected.notices;
      assert.equal(result.notices.length, notices.length);
      for (const [i, notice] of result.notices.entries()) {
        const reference = notices[i];
        const { battery, ...values } = notice.values;
        assert.equal(battery, result.curve.battery.after);
        // The Python fixture predates the 1.6 wording and battery field.
        const saved = '달린 기록과 인증은 그대로 저장돼요.';
        const text = {
          'stat-cap': reference.text + '. ' + saved,
          'day-cap': '오늘은 여기까지 자랐어요. 내일 또 자랄 수 있어요. ' + saved,
          'growth-enough': reference.text + ' ' + saved,
        }[reference.key] ?? reference.text;
        assert.deepEqual({ ...notice, values: {} }, { ...reference, text, values: {} });
        assert.doesNotMatch(notice.text, /부상|위험|측정|근력|쉬세요|줄이세요|달리세요|운동하세요/);
        if (notice.level === 2) assert.ok(notice.text.endsWith('오늘은 무리하지 마세요.'));
        if (notice.level === 3) assert.ok(notice.text.endsWith('몸 상태를 살피며 쉬어 가도 괜찮아요.'));
        assert.deepEqual(Object.keys(values).sort(), Object.keys(reference.values).sort());
        for (const [key, value] of Object.entries(values)) {
          if (typeof value === 'number') approximate(value, reference.values[key], key);
          else assert.equal(value, reference.values[key]);
        }
      }
      return;
    }
    assert.fail('No accepted fixture record');
  });
});

test('Python v04 battle fixtures', { skip: !existsSync(battleFixture) }, () => {
  const cases = JSON.parse(readFileSync(battleFixture, 'utf8'));
  assert.ok(Array.isArray(cases) && cases.length > 0);
  for (const { name, entrants, course, seed, expect } of cases) {
    // 2026-12-13부터 기본 규칙은 v2(코스마다 다른 상성). 파이썬 v04와 같은 옛 계산은 rules: 'v04'로 그대로 남아 있다.
    const { places } = battle({ entrants, course, seed, rules: 'v04' });
    assert.deepEqual(places.map((p) => p.id), expect.places.map((p) => p.id), name + ' order');
    places.forEach((place, i) => approximate(place.timeSec, expect.places[i].timeSec, name + ' ' + place.id));
  }
});
