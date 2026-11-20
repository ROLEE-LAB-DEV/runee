import { STARTER_IDS, itemById } from '../core/catalog.js';
import * as engine from '../../engine/index.js';
import { mount } from './index.js';
import * as ui from '../core/ui.js';   // ⓘ 설명 부품 (실제 앱은 ctx.ui로 준다)
if (!document.getElementById('device')) document.body.append(Object.assign(document.createElement('div'), { id: 'device' }));   // ⓘ 창이 붙는 자리
import { dayOf } from './lib/data.js';

const prefix = 'runee-dev-game:';
const listeners = new Map();
const store = {
  get(key) { return JSON.parse(localStorage.getItem(prefix + key)); },
  set(key, value) {
    if (value === undefined) localStorage.removeItem(prefix + key);
    else localStorage.setItem(prefix + key, JSON.stringify(value));
    for (const listener of listeners.get(key) ?? []) listener(this.get(key));
  },
  subscribe(key, listener) {
    if (!listeners.has(key)) listeners.set(key, new Set());
    const group = listeners.get(key);
    group.add(listener);
    return () => group.delete(listener);
  },
};
const character = await import('../character/index.js').catch(() => null);
const game = document.querySelector('#game');
const status = document.querySelector('#dev-status');
const cellSelect = document.querySelector('#dev-cell');
const weeksByCell = { 2: 1, 10: 7, 22: 32 };
const ctx = {
  store, character, engine, ui, route: 'battle',
  params: Object.fromEntries(new URLSearchParams(location.search)),
  navigate(route, params) { console.log('화면 이동', route, params); },
};
let view;

function sampleData({ weeks = 9, promotion = false } = {}) {
  const today = dayOf(Date.now());
  const start = Date.parse(today + 'T11:00:00+09:00') - 86_400_000;
  const days = weeks * 7;
  let runs = Array.from({ length: days }, (_, day) => day).filter((day) => [0, 2, 4, 6].includes(day % 7))
    .map((day) => ({
      id: 'dev-run-' + day,
      startedAt: new Date(start - (days - day - 1) * 86_400_000).toISOString(),
      durationSec: 2400, distanceM: 5000, source: 'sample', applied: true,
      zones: day % 7 === 2 ? [8, 9, 10, 10, 3] : [12, 22, 5, 1, 0],
      climbM: day % 7 === 4 ? 65 : 10,
    }));
  let body = engine.rebuildBody(runs, { now: new Date().toISOString() });
  let lastRun = null;
  let seenCell = engine.cellOf(body.peakPower); // 승급 기억(core/ladder-seen.js): 견본은 지금 칸을 본 것으로
  if (promotion) {
    for (const [index, run] of runs.entries()) {
      const at = new Date(Date.parse(run.startedAt) + run.durationSec * 1000).toISOString();
      const result = engine.applyRun(null, run, runs.slice(0, index), { now: at });
      if (result.ladder.leagueUp) {
        // 리그가 오르기 몇 기록 전 칸을 마지막으로 본 칸으로 두어, 한 번에 모아 보이는 승급을 확인한다
        seenCell = engine.cellOf(engine.rebuildBody(runs.slice(0, Math.max(0, index - 2)), { now: at }).peakPower);
        body = result.body;
        runs = runs.slice(0, index + 1);
        lastRun = { runId: run.id, at, ladder: result.ladder };
        break;
      }
    }
  }
  const defaults = character?.options?.defaultCharacter ?? { bodyType: 'round', outfit: 'basic' };
  // 견본 장비: 아이템 목록(app/core/catalog.js)에 있는 id만 쓴다(없는 id는 빼서 화면이 멈추지 않게).
  const pick = (id) => (itemById(id) ? id : null);
  const want = { shoes: pick('shoes-2'), top: pick('top-2'), accessory: pick('acc-sunglasses'), medal: pick('medal-steady-1'), pet: pick('pet-dog') };
  const ids = [...new Set([...STARTER_IDS, ...Object.values(want).filter(Boolean)])].filter((id) => itemById(id));
  const sample = {
    character: {
      ...defaults, id: 'me', name: '아침물결', stage: engine.stageOf(body),
      equipped: { ...defaults.equipped, ...Object.fromEntries(Object.entries(want).filter(([, id]) => id)) },
    },
    app: { lastRun }, ladder: { seen: { cell: seenCell, league: engine.leagueOf(seenCell).league } },
    body, runs, inventory: ids.map(itemById).filter(Boolean),
    wallet: { sweat: 318, materials: {} }, battles: [], settings: { bodyChangeVisible: true },
  };
  for (const [key, value] of Object.entries(sample)) store.set(key, value);
}

function render(message = '') {
  view?.unmount();
  view = mount(game, ctx);
  status.textContent = message;
}

document.querySelector('#rebuild').addEventListener('click', () => {
  sampleData({ weeks: weeksByCell[cellSelect.value] });
  render('견본 자료를 다시 만들었어요.');
});
cellSelect.addEventListener('change', () => {
  sampleData({ weeks: weeksByCell[cellSelect.value] });
  render('칸 ' + store.get('body').cell + ' 견본을 열었어요.');
});
document.querySelector('#dev-promotion').addEventListener('click', () => {
  cellSelect.value = '';
  sampleData({ promotion: true });
  render('승급 견본을 열었어요.');
});
document.querySelector('#reset').addEventListener('click', () => {
  const today = dayOf(Date.now());
  const battles = store.get('battles') ?? [];
  const todayOfficial = (battle) => battle.official !== false && dayOf(battle.at) === today;
  const refund = battles.filter(todayOfficial).reduce((sum, battle) => sum + (battle.rewards?.sweat ?? 0), 0);
  const wallet = store.get('wallet');
  store.set('battles', battles.filter((battle) => !todayOfficial(battle)).map((battle) =>
    dayOf(battle.at) === today ? { ...battle, officialCountAfter: 0 } : battle));
  store.set('wallet', { ...wallet, sweat: Math.max(0, wallet.sweat - refund) });
  render('오늘 공식 대결 횟수를 초기화했어요.');
});
if (!store.get('character') || store.get('body')?.version !== 'runee-body/2') sampleData();
const savedCell = store.get('body')?.cell;
if (Object.hasOwn(weeksByCell, savedCell)) cellSelect.value = savedCell;
render();
