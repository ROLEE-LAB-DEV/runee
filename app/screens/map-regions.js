// 설정 > 지도 받기 (2026-12-07, 사용자 승인 12-07). settings.js의 "인증·달린 길" 묶음 안에 꽂는다.
//   · 권역 목록에서 직접 받기·지우기, 크기 표시(받은 것은 받은 크기, 안 받은 것은 받을 크기)
//   · "다음부터 묻지 않고 받기"(settings.mapRegionAuto, 기본 끔)
//   · "와이파이에서 지도 자동 업데이트"(settings.mapAutoUpdate, 기본 켬)
//   mapRegionsSetting({ store, ui, regions, unsubscribers, underFourteen }) → 요소
import { h, loadCss } from '../core/ui.js';
import { regionMaps as T } from '../copy/region-maps.js';

const S = T.settings;

function switchRow(store, key, text, hint, defaultValue, unsubscribers, toast) {
  const id = 'rn-setting-' + key;
  const description = h('p', { class: 'rn-sub', id: id + '-hint' }, hint);
  const input = h('input', {
    id, type: 'checkbox', class: 'rn-switch', role: 'switch', 'aria-describedby': id + '-hint',
    onchange: () => { store.set('settings', { ...store.get('settings'), [key]: input.checked }); toast?.('저장했어요'); },
  });
  const sync = prefs => { input.checked = prefs?.[key] ?? defaultValue; };
  sync(store.get('settings'));
  unsubscribers?.push(store.subscribe('settings', sync));
  return h('div', { class: 'rn-settings__preference' }, h('label', { for: id, class: 'rn-settings__switch-row' }, h('span', {}, text), input), description);
}

export function mapRegionsSetting({ store, ui, regions, unsubscribers = [], underFourteen = false } = {}) {
  try { if (globalThis.document) loadCss(import.meta.url, '../run/region-maps.css'); } catch { /* 시험 환경 */ }
  const toast = ui?.toast;
  const list = h('ul', { class: 'rn-region-list', 'aria-label': S.title });
  const total = h('p', { class: 'rn-sub' });
  const status = h('p', { class: 'rn-sub', role: 'status', 'aria-live': 'polite' });
  let busy = null;

  async function draw(refresh = false) {
    const rows = await regions.list({ refresh: refresh && !underFourteen }).catch(() => []);
    total.textContent = S.total(rows.reduce((s, r) => s + (r.installed ? r.diskBytes : 0), 0));
    list.replaceChildren(...rows.map(r => {
      const size = r.bundled ? S.bundled : r.installed ? S.installed(r.diskBytes) : S.notYet(r.bytes);
      const actions = [];
      if (!r.bundled && !underFourteen && regions.enabled()) {
        if (!r.installed || r.update) actions.push(h('button', { type: 'button', class: 'rn-btn rn-btn--sm', 'data-control': 'region-get-' + r.id, disabled: Boolean(busy), onclick: () => get(r) }, r.update ? S.update : S.get));
      }
      if (r.installed) actions.push(h('button', { type: 'button', class: 'rn-btn rn-btn--sm', 'data-control': 'region-remove-' + r.id, disabled: Boolean(busy), onclick: () => removeAsk(r) }, S.remove));
      return h('li', { class: 'rn-region-list__row', 'data-region-id': r.id, 'data-installed': String(r.installed) },
        h('span', { class: 'rn-region-list__name' }, r.name), h('span', { class: 'rn-sub' }, size), ...actions);
    }));
  }

  async function get(r) {
    if (busy) return;
    busy = r.id;
    status.textContent = T.progress(0, r.bytes);
    draw();
    const result = await regions.install(r.id, { onProgress: ({ done, total: all }) => { status.textContent = T.progress(done, all || r.bytes); } });
    busy = null;
    status.textContent = result.ok ? T.done(r.name) : `${T.fail[result.reason] ?? T.fail.other} ${T.failDo[result.reason] ?? T.failDo.other}`;
    draw();
  }

  function removeAsk(r) {
    ui.sheet({
      title: S.removeTitle(r.name),
      body: [h('p', { class: 'rn-info__line' }, S.removeBody)],
      actions: [
        { label: T.close },
        { label: S.remove, cls: 'primary', onclick: async () => { await regions.remove(r.id); status.textContent = S.removed(r.name); toast?.(S.removed(r.name)); draw(); } },
      ],
    });
  }

  const off = underFourteen || !regions?.enabled?.();
  const element = h('details', { class: 'rn-region-settings', 'data-control': 'map-regions' },
    h('summary', { class: 'rn-settings__subtitle' }, S.title),
    h('p', { class: 'rn-sub' }, off ? S.off : S.intro),
    !off && h('p', { class: 'rn-sub' }, S.privacy),
    list, total, status,
    !underFourteen && switchRow(store, 'mapRegionAuto', S.autoGet, S.autoGetHint, false, unsubscribers, toast),
    !underFourteen && switchRow(store, 'mapAutoUpdate', S.autoUpdate, S.autoUpdateHint, true, unsubscribers, toast),
    h('p', { class: 'rn-sub' }, S.source));
  if (regions) {
    // 백업 등으로 설정만 열었을 때는 지도 목록을 요청하지 않는다.
    element.addEventListener('toggle', () => { if (element.open) draw(true); });
    unsubscribers.push(regions.onChange(() => { if (element.open) draw(); }));
  }
  return element;
}
