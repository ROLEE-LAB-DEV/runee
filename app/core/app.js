// 앱의 뼈대: 화면 이동(navigate), 화면 끼우기(mount), 아래 탭, ctx 만들기.
import { store } from './store.js';
import { EMPTY_STATE } from './sample.js';
import { ROUTES } from './labels.js';
import { h, placeholder, toast, header, card, button } from './ui.js';
import * as modules from './modules.js';
import { ITEMS } from './catalog.js';
import * as catalog from './catalog.js';
import * as labels from './labels.js';
import * as ui from './ui.js';
import * as lite from './engine-lite.js';
import * as walletLib from './wallet.js';
import * as goalsLib from './goals.js';
import * as milestones from './milestones.js';
import { runnerType as runnerTypeOf, TYPES as RUNNER_TYPES } from './runner-type.js';
import * as linesLib from './lines.js';

// 앱 안에서 만든 화면(app/screens/*.js). 각 파일은 mount(container, ctx)를 내보낸다.
const SCREENS = {
  onboarding: 'onboarding', home: 'home', growth: 'growth', wardrobe: 'wardrobe', shop: 'shop',
  contests: 'contests', event: 'contests', records: 'records', settings: 'settings', goals: 'goals',
};
// 다른 방이 만드는 화면. 파일이 없으면 "준비 중" 화면을 보여 준다.
const SLOTS = { run: '오늘의 훈련', share: '인증', battle: '캐릭터 대결' };

// 아래 탭(5칸). routes에 든 화면에 있으면 그 탭이 켜진다.
export const TABS = [
  { id: 'home', label: '홈', to: 'home', routes: ['home'], icon: 'home' },
  { id: 'character', label: '캐릭터', to: 'growth', routes: ['growth', 'wardrobe', 'goals', 'shop'], icon: 'user' },
  { id: 'run', label: '달리기', to: 'run', routes: ['run', 'share'], icon: 'run', center: true },
  { id: 'contests', label: '대회', to: 'contests', routes: ['contests', 'event', 'battle'], icon: 'trophy' },
  { id: 'records', label: '내 기록', to: 'records', routes: ['records', 'settings'], icon: 'records' },
];
// 캐릭터 탭 안의 윗줄
const CHAR_SUBNAV = [['growth', '성장'], ['wardrobe', '꾸미기'], ['goals', '목표'], ['shop', '상점']];

let shared = null;       // { character, engine, status }
let current = null;      // { unmount }
let renderToken = 0;
let ctx = null;

// ───── 첫 실행: 저장소가 비었으면 빈 상태로 시작 ─────
const OLD_IDS = {'shoes-basic': 'shoes-1', 'shoes-dawn-2': 'shoes-2', 'shoes-dusk-3': 'shoes-3', 'shoes-water-4': 'shoes-4', 'top-basic': 'top-1', 'top-sky-2': 'top-2', 'top-mint-3': 'top-3', 'acc-band': 'acc-headband', 'acc-glasses': 'acc-sunglasses', 'medal-5km': 'medal-5k', 'medal-10km': 'medal-10k', 'charm-cherry': 'acc-belt'};
/** 예전 아이템 id로 저장된 자료를 새 id(캐릭터 방 그림 이름과 같음)로 옮긴다 */
function migrateIds() {
  const fix = id => OLD_IDS[id] || id;
  const inv = store.get('inventory');
  if (Array.isArray(inv) && inv.some(i => OLD_IDS[i.id])) store.set('inventory', inv.map(i => ({ ...i, id: fix(i.id) })));
  const ch = store.get('character');
  if (ch?.equipped && Object.values(ch.equipped).some(v => OLD_IDS[v])) { for (const k of Object.keys(ch.equipped)) ch.equipped[k] = ch.equipped[k] ? fix(ch.equipped[k]) : ch.equipped[k]; store.set('character', ch); }
}

function ensureInitialState() {
  migrateIds();
  if (store.has('app')) return;
  for (const [k, v] of Object.entries(EMPTY_STATE)) store.set(k, v);
}

// ───── 화면 이동 ─────
function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [route, query = ''] = raw.split('?');
  const params = {};
  for (const [k, v] of new URLSearchParams(query)) params[k] = v;
  return { route: route || 'home', params };
}
let enterNext = false;   // 다음 화면 그리기에 떠오르는 움직임을 붙일지
function navigate(route, params = {}, opts = {}) {
  enterNext = !opts.quiet;
  const q = new URLSearchParams(params).toString();
  const next = `#/${route}${q ? '?' + q : ''}`;
  if (location.hash === next) { render(); return; }
  location.hash = next;
}

