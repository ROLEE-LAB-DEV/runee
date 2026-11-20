import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveSkins, themeName, canonicalSkinId, drawFrameSkin } from '../lib/skins.js';
import { themes } from '../lib/theme.js';
import { recommendedChoice, recentAverage } from '../../core/goals.js';

test('안 산 틀·테마를 고른 값은 기본으로 돌아간다', () => {
  assert.deepEqual(resolveSkins({ frame: 'frame-cloud', theme: 'frame-night-s' }, []), { frame: 'none', theme: 'default' });
  assert.deepEqual(resolveSkins({ frame: 'frame-cloud', theme: 'frame-night-s' }, [{ id: 'frame-cloud' }, { id: 'frame-night-s' }]),
    { frame: 'frame-cloud', theme: 'frame-night-s' });
  assert.deepEqual(resolveSkins(null, null), { frame: 'none', theme: 'default' });
});

test('테마 이름은 지도 그리기가 아는 이름으로 바뀐다', () => {
  assert.equal(themeName('default'), 'game');
  assert.ok(themes[themeName('frame-night-s')]);
  assert.equal(canonicalSkinId('frame-night'), 'frame-night-s');
});

test('틀 그리기: 기본·모르는 값은 아무것도 그리지 않는다', () => {
  const calls = [];
  const ctx = new Proxy({}, { get: (_, name) => (...args) => { calls.push(name); } });
  drawFrameSkin(ctx, 'none', 1080, 1920);
  drawFrameSkin(ctx, 'nope', 1080, 1920);
  assert.equal(calls.length, 0);
});

test('주간 목표 추천: 지난 4주 평균에 가장 가까운 칸', () => {
  const now = new Date('2026-11-19T12:00:00');
  assert.equal(recentAverage([], now), null);
  assert.equal(recommendedChoice([], 'days', now), null);
  // 지난 4주(10/22~11/15)에 3일 간격으로 20분씩 달린 기록 → 주 평균 약 2~3회, 약 40~60분
  const runs = [];
  for (let d = 5; d < 28; d += 3) {
    const t = new Date(now.getTime() - d * 86400000);
    t.setHours(7, 0, 0, 0);
    runs.push({ startedAt: t.toISOString(), durationSec: 20 * 60, source: 'health' });
  }
  const mondayThis = new Date('2026-11-16T00:00:00');
  const inWindow = runs.filter(r => new Date(r.startedAt) < mondayThis);
  const avg = recentAverage(inWindow, now);
  assert.ok(avg.days > 0 && avg.minutes > 0);
  assert.ok([2, 3, 4].includes(recommendedChoice(inWindow, 'days', now).n));
  assert.ok([60, 90, 120].includes(recommendedChoice(inWindow, 'minutes', now).n));
});
