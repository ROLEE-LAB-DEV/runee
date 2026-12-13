import test from 'node:test';
import assert from 'node:assert/strict';
import { styleOf, applyStyle, readSavedStyle, saveStyle, watchStyle, DEFAULT_UI_STYLE } from '../ui-style.js';
import { tapKindOf, tapSoundName } from '../sfx.js';
import { CARD_STYLES, defaultMapTheme } from '../../run/lib/card.js';

function fakeStore(initial = {}) {
  const data = new Map(Object.entries(initial));
  const subs = new Map();
  return {
    get: k => data.get(k),
    set: (k, v) => { data.set(k, v); for (const fn of subs.get(k) ?? []) fn(v); },
    subscribe: (k, fn) => { subs.set(k, [...(subs.get(k) ?? []), fn]); return () => {}; },
  };
}
const fakeDoc = () => ({ documentElement: { dataset: {} }, querySelector: () => null });

test('화면 스타일: 없거나 모르는 값은 기본(스포츠), 옛 자료도 그대로 기본값', () => {
  assert.equal(DEFAULT_UI_STYLE, 'sport');
  assert.equal(styleOf(undefined), 'sport');
  assert.equal(styleOf({ sound: true }), 'sport');
  assert.equal(styleOf({ uiStyle: 'cozy' }), 'cozy');
  assert.equal(styleOf({ uiStyle: 'pink' }), 'sport');
  assert.equal(readSavedStyle({ getItem: () => '{"uiStyle":"cozy"}' }), 'cozy');
  assert.equal(readSavedStyle({ getItem: () => 'not json' }), 'sport');
  assert.equal(readSavedStyle(undefined), 'sport');
});

test('화면 스타일: 고르면 다른 설정은 두고 저장하고, 문서에 바로 입힌다', () => {
  const store = fakeStore({ settings: { sound: false } });
  const doc = fakeDoc();
  watchStyle(store, doc);
  assert.equal(doc.documentElement.dataset.style, 'sport');
  saveStyle(store, 'cozy');
  assert.deepEqual(store.get('settings'), { sound: false, uiStyle: 'cozy' });
  assert.equal(doc.documentElement.dataset.style, 'cozy');
  saveStyle(store, 'nope');
  assert.equal(store.get('settings').uiStyle, 'cozy');
  applyStyle('weird', doc);
  assert.equal(doc.documentElement.dataset.style, 'sport');
});

test('버튼 소리: 누른 것에 맞는 종류, 입력칸·끈 버튼·소리 끔 구역은 소리 없음', () => {
  const el = (matches, attrs = {}, closestOff = false) => ({
    closest: sel => (sel === '[data-sound="off"]' ? (closestOff ? {} : null) : self),
    matches: sel => matches.some(m => sel.includes(m)),
    getAttribute: name => attrs[name] ?? null,
  });
  let self;
  self = el(['.rn-back']); assert.equal(tapKindOf(self), 'back');
  self = el(['[role="switch"]']); assert.equal(tapKindOf(self), 'toggle');
  self = el(['.rn-btn--primary']); assert.equal(tapKindOf(self), 'confirm');
  self = el([], { 'aria-label': '닫기' }); assert.equal(tapKindOf(self), 'back');
  self = el([]); assert.equal(tapKindOf(self), 'tap');
  self = el([':disabled']); assert.equal(tapKindOf(self), null);
  self = el([], {}, true); assert.equal(tapKindOf(self), null);
  assert.equal(tapKindOf({ closest: () => null }), null);   // 글 입력칸·스크롤 영역
  assert.equal(tapKindOf(null), null);
  assert.equal(tapSoundName('tap', 'cozy'), 'cozy-tap');
  assert.equal(tapSoundName('confirm', undefined), 'sport-confirm');
});

test('인증 그림: 두 결의 색이 있고, 기본 지도는 스포츠 흑연·포근 남색', () => {
  for (const style of ['sport', 'cozy']) {
    for (const key of ['bg', 'ink', 'inkRgb', 'text', 'sub', 'accent', 'panel']) assert.ok(CARD_STYLES[style][key], `${style}.${key}`);
  }
  assert.equal(defaultMapTheme('sport'), 'sport');
  assert.equal(defaultMapTheme('cozy'), 'game');
  assert.equal(defaultMapTheme(undefined), 'game');
});

test('화면 스타일: 저장소가 묶어 둔 값(__transaction)을 먼저 읽는다', () => {
  const items = { 'runee.v1.__transaction': JSON.stringify({ settings: [{ uiStyle: 'cozy' }] }), 'runee.v1.settings': '{"uiStyle":"sport"}' };
  assert.equal(readSavedStyle({ getItem: k => items[k] ?? null }), 'cozy');
  // 칸을 나눈 형식(2026-12-13): 목차가 있으면 목차가 가리키는 settings 칸을 읽는다
  const v2 = { 'runee.v2.head': JSON.stringify({ v: 2, keys: { settings: 'ab1' }, routes: {} }), 'runee.v2.k.settings~ab1': '{"uiStyle":"cozy"}', ...items, 'runee.v1.__transaction': JSON.stringify({ settings: [{ uiStyle: 'sport' }] }) };
  assert.equal(readSavedStyle({ getItem: k => v2[k] ?? null }), 'cozy');
  assert.equal(readSavedStyle({ getItem: k => ({ 'runee.v2.head': JSON.stringify({ v: 2, keys: {}, routes: {} }) })[k] ?? null }), 'sport');
});
