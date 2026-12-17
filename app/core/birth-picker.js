// 생년월일 고르기(연·월·일 목록) + launch 때 한 번 묻는 창 (2026-11-24 친선전 2차, A8 10장 지적 7).
// 나이 확인에만 쓰고 이 폰에만 저장한다. 친구에게 보이지 않는다.
import { h, sheet, loadCss } from './ui.js';
import { friends as T } from '../copy/friends.js';
import { ageOn, gate, saveBirthDate } from './friends.js';

const pad = n => String(n).padStart(2, '0');

/** { element, value() → 'YYYY-MM-DD' | '', set(value) } */
export function birthPicker(initial = '', now = new Date()) {
  loadCss(import.meta.url, '../screens/friends.css');   // 연·월·일 세 칸 배치(어느 화면에서 열어도 같은 모양)
  const [y0, m0, d0] = /^(\d{4})-(\d{2})-(\d{2})$/.exec(initial) ? initial.split('-').map(Number) : [0, 0, 0];
  const option = (value, label, selected) => h('option', { value, selected: selected || null }, label);
  const year = h('select', { 'aria-label': T.year, class: 'rn-select' }, option('', T.year), ...Array.from({ length: 100 }, (_, i) => now.getFullYear() - i).map(v => option(String(v), `${v}${T.yearUnit}`, v === y0)));
  const month = h('select', { 'aria-label': T.month, class: 'rn-select' }, option('', T.month), ...Array.from({ length: 12 }, (_, i) => i + 1).map(v => option(String(v), `${v}${T.monthUnit}`, v === m0)));
  const day = h('select', { 'aria-label': T.day, class: 'rn-select' }, option('', T.day), ...Array.from({ length: 31 }, (_, i) => i + 1).map(v => option(String(v), `${v}${T.dayUnit}`, v === d0)));
  const element = h('div', { class: 'rn-friends__birth-row', role: 'group', 'aria-label': T.ageLabel }, year, month, day);
  const value = () => (year.value && month.value && day.value ? `${year.value}-${pad(month.value)}-${pad(day.value)}` : '');
  return { element, value, selects: [year, month, day] };
}

/** 고른 값이 쓸 수 있는 날짜인지: 'empty' | 'bad' | 'ok' */
export function check(value, now = new Date()) {
  if (!value) return 'empty';
  return ageOn(value, now) == null ? 'bad' : 'ok';
}

/** 기존 이용자에게 홈에서 한 번 묻는다. 나중에 워치 연결을 누르면 다시 확인할 수 있다. */
export function askOnce(ctx, now = new Date()) {
  const { store } = ctx;
  const profile = store.get('profile') ?? {};
  if (!store.get('app')?.onboarded || gate(profile, now) !== 'ask' || profile.birthAsked) return false;
  store.set('profile', { ...profile, birthAsked: now.toISOString() });
  askBirth(ctx, now);
  return true;
}

export function askBirth({ store, onBirthSaved }, now = new Date(), onSave) {
  const picker = birthPicker('', now);
  const msg = h('p', { class: 'rn-sub', role: 'status', 'aria-live': 'polite' });
  sheet({
    title: T.askTitle,
    body: [h('p', {}, onSave ? T.askHealth : T.askBody), h('p', { class: 'rn-sub' }, T.birthHint), picker.element, msg],
    actions: [
      { label: T.ageSave, cls: 'primary', onclick: () => {
        const state = check(picker.value(), now);
        if (state !== 'ok') { msg.textContent = state === 'empty' ? T.birthPick : T.ageBad; return false; }
        if (!saveBirthDate(store, picker.value(), now)) return false;
        // 워치 연결에서 연 창은 사용자가 누른 가져오기를 이어 간다. 홈에서만 자동으로 읽는다.
        if (onSave) onSave();
        else onBirthSaved?.();
        return true;
      } },
      { label: T.later },
    ],
  });
}

export { gate };
