// sim/a4/s1-rest.mjs — 쉬면 얼마나 줄고, 돌아오면 언제 되찾나. 성장 모델 4안 비교.
// 돌리기: node sim/a4/s1-rest.mjs  (약 20초)
import { writeFileSync } from 'node:fs';
import { credits, evolve, view, MODELS } from './model.mjs';
import { schedule, record, endOfWeek, DAY0 } from './runners.mjs';

const SEEDS = 5;
const mean = (a) => a.reduce((t, n) => t + n, 0) / a.length;
const r1 = (n) => Math.round(n * 10) / 10;
const r2 = (n) => Math.round(n * 100) / 100;

/** 주마다(그 주 일요일) 화면 값 */
const cache = new Map();
export function weekly(runs, model, weeks, opt = {}) {
  const out = [];
  const key = runs.length + '|' + runs[0]?.id + '|' + runs.at(-1)?.id + '|' + runs.reduce((a, r) => a + r.durationSec, 0);
  if (!cache.has(key)) { if (cache.size > 40) cache.clear(); cache.set(key, credits(runs)); }
  const credit = cache.get(key);
  evolve(credit, model, { ...opt, lastDay: endOfWeek(weeks), onDay: (date, s) => {
    if ((date - DAY0 + 1) % 7 === 0) out[(date - DAY0 + 1) / 7] = view(s);
  } });
  return out;   // out[w] = w주가 끝났을 때
}

const SCHEDULES = [
  { name: '주 2회 × 30분', freq: 2, minutes: 30 },
  { name: '주 3회 × 35분', freq: 3, minutes: 35 },
  { name: '주 4회 × 35분', freq: 4, minutes: 35 },
  { name: '매일 × 30분', freq: 7, minutes: 30 },
];
const TRAINED = [26, 52];
const RESTS = [2, 4, 8, 12, 26];
const AFTER = 40;

const result = { rest: [], curve: [], cond: [], casual: [] };

const ALL = Object.entries(MODELS).filter(([k]) => k !== 'slow80raw');
for (const sch of SCHEDULES) for (const trained of TRAINED) for (const rest of RESTS) {
  const total = trained + rest + AFTER;
  const acc = Object.fromEntries(ALL.map(([k]) => [k, []]));
  for (let i = 0; i < SEEDS; i++) for (const [key, model] of ALL) {
    const rows = acc[key];
    {
      const runs = schedule({ ...sch, weeks: total, pauses: [[trained, trained + rest]], seed: `s1-${sch.freq}-${i}` });
      const w = weekly(runs, model, total);
      const before = w[trained], low = w[trained + rest];
      let back = null;
      for (let k = 1; k <= AFTER; k++) if (w[trained + rest + k].statAvg >= before.statAvg - 1e-9) { back = k; break; }
      // 쉬지 않은 같은 사람(쌍둥이)과의 차이: 돌아온 뒤 12주
      const twin = weekly(schedule({ ...sch, weeks: total, seed: `s1-${sch.freq}-${i}` }), model, total);
      rows.push({ before: before.statAvg, low: low.statAvg, baseLoss: before.baseAvg - low.baseAvg,
        formLoss: before.formAvg - low.formAvg, back: back ?? AFTER + 1,
        firstWeek: w[trained + rest + 1].statAvg - low.statAvg,
        fourWeeks: w[trained + rest + 4].statAvg - low.statAvg,
        twinGap12: twin[trained + rest + 12].statAvg - w[trained + rest + 12].statAvg,
        peakKept: low.peakAvg - before.peakAvg });
    }
  }
  for (const [key] of ALL) {
    const rows = acc[key];
    const m = (k) => mean(rows.map((r) => r[k]));
    result.rest.push({ schedule: sch.name, trained, rest, model: key,
      before: r1(m('before')), low: r1(m('low')), loss: r1(m('before') - m('low')),
      lossPct: r1(100 * (m('before') - m('low')) / m('before')),
      lossOfGained: r1(100 * (m('before') - m('low')) / (m('before') - 10)),
      baseLoss: r2(m('baseLoss')), formLoss: r2(m('formLoss')),
      backWeeks: r1(m('back')), firstWeek: r2(m('firstWeek')), fourWeeks: r2(m('fourWeeks')),
      twinGap12: r2(m('twinGap12')) });
  }
}

