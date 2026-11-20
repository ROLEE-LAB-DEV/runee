// sim/a4/s8-grid.mjs — 토론 2차용: "고정 칸" 사다리(제미나이 안)를 그대로 계산한다.
//   칸: 몸 평균 10~50은 2점 폭, 50~68은 1.5점 폭. 칸은 장비 뺀 지금 몸으로 정하고, 아래 경계에서 0.5점 더 내려가야 내려간다.
//   상대: 같은 칸에 고르게 퍼진 7명(그 칸의 보통 장비).
// 실험 1: 연차·빈도별 한 칸 통과 주 수와 승급 직후 약한 주
// 실험 2: 컨디션을 대결에서 뺐을 때(0) / 절반 / 지금 크기 — 주간 메달이 꾸준한 사람을 가려내나
// 실험 3: 칸 꼭대기에서 멈추기 대 계속 달려 승급하기, 12주 쉬고 돌아온 사람
// 돌리기: node sim/a4/s8-grid.mjs  (약 4분)
import { writeFileSync } from 'node:fs';
import { raceOrder } from '../../engine/lib/race.js';
import { seededRandom } from '../../engine/lib/rng.js';
import { rankedStrategies } from '../../engine/lib/strategy.js';
import { credits, evolve, view, MODELS, STATS } from './model.mjs';
import { schedule, DAY0 } from './runners.mjs';
import { gearOf, body } from './s2-winprob.mjs';

const r1 = (n) => Math.round(n * 10) / 10;
const r2 = (n) => Math.round(n * 100) / 100;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const mean = (a) => a.length ? a.reduce((t, n) => t + n, 0) / a.length : 0;
const model = MODELS.slow80;
const t0 = Date.now();
const out = {};
const POINTS = [10, 7, 5, 4, 3, 2, 1, 1], SWEAT = [10, 8, 6, 4, 4, 4, 4, 4];

// ── 칸 ──
const widthAt = (b) => b < 50 ? 2 : 1.5;
const lowerOf = (b) => b < 50 ? 10 + 2 * Math.floor((b - 10) / 2) : 50 + 1.5 * Math.floor((b - 50) / 1.5);
/** 날마다의 칸(아래 경계 값)과 그 안의 자리 p */
function cells(stat, hysteresis = 0.5) {
  const res = [];
  let low = lowerOf(stat[0]);
  for (let d = 0; d < stat.length; d++) {
    const b = stat[d];
    while (b >= low + widthAt(low)) low += widthAt(low);                       // 승급
    while (b < low - hysteresis) low -= widthAt(low - 0.01);                    // 강등(0.5점 더 내려가야)
    res.push({ low, W: widthAt(low), p: b - low });
  }
  return res;
}

// ── 표: 폭 W의 칸에서 "실효 자리" e(자리 + 장비·컨디션 몫)일 때 한 판의 순위 분포와 한 주(12판 중 좋은 10판) 점수 ──
function raceRanks(W, e, n, key) {
  const random = seededRandom('s8|' + key);
  const ranks = new Array(8).fill(0);
  const scores = [];
  let week = [];
  for (let i = 0; i < n; i++) {
    const mine = body(random, 40, e - W / 2);
    const entrants = [{ id: 'me', name: 'me', stats: mine, gear: [], condition: 50, strategy: rankedStrategies(STATS.map((k) => mine[k]))[0] }];
    for (let j = 1; j < 8; j++) {
      const b = body(random, 40, (random() - 0.5) * W);
      entrants.push({ id: 'o' + j, name: 'o' + j, stats: b, gear: [], condition: 50, strategy: rankedStrategies(STATS.map((k) => b[k]))[0] });
    }
    const rank = raceOrder({ entrants, course: 'river-5k', seed: Math.floor(random() * 2 ** 31) }).indexOf(0);
    ranks[rank]++; week.push(POINTS[rank]);
    if (week.length === 12) { scores.push(week.sort((a, b) => b - a).slice(0, 10).reduce((a, b) => a + b, 0)); week = []; }
  }
  return { win: 100 * ranks[0] / n, top3: 100 * (ranks[0] + ranks[1] + ranks[2]) / n,
    sweat: ranks.reduce((t, c, r) => t + c * SWEAT[r], 0) / n, scores };
}
const TABLE = {};
for (const W of [2, 1.5]) {
  TABLE[W] = [];
  for (let e = -2.5; e <= W + 1.5 + 1e-9; e += 0.25) TABLE[W].push({ e: r2(e), ...raceRanks(W, e, 2400, `${W}|${e}`) });
}
function look(W, e, key) {
  const t = TABLE[W];
  if (e <= t[0].e) return t[0][key];
  for (let i = 1; i < t.length; i++) if (e <= t[i].e) { const a = t[i - 1], b = t[i]; return a[key] + (b[key] - a[key]) * (e - a.e) / (b.e - a.e); }
  return t.at(-1)[key];
}
const scoreSamples = (W, e) => { const t = TABLE[W]; let best = t[0]; for (const row of t) if (Math.abs(row.e - e) < Math.abs(best.e - e)) best = row; return best.scores; };
out.table = Object.fromEntries(Object.entries(TABLE).map(([W, rows]) => [W, rows.map((r) => ({ e: r.e, win: r1(r.win), top3: r1(r.top3), sweat: r2(r.sweat) }))]));

