// 견본 자료(시연용). 설정 화면에서 바꿔 볼 수 있다.
//   'empty'  : 처음 쓰는 사람 (캐릭터는 처음 설정에서 만든다. 기록 없음)
//   'active' : 몇 주 달린 사람 (기록 10개, 단계 3)
// 경로는 모두 만든 것이다(실제 사람의 경로가 아니다).
import { STARTER_IDS } from './catalog.js';
import { buildProfile } from './onboarding-data.js';
import { withGrowthStart, rebuildFromRuns, engineOptions, cleanBody } from './growth-profile.js';
import { STORE_VERSION } from './migrate.js';

const ZERO = () => ({ cardio: 0, tempo: 0, endurance: 0, sprint: 0, legs: 0 });
/** 엔진 2.x(runee-body/2) 모양의 빈 몸. 컨디션은 넣지 않는다. */
export const emptyBody = () => ({ mastery: ZERO(), base: ZERO(), training: ZERO(), start: ZERO(), stage: 1, power: 10, peakPower: 10, cell: 0, asOf: null, version: 'runee-body/2' });

export const EMPTY_STATE = {
  app: { onboarded: false, sample: 'empty', storeVersion: STORE_VERSION },
  character: null,
  profile: null,   // 처음 설정을 마치면 { starterGrant, onboarding, growth: { start }, joinedAt }
  body: emptyBody(),
  gifts: null,     // 완주 선물 원장 { since, entries }(core/gifts.js). 앱을 처음 열 때 since를 적는다
  runs: [],
  inventory: STARTER_IDS.map(id => ({ id, got: new Date().toISOString(), paid: false })),
  wallet: { sweat: 0, sweatRun: 0, sweatBattle: 0, runSweatEarned: 0, materials: {} },
  goals: null,
  pets: { v: 2, active: null, owned: {}, queue: [], log: [] },   // 펫은 첫 주 만남에서 만난다(7차)
  battles: [],
  certs: [],
  history: [],
  entries: [],
  settings: { bodyChangeVisible: true, hideRouteEnds: true, showPlaceName: false, notifications: false, permissionsAsked: {} },
};

function loop(cx, cy, rx, ry, n, tilt = 0) {
  // 만든 길(타원에 흔들림을 준 고리)
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const wob = 1 + 0.12 * Math.sin(a * 3 + tilt) + 0.05 * Math.sin(a * 5);
    pts.push({ lat: +(cy + ry * wob * Math.sin(a)).toFixed(5), lon: +(cx + rx * wob * Math.cos(a)).toFixed(5), t: Math.round((i / n) * 1930) });
  }
  return pts;
}

const ZONE_SHARE = [0.03, 0.2, 0.4, 0.27, 0.1]; // 강도 구간별 비율(견본용)

