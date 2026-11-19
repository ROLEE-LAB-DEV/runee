// sim/b2/economy.mjs — B2(콘텐츠·경제) 숫자 확인용. 설계 문서: design/B2-콘텐츠-경제.md
// 실행: node sim/b2/economy.mjs   (설치 없음. engine/을 그대로 불러 쓴다. engine/는 고치지 않는다)
// 결과: sim/b2/결과.json 과 화면 출력. 모두 가상 러너와 게임 규칙의 결과다 [추정].
// 2판(코덱스 반대 검토 반영): 누적 값은 "달리기 땀방울"(주간 정산과 같은 값)로 센다, 승급은 재료만, 분해 없음,
// 대결 +3 포함, 시작 장비를 목록과 같게, 실제 아이템 조합을 gearBonus로 잘라 셈, 엔진 버전을 결과에 남김.
import { writeFileSync } from 'node:fs';
import { VERSION, applyRun, battle, expectedTime, gearBonus, makeOpponents } from '../../engine/index.js';

const out = { engine: VERSION, generatedAt: new Date().toISOString() };
const log = (...a) => console.log(...a);
log('엔진', VERSION);

// ───────────────────────── 1. 제안 아이템(B2 2·3장) ─────────────────────────
const GRADE = ['보통', '좋음', '뛰어남', '최고'];
// 칸 × 등급 → 실제 아이템(능력치 하나). 같은 등급에 둘이면 앞의 것을 기본으로 고른다.
const GEAR = {
  shoes: [{ id: 'shoes-1', bonus: { tempo: 0.2 } }, { id: 'shoes-2', bonus: { tempo: 0.3 } }, { id: 'shoes-3', bonus: { sprint: 0.4 } }, { id: 'shoes-5', bonus: { sprint: 0.5 } }],
  top: [{ id: 'top-1', bonus: { endurance: 0.1 } }, { id: 'top-2', bonus: { endurance: 0.2 } }, { id: 'top-4', bonus: { endurance: 0.3 } }, { id: 'top-5', bonus: { endurance: 0.4 } }],
  accessory: [{ id: 'acc-headband', bonus: { cardio: 0.1 } }, { id: 'acc-cap', bonus: { cardio: 0.15 } }, { id: 'acc-watch', bonus: { cardio: 0.2 } }, { id: 'acc-top', bonus: { cardio: 0.3 } }],
};
const val = (slot, g) => Object.values(GEAR[slot][g].bonus)[0];
// 이력: 훈장 = 누적 "도장 날"(하루 10분 이상, 주 최대 4일), 문신·펫·재료 = 누적 "달리기 땀방울" [제안]
const MEDAL = [[12, { tempo: 0.1 }], [40, { tempo: 0.15 }], [100, { tempo: 0.2 }]];
const TATTOO = [[360, { endurance: 0.1 }], [1100, { sprint: 0.15 }], [3000, { legs: 0.2 }]];
const PET_STEPS = [[0, 0.1], [70, 0.1], [220, 0.15], [550, 0.15], [1000, 0.2]]; // 친밀도 = 함께 모은 달리기 땀방울
const petBonus = (s) => PET_STEPS.reduce((v, [t, b]) => (s >= t ? b : v), 0.1);
const WEEKLY_PICKS = { 1: 1, 2: 1, 3: 1, 4: 2, 6: 2, 8: 2 }; // 누적 달성 k → 고르는 등급(1 좋음, 2 뛰어남). 같은 등급은 다른 칸에만
const PROMOTE = [15, 40, 120]; // 승급 재료(땀방울 비용 없음) [제안]

