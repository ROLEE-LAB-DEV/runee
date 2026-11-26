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

/**
 * 기존 이용자에게 다음 실행 때 한 번 묻는다. 답하기 전까지는 러너 코드와 친선전만 닫히고 앱의 나머지는 그대로다.
 * 이미 답했거나 이미 한 번 물었으면 아무것도 하지 않는다. 쓴 뒤 true.
 */
export function askOnce(ctx, now = new Date()) {
  const { store } = ctx;
  const profile = store.get('profile') ?? {};
  if (!store.get('app')?.onboarded || profile.birthDate || profile.birthAsked) return false;
  store.set('profile', { ...profile, birthAsked: now.toISOString() });
  const picker = birthPicker('', now);
  const msg = h('p', { class: 'rn-sub', role: 'status', 'aria-live': 'polite' });
  sheet({
    title: T.askTitle,
    body: [h('p', {}, T.askBody), h('p', { class: 'rn-sub' }, T.birthHint), picker.element, msg],
    actions: [
      { label: T.ageSave, cls: 'primary', onclick: () => {
        const state = check(picker.value(), now);
        if (state !== 'ok') { msg.textContent = state === 'empty' ? T.birthPick : T.ageBad; return false; }
        saveBirthDate(store, picker.value(), now);
        return true;
      } },
      { label: T.later },
    ],
  });
  return true;
}

export { gate };