const mondayStr = iso => { const d = new Date(iso); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export function activeState(engine) {
  const now = new Date();
  const day = (back, h = 6, m = 32) => { const d = new Date(now); d.setDate(d.getDate() - back); d.setHours(h, m, 0, 0); return d.toISOString(); };
  // [며칠 전, 분, 미터]
  const specs = [[0, 32, 5200], [2, 22, 3200], [4, 38, 6000], [6, 26, 4100], [8, 20, 3000], [10, 35, 5500], [12, 23, 3400], [14, 31, 4800], [16, 32, 5000], [19, 18, 2600], [21, 36, 5600], [24, 28, 4200], [27, 25, 3800], [30, 33, 5100], [33, 36, 5600], [35, 28, 4200], [38, 30, 4500], [41, 26, 3800]];
  const runs = specs.map(([back, min, m], i) => ({
    id: 'run-s' + String(i + 1).padStart(2, '0'),
    startedAt: day(back, 6 + (i % 3), i % 2 ? 10 : 32),
    durationSec: min * 60 + (i * 7) % 50, distanceM: m,
    source: 'sample',
    route: i === 0 ? loop(127.0, 37.5, 0.011, 0.007, 60, 0.4) : null,
    zones: ZONE_SHARE.map(x => Math.round(x * min * 10) / 10),
    applied: i !== 0,           // 오늘 기록만 아직 성장에 반영 안 됨 → 홈에 "새 기록" 알림
  }));

  // 처음 설정을 마친 사람: 설문 성향으로 시작 몫을 넣고, 가입일은 가장 오래된 견본 기록의 날로 둔다.
  const joinedAt = runs[runs.length - 1].startedAt;
  const profile = withGrowthStart({ starterGrant: { id: 'sg_sample', at: joinedAt },
    onboarding: buildProfile({ answers: { likes: 'long', tiresFirst: 'breath' }, bodyPick: 'round', now: new Date(joinedAt) }), joinedAt });
  // 몸과 변화 기록: 계산 모듈이 있으면 기록을 오래된 것부터 하나씩 반영해서 만든다(화면과 항상 맞게).
  let body = { ...emptyBody(), mastery: { cardio: 8.2, tempo: 15.4, endurance: 12.0, sprint: 7.1, legs: 9.8 }, base: { cardio: 8.2, tempo: 15.4, endurance: 12.0, sprint: 7.1, legs: 9.8 }, training: { cardio: 2.6, tempo: 4.1, endurance: 3.0, sprint: 1.7, legs: 2.2 } };
  let history = [];
  let stage = 3;
  const applied = runs.filter(r => r.applied).reverse(); // 오래된 것부터
  if (engine?.applyRun && engine?.rebuildBody) {
    try {
      let b = rebuildFromRuns(engine, [], profile, joinedAt); const done = [];
      history = [];
      for (const r of applied) {
        const res = engine.applyRun(b, r, done, engineOptions(profile));
        history.push({ at: r.startedAt, runId: r.id, km: r.distanceM / 1000, gains: res.gains, stageUp: res.body.stage > b.stage ? { from: b.stage, to: res.body.stage } : null });
        b = res.body; done.push(r);
      }
      body = rebuildFromRuns(engine, runs, profile, now); stage = engine.stageOf(body);
    } catch (e) { console.warn('[sample] 계산 모듈로 견본을 만들지 못해 고정 값을 써요', e); history = []; }
  }
  if (!history.length) {
    history = applied.map((r, i) => ({ at: r.startedAt, runId: r.id, km: r.distanceM / 1000, gains: { tempo: 0.4 + (i % 3) * 0.1, endurance: i % 2 ? 0.3 : 0.1 }, stageUp: i === 6 ? { from: 2, to: 3 } : null }));
  }
  return {
    app: { onboarded: true, sample: 'active', storeVersion: STORE_VERSION },
    character: {
      id: 'me', name: '새벽바람',
      look: { hair: 'short-up', hairColor: 'black', face: 'f1', skin: 's2', eyewear: null, beard: null },
      bodyType: 'round', stage, outfit: 'basic',
      equipped: { shoes: 'shoes-2', top: 'top-1', accessory: 'acc-sunglasses', medal: 'badge-steady-1', tattoo: 'badge-volume-1', charm: null, pet: 'pet-dog' },
    },
    profile,
    body: cleanBody(body),
    gifts: { since: now.toISOString(), entries: [] },
    runs,
    inventory: [
      ...STARTER_IDS, 'shoes-2', 'top-2', 'acc-sunglasses', 'acc-cap', 'medal-5k', 'badge-steady-1', 'badge-volume-1', 'pet-dog',
    ].map((id, i) => ({ id, got: day(60 - i * 3), paid: false })),
    wallet: { sweat: 318, sweatRun: 270, sweatBattle: 48, runSweatEarned: 520, materials: {} },
    goals: { target: { type: 'days', n: 3 }, startedWeek: mondayStr(day(40)), settled: [], achieved: 0, pending: [], picks: [], swapWeek: null },
    pets: { v: 2, active: 'pet-dog', owned: { 'pet-dog': { name: '콩이', role: 'pace', roleChangedAt: null, metAt: day(40), sweat: 140 } }, queue: [], log: [{ id: 'pet-dog', since: day(40) }] },
    battles: [
      { id: 'b1', contestId: 'rookie', at: day(5, 20, 0), place: 3, of: 8, reward: '신인 칭호' },
      { id: 'b2', contestId: 'daily', at: day(3, 20, 0), place: 5, of: 8, reward: '땀방울 +10' },
      { id: 'b3', contestId: 'daily', at: day(1, 20, 0), place: 2, of: 8, reward: '땀방울 +14' },
    ],
    certs: [
      { id: 'c1', runId: 'run-s03', at: day(4, 8, 0), kind: '그림' },
      { id: 'c2', runId: 'run-s06', at: day(10, 8, 0), kind: 'GIF' },
    ],
    history,
    entries: [],
    settings: { bodyChangeVisible: true, hideRouteEnds: true, showPlaceName: false, notifications: false, permissionsAsked: { activity: true } },
  };
}

/** 견본을 store에 통째로 넣는다. kind: 'empty' | 'active' */
export function loadSample(store, kind, engine) {
  const s = kind === 'active' ? activeState(engine) : JSON.parse(JSON.stringify(EMPTY_STATE));
  s.inventory = s.inventory.filter((v, i, a) => a.findIndex(x => x.id === v.id) === i);
  // 견본에 없는 칸(배지·내 모습 고정·인증 틀·승급 기록 등)에 이전 자료가 남지 않게 함께 지운다(개발용 스위치 'dev'는 둔다). 한 번에 저장한다.
  store.transaction(draft => {
    for (const key of store.keys()) if (!(key in s) && key !== 'dev') draft.set(key, undefined);
    for (const [k, v] of Object.entries(s)) draft.set(k, v);
  });
}
