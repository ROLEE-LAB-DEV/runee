// 화면 스타일 두 가지(2026-11-22, briefs/디자인-두버전-아이콘-소리.md).
// store 'settings'.uiStyle = 'sport' | 'cozy'. 값이 없거나 모르는 값이면 기본값(옛 자료도 이 규칙으로 기본값이 된다. 저장 형식 판은 그대로).
// <html data-style="..."> 하나로 design/tokens.css의 색·모서리·그림자가 바뀐다. 캐릭터·펫 그림은 같다.
export const UI_STYLES = ['sport', 'cozy'];
export const DEFAULT_UI_STYLE = 'sport';
const STORAGE_KEY = 'runee.v1.settings'; // 옛 형식: core/store.js의 PREFIX + 'settings'
const SNAPSHOT_KEY = 'runee.v1.__transaction'; // 옛 형식: store.js가 묶어 저장한 값({ 키: [값] })이 있으면 이쪽이 먼저다
const HEAD_KEY = 'runee.v2.head'; // 칸을 나눈 형식(2026-12-13): 목차 { keys: { settings: 꼬리표 } } → runee.v2.k.settings~꼬리표

export const styleOf = settings => (UI_STYLES.includes(settings?.uiStyle) ? settings.uiStyle : DEFAULT_UI_STYLE);

/** 문서에 스타일을 입힌다. 폰 상태 표시줄 색(theme-color)도 맞춘다. */
export function applyStyle(style, doc = globalThis.document) {
  const root = doc?.documentElement;
  if (!root) return;
  const next = UI_STYLES.includes(style) ? style : DEFAULT_UI_STYLE;
  if (root.dataset.style !== next) root.dataset.style = next;
  const meta = doc.querySelector?.('meta[name="theme-color"]');
  if (meta && globalThis.getComputedStyle) {
    const color = getComputedStyle(root).getPropertyValue('--theme-color').trim();
    if (color) meta.setAttribute('content', color);
  }
}

/** 저장소를 거치지 않고 바로 읽는다(첫 화면이 그려지기 전 깜빡임을 줄이려고 index.html에서 쓴다). */
export function readSavedStyle(storage = globalThis.localStorage) {
  try {
    const head = JSON.parse(storage?.getItem(HEAD_KEY) ?? 'null');
    if (head?.keys) return styleOf(head.keys.settings === undefined ? null : JSON.parse(storage.getItem(`runee.v2.k.settings~${head.keys.settings}`) ?? 'null'));
    const snap = JSON.parse(storage?.getItem(SNAPSHOT_KEY) ?? 'null');
    if (snap && Object.hasOwn(snap, 'settings')) return styleOf(snap.settings[0]);
    return styleOf(JSON.parse(storage?.getItem(STORAGE_KEY) ?? 'null'));
  } catch { return DEFAULT_UI_STYLE; }
}

/** store의 settings가 바뀔 때마다 스타일을 다시 입힌다. 해제 함수를 돌려준다. */
export function watchStyle(store, doc = globalThis.document) {
  applyStyle(styleOf(store.get('settings')), doc);
  return store.subscribe?.('settings', value => applyStyle(styleOf(value), doc)) ?? (() => {});
}

/** 고른 스타일을 저장한다(다른 설정은 그대로). */
export function saveStyle(store, style) {
  const settings = store.get('settings') ?? {};
  if (!UI_STYLES.includes(style) || settings.uiStyle === style) return;
  store.set('settings', { ...settings, uiStyle: style });
}
