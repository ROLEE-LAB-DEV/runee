// 길과 요약 값만 잰다. 기록의 나머지 필드와 미니맵용 길은 포함하지 않는다.
import { growthRoute } from '../../engine/index.js';
import { makeHistory } from './gen.mjs';

const { runs } = makeHistory({ seed: 23, days: 1095 });
const sizes = runs.map((run) => ({
  route: run.route == null ? 0 : JSON.stringify(run.route).length,
  summary: JSON.stringify(growthRoute(run)).length,
}));

function stats(values) {
  const sorted = values.toSorted((a, b) => a - b);
  const n = sorted.length;
  const total = sorted.reduce((sum, value) => sum + value, 0);
  return {
    가운데값: (sorted[Math.floor((n - 1) / 2)] + sorted[Math.floor(n / 2)]) / 2,
    평균: Math.round(total / n * 10) / 10,
    합: total,
    '300개 환산': Math.round(total * 300 / n),
    '900개 환산': Math.round(total * 900 / n),
  };
}

function report(label, rows) {
  const route = stats(rows.map((row) => row.route));
  const summary = stats(rows.map((row) => row.summary));
  console.log(`${label} ${rows.length}개, JSON 글자 수, ${(100 * (1 - summary.합 / route.합)).toFixed(1)}% 감소`);
  console.table({ 길: route, 요약: summary });
}

report('길 있는 기록', sizes.filter((row) => row.route > 0));
report('전체 기록(길 없으면 원본 0자, 요약은 구간 없음 표시 포함)', sizes);
