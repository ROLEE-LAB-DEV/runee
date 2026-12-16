// 화면 공통 도우미. 색·글자 크기는 여기서 정하지 않고 theme.css(와 디자인 방의 tokens.css)의 값을 쓴다.
import { STATS, STAT_KEYS, STAT_BAR_MAX } from './labels.js';
import { INFO as COPY_INFO, CURVE, COMMON, GROWTH } from '../copy/ko.js';
import * as sfx from './sfx.js';
import * as music from './music.js';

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
/** 기존 아이콘의 밝기·결은 두고 색만 입힌다(완주 선물 신발·액세서리, 단짝 반다나). 아이콘이 없는 겉모습을 새로 그리지 않고 같은 그림에 색을 바꿔 쓴다. */
function colorize(base, hex) {
  const w = base.naturalWidth, h = base.naturalHeight;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(base, 0, 0);
  const d = g.getImageData(0, 0, w, h), px = d.data;
  const t = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  let sum = 0, n = 0;
  for (let i = 0; i < px.length; i += 4) if (px[i + 3] > 200) { sum += 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]; n++; }
  const mean = n ? sum / n : 128;
  for (let i = 0; i < px.length; i += 4) {
    if (!px[i + 3]) continue;
    const l = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    const k = 0.62 + 0.38 * Math.max(0, Math.min(1.7, l / mean));   // 밝은 곳은 밝게, 그늘은 어둡게
    for (let j = 0; j < 3; j++) px[i + j] = Math.max(0, Math.min(255, t[j] * k));
  }
  g.putImageData(d, 0, 0);
  return c.toDataURL('image/png');
}
export function itemImg(item, cls = '') {
  const box = h('span', { class: ('rn-item-img ' + cls).trim() });
  if (!item) return box;
  const img = new Image();
  let viaModule = null; try { viaModule = itemResolver?.(item.id) || null; } catch (e) { /* 아래 대체 경로 */ }
  // 자기 아이콘이 없고 바탕 아이콘(iconBase)만 있는 겉모습: 바탕 아이콘에 item.color를 입힌다
  let tintBase = null; if (!viaModule && item.iconBase && /^#[0-9a-f]{6}$/i.test(item.color || '')) { try { tintBase = itemResolver?.(item.iconBase) || null; } catch (e) { /* 아래 대체 경로 */ } }
  const chain = [item.medal ? null : viaModule, item.art ? `assets/${item.art}` : null, item.proto ? `../prototype/app/assets/${item.proto}.png` : null].filter(Boolean);
  let i = 0;
  const next = () => {
    if (tintBase) {
      const src = tintBase; tintBase = null;
      const base = new Image();
      base.onload = () => { try { img.src = colorize(base, item.color); } catch (e) { next(); } };
      base.onerror = next;
      base.src = src;
      return;
    }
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
  const el = h('button', { type: 'button', class: 'rn-slot' + (item ? '' : ' rn-slot--empty'), 'data-grade': item ? String((item.grade ?? 0) + 1) : null, 'aria-selected': selected ? 'true' : null, 'aria-label': item ? item.name : (label || '빈 자리'), onclick });
  if (item) el.append(h('i', { class: 'rn-slot__grade' }), itemImg(item));
  if (label) el.append(h('span', { class: 'rn-slot__label' }, label));
  return el;
}

/** 능력치 막대(design .rn-stat). value = 화면에 보이는 값(10 + 시작 몫 + 기본기 + 폼), bonus = 장비 보정.
 *  parts = engine.statParts(body)[key]를 주면 두 겹으로 그린다: 진한 칸 = 기본기(바닥 10·시작 몫 포함), 옅은 칸 = 폼,
 *  점선 칸 = 되찾을 몫(빨강·아래 화살표 없음). */
export function statBar(key, value, bonus = 0, max = STAT_BAR_MAX, parts = null) {
  const frac = v => Math.max(0, Math.min(1, v / max));
  const bar = h('span', { class: 'rn-stat__bar' });
  const el = h('div', { class: 'rn-stat' + (parts ? ' rn-stat--parts' : ''), 'data-stat': key, style: { '--val': Math.max(0.02, frac(value)).toFixed(3) }, role: 'img',
    'aria-label': `${STATS[key].name} ${value.toFixed(1)}${parts ? `, 기본기 ${(parts.floor + parts.start + parts.base).toFixed(1)}, 폼 ${parts.form.toFixed(1)}${parts.toRegain > 0 ? `, 되찾을 기본기 ${parts.toRegain.toFixed(1)}` : ''}` : ''}${bonus ? `, 장비 효과 ${bonus.toFixed(2)}` : ''}` },
    h('span', { class: 'rn-stat__icon' }, icon('stat-' + key)),
    h('span', { class: 'rn-stat__name' }, STATS[key].name),
    bar,
    h('span', { class: 'rn-stat__val' }, value.toFixed(1), bonus ? h('small', {}, GROWTH.gearBonus(bonus)) : null));
  if (parts) {
    el.style.setProperty('--base', frac(parts.floor + parts.start + parts.base).toFixed(3));
    el.style.setProperty('--regain', frac(parts.toRegain).toFixed(3));
    bar.append(h('i', { class: 'rn-stat__base' }));
    if (parts.toRegain > 0) bar.append(h('i', { class: 'rn-stat__regain' }));
  }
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
/** 리그 엠블럼(밤샘 그림): info = engine.leagueOf/ladderAt 결과({ league 1~8, summit }). 안 불러와지면 그림만 빠진다. */
export function leagueEmblem(info, size = 36) {
  if (!info) return null;
  const name = info.summit ? 'league-summit' : 'league-' + Math.max(1, Math.min(8, info.league ?? 1));
  return h('img', { class: 'rn-league-emblem', src: `assets/badges/${name}-s.webp`, alt: '', width: size, height: size, style: { width: size + 'px', height: size + 'px', objectFit: 'contain', flex: 'none' }, onerror: e => e.target.remove() });
}
/** 빈 화면 일러스트(app/assets/ 아래 그림 경로). 안 불러와지면 그림만 빠진다. */
export function emptyArt(art, max = 160) {
  return h('img', { class: 'rn-empty__art', src: 'assets/' + art, alt: '', loading: 'lazy', style: { display: 'block', margin: '0 auto 8px', maxWidth: max + 'px', maxHeight: max + 'px', width: 'auto', height: 'auto' }, onerror: e => e.target.remove() });
}
/** 빈 화면. art: app/assets/ 아래 그림 경로(선택) */
export function empty(title, text, action, art) {
  return h('div', { class: 'rn-empty' }, art ? emptyArt(art) : null, h('div', { class: 'rn-empty__title' }, title), text ? h('p', { class: 'rn-empty__text' }, text) : null, action || null);
}

let toastTimer;
export function toast(text) {
  document.getElementById('rn-toast')?.remove();
  const t = h('div', { id: 'rn-toast', class: 'rn-toast', role: 'status', 'aria-live': 'polite' }, h('span', {}, text));
  // 전체 화면 모달 창이 열려 있으면 그 안에 띄운다(바깥은 창 아래에 깔려 안 보인다)
  const modal = [...document.querySelectorAll('dialog[open]')].find(d => { try { return d.matches(':modal'); } catch { return false; } });
  (modal ?? document.getElementById('device'))?.append(t);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.remove(), 2600);
}

const sheetClosers = new WeakMap();

function topDialog() {
  // 성장 결과 창(growth-moment)은 body에 붙으므로 #device 밖의 열린 창도 본다: 안 그러면 펫·선물 창이 결과 창 뒤에 깔린다(2026-12-17 버그 사냥 1-7)
  const dialogs = [...document.querySelectorAll('dialog[open]')];
  const modals = dialogs.filter(dialog => dialog.matches(':modal'));
  return modals.find(dialog => dialog.contains(document.activeElement)) ?? modals.at(-1) ?? dialogs.at(-1);
}

export function topLayer() {
  const dialog = topDialog();
  const sheets = [...(dialog ?? document).querySelectorAll('.rn-sheet[role="dialog"]')];
  return sheets.at(-1) ?? dialog ?? document.querySelector('#screen .j4-more[open]');
}

export function closeLayer(el) {
  if (sheetClosers.has(el)) sheetClosers.get(el)();
  else if (el?.matches('dialog[open]')) {
    if (el.requestClose) el.requestClose();
    else el.close();
  } else if (el?.matches('details[open]')) el.open = false;
}

export function closeSheets() {
  [...document.querySelectorAll('#device .rn-sheet[role="dialog"], dialog[open] .rn-sheet[role="dialog"]')].reverse().forEach(closeLayer);
}

/** 아래에서 올라오는 창(design .rn-sheet). 닫는 함수를 돌려준다. Esc로도 닫히고, 닫으면 눌렀던 단추로 돌아간다. */
export function sheet({ title, body, actions = [], cls = '' }) {
  const device = document.getElementById('device');
  const opener = document.activeElement;
  const onKey = e => {
    if (e.key !== 'Escape' || topLayer() !== box) return;
    e.preventDefault();
    close();
  };
  let host = null;
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey);
    sheetClosers.delete(box);
    scrim.remove(); box.remove(); host?.remove(); if (opener?.isConnected) opener.focus?.({ preventScroll: true });
  };
  const scrim = h('div', { class: 'rn-scrim', onclick: () => close() });
  const box = h('div', { class: ('rn-sheet ' + cls).trim(), role: 'dialog', 'aria-modal': 'true', 'aria-label': title || '안내', tabindex: '-1' },
    title ? h('h2', { class: 'rn-h2', style: { marginBottom: '12px' } }, title) : null,
    h('div', { class: 'rn-stack' }, body),
    h('div', { class: 'rn-stack', style: { marginTop: '16px' } },
      ...actions.map(a => h('button', { type: 'button', disabled: a.disabled, class: 'rn-btn rn-btn--block ' + (a.cls ? a.cls.split(/\s+/).map(m => 'rn-btn--' + m).join(' ') : ''), onclick: () => { if (a.onclick?.() !== false) close(); } }, a.label)),
      actions.length ? null : h('button', { type: 'button', class: 'rn-btn rn-btn--block', onclick: () => close() }, '닫기')));
  // 달리기 결과 같은 전체 화면 창(<dialog> 모달)이 열려 있으면 그 안에 띄워야 보이고 눌린다(바깥은 눌리지 않고 창 아래에 깔린다).
  const modal = topDialog();
  sheetClosers.set(box, close);
  if (modal) { host = h('div', { class: 'rn-sheet-host' }, scrim, box); modal.append(host); } else device.append(scrim, box);
  document.addEventListener('keydown', onKey);
  box.focus();
  return () => close();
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
      h('p', { class: 'rn-empty__text' }, text || COMMON.screenSoon),
      button('홈으로', () => ctx.navigate(backTo), 'primary'))));
}

