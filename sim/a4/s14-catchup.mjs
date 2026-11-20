// sim/a4/s14-catchup.mjs — 사용자 쟁점 1: "더 열심히 달리면 격차가 줄어드나".
// 먼저 시작한 사람(위)과 나중에 시작한 사람(아래)이 저마다의 일정으로 계속 달릴 때 몸 평균 차이가 어떻게 변하나.
// 돌리기: node sim/a4/s14-catchup.mjs  (약 1분)
import { writeFileSync } from 'node:fs';
import { credits, weeklyViews, MODELS } from './model.mjs';
import { schedule, DAY0, E2_MIX, MIXED } from './runners.mjs';

const r1 = (n) => Math.round(n * 10) / 10;
const WEEKS = 320;
const pool = [1, 1, 1, 1, 1];
const SCH = {
  '주 1회 × 30분': { freq: 1, minutes: 30 },
  '주 2회 × 30분': { freq: 2, minutes: 30 },
  '주 3회 × 35분': { freq: 3, minutes: 35 },
  '주 4회 × 35분': { freq: 4, minutes: 35 },
  '주 5회 × 40분': { freq: 5, minutes: 40 },
  '매일 × 45분': { freq: 7, minutes: 45 },
  '매일 × 45분(빠름 섞음)': { freq: 7, minutes: 45, mix: MIXED },
};
const VARIANTS = {
  '채택안(나, 곡선 끝 35점부터 눕힘)': MODELS.slow80v3,
  '지금 엔진': MODELS.now,
  '곡선을 더 일찍 눕힘(25점부터, 최대 70)': { ...MODELS.slow80v3, soft: { from: 25, span: 45 } },
};
const curves = {};
const weekly = {};
for (const [name, s] of Object.entries(SCH)) {
  const c = credits(schedule({ ...s, weeks: WEEKS }));
  // 주당 얻는 경험치(다섯 능력치 합, 한도 적용 뒤): 40~60주 평균
  let xp = 0, n = 0;
  for (const [date, day] of c.days) { const wk = Math.floor((date - DAY0) / 7); if (wk >= 40 && wk < 60) { const ratio = c.weeks.get(DAY0 + wk * 7)?.ratio ?? 1; xp += day.xp.reduce((a, b) => a + b, 0) * ratio; n++; } }
  weekly[name] = r1(xp / 20);
  curves[name] = {};
  for (const [vname, model] of Object.entries(VARIANTS)) curves[name][vname] = weeklyViews(c, model, WEEKS, DAY0, vname === '지금 엔진' ? {} : { pool }).map((v) => v ? v.statAvg : 10 + (vname === '지금 엔진' ? 0 : 1));
}
const PAIRS = [
  ['주 3회 × 35분', '주 3회 × 35분'],          // 같은 운동
  ['주 3회 × 35분', '주 4회 × 35분'],
  ['주 3회 × 35분', '주 5회 × 40분'],
  ['주 3회 × 35분', '매일 × 45분'],
  ['주 2회 × 30분', '주 4회 × 35분'],
  ['주 5회 × 40분', '매일 × 45분(빠름 섞음)'],
  ['매일 × 45분', '매일 × 45분'],              // 둘 다 한도 가까이
];
const out = { weeklyXp: weekly, pairs: [], split: [] };
for (const [vname] of Object.entries(VARIANTS)) for (const [up, low] of PAIRS) for (const head of [26, 52, 104]) {
  const U = curves[up][vname], Lw = curves[low][vname];
  const gapAt = (k) => U[head + k] - Lw[k];                 // 아래 사람이 k주 달렸을 때의 차이
  const g0 = U[head] - Lw[0];
  let half = null, oneCell = null, pass = null;
  for (let k = 1; head + k < WEEKS; k++) {
    const g = gapAt(k);
    if (half === null && g <= g0 / 2) half = k;
    if (oneCell === null && g <= 2) oneCell = k;
    if (pass === null && g <= 0) { pass = k; break; }
  }
  out.pairs.push({ variant: vname, upper: up, lower: low, head, gap0: r1(g0), gap26: r1(gapAt(26)), gap52: r1(gapAt(52)), gap104: r1(gapAt(104)), gap156: head + 156 < WEEKS ? r1(gapAt(156)) : null,
    weeksToHalf: half, weeksToOneCell: oneCell, weeksToPass: pass });
}
// 같은 자리에서 갈라질 때: 1년을 주 3회로 같이 달린 두 사람, 한 사람만 일정을 바꾼다
for (const [vname, model] of Object.entries(VARIANTS)) for (const [name, s] of [['주 5회 × 40분으로', { freq: 5, minutes: 40 }], ['매일 × 45분으로', { freq: 7, minutes: 45 }], ['주 1회 × 30분으로', { freq: 1, minutes: 30 }]]) {
  const base = schedule({ freq: 3, minutes: 35, weeks: 160 });
  const changed = [...schedule({ freq: 3, minutes: 35, weeks: 52 }), ...schedule({ ...s, weeks: 160, from: 52 })];
  const opt = vname === '지금 엔진' ? {} : { pool };
  const a = weeklyViews(credits(base), model, 160, DAY0, opt), b = weeklyViews(credits(changed), model, 160, DAY0, opt);
  out.split.push({ variant: vname, change: name, lead4: r1(b[56].statAvg - a[56].statAvg), lead8: r1(b[60].statAvg - a[60].statAvg), lead13: r1(b[65].statAvg - a[65].statAvg), lead26: r1(b[78].statAvg - a[78].statAvg), lead52: r1(b[104].statAvg - a[104].statAvg), lead104: r1(b[156].statAvg - a[156].statAvg),
    formLead8: r1(b[60].formAvg - a[60].formAvg) });
}
writeFileSync(new URL('./results/s14.json', import.meta.url), JSON.stringify(out, null, 1));
console.log('주당 얻는 경험치(다섯 능력치 합, 한도 뒤):', JSON.stringify(weekly));
for (const v of Object.keys(VARIANTS)) {
  console.log('\n=== ' + v);
  for (const p of out.pairs.filter((x) => x.variant === v)) console.log(`위 ${p.upper} (${p.head}주 먼저) / 아래 ${p.lower} | 차이 ${p.gap0} → 26주 ${p.gap26} → 1년 ${p.gap52} → 2년 ${p.gap104} → 3년 ${p.gap156 ?? '-'} | 절반 ${p.weeksToHalf ?? '-'}주 · 한 칸(2점) 안 ${p.weeksToOneCell ?? '-'}주 · 앞지름 ${p.weeksToPass ?? '-'}주`);
  for (const s of out.split.filter((x) => x.variant === v)) console.log(`1년 같이 달린 뒤 한 사람만 ${s.change} | 앞선 점수 4주 ${s.lead4} · 8주 ${s.lead8}(그중 폼 ${s.formLead8}) · 13주 ${s.lead13} · 26주 ${s.lead26} · 1년 ${s.lead52} · 2년 ${s.lead104}`);
}