// ───────────────────────── 2. 달리기 땀방울(엔진 그대로) ─────────────────────────
const START = Date.parse('2027-03-01T07:00:00+09:00'); // 월요일
const DAY = 86400000;
const profiles = {
  '주 2회 × 30분': { days: [1, 4], min: [30, 30], speed: 2.5 },
  '주 3회 × 35분': { days: [0, 2, 5], min: [35, 35, 35], speed: 2.5 },
  '주 4회 × 45~60분(많이 달림)': { days: [0, 2, 4, 6], min: [45, 45, 45, 60], speed: 2.6 },
  '주 6회 × 30분(매일에 가까움)': { days: [0, 1, 2, 3, 4, 5], min: [30, 30, 30, 30, 30, 30], speed: 2.5 },
};
function runWeeks(p, weeks = 8) {
  const runs = [];
  let body = null;
  const rows = [];
  for (let w = 0; w < weeks; w++) {
    let sweat = 0;
    p.days.forEach((d, i) => {
      const t = START + (w * 7 + d) * DAY;
      const r = { id: `w${w}d${d}`, startedAt: new Date(t).toISOString(), durationSec: p.min[i] * 60, distanceM: p.min[i] * 60 * p.speed };
      const res = applyRun(body, r, runs);
      body = res.body; runs.push(r);
      sweat += res.rewards.sweat;
    });
    // 주간 정산 부하 = 땀방울 ÷ 0.3 (땀방울은 "넣은 뒤 전체 − 넣기 전 전체"라서 주가 끝나면 정산값과 같다)
    rows.push({ week: w + 1, sweat, settledLoad: Math.round(sweat / 0.3), stampDays: Math.min(4, p.days.filter((_, i) => p.min[i] >= 10).length) });
  }
  return rows;
}
out.running = {};
for (const [name, p] of Object.entries(profiles)) out.running[name] = runWeeks(p);
log('\n[달리기 땀방울(주), 엔진]');
for (const [name, rows] of Object.entries(out.running)) log(name.padEnd(20), rows.map((r) => r.sweat).join(' '));

// ───────────────────────── 3. 대결 땀방울 기대값 ─────────────────────────
// 순위가 고르다는 가정(1~8위 각 1/8)과, 실제 연습 상대 판에서 나온 순위 분포 두 가지로 센다.
const A2_TABLE = [30, 20, 15, 8, 8, 8, 8, 8];
const B2_TABLE = [10, 8, 6, 4, 4, 4, 4, 4]; // [제안]
const BONUS3 = 3;
function rankDistribution(n = 600) {
  const counts = Array(8).fill(0);
  const courses = ['river-5k', 'hill-5k', 'final-hill-10k'];
  for (let i = 0; i < n; i++) {
    const avg = [15, 25, 40][i % 3];
    const shape = i % 5;
    const stats = { cardio: avg, tempo: avg, endurance: avg, sprint: avg, legs: avg };
    const key = ['cardio', 'tempo', 'endurance', 'sprint', 'legs'][shape];
    stats[key] = avg + 6;
    const strategy = ['front', 'even', 'closer'][Math.floor(i / 3) % 3];
    const me = { id: 'me', name: '나', stats, condition: 50, strategy, gear: [GEAR.shoes[0], GEAR.top[0], GEAR.accessory[0]].map((g, j) => ({ slot: ['shoes', 'top', 'accessory'][j], bonus: g.bonus })) };
    const course = courses[i % 3];
    const bots = makeOpponents({ me, seed: 5000 + i, course, count: 7 });
    const res = battle({ course, seed: 5000 + i, entrants: [me, ...bots] });
    counts[res.places.find((p) => p.id === 'me').rank - 1]++;
  }
  return counts.map((c) => c / n);
}
const dist = rankDistribution();
const expBy = (table, d) => table.reduce((a, v, i) => a + v * d[i], 0);
const uniform = Array(8).fill(1 / 8);
out.rankDistribution = dist.map((x) => +(x * 100).toFixed(1));
out.battleSweat = {};
for (const [label, d] of [['고른 순위 가정', uniform], ['연습 상대 실제 분포', dist]]) {
  for (const [tname, table] of [['A2', A2_TABLE], ['B2', B2_TABLE]]) {
    const g = expBy(table, d), bonus = tname === 'B2' ? BONUS3 : 0;
    out.battleSweat[`${label}·${tname}`] = { perGame: +g.toFixed(2), perDay3: +(3 * g + bonus).toFixed(1), perDay1: +g.toFixed(1),
      perWeek4days: +(4 * (3 * g + bonus)).toFixed(1), perWeek7days: +(7 * (3 * g + bonus)).toFixed(1) };
  }
}
log('\n[내 순위 분포 %(연습 상대 600판)]', out.rankDistribution.join(' '));
log('[대결 땀방울]', JSON.stringify(out.battleSweat));

