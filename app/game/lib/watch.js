import { runnerLooks } from './data.js';
import { button, card, closeButton, distance, el, fallbackPicture, icon, portrait, runnerName, title } from './ui.js';
import { createWorld, LANES } from './scene.js';
import { competition as copy } from '../../copy/competition.js';
import { medalSource } from './medal-moment.js';

const MAX_WINDOW = 600;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
// 앞뒤 줄(깊이): 뒤 줄일수록 작고 길 윗면에 가깝다. 발 위치는 scene.js의 LANES(길 윗면에서 아래로)
const depths = [
  { height: 80, lane: 0, offset: 12 },
  { height: 96, lane: 1, offset: 4 },
  { height: 116, lane: 2, offset: -4 },
  { height: 130, lane: 3, offset: -12 },
];
const TRACK_INSET = 56;   // game.css .rg-track의 좌우 여백과 같다
const STEP_MS = 80;       // 달리기 컷 한 장의 시간
const READY_WAIT_MS = 1500;   // 출발 전에 나와 처음 화면의 주자 그림을 기다리는 가장 긴 시간. 작전 화면에서 미리 만들어 보통은 바로 출발한다(2026-12-06)
const CAMERA_HOLD_MS = 1500; // 카메라에 비출 주자(앞선 주자·나·라이벌 밖의 빈자리)를 바꾸는 가장 짧은 간격. 출발 직후 순위가 엎치락뒤치락해도 그림이 들락날락하지 않게

function closeFinishWindow({ replay, places }, duration) {
  const [first, second] = places;
  const lastTime = places.at(-1)?.timeSec;
  if (!second || !lastTime) return null;
  let finish = replay.closeFinish;
  if (!finish) {
    // Frames use a normalized clock. Read the gap from the actual finish times,
    // since adjacent frames can be several race seconds apart.
    const fromT = replay.frames.find(({ t }) => t >= 0.9)?.t;
    if (fromT === undefined || second.timeSec / lastTime < fromT) return null;
    const gapSec = second.timeSec - first.timeSec;
    finish = { close: gapSec <= 1.5, ids: [first.id, second.id], fromT };
  }
  if (!finish.close) return null;
  const finishT = Math.max(...finish.ids.map((id) => places.find((place) => place.id === id).timeSec)) / lastTime;
  return { ids: finish.ids, start: finish.fromT * duration,
    end: finishT * duration + 350 };
}

async function runnerFrames(character, look, withPet = false, pet = {}) {
  try {
    const frames = await character.runFrames?.(look, { size: 130, scale: character.pixelScale?.() ?? 1, count: 8, withPet, petStage: pet.petStage, petWear: pet.petWear });
    if (frames?.length) return frames;
  } catch {
    // A still image can work even when the animation is unavailable.
  }
  const image = await character.image?.(look, 'run', { size: 130, scale: character.pixelScale?.() ?? 1 });
  return image ? [image] : [];
}

// 주자 컷을 관전 전에 미리 만든다(2026-12-06). 작전 화면을 열 때 부르면, 출발을 누르는 동안 폰에서도 컷이 준비돼
// 관전을 열자마자 진짜 모습으로 출발한다. 예전에는 관전을 열고 "출발선에 서는 중"으로 기다렸는데, 그 장면이 너무 짧아
// 뜨는지도 알기 어렵고 바로 순위가 바뀌어 오류처럼 보였다(사용자 지적).
const prepared = new WeakMap();   // draft → Map(주자 id → Promise<컷[]>)
export function prepareRunners(ctx, draft) {
  if (!ctx?.character || !draft) return null;
  let map = prepared.get(draft);
  if (map) return map;
  map = new Map();
  prepared.set(draft, map);
  let looks;
  try { looks = runnerLooks(ctx.character, draft); } catch { return map; }
  let pet = {};
  try { pet = ctx.petLook?.() ?? {}; } catch { /* 다 큰 모습 */ }
  // 나 → 라이벌 → 나머지 순
  const ids = [...new Set([draft.me.id, draft.rival?.id, ...looks.keys()].filter((id) => looks.has(id)))];
  for (const id of ids) {
    const { look } = looks.get(id);
    if (!look) continue;
    const mine = id === draft.me.id;
    map.set(id, runnerFrames(ctx.character, look, mine, mine ? pet : {}));
  }
  return map;
}