// ───── ctx 만들기 ─────
function buildCtx(route, params) {
  return {
    store, navigate, route, params,
    character: shared.character,
    engine: shared.engine,
    // 앱이 더해 주는 것(약속 밖의 편의 기능)
    catalog, labels, ui, modules,
    toast,
    /** 몰입 화면(관전·성장 순간·인증 만들기)에서 아래 탭을 숨기거나 되돌린다. 화면을 옮기면 저절로 꺼진다. */
    setImmersive: on => { if (on) document.body.dataset.immersive = '1'; else delete document.body.dataset.immersive; drawTabs(route, !!(store.get('app')?.onboarded && store.get('character'))); },
    moduleStatus: modules.status,
    refreshModuleStatus: modules.refreshStatus,
    applyRun, ownedItems, stageNow, retryPending, pendingRuns,
    wallet: walletLib.make(store), goals: goalsLib.make(store, walletLib.make(store)), goalsLib,
    growthBattery, weeklyStreak, milestones,
    /** 러너 유형 칭호: ctx.runnerType() = 내 몸 기준, ctx.runnerType(능력치 객체 또는 body) = 그 값 기준 → { id, name, top, balanced } */
    runnerType: x => runnerTypeOf(!x ? shared.engine.displayStats(store.get('body')) : (x.mastery ? shared.engine.displayStats(x) : x)),
    runnerTypes: RUNNER_TYPES,
    /** 캐릭터 혼잣말 한 줄(같은 날 반복 없음) */
    line: pickLine, weekCopy,
    reload: () => render(),
  };
}

/** 가진 아이템(견본 목록과 합친 것) */
function ownedItems() {
  return (store.get('inventory', []) || []).map(e => ({ ...ITEMS.find(i => i.id === e.id), ...e })).filter(i => i.name);
}

/** 지금 몸 자료에서 외형 단계 */
function stageNow() { return shared.engine.stageOf(store.get('body')); }

/** 반영을 기다리는 기록(계산이 실패한 것) */
function pendingRuns() { return (store.get('runs', []) || []).filter(r => r.pending && !r.applied); }

/**
 * 달린 기록 하나를 성장에 반영한다(runs의 applied가 false인 것).
 * 진짜 계산이 실패하거나 아직 없으면 임시 계산으로 몸·지갑을 바꾸지 않고 그 기록을 "반영 대기"(pending)로 둔다.
 * 돌려주는 값: { gains, reasons, capped, notices, curve, stageUp: {from,to}|null, sweat } — 이미 반영했으면 null, 대기면 { pending: true }.
 */
function applyRun(runId) {
  const runs = store.get('runs', []);
  const run = runs.find(r => r.id === runId);
  if (!run || run.applied) return null;
  const body = store.get('body');
  const recent = runs.filter(r => r.applied && r.id !== runId); // 이번 기록은 빼고 넘긴다(이번 몫의 변화를 알려고)
  let result = null;
  if (shared.status.engine === 'real') {
    try { result = shared.engine.applyRun(body, run, recent); }
    catch (e) { console.warn('[engine] 계산 실패, 반영을 미뤄요', e); result = null; }
  }
  if (!result || !result.body) {
    store.set('runs', runs.map(r => (r.id === runId ? { ...r, pending: true } : r)));
    return { pending: true };
  }
  store.set('body', result.body);
  const before = store.get('character')?.stage || 1;
  const after = shared.engine.stageOf(result.body);
  const ch = store.get('character');
  if (ch) { ch.stage = after; store.set('character', ch); }
  store.set('runs', runs.map(r => { if (r.id !== runId) return r; const { pending, ...rest } = r; return { ...rest, applied: true }; }));
  const sweat = run.source === 'manual' ? 0 : (Number.isFinite(result.rewards?.sweat) ? result.rewards.sweat : 0);
  const gained = sweat ? walletLib.make(store).earnRun(sweat) : 0; // 상한 800: 넘는 양은 쌓이지 않는다
  const hist = store.get('history', []);
  const stageUp = after > before ? { from: before, to: after } : null;
  hist.push({ at: run.startedAt, runId, gains: result.gains || {}, stageUp, km: (run.distanceM || 0) / 1000 });
  store.set('history', hist);
  const notices = Array.isArray(result.notices) ? result.notices : [];
  if (notices.length) { const a = store.get('app', {}) || {}; store.set('app', { ...a, lastNotice: { at: new Date().toISOString(), items: notices } }); }
  { const a = store.get('app', {}) || {}; store.set('app', { ...a, lastRun: { at: new Date().toISOString(), runId, curve: result.curve || null, reasons: result.reasons || [] } }); }
  const newItems = milestones.grant(store);
  return { newItems, notices, curve: result.curve || null, gains: result.gains || {}, reasons: result.reasons || [], capped: result.capped || {}, stageUp, sweat: gained, sweatFull: sweat > gained };
}