function history(runs, weeks) {
  const stat = [], cond = [];
  const c = credits(runs);
  evolve(c, model, { lastDay: DAY0 + weeks * 7 - 1, onDay: (date, s) => { const v = view(s); stat[date - DAY0] = v.statAvg; cond[date - DAY0] = v.cond; } });
  for (let d = 0; d < weeks * 7; d++) { stat[d] ??= 10; cond[d] ??= 50; }
  return { stat, cond };
}
const gearShift = (mine, typical) => (mine - typical) / 5;            // 장비 합계 차이 → 몸 평균 점수
const condShift = (c, k) => k * (c - 50) / 25 * 1.1;                  // 컨디션 75 = +1.1점(지금 크기 k=1), 절반 k=0.5, 없음 k=0. 상대는 50
const condShiftVs = (c, field, k) => condShift(c, k) - condShift(field, k);

// ── 실험 1: 연차·빈도별 한 칸 통과 주 수와 약한 주 ──
out.exp1 = [];
for (const [name, freq, minutes, gear] of [['주 1회', 1, 30, 0.7], ['주 2회', 2, 30, 1.2], ['주 3회', 3, 35, 1.5], ['주 4회', 4, 35, 1.7]]) {
  const h = history(schedule({ freq, minutes, weeks: 160 }), 160);
  const cs = cells(h.stat);
  for (const [label, a, b] of [['2~8주', 1, 7], ['9~26주', 8, 25], ['27~52주', 26, 51], ['2년 차', 52, 103], ['3년 차', 104, 155]]) {
    const typical = a < 8 ? 0.9 : a < 26 ? 1.25 : 1.4;                 // 그 무렵 칸의 보통 장비
    const myGear = a < 8 ? Math.min(gear, 0.9) : a < 26 ? Math.min(gear, 1.25) : gear;
    const weekWin = [], weekTop3 = [];
    let promotions = 0;
    for (let wk = a; wk <= b; wk++) {
      const wins = [], tops = [];
      for (let d = wk * 7; d < wk * 7 + 7; d++) {
        const e = cs[d].p + gearShift(myGear, typical);
        wins.push(look(cs[d].W, e, 'win')); tops.push(look(cs[d].W, e, 'top3'));
        if (d > 0 && cs[d].low > cs[d - 1].low) promotions++;
      }
      weekWin.push(mean(wins)); weekTop3.push(mean(tops));
    }
    let run = 0, worst = 0;
    for (let i = 0; i < weekWin.length; i++) { run = weekWin[i] < 5 || weekTop3[i] < 20 ? run + 1 : 0; worst = Math.max(worst, run); }
    out.exp1.push({ who: name, when: label, body: [r1(h.stat[a * 7]), r1(h.stat[b * 7 + 6])], gear: myGear, weeksPerCell: promotions ? r1((b - a + 1) / promotions) : null,
      win: r1(mean(weekWin)), top3: r1(mean(weekTop3)), weakWeeksInARow: worst,
      weakShare: r1(100 * weekWin.filter((w, i) => w < 5 || weekTop3[i] < 20).length / weekWin.length), strongShare: r1(100 * weekWin.filter((w) => w > 18).length / weekWin.length) });
  }
}

