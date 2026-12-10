// 새 모습 그림 안내 한 줄 (개발 방, 2026-12-10, briefs/개발-run2넣기-몸꾸러미.md 4번).
//   L4~L9 기본 반팔 그림을 앱 밖 "몸 꾸러미"로 둔 판에서, 내 러너가 4단계 이상인데 그 꾸러미를 아직 못 받았을 때만 보인다.
//   그동안 그림은 가진 가장 가까운 아래 단계(L3)로 보인다(깨진 그림·빈칸 없이). 벌처럼 보이지 않게: 기록·성장은 그대로라고 알리고 다시 받기를 둔다(원칙 9-1).
//   bodyNotice(ctx) → 요소 또는 null. 받기가 끝나면 스스로 사라진다.
import { h } from '../../core/ui.js';
import { packs as T } from '../../copy/packs.js';

export function bodyNotice(ctx) {
  const P = ctx?.character?.packs;
  if (!P?.bodyPacked?.()) return null;
  const raw = ctx.store?.get('character');
  if (!raw) return null;
  const shown = ctx.shownCharacter ? ctx.shownCharacter(raw) : raw;
  const person = ctx.character.personOf?.(shown);
  if (!person || (shown.stage || 1) < 4 || P.bodyReady(person)) return null;

  const box = h('div', { class: 'rn-stack', 'data-body-notice': 'true', role: 'status', 'aria-live': 'polite', style: { textAlign: 'center' } });
  let wasConnected = false;
  const retry = () => { P.ensureBody(person, { needNow: true, manual: true }); draw(); };   // 이용자가 누른 받기: 자동 받기가 꺼져 있어도 이 한 번은 받는다
  const draw = () => {
    const status = P.bodyStatus(person);
    if (status.state === 'ready') { box.remove(); off?.(); return; }
    box.dataset.bodyNotice = status.state;
    if (status.state === 'failed') {
      box.replaceChildren(
        h('p', { class: 'j4-caption' }, T.body.failed[status.reason] ?? T.body.failed.other),
        h('p', { class: 'j4-caption' }, T.body.failedSub),
        h('button', { type: 'button', class: 'rn-btn rn-btn--sm', 'data-control': 'body-retry', onclick: retry }, T.body.retry));
    } else if (status.state === 'off') {   // 자동 받기를 꺼 둔 채: 받지 않고 알리기만(다시 받기를 눌러야 받는다)
      box.replaceChildren(
        h('p', { class: 'j4-caption' }, T.body.off),
        h('p', { class: 'j4-caption' }, T.body.offSub),
        h('button', { type: 'button', class: 'rn-btn rn-btn--sm', 'data-control': 'body-retry', onclick: retry }, T.body.retry));
    } else {
      box.replaceChildren(h('p', { class: 'j4-caption' }, T.body.loading), h('p', { class: 'j4-caption' }, T.body.loadingSub));
    }
  };
  const off = P.onChange?.(() => {
    if (box.isConnected) wasConnected = true;
    else if (wasConnected) { off?.(); return; }
    draw();
  });
  draw();
  if (P.bodyStatus(person).state !== 'loading') P.ensureBody(person, { needNow: true });   // 아직 안 시작했거나(처음·기다림) 한 번 실패했으면 이 화면을 연 김에 다시 받아 본다
  return box;
}