export { STAT_KEYS };

/** 효과음(core/sfx.js). 설정 "효과음"이 꺼져 있거나 달리기를 기록하는 중이면 조용히 넘어간다. */
export function sound(kind, settings) {
  return sfx.play(kind, settings, { duckMusic: true });
}
export function soundHold(on) {
  sfx.hold(on);
  music.hold(on);
}
export const giftSound = (quality, settings) => sound(sfx.giftKind(quality), settings);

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
      const k = Math.max(0, Math.min(1, (now - t0) / ms)), e = 1 - Math.pow(1 - k, 3);   // 진행률은 0~1로 묶는다(rAF 시각이 시작보다 앞서면 음수로 깜박였다)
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

// ---------- ⓘ 설명 열기 (2026-11-19 화면 다듬기 1차) ----------
// 화면에는 꼭 필요한 한 줄만 두고, 나머지 설명은 제목 옆 ⓘ 단추 안으로 보낸다.
//   ui.info('기본기와 폼', ['무엇인가요 …', '…'])            → ⓘ 단추 하나(누르면 아래에서 작은 창)
//   ui.titleWithInfo(h('h2', {}, '기본기'), '기본기와 폼', [...]) → 제목과 ⓘ를 한 줄로 묶음
// lines의 각 항목은 글(문단 하나) 또는 DOM 요소. 창은 sheet()라서 Esc·바깥 누르기·닫기로 닫히고 눌렀던 단추로 돌아온다.
let closeInfoSheet = null; // ⓘ 창은 한 번에 하나만 연다(겹쳐 쌓이지 않게)
export function info(title, lines, { label } = {}) {
  const body = (Array.isArray(lines) ? lines : [lines]).filter(Boolean)
    .map(line => (line && line.nodeType ? line : h('p', { class: 'rn-info__line' }, line)));
  const btn = h('button', {
    type: 'button', class: 'rn-info', 'aria-haspopup': 'dialog', 'aria-label': label || `${title} 설명 보기`,
    onclick: () => { closeInfoSheet?.(); closeInfoSheet = sheet({ title, body }); },
  }, icon('info'));
  return btn;
}
export function titleWithInfo(titleEl, title, lines, opts) {
  return h('div', { class: 'rn-info-row' }, titleEl, info(title, lines, opts));
}