// 1년 곡선: 주 4회 × 35분, 13~15주 휴식 / 26~33주 휴식(8주) / 휴식 없음
for (const [name, pauses] of [['휴식 없음', []], ['13~15주 쉼(3주)', [[12, 15]]], ['27~34주 쉼(8주)', [[26, 34]]]]) {
  for (const [key, model] of ALL) {
    const w = weekly(schedule({ freq: 4, minutes: 35, weeks: 52, pauses }), model, 52);
    result.curve.push({ name, model: key, at: Object.fromEntries([4, 12, 16, 26, 34, 40, 52].map((k) => [k, r1(w[k].statAvg)])) });
  }
}

// 컨디션: 새로 시작한 사람의 첫 12주(옛 식 대 새 식), 주 3회 × 35분
for (const key of ['now', 'slow80']) {
  const out = [];
  const credit = credits(schedule({ freq: 3, minutes: 35, weeks: 16 }));
  evolve(credit, MODELS[key], { lastDay: endOfWeek(16), onDay: (date, s) => {
    const d = date - DAY0 + 1;
    if (d % 7 === 0) out.push(r1(s.cond));
  } });
  result.cond.push({ model: key, schedule: '주 3회 × 35분', weekly: out });
}
// 컨디션: 자리 잡은 사람(30주)의 평소 값, 갑자기 두 배로 달린 주, 한 주 쉰 뒤
for (const key of ['now', 'slow80']) {
  const base = schedule({ freq: 3, minutes: 35, weeks: 30 });
  const spike = [...base, ...schedule({ freq: 7, minutes: 70, weeks: 31, from: 30 })];
  const off = [...base, ...schedule({ freq: 3, minutes: 35, weeks: 33, from: 31 })];
  const daily = schedule({ freq: 7, minutes: 30, weeks: 31 });
  const last = (runs, wk) => { let c; evolve(credits(runs), MODELS[key], { lastDay: endOfWeek(wk), onDay: (d, s) => { c = s.cond; } }); return r1(c); };
  result.cond.push({ model: key, steady3: last(base, 30), spikeWeek: last(spike, 31), afterWeekOff: last(off, 31),
    backOneWeek: last(off, 32), daily7: last(daily, 31) });
}

// 가볍게 하는 사람: 주 1회 × 30분, 1년에 두 번 6주 쉼 — 돌아올 때마다 숫자가 얼마나 내려가 있나
for (const [key, model] of ALL) {
  const pauses = [[20, 26], [46, 52], [72, 78]];
  const w = weekly(schedule({ freq: 1, minutes: 30, weeks: 104, pauses, seed: 'casual' }), model, 104);
  result.casual.push({ model: key, drops: pauses.map(([a, b]) => r1(w[a].statAvg - w[b].statAvg)),
    at: Object.fromEntries([20, 26, 46, 52, 72, 78, 104].map((k) => [k, r1(w[k].statAvg)])),
    netYear2: r1(w[104].statAvg - w[52].statAvg) });
}