// 카메라는 1~3위와 나를 비춘다(내가 3위 안이면 4위까지). 실시간 순위에는 같은 경기의 모든 주자가 나온다.
// 2026-12-06: 예전에는 라이벌도 꼭 비춰, 초반에 7위 라이벌이 2위 대신 화면에 들어와 "순위가 막 바뀐다"고 보였다(사용자 지적).
//   라이벌은 실시간 순위 목록의 "라이벌" 표시로 보인다. rivalId는 옛 호출을 위해 받기만 한다.
export function cameraRunners(order, meId, _rivalId) {
  const focus = new Set([...order.slice(0, 3), meId].filter(id => order.includes(id)));
  for (const id of order) {
    if (focus.size === depths.length) break;
    focus.add(id);
  }
  return order.filter(id => focus.has(id));
}

export function watch(ctx, draft, result, onFinish, onClose) {
  const { replay, course } = result;
  const { entrants } = draft;
  const meId = draft.me.id;
  const entrantIndexes = new Map(entrants.map(({ id }, index) => [id, index]));
  const myIndex = entrantIndexes.get(meId);
  const looks = runnerLooks(ctx.character, draft);
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const duration = replay.durationSec * 1000;
  const closeFinish = closeFinishWindow(result, duration);
  const closeIndexes = closeFinish?.ids.map((id) => entrants.findIndex((entrant) => entrant.id === id));
  const runners = new Map();
  let speed = 1;
  let elapsed = 0;
  let previous;
  let request = null;
  let frameIndex = 0;
  let eventIndex = 0;
  let disposed = false;
  let lastOrder;
  let lastZoom;
  let visible = [];
  let lastDistance;
  let lastTank;
  let cameraWidth = 150;
  let cameraCenter = 0;
  let started = false;
  const lanes = new Map();   // 카메라에 비친 주자 → 앞뒤 줄(depths 번호). 화면에 있는 동안 바꾸지 않는다
  let visibleSince = 0;
  let held = false;
  const warm = prepareRunners(ctx, draft);

  const remaining = el('strong', { className: 'rg-watch-number rn-num' }, distance(course.distanceM));
  const tank = el('span', { className: 'rn-cap rn-num' }, '체력 100%');
  const fill = el('span', { className: 'rg-progress-fill' });
  const progress = el('div', { className: 'rg-course-progress', 'aria-hidden': 'true' },
    el('span', { className: 'rg-progress-line' }), fill, icon('flag'));
  const speech = el('div', { className: 'rg-caption-row' });
  const closeCaption = el('p', { className: 'rn-badge rg-close-caption', 'aria-hidden': 'true', hidden: '' }, '접전!');
  const closeAnnouncement = el('span', { className: 'rn-sr', role: 'status' });
  const track = el('div', { className: 'rg-track' });
  const worldCanvas = el('canvas', { className: 'rg-world', 'aria-hidden': 'true' });
  const scene = el('div', { className: 'rg-scene rg-scene--' + (course.kind || 'flat') }, worldCanvas, track, speech, closeCaption);
  const world = createWorld(worldCanvas, course);
  let lastSize = '';
  const rows = Array.from({ length: entrants.length }, () => {
    const rank = el('strong', { className: 'rg-live-rank rn-num' });
    const name = el('span', { className: 'rg-live-name' });
    const gap = el('span', { className: 'rg-live-gap rn-num' });
    return { rank, name, gap, row: el('li', {}, rank, name, gap) };
  });
  const ranking = el('ol', {
    className: 'rg-live-list', 'aria-label': '실시간 순위와 선두와의 간격', 'aria-live': 'polite', 'aria-atomic': 'true',
  }, rows.map(({ row }) => row));
  const speedButtons = [1, 2].map((rate) => button('×' + rate, () => {
    speed = rate;
    speedButtons.forEach((item, index) => item.setAttribute('aria-pressed', String(index + 1 === rate)));
  }, '', { 'aria-pressed': String(rate === speed), 'aria-label': rate + '배속', className: 'rn-seg__item' }));
  const content = el('div', { className: 'rg-screen rg-watch', 'data-theme': 'night' },
    el('header', { className: 'rg-immersive-head' }, closeButton(onClose), title('대결 관전', 1),
      el('span', { className: 'rn-badge rn-badge--glass' }, '진행 중')),
    el('section', { className: 'rg-watch-stage', 'aria-label': '대결 진행' },
      el('div', { className: 'rn-between rg-watch-hud' },
        el('div', {}, el('p', { className: 'rn-cap' }, '내 남은 거리'), remaining),
        el('span', { className: 'rn-cap' }, `${course.name} · 참가 ${entrants.length}명`)),
      progress, scene),
    el('div', { className: 'rg-watch-actions' },
      el('div', { className: 'rn-seg rg-speed', role: 'group', 'aria-label': '재생 속도' }, speedButtons),
      button('결과 바로 보기', onFinish, 'rn-btn--glass')),
    card(el('div', { className: 'rn-between' }, title('실시간 순위'), tank), ranking),
    closeAnnouncement);

  // 출발선 이름표의 메달 표지(6차): 내가 메달을 끼었으면 내 이름표에, 이 코스의 주인이면 이름표가 금빛. 칸의 러너 가운데 일부(러너 번호로 정해짐)도 표지를 단다. 표지만 달고 능력치는 바꾸지 않는다.
  const myMedal = draft.me.gear.find(item => item.medal);
  const myMedalSrc = myMedal && medalSource(ctx.character, myMedal, true);
  const idHash = (text) => [...String(text)].reduce((sum, ch) => (sum * 31 + ch.charCodeAt(0)) >>> 0, 7);
  const medalMarkOf = (id) => id === meId ? Boolean(myMedal) : idHash(id) % 10 < 3;
  entrants.forEach(({ id, name }) => {
    const mine = id === meId;
    const { look, sample } = looks.get(id);
    const face = el('div', { className: 'rg-progress-face' });
    const marker = el('div', { className: 'rg-course-dot' + (mine ? ' is-me' : '') }, face);
    const sprite = el('div', { className: 'rg-sprite' }, fallbackPicture(sample));
    const tag = el('span', { className: 'rg-runner-tag' });
    const node = el('div', { className: 'rg-runner' + (mine ? ' is-me' : ''), hidden: '', 'aria-hidden': 'true' },
      sprite, tag);
    track.append(node);
    progress.append(marker);
    runners.set(id, { name: mine ? name : runnerName(name), node, marker, face, sprite, tag, look, sample,
      frames: [], shown: -1, loading: false, ready: null, finished: false, pop: null, stopFace: null });
  });

  // 주자 컷 만들기(2026-12-06): 예전에는 주자가 카메라에 처음 들어올 때 시작해, 폰에서는 그동안 다른 사람의 자리 그림이
  // 보였다가 진짜 모습으로 바뀌었다("대결 중간에 캐릭터가 변한다"). 이제 관전을 열 때 모든 주자를 바로 만들기 시작하고,
  // 나와 처음 화면에 나오는 주자가 준비된 뒤(최대 READY_WAIT_MS) 출발한다.
  function loadRunner(id) {
    const runner = runners.get(id);
    if (runner.ready) return runner.ready;
    if (!ctx.character || !runner.look) return (runner.ready = Promise.resolve());
    runner.loading = true;
    const cycle = !!ctx.character.hasRunCycle?.(runner.look);
    let pet = {};
    try { pet = id === meId ? ctx.petLook?.() ?? {} : {}; } catch { /* 다 큰 모습 */ }
    const made = warm?.get(id) ?? runnerFrames(ctx.character, runner.look, id === meId, pet);
    runner.ready = made.then((frames) => {
      if (disposed || !frames.length) return;
      runner.frames = frames;
      // 움직임 컷이 있는 몸은 컷을 넘기고, 없으면 예전처럼 위아래로 튄다
      runner.node.classList.toggle('has-cycle', cycle);
      runner.node.style.setProperty('--rg-aspect', (frames[0].width / frames[0].height).toFixed(3));
    }).catch(() => {});
    return runner.ready;
  }

  function caption(text) {
    speech.replaceChildren(el('p', { className: 'rn-bubble rn-bubble--left rg-caption', title: text }, el('span', {}, text)));
  }

  // 줄 정하기(2026-12-06): 예전에는 "비친 주자 가운데 몇 위인가"로 줄과 크기를 정해, 순위가 바뀔 때마다 같은 자리의 그림이
  // 순간적으로 크기·위치를 바꿔 캐릭터가 바뀌는 것처럼 보였다. 이제 나는 늘 맨 앞줄, 다른 주자는 화면에 들어올 때 빈 줄을 받아 나갈 때까지 지킨다.
  function assignLanes(ids) {
    for (const id of [...lanes.keys()]) if (!ids.includes(id)) lanes.delete(id);
    const used = new Set(lanes.values());
    for (const id of [meId, ...ids]) {
      if (!ids.includes(id) || lanes.has(id)) continue;
      const free = (id === meId ? [3, 2, 1, 0] : [0, 1, 2, 3]).find((lane) => !used.has(lane));
      lanes.set(id, free);
      used.add(free);
    }
  }
  const depthOf = (id, zoom) => {
    if (zoom) { const index = visible.indexOf(id); return index < 0 ? null : depths[1 + 2 * index]; }
    return lanes.has(id) ? depths[lanes.get(id)] : null;
  };

  // 비출 주자는 한 번에 한 명씩만 바꾼다. 꼭 비출 주자(선두·나·라이벌)가 빠졌으면 바로 넣고(가장 뒤의 다른 주자를 뺀다),
  // 나머지 빈자리는 CAMERA_HOLD_MS가 지나야 한 명 바꾼다.
  function pickVisible(order) {
    const next = cameraRunners(order, meId, draft.rival?.id);
    const now = performance.now();
    held = false;
    if (!started || !visible.length || lastZoom) { visibleSince = now; return next; }
    const byRank = (ids) => order.filter((id) => ids.includes(id));
    let keep = visible.filter((id) => order.includes(id));
    if (next.length === keep.length && next.every((id) => keep.includes(id))) return byRank(keep);
    const must = [order[0], meId].filter((id) => order.includes(id));
    const dropOne = (ids) => {   // 꼭 비출 주자가 아니고 next에도 없는(없으면 가장 뒤의) 주자 하나를 뺀다
      const spare = byRank(ids).filter((id) => !must.includes(id));
      const out = [...spare].reverse().find((id) => !next.includes(id)) ?? spare.at(-1);
      return ids.filter((id) => id !== out);
    };
    const missing = must.filter((id) => !keep.includes(id));
    if (missing.length) {
      for (const id of missing) { if (keep.length >= depths.length) keep = dropOne(keep); keep.push(id); }
      visibleSince = now;
      return byRank(keep);
    }
    if (now - visibleSince < CAMERA_HOLD_MS) { held = true; return byRank(keep); }
    const add = next.find((id) => !keep.includes(id));
    if (add) { if (keep.length >= depths.length) keep = dropOne(keep); keep.push(add); }
    else keep = keep.filter((id) => next.includes(id));
    visibleSince = now;
    held = !(next.length === keep.length && next.every((id) => keep.includes(id)));
    return byRank(keep);
  }

  function drawOrder(order, zoom = false) {
    const same = lastZoom === zoom && lastOrder && order.every((id, index) => id === lastOrder[index]);
    if (same && !held) return '';
    const picked = zoom ? closeFinish.ids : pickVisible(order);
    if (same && picked.length === visible.length && picked.every((id, index) => id === visible[index])) return '';
    visible = picked;
    if (!zoom) assignLanes(visible);
    order.forEach((id, index) => {
      const runner = runners.get(id);
      const depthIndex = visible.indexOf(id);
      runner.node.hidden = depthIndex < 0;
      runner.marker.classList.toggle('is-leader', index === 0);
      if ((index === 0 || id === meId) && !runner.stopFace) {
        runner.stopFace = portrait(runner.face, ctx.character, runner.look, 'portrait', 32, runner.sample);
      }
      if (depthIndex < 0) return;
      const depth = depthOf(id, zoom);
      runner.node.style.setProperty('--rg-runner-height', depth.height + 'px');
      runner.node.style.zIndex = depths.indexOf(depth) + 1;
      runner.tag.title = runner.name;
      runner.tag.textContent = String(index + 1);
      runner.tag.classList.toggle('is-master', id === meId && myMedal?.kind === 'course' && myMedal.course === course.id);
      loadRunner(id);
      if (lastOrder && lastOrder[index] !== id && !reduced.matches) {
        runner.pop?.cancel();
        runner.pop = runner.tag.animate?.([
          { transform: 'scale(.94)' }, { transform: 'scale(1.13)', offset: .55 }, { transform: 'scale(1)' },
        ], { duration: 300, easing: 'ease-out' });
      }
    });
    rows.forEach((item, index) => {
      const { row, rank, name } = item;
      const id = order[index];
      row.hidden = !id;
      item.entrantIndex = entrantIndexes.get(id);
      if (!id) return;
      rank.textContent = (index + 1) + '위';
      const runner = runners.get(id);
      const displayName = runner.name + (id === meId ? ' (나)' : id === draft.rival?.id ? ` · ${copy.rivalTag}` : '');
      const medal = medalMarkOf(id) ? el('span', { className: 'rg-medal-mark', role: 'img', 'aria-label': id === meId ? myMedal.name : copy.medal },
        id === meId && myMedalSrc ? el('img', { src: myMedalSrc, alt: '' }) : icon('medal')) : null;
      name.replaceChildren(el('span', { className: 'rg-live-name-text' }, displayName), ...(medal ? [medal] : []));
      row.classList.toggle('is-me', id === meId);
    });
    const changed = lastOrder ? order.findIndex((id, index) => id !== lastOrder[index]) : -1;
    lastOrder = order;
    lastZoom = zoom;
    return changed < 0 ? '' : (changed + 1) + '위 ' + runners.get(order[changed]).name;
  }

  function drawGaps({ order, distM }) {
    const leader = entrantIndexes.get(order[0]);
    const leaderM = distM[leader];
    for (const { gap, entrantIndex } of rows) {
      if (entrantIndex === undefined) continue;
      const text = entrantIndex === leader ? '선두' : Math.max(0, Math.round(leaderM - distM[entrantIndex])) + 'm';
      if (gap.textContent !== text) gap.textContent = text;
    }
  }

  function drawCamera(meters, delta, zoom = false) {
    const leader = Math.max(...meters);
    const focus = zoom ? closeIndexes.map((index) => meters[index]) : meters;
    const front = Math.max(...focus);
    const last = Math.min(...focus);
    const myMeters = meters[myIndex];
    // When the field is wider than the window, give the leader and player priority.
    const back = zoom || front - last <= MAX_WINDOW ? last : Math.max(front - MAX_WINDOW, myMeters);
    const spread = front - back;
    const targetWidth = clamp(spread + 100, 150, MAX_WINDOW);
    const follow = zoom || reduced.matches ? 1 : 1 - Math.exp(-delta / 135);
    cameraWidth = Math.max(spread, cameraWidth + (targetWidth - cameraWidth) * follow);
    const targetCenter = (front + back) / 2;
    cameraCenter = clamp(cameraCenter + (targetCenter - cameraCenter) * follow,
      front - cameraWidth / 2, back + cameraWidth / 2);
    const start = cameraCenter - cameraWidth / 2;
    const x = (meter) => 100 * (meter - start) / cameraWidth;
    const size = scene.clientWidth + 'x' + scene.clientHeight;
    if (size !== lastSize) { lastSize = size; world.resize(); }
    const trackW = Math.max(1, scene.clientWidth - TRACK_INSET * 2);
    const ground = world.draw({ start, width: cameraWidth, left: TRACK_INSET, trackW, reduced: reduced.matches,
      finalStretch: scene.classList.contains('is-final') });
    fill.style.width = 100 * leader / course.distanceM + '%';
    progress.classList.toggle('has-close-faces', leader - myMeters < course.distanceM * .09);
    entrants.forEach(({ id }, index) => {
      const runner = runners.get(id);
      const meter = meters[index];
      runner.marker.style.left = 100 * meter / course.distanceM + '%';
      const depth = visible.includes(id) ? depthOf(id, zoom) : null;
      if (!depth) return;
      const behind = !zoom && lastOrder.indexOf(id) >= depths.length;
      const position = behind ? Math.min(x(meter), 18) : x(meter);
      const shown = clamp(position + depth.offset, 0, 100);
      runner.node.style.left = shown + '%';
      // 발은 그 자리의 길 높이 + 줄 깊이. 오르막에서는 앞으로, 내리막에서는 살짝 뒤로 기운다
      const at = start + shown / 100 * cameraWidth;
      runner.node.style.top = (ground.roadY(at) + LANES[depth.lane]) + 'px';
      const lean = Math.atan(-ground.slope(at)) * 180 / Math.PI;
      runner.node.style.setProperty('--rg-lean', (lean > 0 ? lean * 0.6 : lean * 0.35).toFixed(1) + 'deg');
      runner.node.classList.toggle('is-finished', runner.finished);
      if (runner.frames.length) {
        const next = reduced.matches || runner.finished ? 0 : Math.floor(elapsed / STEP_MS + index * 3) % runner.frames.length;
        if (runner.shown !== next) {
          runner.sprite.replaceChildren(runner.frames[next]);
          runner.shown = next;
        }
      }
    });
  }

  function advance(delta) {
    if (!closeFinish || reduced.matches || elapsed >= closeFinish.end) return elapsed + delta * speed;
    const before = Math.max(0, closeFinish.start - elapsed) / speed;
    if (delta <= before) return elapsed + delta * speed;
    const start = Math.max(elapsed, closeFinish.start);
    const slow = Math.min(delta - before, (closeFinish.end - start) / 0.5);
    return start + slow * 0.5 + (delta - before - slow) * speed;
  }

  // 출발 순위(2026-12-06): 모두 같은 자리에 서 있는 첫 장면의 순서는 참가 순서라 "나 1위"로 시작했다가 바로 바뀌었다.
  //   주자 사이가 처음 벌어진 장면의 순위를 출발 때부터 쓴다.
  const spreadOf = ({ distM }) => Math.max(...distM) - Math.min(...distM);
  const firstSpread = replay.frames.findIndex((frame) => spreadOf(frame) >= 0.5);
  const startOrder = (replay.frames[firstSpread] ?? replay.frames.at(-1)).order;
  // 출발 순위는 출발 장면에만 쓴다: 모두 결승선에 닿은 마지막 장면도 거리 차가 0이라 출발 순위로 돌아가 순위가 뒤집혀 보였다(2026-12-17 버그 사냥 4-1)
  const orderOf = (frame) => (firstSpread < 0 || replay.frames.indexOf(frame) < firstSpread ? startOrder : frame.order);

  function draw(now) {
    request = null;
    if (disposed || document.hidden) return;
    const delta = previous === undefined ? 0 : now - previous;
    elapsed = advance(delta);
    previous = now;
    const isClose = !!closeFinish && elapsed >= closeFinish.start && elapsed < closeFinish.end;
    const zoom = isClose && !reduced.matches;
    scene.classList.toggle('is-close-finish', zoom);
    if (closeCaption.hidden === isClose) {
      closeCaption.hidden = !isClose;
      speech.hidden = isClose;
      closeAnnouncement.textContent = isClose ? '접전!' : '';
    }
    const time = Math.min(1, elapsed / duration);
    const { frames, events } = replay;
    while (frameIndex + 1 < frames.length && frames[frameIndex + 1].t <= time) frameIndex++;
    const a = frames[frameIndex];
    const b = frames[frameIndex + 1] ?? a;
    const blend = a === b || reduced.matches ? 0 : (time - a.t) / (b.t - a.t);
    const interpolate = (start, end) => start + (end - start) * blend;
    const orderText = drawOrder(orderOf(a), zoom);
    drawGaps({ ...a, order: orderOf(a) });

    let subtitle;
    let passing;
    while (eventIndex < events.length && events[eventIndex].at <= time) {
      const event = events[eventIndex++];
      if (event.type === 'finish') runners.get(event.id).finished = true;
      if (!subtitle || event.id === meId || subtitle.id !== meId) subtitle = event;
      if (event.type === 'pass' || event.type === 'lead') passing = event;
    }
    const text = (orderText && passing ? passing.text : subtitle?.text) ?? orderText;
    if (text) caption(text);
    const meters = a.distM.map((meter, index) => runners.get(entrants[index].id).finished ? course.distanceM
      : interpolate(meter, b.distM[index]));
    const left = Math.max(0, Math.round(course.distanceM - meters[myIndex]));
    const energy = Math.round(interpolate(a.tank[myIndex], b.tank[myIndex]));
    if (left !== lastDistance) remaining.textContent = distance(lastDistance = left);
    if (energy !== lastTank) tank.textContent = '체력 ' + (lastTank = energy) + '%';
    if (course.distanceM - Math.max(...meters) <= 200) scene.classList.add('is-final');
    if (reduced.matches) runners.forEach(({ pop }) => pop?.cancel());
    drawCamera(meters, delta, zoom);
    if (elapsed >= duration + 850) onFinish();
    else request = requestAnimationFrame(draw);
  }

  function visibility() {
    if (request !== null) cancelAnimationFrame(request);
    request = null;
    previous = undefined;
    if (started && !disposed && !document.hidden) request = requestAnimationFrame(draw);
  }

  const firstOrder = orderOf(replay.frames[0]);
  const firstShown = cameraRunners(firstOrder, meId, draft.rival?.id);
  // 나 → 처음 화면의 주자 → 나머지 순으로 만들기 시작한다(나머지는 경주 중에 끝난다)
  const firstIds = [...new Set([meId, ...firstShown])];
  const firstLoads = firstIds.map(loadRunner);
  entrants.forEach(({ id }) => loadRunner(id));
  drawOrder(firstOrder);
  drawGaps({ ...replay.frames[0], order: firstOrder });
  drawCamera(replay.frames[0].distM, 0);
  document.addEventListener('visibilitychange', visibility);
  Promise.race([Promise.all(firstLoads), new Promise((done) => setTimeout(done, READY_WAIT_MS))]).then(() => {
    if (disposed) return;
    started = true;
    caption('출발!');
    lastOrder = undefined;   // 준비 중에 그린 순서를 지우고 출발 그림을 다시 그린다
    drawOrder(firstOrder);
    drawCamera(replay.frames[0].distM, 0);
    visibility();
  });
  return {
    content,
    dispose() {
      disposed = true;
      if (request !== null) cancelAnimationFrame(request);
      document.removeEventListener('visibilitychange', visibility);
      runners.forEach(({ pop, stopFace }) => {
        pop?.cancel();
        stopFace?.();
      });
    },
  };
}
