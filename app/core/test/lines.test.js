import test from 'node:test';
import assert from 'node:assert/strict';
import { LINES, pickLine, timeBand } from '../lines.js';

const BANNED = /측정|부상|근력|과훈련|회복 필요|실패|놓쳤|끊겼|벌|뛰어 ?(요|봐)|달려 ?(요|봐|라)|오늘 \d+분/;

test('혼잣말: 금지 표현·지시 없음, 모든 줄이 한 문장', () => {
  for (const l of LINES) { assert.ok(!BANNED.test(l.s), l.s); assert.ok(l.s.length <= 30, l.s); }
});

test('혼잣말이 시간대·요일에 맞게 골고루 돈다', () => {
  const equipped = { shoes: 'shoes-2', top: 'top-1', accessory: 'acc-sunglasses' };
  const seen = new Set(); const perBand = {};
  for (let d = 0; d < 28; d++) for (const hour of [7, 13, 19, 23]) {
    const now = new Date(2026, 10, 1 + d, hour, 0, 0);
    const line = pickLine({ now, equipped, pet: 'pet-dog', type: 'kick', used: [], petName: '보리' });
    seen.add(line); (perBand[timeBand(now)] ??= new Set()).add(line);
    assert.ok(!line.includes('{name}'));
  }
  assert.ok(seen.size >= 15, '서로 다른 줄 ' + seen.size);
  for (const band of ['morning', 'noon', 'evening', 'night']) assert.ok(perBand[band].size >= 5, band + ' ' + perBand[band].size);
});

test('같은 날에는 같은 줄이 반복되지 않는다', () => {
  const now = new Date(2026, 10, 19, 9, 0, 0); const used = []; const got = [];
  for (let i = 0; i < 8; i++) { const l = pickLine({ now, equipped: {}, used }); used.push(l); got.push(l); }
  assert.equal(new Set(got).size, got.length);
});