// ───────────────────────── 4. 보정이 쌓이는 순서 ─────────────────────────
function equippedItems(slots, extra) {
  const list = Object.entries(slots).map(([slot, g]) => ({ slot, bonus: GEAR[slot][g].bonus }));
  return [...list, ...extra];
}
function gearState({ weeklyRate, runSweat, stampDaysPerWeek, paid, forge, seasonRate = 1 }) {
  const slots = { shoes: paid ? 2 : 0, top: paid ? 2 : 0, accessory: paid ? 2 : 0 };
  const rows = [];
  let k = 0, acc = 0, mat = 0, sweatSum = 0, days = 0, seasons = 0, seasonAcc = 0;
  for (let w = 1; w <= 52; w++) {
    acc += weeklyRate;
    let achieved = false;
    while (acc >= 1 - 1e-9) {
      acc -= 1; k++; achieved = true;
      const g = WEEKLY_PICKS[k];
      if (g !== undefined) {
        let best = null, gain = 0;
        for (const s of Object.keys(slots)) {
          if (slots[s] >= g) continue; // 같은 등급은 다른 칸에만
          const d = val(s, g) - val(s, slots[s]);
          if (d > gain + 1e-9) { gain = d; best = s; }
        }
        if (best) slots[best] = g;
      }
    }
    const ws = runSweat * (weeklyRate > 0 ? Math.min(1, weeklyRate + 0.125) : 0);
    sweatSum += ws;
    days += stampDaysPerWeek;
    if (forge) {
      mat = Math.min(150, mat + Math.floor(ws / 6) + (achieved ? 5 : 0));
      let changed = true;
      while (changed) {
        changed = false;
        const cand = Object.keys(slots).filter((s) => slots[s] < 3).sort((a, b) => PROMOTE[slots[a]] - PROMOTE[slots[b]]);
        for (const s of cand) if (mat >= PROMOTE[slots[s]]) { mat -= PROMOTE[slots[s]]; slots[s]++; changed = true; break; }
      }
      // 계절 기념 장신구: 9주 시즌마다 "2주 안에 5일 달리기"(도장 날) 완주 [제안]
      if (w % 9 === 0 && stampDaysPerWeek > 0) { seasonAcc += seasonRate; if (seasonAcc >= 1 - 1e-9) { seasonAcc -= 1; seasons++; } }
    }
    const extra = [];
    const medal = MEDAL.reduce((v, [t, b]) => (days >= t ? b : v), null);
    if (medal) extra.push({ slot: 'medal', bonus: medal });
    const tattoo = TATTOO.reduce((v, [t, b]) => (sweatSum >= t ? b : v), null);
    if (tattoo) extra.push({ slot: 'tattoo', bonus: tattoo });
    if (seasons >= 1) extra.push({ slot: 'charm', bonus: { legs: seasons >= 4 ? 0.2 : 0.15 } });
    extra.push({ slot: 'pet', bonus: { tempo: petBonus(sweatSum) } }); // 강아지 콩이(지속력)
    const gb = gearBonus(equippedItems(slots, extra));
    const raw = equippedItems(slots, extra).reduce((a, it) => a + Object.values(it.bonus)[0], 0);
    rows.push({ week: w, total: +gb.sum.toFixed(2), raw: +raw.toFixed(2), cut: gb.cut, weeklyGoals: k, runSweat: Math.round(sweatSum), stampDays: days,
      grades: Object.fromEntries(Object.entries(slots).map(([s, g]) => [s, GRADE[g]])) });
  }
  return rows;
}
const wk = (n) => out.running[n][7];
const people = {
  '무료·주 3회(매주 목표 달성)': { weeklyRate: 1, runSweat: wk('주 3회 × 35분').sweat, stampDaysPerWeek: 3, paid: false },
  '무료·주 2회(매주 목표 달성)': { weeklyRate: 1, runSweat: wk('주 2회 × 30분').sweat, stampDaysPerWeek: 2, paid: false },
  '무료·주 2회(4주 중 3주 달성)': { weeklyRate: 0.75, runSweat: wk('주 2회 × 30분').sweat, stampDaysPerWeek: 1.75, paid: false },
  '무료·주 6회(많이 달림)': { weeklyRate: 1, runSweat: wk('주 6회 × 30분(매일에 가까움)').sweat, stampDaysPerWeek: 4, paid: false },
  '유료 3칸 구매·주 3회': { weeklyRate: 1, runSweat: wk('주 3회 × 35분').sweat, stampDaysPerWeek: 3, paid: true },
  '유료 3칸 구매·거의 안 달림': { weeklyRate: 0, runSweat: 0, stampDaysPerWeek: 0, paid: true },
};
const WEEKS = [1, 2, 3, 4, 6, 8, 12, 16, 26, 52];
out.timeline = {};
log('\n[보정 합계(점, gearBonus로 자른 값), 상한 2.0]');
for (const forge of [false, true]) {
  const label = forge ? '그다음(대장간 승급·계절 장신구)' : '첫 버전';
  out.timeline[label] = {};
  log('--', label);
  for (const [name, p] of Object.entries(people)) {
    const rows = gearState({ ...p, forge });
    out.timeline[label][name] = rows.filter((r) => WEEKS.includes(r.week));
    log(name.padEnd(22), out.timeline[label][name].map((r) => `${r.week}주 ${r.total}`).join(' | '));
  }
  if (forge) {
    const rows = gearState({ ...people['무료·주 3회(매주 목표 달성)'], forge, seasonRate: 0.5 });
    out.timeline[label]['무료·주 3회(계절 이벤트 절반만)'] = rows.filter((r) => WEEKS.includes(r.week));
    log('무료·주 3회(계절 절반)'.padEnd(22), out.timeline[label]['무료·주 3회(계절 이벤트 절반만)'].map((r) => `${r.week}주 ${r.total}`).join(' | '));
  }
}

