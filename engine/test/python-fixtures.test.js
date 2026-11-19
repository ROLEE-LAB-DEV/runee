import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { applyRun, battle, checkRun, rebuildBody, STAT_KEYS } from '../index.js';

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
    for (const type of ['mastery', 'training']) {
      for (const key of STAT_KEYS) approximate(actual[type][key], expected[type][key], type + '.' + key);
    }
    approximate(actual.condition, expected.condition, 'condition');
    assert.equal(actual.stage, expected.stage);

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
      assert.equal(result.notices.length, expected.notices.length);
      for (const [i, notice] of result.notices.entries()) {
        const reference = expected.notices[i];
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
    const { places } = battle({ entrants, course, seed });
    assert.deepEqual(places.map((p) => p.id), expect.places.map((p) => p.id), name + ' order');
    places.forEach((place, i) => approximate(place.timeSec, expect.places[i].timeSec, name + ' ' + place.id));
  }
});