// ── 실험 2: 컨디션 크기별로 주간 메달(같은 칸 30명 가운데 3위 안)이 꾸준한 사람을 가려내나 ──
// 같은 이력(주 3회 T주)에서 출발해 12주 동안 행동이 갈린다. 몸·폼·장비가 실제로 벌어진다.
const TYPES = [
  { name: '주 3회 꾸준', gear: 1.4, tail: (T, i) => schedule({ freq: 3, minutes: 35, weeks: T + 12, from: T, seed: 'a' + i, skip: 0.05 }) },
  { name: '주 5회(쉬는 날 있음)', gear: 1.45, tail: (T, i) => schedule({ freq: 5, minutes: 30, weeks: T + 12, from: T, seed: 'b' + i, skip: 0.05 }) },
  { name: '매일 같은 양', gear: 1.45, tail: (T, i) => schedule({ freq: 7, minutes: 30, weeks: T + 12, from: T, seed: 'c' + i }) },
  { name: '주 2회로 줄임', gear: 1.3, tail: (T, i) => schedule({ freq: 2, minutes: 30, weeks: T + 12, from: T, seed: 'd' + i, skip: 0.05 }) },
  { name: '주 1회로 줄임', gear: 1.2, tail: (T, i) => schedule({ freq: 1, minutes: 30, weeks: T + 12, from: T, seed: 'e' + i }) },
  { name: '들쭉날쭉(절반은 빼먹음)', gear: 1.2, tail: (T, i) => schedule({ freq: 4, minutes: 35, weeks: T + 12, from: T, seed: 'f' + i, skip: 0.5 }) },
  { name: '3주 달리고 3주 쉼', gear: 1.2, tail: (T, i) => schedule({ freq: 4, minutes: 35, weeks: T + 12, from: T, seed: 'g' + i, pauses: [[T + i % 3, T + 3 + i % 3], [T + 6 + i % 3, T + 9 + i % 3]] }) },
  { name: '12주 내내 쉼(대결만)', gear: 1.3, tail: () => [] },
];
out.exp2 = {};
for (const T of [40, 100]) {
  const rows = {};
  for (const type of TYPES) {
    const acc = { 0: { win: [], medal: [] }, 0.5: { win: [], medal: [] }, 1: { win: [], medal: [] } };
    let bodyStart = 0, bodyEnd = 0, cellMoves = 0;
    for (let i = 0; i < 6; i++) {
      const head = schedule({ freq: 3, minutes: 35, weeks: T, seed: 'h' + T + i, skip: 0.05 });
      const h = history([...head, ...type.tail(T, i)], T + 12);
      const cs = cells(h.stat);
      bodyStart += h.stat[T * 7 - 1] / 6; bodyEnd += h.stat[(T + 12) * 7 - 1] / 6;
      cellMoves += (cs[(T + 12) * 7 - 1].low - cs[T * 7 - 1].low) / 6;
      const random = seededRandom('medal' + T + type.name + i);
      for (let wk = T; wk < T + 12; wk++) {
        const d = wk * 7 + 3, c = cs[d];
        for (const k of [0, 0.5, 1]) {
          // 상대(같은 칸의 다른 사람들)의 컨디션은 꾸준한 사람 기준 70, 장비는 1.4
          const e = c.p + gearShift(type.gear, 1.4) + condShiftVs(h.cond[d], 70, k);
          acc[k].win.push(look(c.W, e, 'win'));
          // 주간 메달: 같은 칸 29명(자리 고르게)과 좋은 10판 점수로 견줘 3위 안
          const mine = scoreSamples(c.W, e);
          let medals = 0;
          for (let s = 0; s < 40; s++) {
            const my = mine[Math.floor(random() * mine.length)] + random() * 0.01;
            let above = 0;
            for (let g = 0; g < 29; g++) { const gs = scoreSamples(c.W, random() * c.W); if (gs[Math.floor(random() * gs.length)] > my) above++; }
            if (above < 3) medals++;
          }
          acc[k].medal.push(100 * medals / 40);
        }
      }
    }
    rows[type.name] = { body: [r1(bodyStart), r1(bodyEnd)], cellMove: r1(cellMoves),
      ...Object.fromEntries(Object.entries(acc).map(([k, v]) => [`cond${k}`, { win: r1(mean(v.win)), medal: r1(mean(v.medal)) }])) };
  }
  out.exp2[T] = rows;
}