// ───────────────────────── 5. 재료 장부(그다음) ─────────────────────────
function materials(rows) {
  const slots = { shoes: 0, top: 0, accessory: 0 };
  let bal = 0, k = 0;
  return rows.map((r) => {
    const income = Math.floor(r.sweat / 6) + 5;
    bal = Math.min(150, bal + income);
    k++;
    const g = WEEKLY_PICKS[k];
    if (g !== undefined) {
      let best = null, gain = 0;
      for (const s of Object.keys(slots)) { if (slots[s] >= g) continue; const d = val(s, g) - val(s, slots[s]); if (d > gain + 1e-9) { gain = d; best = s; } }
      if (best) slots[best] = g;
    }
    const spent = [];
    let changed = true;
    while (changed) {
      changed = false;
      const cand = Object.keys(slots).filter((s) => slots[s] < 3).sort((a, b) => PROMOTE[slots[a]] - PROMOTE[slots[b]]);
      for (const s of cand) {
        const cost = PROMOTE[slots[s]];
        if (bal >= cost) { bal -= cost; spent.push(`${s} ${GRADE[slots[s]]}→${GRADE[slots[s] + 1]}(${cost})`); slots[s]++; changed = true; break; }
      }
    }
    const gear = Object.entries(slots).reduce((a, [s, g2]) => a + val(s, g2), 0);
    return { week: r.week, income, spent: spent.join(', ') || '-', balance: bal, gear: +gear.toFixed(2) };
  });
}
out.materials = Object.fromEntries(Object.entries(out.running).map(([n, rows]) => [n, materials(rows)]));
log('\n[재료 장부(그다음)]');
for (const [n, l] of Object.entries(out.materials)) log(n.padEnd(20), l.map((x) => `${x.week}주 +${x.income} 잔${x.balance} 장${x.gear}`).join(' | '));

// ───────────────────────── 6. 0.1점은 몇 초인가 ─────────────────────────
const Z = { cardio: 0, tempo: 0, endurance: 0, sprint: 0, legs: 0 };
out.secondsPerPoint = {};
for (const avg of [15, 25, 40]) {
  const stats = { cardio: avg, tempo: avg, endurance: avg, sprint: avg, legs: avg };
  const base = expectedTime(stats, undefined, 'river-5k');
  const row = {};
  for (const k of Object.keys(Z)) row[k] = +(base - expectedTime(stats, { ...Z, [k]: 0.1 }, 'river-5k')).toFixed(2);
  row.full2 = +(base - expectedTime(stats, { cardio: 0.4, tempo: 0.4, endurance: 0.4, sprint: 0.4, legs: 0.4 }, 'river-5k')).toFixed(1);
  row.baseSec = Math.round(base);
  out.secondsPerPoint['평균 ' + avg] = row;
}
log('\n[강변 5km 예상 기록: 0.1점당 줄어드는 초]', JSON.stringify(out.secondsPerPoint));

