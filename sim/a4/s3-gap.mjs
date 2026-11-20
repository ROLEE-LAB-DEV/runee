// sim/a4/s3-gap.mjs — 간극: 시작한 지 1~208주인 러너가 어떻게 벌어지고 붙나, 등급에 닿는 주, 주마다 자라는 양.
// 돌리기: node sim/a4/s3-gap.mjs  (약 1분)
import { writeFileSync } from 'node:fs';
import { expectedTime } from '../../engine/lib/race.js';
import { credits, weeklyViews, statObject, MODELS } from './model.mjs';
import { schedule, DAY0, MIXED } from './runners.mjs';

const r1 = (n) => Math.round(n * 10) / 10;
const r2 = (n) => Math.round(n * 100) / 100;
const WEEKS = 208;
const MARKS = [1, 4, 8, 12, 26, 52, 78, 104, 156, 208];
const SCHEDULES = [
  { name: '주 1회 × 30분', freq: 1, minutes: 30 },
  { name: '주 2회 × 30분', freq: 2, minutes: 30 },
  { name: '주 3회 × 35분', freq: 3, minutes: 35 },
  { name: '주 4회 × 35분', freq: 4, minutes: 35 },
  { name: '매일 × 30분', freq: 7, minutes: 30 },
  { name: '주 4회 × 45분(빠름 섞음)', freq: 4, minutes: 45, mix: MIXED },
];
const GRADES = [4, 10, 20, 30, 40, 50];     // 최고 기본기 평균 문턱(2~7등급). 앞 넷은 외형 단계와 같다
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

const out = { table: [], grades: [], weeklyGain: [], catchup: [] };
const keep = {};
for (const sch of SCHEDULES) {
  const credit = credits(schedule({ ...sch, weeks: WEEKS }));
  // 쉬지 않는 일정에서는 '나'(slow80)가 '가'(form12)와 같다. slow80raw = 곡선 끝을 눕히지 않은 것
  for (const key of ['now', 'form12', 'slow80raw']) {
    const w = weeklyViews(credit, MODELS[key], WEEKS, DAY0);
    keep[sch.name + '|' + key] = w;
    const hit = w.findIndex((v) => v && Math.max(...v.stat) >= 99.95);
    (out.cap ??= []).push({ schedule: sch.name, model: key, firstStatAt100: hit < 0 ? null : hit,
      maxStat104: r1(Math.max(...w[104].stat)), maxStat208: r1(Math.max(...w[208].stat)), avg208: r1(w[208].statAvg) });
    out.table.push({ schedule: sch.name, model: key, at: Object.fromEntries(MARKS.map((k) => [k, {
      stat: r1(w[k].statAvg), peak: r1(w[k].peakAvg), form: r1(w[k].formAvg),
      t5k: mmss(expectedTime(statObject(w[k].stat), undefined, 'river-5k')) }])) });
    if (key === 'form12') {
      out.grades.push({ schedule: sch.name, weeks: GRADES.map((t) => { const i = w.findIndex((v) => v && v.peakAvg >= t); return i < 0 ? null : i; }) });
      out.weeklyGain.push({ schedule: sch.name, gain: Object.fromEntries([2, 4, 8, 12, 26, 52, 104, 156].map((k) => [k, r2(w[k].statAvg - w[k - 1].statAvg)])) });
    }
  }
}
// 따라잡기: 지금 시작한 주 4회 러너가, 이미 N주 달린 주 3회 러너의 몸 평균 몇 %에 언제 닿나(둘 다 계속 달림)
const fast = keep['주 4회 × 35분|form12'], vet = keep['주 3회 × 35분|form12'];
for (const head of [26, 52, 104]) {
  const reach = (ratio) => { for (let k = 1; k + head <= WEEKS; k++) if (fast[k].statAvg >= ratio * vet[k + head].statAvg) return k; return null; };
  out.catchup.push({ veteranHeadStartWeeks: head, to80: reach(0.8), to90: reach(0.9), to95: reach(0.95),
    gapAtStart: r1(vet[head].statAvg - 10), gapAfter52: head + 52 <= WEEKS ? r1(vet[head + 52].statAvg - fast[52].statAvg) : null });
}
writeFileSync(new URL('./results/s3.json', import.meta.url), JSON.stringify(out, null, 1));
console.log('몸 평균(최고 기본기/폼) — 안 가·나(폼 12)');
for (const t of out.table.filter((x) => x.model === 'form12')) console.log(t.schedule, MARKS.map((k) => `${k}주 ${t.at[k].stat}(${t.at[k].peak}/${t.at[k].form}) ${t.at[k].t5k}`).join(' | '));
console.log('\n지금 규칙'); for (const t of out.table.filter((x) => x.model === 'now')) console.log(t.schedule, MARKS.map((k) => `${k}주 ${t.at[k].stat}`).join(' | '));
console.log('\n등급 문턱', GRADES.join('·'), '에 닿는 주'); for (const x of out.grades) console.log(x.schedule, x.weeks.join(' · '));
console.log('\n한 주에 자라는 몸 평균'); for (const x of out.weeklyGain) console.log(x.schedule, JSON.stringify(x.gain));
console.log('\n능력치 하나가 100에 닿는 주 / 104주·208주의 가장 높은 능력치 / 208주 평균');
for (const c of out.cap) console.log(c.schedule, c.model, c.firstStatAt100, c.maxStat104, c.maxStat208, c.avg208);
console.log('\n따라잡기'); for (const c of out.catchup) console.log(JSON.stringify(c));
