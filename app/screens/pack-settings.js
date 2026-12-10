// 설정 > 받은 그림 자료 (개발 방, 2026-12-10, briefs/개발-run2넣기-몸꾸러미.md 3번).
//   몸 꾸러미(내 러너의 4~9단계 그림, 약 2.5MB)는 묻지 않고 받으므로, 받은 사실·크기·상태를 여기서 볼 수 있고 못 받았으면 다시 받을 수 있다.
//   이 판이 그림을 앱 안에 다 싣고 있으면(몸 꾸러미를 안 쓰는 판) 아무것도 그리지 않는다.
//   bodyPackSetting(ctx, { unsubscribers }) → 요소 또는 null
import { h } from '../core/ui.js';
import { packs as T } from '../copy/packs.js';

export function bodyPackSetting(ctx, { unsubscribers = [] } = {}) {
  const P = ctx?.character?.packs;
  if (!P?.bodyPacked?.()) return null;
  const person = () => ctx.character.personOf?.(ctx.store.get('character'));
  const status = h('p', { class: 'rn-sub', role: 'status', 'aria-live': 'polite', 'data-body-pack-state': '' });
  const actions = h('div', { class: 'rn-stack' });
  const get = () => { const p = person(); if (p) { P.ensureBody(p, { needNow: true }); draw(); } };
  const draw = () => {
    const p = person();
    const st = p ? P.bodyStatus(p) : { state: 'idle' };
    const bytes = st.state === 'ready' ? P.installedBytes?.(`${p}.body`) : null;
    status.textContent = (T.body.state[st.state] ?? T.body.state.idle) + (bytes ? ` · ${T.mb(bytes)}` : '');
    status.dataset.bodyPackState = st.state;
    actions.replaceChildren(...(st.state === 'idle' || st.state === 'waiting' || st.state === 'failed'
      ? [h('button', { type: 'button', class: 'rn-btn rn-btn--sm', 'data-control': 'body-get', onclick: get }, st.state === 'failed' ? T.body.retry : T.body.settingsGet)] : []));
  };
  unsubscribers.push(P.onChange(draw));
  draw();
  return h('div', { class: 'rn-settings__preference', 'data-body-pack': 'true' },
    h('p', { class: 'rn-body' }, T.body.settingsTitle),
    h('p', { class: 'rn-sub' }, T.body.settingsName), status, actions,
    h('p', { class: 'rn-sub' }, T.body.settingsHint));
}
