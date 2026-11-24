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
  const rows = Array.from({ length: 3 }, () => {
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
        el('span', { className: 'rn-cap' }, course.name)),
      progress, scene),
    card(el('div', { className: 'rn-between' }, title('실시간 순위'), tank), ranking),
    el('div', { className: 'rg-watch-actions' },
      el('div', { className: 'rn-seg rg-speed', role: 'group', 'aria-label': '재생 속도' }, speedButtons),
      button('결과 바로 보기', onFinish, 'rn-btn--glass')),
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
      frames: [], shown: -1, loading: false, finished: false, pop: null, stopFace: null });
  });

  function caption(text) {
    speech.replaceChildren(el('p', { className: 'rn-bubble rn-bubble--left rg-caption', title: text }, el('span', {}, text)));
  }

  function drawOrder(order, zoom = false) {
    if (lastZoom === zoom && lastOrder && order.every((id, index) => id === lastOrder[index])) return '';
    const myRank = order.indexOf(meId);
    visible = zoom ? closeFinish.ids : myRank < 4 ? order.slice(0, 4) : [...order.slice(0, 3), meId];
    order.forEach((id, index) => {
      const runner = runners.get(id);
      const depthIndex = visible.indexOf(id);
      runner.node.hidden = depthIndex < 0;
      runner.marker.classList.toggle('is-leader', index === 0);
      if ((index === 0 || id === meId) && !runner.stopFace) {
        runner.stopFace = portrait(runner.face, ctx.character, runner.look, 'portrait', 32, runner.sample);
      }
      if (depthIndex < 0) return;
      const depth = depths[zoom ? 1 + 2 * depthIndex : depthIndex];
      runner.node.style.setProperty('--rg-runner-height', depth.height + 'px');
      runner.node.style.zIndex = depthIndex + 1;
      const label = (index + 1) + ' ' + runner.name;
      const suffix = id === meId ? ' (나)' : '';
      const fullLabel = label + suffix;
      if (runner.tag.title !== fullLabel) {
        runner.tag.title = fullLabel;
        runner.tag.classList.toggle('is-master', id === meId && myMedal?.kind === 'course' && myMedal.course === course.id);
        const medal = medalMarkOf(id) ? el('span', { className: 'rg-medal-mark', role: 'img', 'aria-label': id === meId ? myMedal.name : copy.medal },
          id === meId && myMedalSrc ? el('img', { src: myMedalSrc, alt: '' }) : icon('medal')) : null;
        runner.tag.replaceChildren(...[medal, el('span', { className: 'rg-runner-name' }, label), suffix].filter(Boolean));
      }
      if (!runner.loading && ctx.character && runner.look) {
        runner.loading = true;
        const cycle = !!ctx.character.hasRunCycle?.(runner.look);
        let pet = {};
        try { pet = id === meId ? ctx.petLook?.() ?? {} : {}; } catch { /* 다 큰 모습 */ }
        runnerFrames(ctx.character, runner.look, id === meId, pet).then((frames) => {
          if (disposed || !frames.length) return;
          runner.frames = frames;
          // 움직임 컷이 있는 몸은 컷을 넘기고, 없으면 예전처럼 위아래로 튄다
          runner.node.classList.toggle('has-cycle', cycle);
          runner.node.style.setProperty('--rg-aspect', (frames[0].width / frames[0].height).toFixed(3));
        }).catch(() => {});
      }
      if (lastOrder && lastOrder[index] !== id && !reduced.matches) {
        runner.pop?.cancel();
        runner.pop = runner.tag.animate?.([
          { transform: 'scale(.94)' }, { transform: 'scale(1.13)', offset: .55 }, { transform: 'scale(1)' },
        ], { duration: 300, easing: 'ease-out' });
      }
    });
    const top = myRank < 3 ? order.slice(0, 3) : [...order.slice(0, 2), meId];
    rows.forEach((item, index) => {
      const { row, rank, name } = item;
      const id = top[index];
      row.hidden = !id;
      item.entrantIndex = entrantIndexes.get(id);
      if (!id) return;
      const rankText = (order.indexOf(id) + 1) + '위';
      const runner = runners.get(id);
      if (rank.textContent !== rankText) rank.textContent = rankText;
      const displayName = id === meId ? runner.name + ' (나)' : runner.name;
      if (name.textContent !== displayName) name.textContent = displayName;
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
      const depthIndex = visible.indexOf(id);
      const depth = depths[zoom ? 1 + 2 * depthIndex : depthIndex];
      if (!depth) return;
      const behind = !zoom && id === meId && lastOrder.indexOf(id) >= 4;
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
    const orderText = drawOrder(a.order, zoom);
    drawGaps(a);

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
    if (!disposed && !document.hidden) request = requestAnimationFrame(draw);
  }

  caption('출발!');
  drawOrder(replay.frames[0].order);
  drawGaps(replay.frames[0]);
  drawCamera(replay.frames[0].distM, 0);
  document.addEventListener('visibilitychange', visibility);
  visibility();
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