/** 반영 대기 기록을 다시 계산해 본다. 반영된 개수를 돌려준다 */
function retryPending() {
  let n = 0;
  for (const r of pendingRuns()) { const res = applyRun(r.id); if (res && !res.pending) n++; }
  return n;
}

/** 오늘 성장 배터리(엔진). 엔진이 없으면 null → 화면은 아무것도 보이지 않는다 */
/** 오늘의 혼잣말 한 줄. 같은 날 이미 보인 줄은 다시 쓰지 않는다(sessionStorage). */
function pickLine() {
  const now = new Date(), key = 'rn.lines.' + now.toDateString();
  let used = []; try { used = JSON.parse(sessionStorage.getItem(key) || '[]'); } catch (e) { used = []; }
  const ch = store.get('character');
  const s = linesLib.pickLine({ now, equipped: ch?.equipped || {}, pet: ch?.equipped?.pet || null, type: runnerTypeOf(shared.engine.displayStats(store.get('body'))).id, used });
  used.push(s); try { sessionStorage.setItem(key, JSON.stringify(used)); } catch (e) { /* 무시 */ }
  return s;
}

/** 이번 주 7칸을 글자로: 달린 날은 🟧, 안 달린 날은 ⬜(빨강·엑스 없음). 날짜·장소·거리는 넣지 않는다. */
function weekCopy() {
  const mon = new Date(); mon.setHours(0, 0, 0, 0); mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7));
  const days = new Set((store.get('runs', []) || []).filter(r => r.source !== 'manual').map(r => new Date(r.startedAt).toDateString()));
  const cells = Array.from({ length: 7 }, (_, i) => { const d = new Date(mon); d.setDate(d.getDate() + i); return days.has(d.toDateString()); });
  return `${cells.map(x => (x ? '🟧' : '⬜')).join('')} runee ${cells.filter(Boolean).length}일`;
}

function growthBattery() {
  try { return shared.status.engine === 'real' && shared.engine.growthBattery ? shared.engine.growthBattery(store.get('runs', []) || [], { now: new Date().toISOString() }) : null; }
  catch (e) { return null; }
}
/** 주 단위 이어 달리기: { current, best, totalWeeks, thisWeekRan } (엔진 우선, 없으면 간이 계산) */
function weeklyStreak() {
  const runs = store.get('runs', []) || [];
  try { if (shared.status.engine === 'real' && shared.engine.weeklyStreak) return shared.engine.weeklyStreak(runs, { now: new Date().toISOString() }); } catch (e) { /* 아래 간이 계산 */ }
  const cur = labels.weeksStreak(runs); return { current: cur, best: cur, totalWeeks: cur, thisWeekRan: false };
}

// ───── 화면 그리기 ─────
const $screen = () => document.getElementById('screen');
const $tabs = () => document.getElementById('tabs');