/** 성장 곡선 세 칸 그림: 몸 푸는 시간 → 가장 잘 붙는 시간 → 점점 덜 붙는 시간. curve({warmupMinutes, softFrom})가 있으면 분 수를 함께 적는다. */
export function curveFigure(curve) {
  const warm = Number.isFinite(curve?.warmupMinutes) ? Math.round(curve.warmupMinutes) : 6;
  const usual = Number.isFinite(curve?.softFrom) ? Math.round(curve.softFrom) : null;
  const svg = '<svg viewBox="0 0 280 64" preserveAspectRatio="none" aria-hidden="true" focusable="false">'
    + '<path class="rn-curvefig__area" d="M0 64 L0 40 C40 34 50 8 80 8 L180 8 C215 8 240 40 280 52 L280 64 Z"/>'
    + '<path class="rn-curvefig__line" d="M0 40 C40 34 50 8 80 8 L180 8 C215 8 240 40 280 52"/></svg>';
  const cell = (n, name, sub) => h('li', { class: 'rn-curvefig__cell', 'data-n': n }, h('b', {}, name), h('span', {}, sub));
  return h('div', { class: 'rn-curvefig' },
    h('div', { class: 'rn-curvefig__art', html: svg, 'aria-hidden': 'true' }),
    h('ol', { class: 'rn-curvefig__cells', 'aria-label': CURVE.label },
      cell(1, CURVE.warmTitle, CURVE.warm(warm)),
      cell(2, CURVE.bestTitle, CURVE.best(usual)),
      cell(3, CURVE.softTitle, CURVE.soft)));
}

/** 화면 곳곳에서 같이 쓰는 ⓘ 설명 문구(문구는 한 곳에서만 고친다). 다른 방도 ctx.ui.INFO로 쓴다. */
export const INFO = COPY_INFO; // 문장은 app/copy/ko.js
