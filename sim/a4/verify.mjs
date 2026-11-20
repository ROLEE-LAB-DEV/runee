// sim/a4/verify.mjs — 채택안('나', slow80)이 engine.rebuildBody(엔진 2.0)와 같은 값을 내는지 확인.
// 엔진 2.0 전에는 'now' 안을 옛 엔진과 견줬다. 더 촘촘한 대조는 make-fixtures.mjs + engine/test/a4-model.test.js.
import * as engine from '../../engine/index.js';
import { credits, evolve, view, MODELS } from './model.mjs';
import { schedule, endOfWeek, MIXED } from './runners.mjs';
import { dateLabel } from '../../engine/lib/dates.js';

let worst = 0;
const cases = [
  { freq: 4, minutes: 35, weeks: 60, seed: 'v1' },
  { freq: 2, minutes: 30, weeks: 60, seed: 'v2', pauses: [[20, 26]] },
  { freq: 7, minutes: 60, weeks: 40, seed: 'v3', mix: MIXED },
  { freq: 3, minutes: 45, weeks: 70, seed: 'v4', pauses: [[10, 13], [40, 52]], skip: 0.2 },
];
for (const c of cases) {
  const runs = schedule(c);
  const credit = credits(runs);
  for (const week of [1, 3, 8, 21, 27, 39, 53, 60].filter((w) => w <= c.weeks)) {
    const lastDay = endOfWeek(week);
    const mine = view(evolve(credit, MODELS.slow80, { lastDay }));
    const body = engine.rebuildBody(runs, { now: dateLabel(lastDay) });
    const m = Object.values(body.mastery), b = Object.values(body.base), t = Object.values(body.training);
    for (let s = 0; s < 5; s++) worst = Math.max(worst, Math.abs(m[s] - mine.peak[s]), Math.abs(b[s] - mine.base[s]), Math.abs(t[s] - mine.form[s]));
  }
}
console.log('엔진과의 최대 차이:', worst.toExponential(2), worst < 1e-9 ? '→ 일치' : '→ 불일치!');
if (worst >= 1e-9) process.exit(1);
