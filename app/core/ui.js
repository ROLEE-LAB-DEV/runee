// 화면 공통 도우미. 색·글자 크기는 여기서 정하지 않고 theme.css(와 디자인 방의 tokens.css)의 값을 쓴다.
import { STATS, STAT_KEYS, STAT_BAR_MAX } from './labels.js';

/** 요소 만들기: h('div', {class:'x', onclick:fn}, '글', child ...) */
export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'style' && typeof v === 'object') {
      for (const [sk, sv] of Object.entries(v)) {
        if (sv === null || sv === undefined) continue;
        if (sk.startsWith('--')) el.style.setProperty(sk, String(sv)); else el.style[sk] = sv;
      }
    }
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) {
    if (kid === null || kid === undefined || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** 화면 전용 스타일 불러오기: loadCss(import.meta.url, 'home.css') — 같은 폴더의 css를 한 번만 붙인다 */
export function loadCss(metaUrl, file) {
  const href = new URL(file, metaUrl).href;
  if ([...document.querySelectorAll('link[rel=stylesheet]')].some(l => l.href === href)) return;
  document.head.append(h('link', { rel: 'stylesheet', href }));
}

/** 아이콘: icon('home') → <i class="rn-icon rn-i-home"> (design/icons.css) */
export const icon = (name, cls = '') => h('i', { class: `rn-icon rn-i-${name} ${cls}`.trim(), 'aria-hidden': 'true' });

/** 아이템 그림. app/assets/<art>가 없으면 시제품 그림, 그것도 없으면 이름 첫 글자 자리표시. */
let itemResolver = null;
/** 캐릭터 모듈이 아이템 그림 경로를 알려 주는 함수를 등록한다(그림 파일 이름을 화면 코드에 박지 않으려고) */
export function setItemResolver(fn) { itemResolver = fn; }
export function itemImg(item, cls = '') {
  const box = h('span', { class: ('rn-item-img ' + cls).trim() });
  if (!item) return box;
  const img = new Image();
  let viaModule = null; try { viaModule = itemResolver?.(item.id) || null; } catch (e) { /* 아래 대체 경로 */ }
  const chain = [viaModule, item.art ? `assets/${item.art}` : null, item.proto ? `../prototype/app/assets/${item.proto}.png` : null].filter(Boolean);
  let i = 0;
  const next = () => {
    if (i < chain.length) { img.src = chain[i++]; return; }
    img.remove();
    box.classList.add('is-empty');
    box.textContent = (item.name || '?').slice(0, 1);
  };
  img.alt = item.name || '';
  img.loading = 'lazy';
  img.onerror = next;
  box.append(img);
  next();
  return box;
}

/** 아이템 칸(design .rn-slot). selected면 강조. */
export function slotBox(item, { label, selected, onclick } = {}) {
  const el = h('button', { type: 'button', class: 'rn-slot' + (item ? '' : ' rn-slot--empty'), 'data-grade': item ? String((item.grade ?? 0) + 1) : null, 'aria-selected': selected ? 'true' : null, 'aria-label': item ? item.name : (label || '빈 칸'), onclick });
  if (item) el.append(h('i', { class: 'rn-slot__grade' }), itemImg(item));
  if (label) el.append(h('span', { class: 'rn-slot__label' }, label));
  return el;
}

/** 능력치 막대(design .rn-stat). value = 화면에 보이는 값(10 + 숙련 + 단련), bonus = 장비 보정 */
export function statBar(key, value, bonus = 0, max = STAT_BAR_MAX) {
  const el = h('div', { class: 'rn-stat', 'data-stat': key, style: { '--val': Math.max(0.02, Math.min(1, value / max)).toFixed(3) }, role: 'img', 'aria-label': `${STATS[key].name} ${value.toFixed(1)}${bonus ? `, 장비 보정 ${bonus.toFixed(2)}` : ''}` },
    h('span', { class: 'rn-stat__icon' }, icon('stat-' + key)),
    h('span', { class: 'rn-stat__name' }, STATS[key].name),
    h('span', { class: 'rn-stat__bar' }),
    h('span', { class: 'rn-stat__val' }, value.toFixed(1), bonus ? h('small', {}, '+' + bonus.toFixed(2)) : null));
  return el;
}

export function section(title, ...kids) {
  return h('section', { class: 'rn-sec' }, title ? h('h2', { class: 'rn-section-title' }, title) : null, ...kids);
}
export function card(...kids) { return h('div', { class: 'rn-card' }, ...kids); }
/** 버튼. cls 예: 'primary lg block' → rn-btn--primary rn-btn--lg rn-btn--block */
export function button(label, onclick, cls = '') {
  const mods = cls.split(/\s+/).filter(Boolean).map(m => 'rn-btn--' + m.replace(/^is-/, '')).join(' ');
  return h('button', { class: ('rn-btn ' + mods).trim(), type: 'button', onclick }, label);
}
export function badge(text, tone = '') { return h('span', { class: 'rn-badge' + (tone ? ' rn-badge--' + tone : '') }, text); }
export function soon(text = '준비 중') { return badge(text, 'soon'); }
export function note(text, ico = 'info') { return h('div', { class: 'rn-note' }, icon(ico), h('span', {}, text)); }
export function empty(title, text, action) {
  return h('div', { class: 'rn-empty' }, h('div', { class: 'rn-empty__title' }, title), text ? h('p', { class: 'rn-empty__text' }, text) : null, action || null);
}

let toastTimer;
export function toast(text) {
  document.getElementById('rn-toast')?.remove();
  const t = h('div', { id: 'rn-toast', class: 'rn-toast', role: 'status', 'aria-live': 'polite' }, h('span', {}, text));
  document.getElementById('device')?.append(t);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.remove(), 2600);
}

/** 아래에서 올라오는 창(design .rn-sheet). 닫는 함수를 돌려준다. Esc로도 닫히고, 닫으면 눌렀던 단추로 돌아간다. */
export function sheet({ title, body, actions = [] }) {
  const device = document.getElementById('device');
  const opener = document.activeElement;
  const onKey = e => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
  const close = () => { document.removeEventListener('keydown', onKey); scrim.remove(); box.remove(); if (opener && opener.isConnected) opener.focus?.(); };
  const scrim = h('div', { class: 'rn-scrim', onclick: close });
  const box = h('div', { class: 'rn-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': title || '안내', tabindex: '-1' },
    title ? h('h2', { class: 'rn-h2', style: { marginBottom: '12px' } }, title) : null,
    h('div', { class: 'rn-stack' }, body),
    h('div', { class: 'rn-stack', style: { marginTop: '16px' } },
      ...actions.map(a => h('button', { type: 'button', class: 'rn-btn rn-btn--block ' + (a.cls ? a.cls.split(/\s+/).map(m => 'rn-btn--' + m).join(' ') : ''), onclick: () => { if (a.onclick?.() !== false) close(); } }, a.label)),
      actions.length ? null : h('button', { type: 'button', class: 'rn-btn rn-btn--block', onclick: close }, '닫기')));
  device.append(scrim, box);
  document.addEventListener('keydown', onKey);
  box.focus();
  return close;
}

/** 화면 제목줄: 제목, 보조 글, 오른쪽 자리 */
export function header(title, sub, right) {
  return h('div', { class: 'rn-between rn-pagehead' },
    h('div', {}, h('h1', { class: 'rn-h1' }, title), sub ? h('p', { class: 'rn-sub' }, sub) : null), right || null);
}

/** 준비 중 화면 */
export function placeholder(title, text, ctx, backTo = 'home') {
  return h('div', { class: 'rn-page' },
    header(title),
    card(h('div', { class: 'rn-empty' },
      h('div', { class: 'rn-empty__title' }, '준비 중이에요'),
      h('p', { class: 'rn-empty__text' }, text || '이 화면은 다른 개발 방이 만들고 있어요. 만들어지면 여기에 자동으로 들어와요.'),
      button('홈으로', () => ctx.navigate(backTo), 'primary'))));
}

export { STAT_KEYS };

/** 짧은 진동(안드로이드 지침: 적을수록 좋다). 성장 반영·외형 단계 오름·훈장 얻음 세 곳에서만 쓴다. 설정 "진동"이 꺼져 있거나 지원하지 않으면 조용히 넘어간다. */
export function vibrate(kind, settings) {
  try {
    if (settings && settings.vibration === false) return;
    if (!('vibrate' in navigator)) return;
    navigator.vibrate(kind === 'growth' ? 15 : [20, 60, 20]);
  } catch (e) { /* 조용히 */ }
}

/** 숫자가 옛 값에서 새 값으로 굴러 올라간다(0.6초). 움직임 줄이기면 바로 새 값. el.textContent를 바꾼다. */
export function countUp(el, from, to, { digits = 1, ms = 600, delay = 0 } = {}) {
  const fmt = v => v.toFixed(digits);
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || from === to) { el.textContent = fmt(to); return; }
  el.textContent = fmt(from);
  setTimeout(() => {
    const t0 = performance.now();
    const step = now => {
      const k = Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - k, 3);
      el.textContent = fmt(from + (to - from) * e);
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }, delay);
}

/** 오류 문구 틀(세 마디): 무엇이 안 됐나 + 기록은 안전 + 다음 한 가지. 농담·탓하는 말 없이. */
export function errorBox(what, action) {
  return h('div', { class: 'rn-note', role: 'alert' }, icon('info'),
    h('div', { class: 'rn-stack' }, h('b', {}, what), h('span', {}, '기록은 그대로 있어요.'), action || null));
}
