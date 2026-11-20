// sim/a4/make-fixtures.mjs — 엔진 대조용 사례 만들기(engine/test/a4-model.test.js 가 읽는다).
// sim/a4/model.mjs 의 '나'(slow80) 계산과 engine.rebuildBody 가 같은 값을 내는지 본다.
// 모델의 숫자를 바꾸면 다시 만든다: node sim/a4/make-fixtures.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { credits, evolve, view, MODELS } from './model.mjs';
import { schedule, record, DAY0, MIXED } from './runners.mjs';
import { dateLabel } from '../../engine/lib/dates.js';

const CASES = [
  { id: 'steady-3x', runs: schedule({ freq: 3, minutes: 35, weeks: 60, seed: 'f1', skip: 0.05 }), checks: [1, 4, 12, 26, 52, 60] },
  { id: 'rest-4w', runs: schedule({ freq: 4, minutes: 35, weeks: 70, seed: 'f2', pauses: [[30, 34]] }), checks: [30, 32, 34, 35, 38, 70] },
  { id: 'rest-12w-return', runs: schedule({ freq: 4, minutes: 35, weeks: 80, seed: 'f3', pauses: [[52, 64]] }), checks: [52, 56, 58, 60, 64, 65, 66, 68, 72, 80] },
  { id: 'rest-26w-return', runs: schedule({ freq: 3, minutes: 40, weeks: 100, seed: 'f4', pauses: [[40, 66]] }), checks: [40, 48, 56, 66, 67, 70, 76, 100] },
  { id: 'daily-mixed-long', runs: schedule({ freq: 7, minutes: 45, weeks: 150, seed: 'f5', mix: MIXED }), checks: [26, 52, 104, 150] },
  { id: 'on-off', runs: schedule({ freq: 4, minutes: 35, weeks: 60, seed: 'f6', pauses: [[10, 16], [22, 30], [40, 45]] }), checks: [10, 16, 22, 30, 31, 40, 45, 60] },
  { id: 'start-pool', runs: schedule({ freq: 2, minutes: 30, weeks: 30, seed: 'f7' }), checks: [1, 8, 30], start: { cardio: 0.3, tempo: 1.2, endurance: 2.1, sprint: 0.3, legs: 1.1 } },
  { id: 'monthly-keeps-base', runs: [...schedule({ freq: 4, minutes: 35, weeks: 30, seed: 'f8' }), ...[30, 34, 38, 42, 46].map((w) => record(w * 7 - 3, 20))], checks: [30, 38, 46, 48] },
];
const KEYS = ['cardio', 'tempo', 'endurance', 'sprint', 'legs'];
const obj = (a) => Object.fromEntries(KEYS.map((k, i) => [k, a[i]]));
const out = { model: 'slow80', made: 'sim/a4/make-fixtures.mjs', cases: [] };
for (const c of CASES) {
  const credit = credits(c.runs);
  const pool = c.start ? KEYS.map((k) => c.start[k]) : undefined;
  // 확인 시점마다 그날까지만 굴린다(엔진은 진행 중인 주의 쉬운 주 보너스를 일요일이 지난 뒤에 넣는다)
  const expected = c.checks.map((week) => {
    const lastDay = DAY0 + week * 7 - 1;
    const v = view(evolve(credit, MODELS.slow80, { lastDay, pool }));
    return { week, now: dateLabel(lastDay), mastery: obj(v.peak), base: obj(v.base), training: obj(v.form), stats: obj(v.stat), stage: v.stage };
  });
  out.cases.push({ id: c.id, start: c.start ?? null, runs: c.runs, expected });
}
mkdirSync(new URL('./fixtures/', import.meta.url), { recursive: true });
writeFileSync(new URL('./fixtures/growth-a4.json', import.meta.url), JSON.stringify(out));
console.log('사례', out.cases.length, '개, 확인 시점', out.cases.reduce((t, c) => t + c.expected.length, 0), '곳');