async function render() {
  const token = ++renderToken;
  const { route: asked, params } = parseHash();
  let route = ROUTES[asked] ? asked : 'home';
  const onboarded = store.get('app')?.onboarded && store.get('character');
  if (!onboarded && route !== 'onboarding' && route !== 'settings') route = 'onboarding';
  if (onboarded && route === 'onboarding' && params.redo !== '1') route = 'home';

  if (current?.unmount) { try { current.unmount(); } catch (e) { console.error(e); } }
  current = null;
  document.querySelectorAll('#device .rn-sheet, #device .rn-scrim').forEach(n => n.remove()); // 열려 있던 시트 닫기
  const el = $screen();
  el.innerHTML = '';
  el.scrollTop = 0;
  ctx = buildCtx(route, params);
  document.body.dataset.route = route;
  delete document.body.dataset.immersive; // 화면 모듈이 ctx.setImmersive(true)로 다시 켠다
  if (route === 'share') document.body.dataset.immersive = '1';
  el.focus({ preventScroll: true }); // 화면을 옮기면 화면 읽기 프로그램이 새 화면부터 읽게 한다
  drawTabs(route, !!onboarded);

  const holder = h('div', { class: 'rn-mount' });
  // 캐릭터 탭의 윗줄(성장·꾸미기·상점)
  if (CHAR_SUBNAV.some(([r]) => r === route)) {
    el.append(h('nav', { class: 'rn-seg rn-subnav', 'aria-label': '캐릭터 메뉴' },
      CHAR_SUBNAV.map(([r, label]) => h('button', { type: 'button', class: 'rn-seg__item', 'aria-selected': r === route ? 'true' : 'false', onclick: () => navigate(r) }, label))));
  }
  if (enterNext && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) holder.classList.add('rn-enter');
  enterNext = false;
  el.append(holder);

  try {
    if (SLOTS[route]) {
      const mod = await modules.slotModule(route);
      if (token !== renderToken) return;
      if (mod?.mount) current = mod.mount(holder, ctx) || null;
      else holder.append(placeholder(SLOTS[route], `${SLOTS[route]} 화면은 다른 개발 방이 만들고 있어요. 파일이 생기면 이 자리에 자동으로 들어와요.`, ctx));
    } else {
      const file = SCREENS[route];
      const mod = await import(`../screens/${file}.js`);
      if (token !== renderToken) return;
      current = mod.mount(holder, ctx) || null;
    }
  } catch (e) {
    console.error('[화면 오류]', route, e);
    holder.innerHTML = '';
    holder.append(h('div', { class: 'rn-screen' }, header('화면을 열지 못했어요'), card(h('p', {}, '화면을 열지 못했어요. 기록은 그대로 있어요. 다시 시도해 볼까요?'), h('pre', { class: 'rn-err' }, String(e?.message || e)), button('다시 시도', () => render(), 'primary'), button('홈으로', () => navigate('home')))));
  }
}

function drawTabs(route, onboarded) {
  const bar = $tabs();
  bar.hidden = !onboarded || route === 'onboarding';
  bar.innerHTML = '';
  for (const t of TABS) {
    const on = t.routes.includes(route);
    const ico = h('i', { class: `rn-icon rn-i-${t.icon}`, 'aria-hidden': 'true' });
    bar.append(h('button', { type: 'button', class: 'rn-tab' + (t.center ? ' rn-tab--center' : ''), 'aria-current': on ? 'page' : null, onclick: () => navigate(t.to, {}, { quiet: true }) },
      t.center ? h('span', { class: 'rn-tab__bubble' }, ico) : ico,
      h('span', {}, t.label)));
  }
}

/** 설정 "글자 크게": 화면 글자를 한 단추로 키운다 */
function applyLargeText() { document.body.dataset.large = store.get('settings')?.largeText ? '1' : ''; }

// ───── 시작 ─────
export async function start() {
  ensureInitialState();
  shared = await modules.loadShared();
  applyLargeText();
  store.subscribe('settings', applyLargeText);
  ui.setItemResolver(id => shared.character.itemSrc?.(id));
  refreshBody();
  try { walletLib.make(store).normalize(); retryPending(); milestones.grant(store); goalsLib.make(store, walletLib.make(store)).settle(store.get('runs', []) || []); } catch (e) { console.warn('[start] 정산 실패', e); }
  // 다른 방의 파일이 나중에 생겼는지도 슬롯 이동 때마다 다시 확인한다.
  modules.refreshStatus().catch(() => {}); // 기다리지 않는다(다른 방 파일이 느려도 앱은 바로 열린다)
  window.addEventListener('hashchange', render);
  fitPhone();
  window.addEventListener('resize', fitPhone);
  window.runee = { store, navigate, get ctx() { return ctx; } }; // 점검용
  await render();
}

/** 앱을 열 때 몸을 기록에서 다시 계산한다(쉰 날만큼 단련이 줄어든 값을 보여 주려고). 반영한 기록만 쓴다. */
function refreshBody() {
  const runs = (store.get('runs', []) || []).filter(r => r.applied);
  const en = shared.engine;
  if (!runs.length || !en.rebuildBody || shared.status.engine !== 'real') return;
  try {
    const body = en.rebuildBody(runs, { now: new Date().toISOString() });
    store.set('body', body);
    const ch = store.get('character');
    if (ch && ch.stage !== en.stageOf(body)) { ch.stage = en.stageOf(body); store.set('character', ch); }
  } catch (e) { console.warn('[engine] 몸을 다시 계산하지 못했어요', e); }
}

// 작은 창에서는 폰 틀을 줄여 맞춘다.
function fitPhone() {
  const frame = document.getElementById('frame');
  const narrow = window.innerWidth <= 430;
  const sc = narrow ? 1 : Math.min(1, (window.innerHeight - 28) / 864, (window.innerWidth - 8) / 410);
  frame.style.setProperty('--scale', String(Math.max(0.4, sc)));
}
