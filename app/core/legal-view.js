// 개인정보 처리방침·이용약관을 앱 안 전체 화면 창에서 연다 (2026-12-07 내부 테스트 점검 문제 2).
// 구글 문서 "웹에 게시" 주소 뒤에 ?embedded=true를 붙이면 문서만 틀 안에 들어간다.
// 이전에는 window.open으로 밖으로 내보냈고, 폰에서는 구글 문서 앱이 가로채 계정 고르기 창이 떴다.
import { h, sheet } from './ui.js';
import { openLink } from './release.js';
import { release as REL } from '../copy/release.js';

/**
 * 문서 글 폭의 기준(px). 게시된 문서는 쪽 여백이 72pt(약 96px)씩이라 폰 폭(약 330px)에 그대로 넣으면
 * 글줄이 한 줄에 아홉 글자쯤만 남는다. 이 폭으로 펴 놓고 화면 폭에 맞게 줄여 보여 준다(폭이 이보다 넓으면 줄이지 않는다).
 */
export const DOC_LAYOUT_WIDTH = 400;

/** 문서 주소 뒤에 틀 안에서 보이는 형식(?embedded=true)을 붙인다 */
export function embedUrl(url) {
  if (!url) return '';
  return url + (url.includes('?') ? '&' : '?') + 'embedded=true';
}

/** 칸 폭이 w일 때 문서를 얼마나 줄여 보일지(1이면 그대로) */
export function docScale(w, layout = DOC_LAYOUT_WIDTH) {
  if (!(w > 0)) return 1;
  return Math.min(1, w / layout);
}

/**
 * 문서를 앱 안 창에서 연다. 닫는 함수를 돌려준다(주소가 비면 null).
 * 작은 "브라우저로 열기" 링크는 예전 방식(바깥 열기)을 그대로 쓴다.
 */
export function openLegalDoc(title, url, toast) {
  if (!url) return null;
  if (globalThis.navigator?.onLine === false) { toast?.(REL.docOffline); return null; }
  const frame = h('iframe', {
    class: 'rn-doc__frame', src: embedUrl(url), title, referrerpolicy: 'no-referrer',
    sandbox: 'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox',
  });
  const holder = h('div', { class: 'rn-doc__holder' }, frame);
  const fit = () => {
    const w = holder.clientWidth;
    const hh = holder.clientHeight;
    if (!w || !hh) return;
    const s = docScale(w);
    frame.style.width = `${w / s}px`;
    frame.style.height = `${hh / s}px`;
    frame.style.transform = s < 1 ? `scale(${s})` : '';
  };
  const watcher = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { if (holder.isConnected) fit(); else watcher.disconnect(); }) : null;
  watcher?.observe(holder);
  const outside = h('button', {
    type: 'button', class: 'rn-doc__outside',
    onclick: () => { if (!openLink(url)) toast?.(REL.openFail); },
  }, REL.docOutside);
  const close = sheet({
    title,
    cls: 'rn-sheet--doc',
    body: [
      h('div', { class: 'rn-doc__bar' }, h('span', { class: 'rn-doc__hint' }, REL.docHint), outside),
      holder,
    ],
    actions: [{ label: REL.docClose, cls: 'primary' }],
  });
  fit();
  return close;
}
