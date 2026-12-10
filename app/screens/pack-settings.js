// 설정 > 받은 그림 자료 (개발 방, 2026-12-10, briefs/개발-run2넣기-몸꾸러미.md 3번, briefs/개발-몸꾸러미-뒷정리.md 1번).
//   몸 꾸러미(내 러너의 4~9단계 그림, 약 2.5MB)는 기본으로 묻지 않고 받는다. 이 칸에서 받은 사실·크기·상태를 보고, 못 받았으면 다시 받을 수 있다.
//   "새 모습 그림 자동으로 받기"(settings.bodyPackAuto, 기본 켜짐): 끄면 자동으로는 받지 않고, "받기"/"다시 받기"를 누를 때만 받는다(2026-12-10 사용자 결정 A안).
//   이 판이 그림을 앱 안에 다 싣고 있으면(몸 꾸러미를 안 쓰는 판) 아무것도 그리지 않는다.
//   bodyPackSetting(ctx, { unsubscribers }) → 요소 또는 null
import { h, toast } from '../core/ui.js';
import { packs as T } from '../copy/packs.js';

export function bodyPackSetting(ctx, { unsubscribers = [] } = {}) {
  const P = ctx?.character?.packs;
  if (!P?.bodyPacked?.()) return null;
  const store = ctx.store;
  const person = () => ctx.character.personOf?.(store.get('character'));
  const status = h('p', { class: 'rn-sub', role: 'status', 'aria-live': 'polite', 'data-body-pack-state': '' });
  const actions = h('div', { class: 'rn-stack' });
  const get = () => { const p = person(); if (p) { P.ensureBody(p, { needNow: true, manual: true }); draw(); } };   // 직접 누른 받기: 자동 받기가 꺼져 있어도 받는다
  const draw = () => {
    const p = person();
    const st = p ? P.bodyStatus(p) : { state: 'idle' };
    const bytes = st.state === 'ready' ? P.installedBytes?.(`${p}.body`) : null;
    status.textContent = (T.body.state[st.state] ?? T.body.state.idle) + (bytes ? ` · ${T.mb(bytes)}` : '');
    status.dataset.bodyPackState = st.state;
    actions.replaceChildren(...(['idle', 'waiting', 'off', 'failed'].includes(st.state)
      ? [h('button', { type: 'button', class: 'rn-btn rn-btn--sm', 'data-control': 'body-get', onclick: get }, st.state === 'failed' ? T.body.retry : T.body.settingsGet)] : []));
  };
  unsubscribers.push(P.onChange(draw));
  // 자동으로 받기 스위치(기본 켜짐). 설정 자료에 적히므로 백업·복원에 함께 들어간다
  const id = 'rn-setting-bodyPackAuto';
  const hint = h('p', { id: 'rn-setting-body-pack-auto-hint', class: 'rn-cap' }, T.body.autoHint);
  const input = h('input', {
    id, type: 'checkbox', class: 'rn-switch', role: 'switch', 'aria-describedby': hint.id, 'data-control': 'body-pack-auto',
    onchange: () => { store.set('settings', { ...store.get('settings'), bodyPackAuto: input.checked }); toast('저장했어요'); },
  });
  const sync = prefs => { input.checked = prefs?.bodyPackAuto !== false; };
  sync(store.get('settings'));
  unsubscribers.push(store.subscribe('settings', sync));
  draw();
  return h('div', { class: 'rn-settings__preference', 'data-body-pack': 'true' },
    h('p', { class: 'rn-body' }, T.body.settingsTitle),
    h('label', { for: id, class: 'rn-settings__switch-row' }, h('span', {}, T.body.autoLabel), input), hint,
    h('p', { class: 'rn-sub' }, T.body.settingsName), status, actions,
    h('p', { class: 'rn-sub' }, T.body.settingsHint));
}
