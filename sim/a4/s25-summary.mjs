// sim/a4/s25-summary.mjs — 낮은 칸 조사(2026-12-15) 정리: s25-gift-*.json(칸별 선물 운·품질 차)을
//   s25-stay.json(생활 러너가 칸마다 머문 날)로 무게를 주어 "이용자가 실제로 겪는 평균"을 낸다.
// A안(리그 1 = 칸 0~3 무료 선물은 맞는 종류만): 그 칸의 선물 운 차 = 품질 차. B안: 품질 덤 절반. A+B: 둘 다.
// 돌리기: node sim/a4/s25-summary.mjs → results/s25-summary.json
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

const dir = new URL('./results/', import.meta.url);
const r2 = (n) => Math.round(n * 100) / 100;
const mean = (a) => a.reduce((t, n) => t + n, 0) / a.length;
const rows = readdirSync(dir).filter((f) => /^s25-gift-.+\.json$/.test(f)).flatMap((f) => JSON.parse(readFileSync(new URL(f, dir))).rows);
const LEAGUE1 = (c) => c <= 3;
const metric = {
  luck: (r) => r.luckGap,
  quality: (r) => r.qualityGap,
  luckA: (r) => LEAGUE1(r.cell) ? r.qualityGap : r.luckGap,
  luckB: (r) => r.luckGapHalf,
  qualityB: (r) => r.qualityGapHalf,
  luckAB: (r) => LEAGUE1(r.cell) ? r.qualityGapHalf : r.luckGapHalf,
};
const cells = [...new Set(rows.map((r) => r.cell))].sort((a, b) => a - b);
const byCell = Object.fromEntries(cells.map((c) => {
  const rs = rows.filter((r) => r.cell === c);
  const o = { n: rs.length };
  for (const [k, f] of Object.entries(metric)) { o[k] = r2(mean(rs.map(f))); o[k + 'Max'] = r2(Math.max(...rs.map(f))); }
  o.luckTopNormal = r2(rs.find((r) => r.spot === '위' && r.body === '보통 몸')?.luckGap ?? NaN);
  return [c, o];
}));
const stay = JSON.parse(readFileSync(new URL('s25-stay.json', dir)));
const weighted = {};
for (const [name, p] of Object.entries(stay.people)) {
  const w = {};
  for (const span of [56, 182]) {
    const counts = {};
    for (const [cell] of p.days.slice(0, span)) if (byCell[cell]) counts[cell] = (counts[cell] ?? 0) + 1;
    const total = Object.values(counts).reduce((t, n) => t + n, 0);
    w[span === 56 ? '첫 8주' : '26주'] = Object.fromEntries(Object.keys(metric).map((k) => [k, r2(Object.entries(counts).reduce((t, [c, n]) => t + n * byCell[c][k], 0) / total)]));
  }
  weighted[name] = w;
}
const plain = Object.fromEntries(Object.keys(metric).map((k) => [k, r2(mean(cells.map((c) => byCell[c][k])))]));
const out = { cells: byCell, plainMeanOverCells: plain, weighted };
writeFileSync(new URL('s25-summary.json', dir), JSON.stringify(out, null, 1));
console.log('칸 | 운 평균/최대 | 품질 평균/최대 | A안 운 | B안 운/품질 | A+B 운 | 위 보통 몸 운');
for (const c of cells) { const o = byCell[c]; console.log(`${c} | ${o.luck}/${o.luckMax} | ${o.quality}/${o.qualityMax} | ${o.luckA} | ${o.luckB}/${o.qualityB} | ${o.luckAB} | ${o.luckTopNormal}`); }
console.log('칸 평균', JSON.stringify(plain));
for (const [n, w] of Object.entries(weighted)) console.log(n, JSON.stringify(w));
