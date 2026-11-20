// 화면 공통 도우미. 색·글자 크기는 여기서 정하지 않고 theme.css(와 디자인 방의 tokens.css)의 값을 쓴다.
import { STATS, STAT_KEYS, STAT_BAR_MAX } from './labels.js';
import * as sfx from './sfx.js';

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
  const chain = [item.medal ? null : viaModule, item.art ? `assets/${item.art}` : null, item.proto ? `../prototype/app/assets/${item.proto}.png` : null].filter(Boolean);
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

/** 능력치 막대(design .rn-stat). value = 화면에 보이는 값(10 + 시작 몫 + 기본기 + 폼), bonus = 장비 보정.
 *  parts = engine.statParts(body)[key]를 주면 두 겹으로 그린다: 진한 칸 = 기본기(바닥 10·시작 몫 포함), 옅은 칸 = 폼,
 *  점선 칸 = 되찾을 몫(빨강·아래 화살표 없음). */
export function statBar(key, value, bonus = 0, max = STAT_BAR_MAX, parts = null) {
  const frac = v => Math.max(0, Math.min(1, v / max));
  const bar = h('span', { class: 'rn-stat__bar' });
  const el = h('div', { class: 'rn-stat' + (parts ? ' rn-stat--parts' : ''), 'data-stat': key, style: { '--val': Math.max(0.02, frac(value)).toFixed(3) }, role: 'img',
    'aria-label': `${STATS[key].name} ${value.toFixed(1)}${parts ? `, 기본기 ${(parts.floor + parts.start + parts.base).toFixed(1)}, 폼 ${parts.form.toFixed(1)}${parts.toRegain > 0 ? `, 되찾을 몫 ${parts.toRegain.toFixed(1)}` : ''}` : ''}${bonus ? `, 장비 보정 ${bonus.toFixed(2)}` : ''}` },
    h('span', { class: 'rn-stat__icon' }, icon('stat-' + key)),
    h('span', { class: 'rn-stat__name' }, STATS[key].name),
    bar,
    h('span', { class: 'rn-stat__val' }, value.toFixed(1), bonus ? h('small', {}, '+' + bonus.toFixed(2)) : null));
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
export function empty(title, text, action) {
  return h('div', { class: 'rn-empty' }, h('div', { class: 'rn-empty__title' }, title), text ? h('p', { class: 'rn-empty__text' }, text) : null, action || null);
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

/** 아래에서 올라오는 창(design .rn-sheet). 닫는 함수를 돌려준다. Esc로도 닫히고, 닫으면 눌렀던 단추로 돌아간다. */
export function sheet({ title, body, actions = [] }) {
  const device = document.getElementById('device');
  const opener = document.activeElement;
  const onKey = e => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
  let host = null;
  const close = () => { document.removeEventListener('keydown', onKey); scrim.remove(); box.remove(); host?.remove(); if (opener && opener.isConnected) opener.focus?.(); };
  const scrim = h('div', { class: 'rn-scrim', onclick: close });
  const box = h('div', { class: 'rn-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': title || '안내', tabindex: '-1' },
    title ? h('h2', { class: 'rn-h2', style: { marginBottom: '12px' } }, title) : null,
    h('div', { class: 'rn-stack' }, body),
    h('div', { class: 'rn-stack', style: { marginTop: '16px' } },
      ...actions.map(a => h('button', { type: 'button', class: 'rn-btn rn-btn--block ' + (a.cls ? a.cls.split(/\s+/).map(m => 'rn-btn--' + m).join(' ') : ''), onclick: () => { if (a.onclick?.() !== false) close(); } }, a.label)),
      actions.length ? null : h('button', { type: 'button', class: 'rn-btn rn-btn--block', onclick: close }, '닫기')));
  // 달리기 결과 같은 전체 화면 창(<dialog> 모달)이 열려 있으면 그 안에 띄워야 보이고 눌린다(바깥은 눌리지 않고 창 아래에 깔린다).
  const modal = [...document.querySelectorAll('dialog[open]')].find(d => { try { return d.matches(':modal'); } catch { return false; } });
  if (modal) { host = h('div', { class: 'rn-sheet-host' }, scrim, box); modal.append(host); } else device.append(scrim, box);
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

/** 효과음(core/sfx.js). 설정 "효과음"이 꺼져 있거나 달리기를 기록하는 중이면 조용히 넘어간다. */
export const sound = (kind, settings) => sfx.play(kind, settings);
export const soundHold = on => sfx.hold(on);
export const giftSound = (quality, settings) => sfx.play(sfx.giftKind(quality), settings);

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

/** 성장 곡선 세 칸 그림: 몸 푸는 시간 → 가장 잘 크는 시간 → 오늘은 여기까지. curve({warmupMinutes, softFrom})가 있으면 분 수를 함께 적는다. */
export function curveFigure(curve) {
  const warm = Number.isFinite(curve?.warmupMinutes) ? Math.round(curve.warmupMinutes) : 6;
  const usual = Number.isFinite(curve?.softFrom) ? Math.round(curve.softFrom) : null;
  const svg = '<svg viewBox="0 0 280 64" preserveAspectRatio="none" aria-hidden="true" focusable="false">'
    + '<path class="rn-curvefig__area" d="M0 64 L0 40 C40 34 50 8 80 8 L180 8 C215 8 240 40 280 52 L280 64 Z"/>'
    + '<path class="rn-curvefig__line" d="M0 40 C40 34 50 8 80 8 L180 8 C215 8 240 40 280 52"/></svg>';
  const cell = (n, name, sub) => h('li', { class: 'rn-curvefig__cell', 'data-n': n }, h('b', {}, name), h('span', {}, sub));
  return h('div', { class: 'rn-curvefig' },
    h('div', { class: 'rn-curvefig__art', html: svg, 'aria-hidden': 'true' }),
    h('ol', { class: 'rn-curvefig__cells', 'aria-label': '한 번 달릴 때의 성장 세 단계' },
      cell(1, '몸 푸는 시간', `처음 ${warm}분은 조금만 자라요`),
      cell(2, '가장 잘 크는 시간', usual ? `평소 시간(약 ${usual}분)까지 가장 많이 자라요` : '평소 시간까지 가장 많이 자라요'),
      cell(3, '오늘은 여기까지', '평소 시간을 넘으면 점점 덜 자라요')));
}

/** 화면 곳곳에서 같이 쓰는 ⓘ 설명 문구(문구는 한 곳에서만 고친다). 다른 방도 ctx.ui.INFO로 쓴다. */
export const INFO = {
  runnerType: ['달려서 키운 능력치 가운데 가장 높은 두 가지로 붙인 이름이에요.', '몸을 판단하는 말이 아니에요. 키운 방식에 붙인 이름이에요.'],
  mastery: ['기본기는 지금까지 달려서 쌓은 힘이에요. 달릴수록 쌓여요.', '4주(28일) 넘게 한 번도 안 달리면 아주 조금씩 줄지만, 쌓은 만큼은 기억해 두고 다시 달리면 빠진 몫을 3배 빠르게 되찾아요. 모습은 내려가지 않아요.', '폼은 요즘 6주의 달리기로 올라온 힘이에요. 요즘 달린 만큼 올라오고, 쉬면 몇 주에 걸쳐 내려가요. 다시 달린 만큼 돌아와요.', '게임 규칙이에요. 몸 상태를 재는 것이 아니에요.'],
  league: ['내 리그는 지금까지 가장 높이 오른 자리예요. 달려서 몸이 자라면 올라가요. 한번 오른 리그는 내려가지 않아요.', '오늘의 상대는 지금 내 캐릭터에 맞는 러너들이에요. 쉬다 돌아와도 지금 캐릭터 힘에 맞는 러너들과 뛰어요. 다시 자라면 원래 러너들을 만나요.', '게임 규칙이에요. 몸 상태를 재는 것이 아니에요.'],
  curve: ['한 번 달릴 때 처음 6분은 조금만 자라요. 그다음부터 가장 잘 자라요.',
    '오늘 달린 시간이 내 평소 시간을 넘으면 1분당 성장이 점점 줄어요. 평소의 1.5배에서 0.65배, 2배에서 0.39배, 3배에서 0.19배예요.',
    '하루에 오를 수 있는 양에도 한도가 있어요. 한도에 닿아도 달린 기록과 인증은 그대로 저장돼요.',
    '게임 규칙이에요. 몸 상태를 재는 것이 아니에요.'],
  match: ['대결 상대는 장비를 뺀 예상 기록이 비슷한 사람끼리 맺어요.', '장비 보정은 최대 +2점이에요. 5km에서 몇 초 차이예요.', '오래 달린 사람은 오래 달린 사람과 붙어요.'],
  goalCount: ['하루에 10분 넘게 달린 날을 1회로 세요. 하루에 여러 번 달려도 1회예요.', '직접 입력한 기록은 세지 않아요.', '어떤 목표를 골라도 보상은 같아요.'],
  goalMinutes: ['그 주에 달린 시간을 모두 더해요. 한 번에 달려도 나눠 달려도 같아요.', '직접 입력한 기록은 세지 않아요.', '어떤 목표를 골라도 보상은 같아요.'],
  shop: ['돈으로 사는 것은 모두 확정 상품이에요. 무작위로 뽑는 상품은 없어요.', '몸 능력치는 달려서만 키워요. 상점에서는 팔지 않아요.'],
};
