import { isWaitingRun } from '../../core/run-eligibility.js';
import { competition as copy } from '../../copy/competition.js';
import { TESTER_EDITION } from '../../core/tester-edition.js';
export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === 'click') node.addEventListener('click', value);
    else if (key === 'className') node.className = value;
    else node.setAttribute(key, value);
  }
  node.append(...children.flat(Infinity).filter((child) => child != null));
  return node;
}

export const button = (label, click, variant = '', extra = {}) => el('button', {
  type: 'button', className: 'rn-btn ' + variant, click, ...extra,
}, label);

// 홈의 '성장에 반영하기'가 열리는 기록만 안내한다. 자동 재시도 중인 기록은 제외한다.
export function restSweatLine(ctx) {
  const settings = ctx.store.get('settings');
  const waiting = (ctx.store.get('runs') ?? []).some(run => isWaitingRun(run, settings) && !run.pending);
  if (!waiting) return copy.weekSweatRest;
  return el('span', { className: 'rn-between' }, copy.waitingRun,
    button(copy.goHome, () => ctx.navigate('home'), 'rn-btn--sm rn-btn--soft'));
}

export const icon = (name) => el('span', { className: 'rn-icon rn-i-' + name, 'aria-hidden': 'true' });
export const hint = (text) => el('p', { className: 'rn-cap' }, text);
export const title = (text, level = 2) => el('h' + level, {
  className: level === 1 ? 'rn-h1' : 'rn-h3', ...(level === 1 ? { tabindex: '-1' } : {}),
}, text);
export const card = (...children) => el('section', { className: 'rn-card rn-card--tight rg-card' }, children);
export const badge = (text) => el('span', { className: 'rn-badge rn-badge--primary' }, text);
export const runnerName = (name) => name.replace(/^연습\s+/, '');
export const closeButton = (click) => button(icon('close'), click, 'rn-btn--icon rn-btn--glass', {
  'aria-label': '닫고 출전 화면으로',
});
export const localNotice = () => hint(TESTER_EDITION ? '공식 결과는 이 기기에만 저장돼요. 온라인 대결은 준비 중이에요.' : '공식 결과는 이 기기에만 저장돼요.');

export function formatTime(seconds, precise = false) {
  const scale = precise ? 100 : 1;
  const ticks = Math.round(seconds * scale);
  const minutes = Math.floor(ticks / (60 * scale));
  const rest = ticks % (60 * scale);
  return minutes + ':' + (rest / scale).toFixed(precise ? 2 : 0).padStart(precise ? 5 : 2, '0');
}

export function formatGap(seconds) {
  const rounded = Math.round(seconds);
  if (!rounded && seconds > 0) return '1초 미만';
  const minutes = Math.floor(rounded / 60);
  return (minutes ? minutes + '분 ' : '') + rounded % 60 + '초';
}

const number = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 2 });
export const points = (value) => number.format(value);
export const distance = (meters) => meters >= 1000 ? points(meters / 1000) + 'km' : Math.round(meters) + 'm';

// 그림이 아직 안 왔을 때 대신 보이는 자리 그림: 앱 안의 전신 인물 그림(작은 것). 예전에는 앱 밖 폴더의 견본 그림을 가리켜 폰 앱에서 깨졌다(2026-11-24).
// 2026-12-06: 다른 사람 그림이 그대로 보였다가 진짜 모습으로 바뀌어 "캐릭터가 중간에 변한다"고 보였다(대결 관전, 폰).
//   그래서 흐린 그림자(game.css .rg-sample)로만 보이고, 0.6초 안에 진짜 그림이 오면 그림자도 보이지 않는다.
const samples = ['m', 'w', 'f-round-bob', 'slim-buzz', 'round-short-curly', 'f-slim-long-straight'];
export function fallbackPicture(index = 0) {
  return el('img', {
    className: 'rg-sample', alt: '', draggable: 'false', 'aria-hidden': 'true',
    src: new URL('../../assets/character/whole/' + samples[index % samples.length] + '-L3-stand-s.webp', import.meta.url).href,
  });
}

export function portrait(holder, character, look, pose, size, index) {
  let disposed = false;
  const fallback = fallbackPicture(index);
  if (pose === 'portrait') fallback.classList.add('rg-sample--face');
  holder.replaceChildren(fallback);
  if (!look || !character?.render) return () => holder.replaceChildren();
  const layer = el('div', { className: 'rg-picture' });
  holder.append(layer);
  let view;
  const layerReady = () => { if (!disposed && layer.childElementCount) fallback.hidden = true; };
  try {
    view = character?.render?.(layer, look, { pose, size });
    Promise.resolve(view?.ready).then(layerReady).catch(() => layer.remove());
  } catch {
    layer.remove();
  }
  return () => {
    disposed = true;
    view?.destroy?.();
    holder.replaceChildren();
  };
}

// Heights in the preview follow the course segments in A2 §3.2.
const profiles = {
  flat: [[0, 77], [100, 77]],
  hill: [[0, 77], [30, 77], [40, 27], [50, 77], [100, 77]],
  finalHill: [[0, 77], [80, 77], [92, 24], [100, 24]],
};
export function profile(course, decisive) {
  const node = el('span', { className: 'rg-profile rg-profile--' + course.kind, 'aria-hidden': 'true' });
  if (decisive) {
    const highlight = el('span', { className: 'rg-decisive' });
    highlight.style.left = 100 * decisive.fromM / course.distanceM + '%';
    highlight.style.width = 100 * (decisive.toM - decisive.fromM) / course.distanceM + '%';
    node.append(highlight);
  }
  const graph = profiles[course.kind] ?? profiles.flat;
  const area = el('span', { className: 'rg-profile-area' });
  area.style.clipPath = 'polygon(' + [...graph, [100, 100], [0, 100]].map(([x, y]) => x + '% ' + y + '%').join(',') + ')';
  const line = el('span', { className: 'rg-profile-line' });
  line.style.clipPath = 'polygon(' + [...graph, ...[...graph].reverse().map(([x, y]) => [x, y + 8])]
    .map(([x, y]) => x + '% ' + y + '%').join(',') + ')';
  node.append(area, line);
  return node;
}

// 제목 옆 ⓘ "비슷한 실력끼리 붙어요" (화면 방의 ctx.ui.info 부품, app/README.md 12절). 부품이 없으면 제목만.
export function titleWithMatchInfo(ctx, node, official) {
  const ui = ctx?.ui;
  if (!ui?.info) return node;
  const matching = official
    // "같은 리그 7명"은 승급 직후(아래 칸 러너가 섞임)와 어긋난다(2026-12-17 반박 검사 ⑰)
    ? '오늘 리그는 지금 능력치로 정해요. 비슷한 실력의 러너 7명과 달려요.'
    : '예상 기록이 비슷한 연습 상대 7명과 달려요.';
  return el('div', { className: 'rg-title-info' }, node,
    ui.info('대결 상대', [matching, '장비 효과는 최대 +2점이에요.']));
}
