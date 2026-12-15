// sim/a4/s25-low-cell-stay.mjs — 낮은 칸 조사(2026-12-15): 생활 러너가 가입 첫날부터 칸 0~5에 며칠·몇 판 머무는지.
// 실제 앱과 같은 엔진 규칙(rebuildBody: 하루·주간 한도, 쉬면 빠짐, 상대 칸의 0.5점 완충)으로 날마다 몸을 다시 만들어 "오늘의 상대 칸"(body.cell)을 읽는다.
// 시작 몫은 설문 없이 고른 몫(각 1점, app/core/growth-profile.js EVEN_START). 가입한 날 = 첫 달리기 날.
// 대결 판 수는 칸 규칙에 영향이 없어(칸은 달리기 힘으로만 정해짐) 머문 날 × 주당 판 수 / 7로 센다(주 3판·주 10판).
// 돌리기: node sim/a4/s25-low-cell-stay.mjs  → results/s25-stay.json
import { writeFileSync } from 'node:fs';
import * as engine from '../../engine/index.js';
import { schedule, START_MS } from './runners.mjs';

const DAY = 86_400_000;
const WEEKS = 26;
const r1 = (n) => Math.round(n * 10) / 10;
// speed m/s, minutes = 거리 / 속도. mix [쉬움1, 쉬움2, 템포, 빠름, 아주 빠름]
const EASY = [.10, .80, .10, 0, 0];
const MIX = [.10, .70, 0, .15, .05];
const km = (k, speed) => k * 1000 / speed / 60;
export const PEOPLE = {
  '주 2회 3km(느린 편)': { freq: 2, minutes: km(3, 2.4), speed: 2.4, mix: EASY },
  '주 2회 3km': { freq: 2, minutes: km(3, 2.7), speed: 2.7, mix: EASY },
  '주 3회 5km': { freq: 3, minutes: km(5, 2.8), speed: 2.8, mix: EASY },
  '주 3회 5km(빠르게 섞음)': { freq: 3, minutes: km(5, 3.0), speed: 3.0, mix: MIX },
  '주 4회 7km': { freq: 4, minutes: km(7, 2.9), speed: 2.9, mix: EASY },
  '주 3회 5km, 8주 뒤 4주 쉼': { freq: 3, minutes: km(5, 2.8), speed: 2.8, mix: EASY, pauses: [[8, 12]] },
  '주 2회 3km, 4주 뒤 4주 쉼': { freq: 2, minutes: km(3, 2.7), speed: 2.7, mix: EASY, pauses: [[4, 8]] },
};
const profile = { growth: { start: { cardio: 1, tempo: 1, endurance: 1, sprint: 1, legs: 1 } }, joinedAt: new Date(START_MS).toISOString() };

/** 날마다 { day, cell, power } (그날 밤 23:59 기준) */
export function track(p, weeks = WEEKS) {
  const runs = schedule({ ...p, weeks, hill: 4 });
  const days = [];
  for (let d = 0; d < weeks * 7; d++) {
    const now = new Date(START_MS + d * DAY + 23.9 * 3_600_000).toISOString();
    const upto = runs.filter((r) => Date.parse(r.startedAt) < Date.parse(now));
    const body = engine.rebuildBody(upto, { now, profile });
    days.push({ day: d, cell: body.cell, power: r1(body.power), ran: runs.some((r) => Math.floor((Date.parse(r.startedAt) - START_MS) / DAY) === d) });
  }
  return days;
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('s25-low-cell-stay.mjs')) {
  const out = { weeks: WEEKS, people: {} };
  for (const [name, p] of Object.entries(PEOPLE)) {
    const days = track(p);
    const stay = {};
    for (let c = 0; c <= 5; c++) {
      const inCell = days.filter((x) => x.cell === c);
      if (!inCell.length) { stay[c] = null; continue; }
      const runsIn = inCell.filter((x) => x.ran).length;
      stay[c] = { days: inCell.length, first: inCell[0].day + 1, last: inCell.at(-1).day + 1, runs: runsIn,
        battles3: r1(inCell.length * 3 / 7), battles10: r1(inCell.length * 10 / 7) };
    }
    const powerAt = (w) => days[Math.min(days.length - 1, w * 7 - 1)];
    out.people[name] = { stay, weekly: [1, 2, 4, 8, 12, 16, 26].map((w) => ({ week: w, cell: powerAt(w).cell, power: powerAt(w).power })), days: days.map((x) => [x.cell, x.power]) };
    const s = (c) => stay[c] ? `${stay[c].days}일(${stay[c].first}~${stay[c].last}일째, 달린 ${stay[c].runs}번)` : '-';
    console.log(`${name}: ` + [0, 1, 2, 3, 4, 5].map((c) => `칸${c} ${s(c)}`).join(' | '));
    console.log('   주차별 칸/힘: ' + out.people[name].weekly.map((w) => `${w.week}주 ${w.cell}/${w.power}`).join(' · '));
  }
  writeFileSync(new URL('./results/s25-stay.json', import.meta.url), JSON.stringify(out));
}