// 컨디션 예시(새 식, 30주 달린 주 3회 × 35분 러너의 31주째 끝)
{
  const base = schedule({ freq: 3, minutes: 35, weeks: 30 });
  const last = (runs, wk, key = 'slow80') => { let c; evolve(credits(runs), MODELS[key], { lastDay: endOfWeek(wk), onDay: (d, st) => { c = st.cond; } }); return r1(c); };
  const dailyLight = []; for (let w = 0; w < 31; w++) for (let d = 0; d < 7; d++) dailyLight.push(record(w * 7 + d, d === 3 ? 15 : 30));
  result.condExamples = {
    steady: last(base, 30),
    doubleMinutes: last([...base, ...schedule({ freq: 3, minutes: 70, weeks: 31, from: 30 })], 31),          // 같은 횟수, 시간만 두 배
    doubleMinutesOld: last([...base, ...schedule({ freq: 3, minutes: 70, weeks: 31, from: 30 })], 31, 'now'),
    everyDay70: last([...base, ...schedule({ freq: 7, minutes: 70, weeks: 31, from: 30 })], 31),              // 주 105분 → 490분(4.7배)
    everyDay70Old: last([...base, ...schedule({ freq: 7, minutes: 70, weeks: 31, from: 30 })], 31, 'now'),
    dailySame: last(schedule({ freq: 7, minutes: 30, weeks: 31 }), 31),
    dailyOneLightDay: last(dailyLight, 31),
    firstWeekTwoRuns: last(schedule({ freq: 2, minutes: 30, weeks: 1 }), 1),
    firstMonthBigStart: last(schedule({ freq: 7, minutes: 60, weeks: 2 }), 2),                              // 시작하자마자 매일 60분
  };
}
// "쉬는 중": 1년 달린 주 4회 러너가 6주 쉼. 표시 없음 / 앞 4주를 쉬는 중으로 / 쉬는 중 2주째에 한 번 달림
{
  const total = 70, d0 = DAY0 + 52 * 7;
  const plain = schedule({ freq: 4, minutes: 35, weeks: total, pauses: [[52, 58]] });
  const oneRun = [...plain, record(52 * 7 + 10, 20, undefined, 2.5, 4, 'x')];
  const at = (runs, rest, wk) => r1(weekly(runs, MODELS.slow80, total, { rest })[wk].statAvg);
  result.restMode = {
    before: at(plain, [], 52), noMark6w: at(plain, [], 58), marked4w: at(plain, [[d0, d0 + 27]], 56), marked4wPlus2: at(plain, [[d0, d0 + 27]], 58),
    marked4wPlus6: at(schedule({ freq: 4, minutes: 35, weeks: total, pauses: [[52, 62]] }), [[d0, d0 + 27]], 62),
    noMark10w: at(schedule({ freq: 4, minutes: 35, weeks: total, pauses: [[52, 62]] }), [], 62),
    markedButRanOnDay10: at(oneRun, [[d0, d0 + 27]], 58),
  };
}
if (process.argv[1]?.endsWith('s1-rest.mjs')) {
  writeFileSync(new URL('./results/s1.json', import.meta.url), JSON.stringify(result, null, 1));
  const pick = (sch, trained) => result.rest.filter((r) => r.schedule === sch && r.trained === trained);
  for (const trained of TRAINED) {
    console.log(`\n== 주 4회 × 35분, ${trained}주 달린 뒤 쉼 (몸 평균)`);
    console.log('쉰 주 | 안 | 쉬기 전 | 쉰 뒤 | 줄어든 점수(%) | 기본기/폼 | 되찾는 주 | 첫 주 회복 | 12주 뒤 쌍둥이와 차이');
    for (const r of pick('주 4회 × 35분', trained)) {
      console.log(`${r.rest} | ${r.model} | ${r.before} | ${r.low} | ${r.loss} (${r.lossPct}%) | ${r.baseLoss}/${r.formLoss} | ${r.backWeeks} | ${r.firstWeek} | ${r.twinGap12}`);
    }
  }
  console.log('\n== 1년 곡선'); for (const c of result.curve) console.log(c.name, c.model, JSON.stringify(c.at));
  console.log('\n== 컨디션'); for (const c of result.cond) console.log(JSON.stringify(c));
  console.log('\n== 가볍게 하는 사람'); for (const c of result.casual) console.log(JSON.stringify(c));
}