// ───────────────────────── 7. 장비 차이: 쌍둥이 앞설 확률 + 조 1위 확률 ─────────────────────────
const items = (spec) => Object.entries(spec).map(([slot, bonus]) => ({ slot, bonus }));
const START_SET = { shoes: { tempo: 0.2 }, top: { endurance: 0.1 }, accessory: { cardio: 0.1 }, pet: { tempo: 0.1 } };
const cases = {
  '시작(0.5) 대 3칸 구매(1.0)': [items(START_SET), items({ shoes: { sprint: 0.4 }, top: { endurance: 0.3 }, accessory: { cardio: 0.2 }, pet: { tempo: 0.1 } })],
  '무료 4주(1.0) 대 구매+달림 4주(1.15)': [
    items({ shoes: { sprint: 0.4 }, top: { endurance: 0.2 }, accessory: { cardio: 0.15 }, medal: { tempo: 0.1 }, pet: { tempo: 0.15 } }),
    items({ shoes: { sprint: 0.4 }, top: { endurance: 0.3 }, accessory: { cardio: 0.2 }, medal: { tempo: 0.1 }, pet: { tempo: 0.15 } })],
  '구매만(1.0) 대 1년 무료 꾸준(2.0)': [
    items({ shoes: { sprint: 0.4 }, top: { endurance: 0.3 }, accessory: { cardio: 0.2 }, pet: { tempo: 0.1 } }),
    items({ shoes: { sprint: 0.5 }, top: { endurance: 0.4 }, accessory: { cardio: 0.3 }, medal: { tempo: 0.2 }, tattoo: { legs: 0.2 }, charm: { legs: 0.2 }, pet: { tempo: 0.2 } })],
  '시작(0.5) 대 몰아 낀 2.0(심폐 1·지구력 1)': [items(START_SET),
    items({ shoes: { tempo: 0 }, top: { endurance: 0.4 }, accessory: { cardio: 0.3 }, medal: { cardio: 0.2 }, tattoo: { endurance: 0.2 }, charm: { endurance: 0.2 }, pet: { cardio: 0.2 } })],
};
const COURSE_IDS = ['river-5k', 'hill-5k', 'final-hill-10k'];
const N = 400;
out.twins = {};
for (const [name, [gA, gB]] of Object.entries(cases)) {
  const row = {};
  for (const course of COURSE_IDS) {
    let bAhead = 0, aWin = 0, bWin = 0, games = 0;
    for (const avg of [20, 40]) {
      const stats = { cardio: avg, tempo: avg, endurance: avg, sprint: avg, legs: avg };
      for (let i = 0; i < N; i++) {
        const seed = 1000 + i;
        const strategy = ['front', 'even', 'closer'][i % 3];
        const me = { id: 'A', name: '가', stats, condition: 50, strategy };
        const bots = makeOpponents({ me, seed, course, count: 6 });
        for (const swap of [false, true]) {
          const A = { ...me, id: swap ? 'B' : 'A', gear: gA };
          const B = { ...me, id: swap ? 'A' : 'B', name: '나', gear: gB };
          const res = battle({ course, seed, entrants: [A, B, ...bots] });
          const ra = res.places.find((p) => p.id === A.id).rank, rb = res.places.find((p) => p.id === B.id).rank;
          if (rb < ra) bAhead++;
          if (ra === 1) aWin++;
          if (rb === 1) bWin++;
          games++;
        }
      }
    }
    row[course] = { rightAhead: +(bAhead / games * 100).toFixed(1), leftWin: +(aWin / games * 100).toFixed(1), rightWin: +(bWin / games * 100).toFixed(1), games };
  }
  out.twins[name] = row;
}
log('\n[같은 몸 쌍둥이(8명 조): 오른쪽이 앞설 %, 왼쪽·오른쪽 조 1위 %]');
for (const [n, r] of Object.entries(out.twins)) log(n.padEnd(30), Object.entries(r).map(([c, v]) => `${c} ${v.rightAhead}% (1위 ${v.leftWin}/${v.rightWin})`).join(' | '));

out.capCheck = gearBonus(items({ shoes: { tempo: 0.4 }, top: { tempo: 0.3 }, accessory: { cardio: 0.3 }, medal: { tempo: 0.2 }, tattoo: { endurance: 0.2 }, charm: { legs: 0.2 }, pet: { tempo: 0.2 } }));
log('\n[상한 확인: 지속력에 몰기]', JSON.stringify(out.capCheck.total), 'cut', JSON.stringify(out.capCheck.cut), 'sum', out.capCheck.sum);

writeFileSync(new URL('./결과.json', import.meta.url), JSON.stringify(out, null, 1));
log('\n저장: sim/b2/결과.json');