// ── 실험 3A: 칸 꼭대기(자리 1.9 / 2.0)에서 4주 동안 안 달리고 대결만 하기 대 계속 달려 승급하기 ──
{
  // 1년 차 주 4회 러너가 칸 꼭대기 바로 아래에 닿은 날을 찾아 그날부터 4주
  const base = schedule({ freq: 4, minutes: 35, weeks: 70 });
  const hRun = history(base, 70);
  const csRun = cells(hRun.stat);
  let day = 52 * 7;
  while (!(csRun[day].p > csRun[day].W - 0.15)) day++;
  const stopWeek = Math.ceil(day / 7);
  const hStop = history(schedule({ freq: 4, minutes: 35, weeks: 70, pauses: [[stopWeek, stopWeek + 4]] }), 70);
  const csStop = cells(hStop.stat);
  const four = (cs) => { const w = [], s = []; for (let d = stopWeek * 7; d < (stopWeek + 4) * 7; d++) { w.push(look(cs[d].W, cs[d].p, 'win')); s.push(look(cs[d].W, cs[d].p, 'sweat')); } return { win: r1(mean(w)), sweatPerRace: r2(mean(s)) }; };
  const after = (cs, from, to) => { const w = []; for (let d = (stopWeek + from) * 7; d < (stopWeek + to) * 7; d++) w.push(look(cs[d].W, cs[d].p, 'win')); return r1(mean(w)); };
  out.exp3a = { startDay: day, startBody: r1(hRun.stat[day]), keepRunning: four(csRun), stopRunning: four(csStop),
    next4_keep: after(csRun, 4, 8), next4_stopThenReturn: after(csStop, 4, 8),
    bodyAfter4: { keep: r1(hRun.stat[(stopWeek + 4) * 7 - 1]), stop: r1(hStop.stat[(stopWeek + 4) * 7 - 1]) } };
}
// ── 실험 3B: 1년 달린 뒤 12주 쉬고 돌아온 사람의 주마다 1위 확률(칸은 지금 몸, 되찾기 3배) ──
{
  const h = history(schedule({ freq: 4, minutes: 35, weeks: 76, pauses: [[52, 64]] }), 76);
  const cs = cells(h.stat);
  out.exp3b = [];
  for (let wk = 50; wk < 76; wk++) {
    const w = []; let moves = 0;
    for (let d = wk * 7; d < wk * 7 + 7; d++) { w.push(look(cs[d].W, cs[d].p, 'win')); if (cs[d].low !== cs[d - 1].low) moves += cs[d].low > cs[d - 1].low ? 1 : -1; }
    out.exp3b.push({ week: wk + 1, body: r1(h.stat[wk * 7 + 6]), cellLow: cs[wk * 7 + 6].low, win: r1(mean(w)), cellMoves: moves });
  }
}

out.seconds = Math.round((Date.now() - t0) / 1000);
writeFileSync(new URL('./results/s8.json', import.meta.url), JSON.stringify(out, null, 1));
for (const W of [2, 1.5]) console.log(`폭 ${W}점 칸, 실효 자리 → 1위/3위 안:`, out.table[W].filter((r) => r.e * 2 === Math.round(r.e * 2)).map((r) => `${r.e}:${r.win}/${r.top3}`).join(' '));
console.log('\n== 실험 1: 한 칸 통과 주 수와 약한 주(주 평균 1위 5% 미만 또는 3위 안 20% 미만)');
for (const x of out.exp1) console.log(`${x.who} ${x.when} | 몸 ${x.body[0]}→${x.body[1]} | 한 칸 ${x.weeksPerCell ?? '-'}주 | 1위 ${x.win}% · 3위 안 ${x.top3}% | 약한 주 ${x.weakShare}% (이어서 최대 ${x.weakWeeksInARow}주) | 센 주 ${x.strongShare}%`);
for (const T of [40, 100]) {
  console.log(`\n== 실험 2: ${T}주 달린 사람들의 다음 12주 — 컨디션 없음 / 절반 / 지금 크기 (1위 확률 · 주간 메달 확률)`);
  for (const [name, x] of Object.entries(out.exp2[T])) console.log(`${name} | 몸 ${x.body[0]}→${x.body[1]} (칸 ${x.cellMove >= 0 ? '+' : ''}${x.cellMove}점) | 없음 ${x.cond0.win}% · ${x.cond0.medal}% | 절반 ${x['cond0.5'].win}% · ${x['cond0.5'].medal}% | 지금 ${x.cond1.win}% · ${x.cond1.medal}%`);
}
console.log('\n== 실험 3A', JSON.stringify(out.exp3a));
console.log('== 실험 3B'); console.log(out.exp3b.map((x) => `${x.week}주 몸 ${x.body} 칸 ${x.cellLow} 1위 ${x.win}% ${x.cellMoves ? '(칸 ' + (x.cellMoves > 0 ? '+' : '') + x.cellMoves + ')' : ''}`).join('\n'));
console.log(out.seconds + '초');
