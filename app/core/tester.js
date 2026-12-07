// 비공개 시험 테스터 기념품 (2026-12-07, design/A15 "사용자 결정", briefs/개발-첫업데이트-테스터보상.md)
//   1. 기념 칭호 "첫 길을 함께 뛴 러너" + 가슴 패치 "첫 시험"(patch-first-test): 시험용 판을 연 사람이 자동으로 받는다.
//      패치는 가슴 패치 7종과 같은 칸(slot 'patch', appearance.patch)이라 캐릭터 가슴에 달려 인증 카드에도 그대로 나온다.
//      받을 때 다른 패치·번호표를 달고 있지 않으면 바로 달아 준다(꾸미기에서 뗄 수 있다).
//   2. 인증 5일: 서로 다른 날 인증 그림·영상을 5번 저장하면 첫 시험 틀(frame-first-test) + 도심 흑백 배색 러닝복(outfit-city-mono)을 받는다.
//      badges.shareDays로 세고, SNS에 올렸는지는 세지 않는다.
//   - 모두 능력치 0. 배지(store 'badges')가 아니라서 배지 수집 개수(medals.badgeCount)에 들어가지 않는다. 교환권 같은 것은 주지 않는다.
//   - 시험용 판(tester-edition.js)에서만 새로 준다. 정식 판에서는 새로 주지 않고, 받은 것은 지우지 않는다.
//   - 이 기기에만 저장된다(store 'tester', inventory). 백업 파일(core/backup.js)은 store 전체를 담으므로 함께 옮겨진다.
// store 'tester' = { patchAt: ISO, frameAt: ISO|null, seenAt: ISO|null }
import { TESTER_EDITION, TESTER_UNTIL } from './tester-edition.js';
import { shareDays } from './badges.js';
import { kstDay } from './kst.js';
import * as appearance from './appearance.js';

export const PATCH_ID = 'patch-first-test';
export const FRAME_ID = 'frame-first-test';
export const OUTFIT_ID = 'outfit-city-mono';   // 인증 5일 기념 옷(앱에 그림이 들어 있어 받을 것 없는 겉모습, 능력치 0). 고른 까닭은 결과 문서 1-2
export const SHARE_GOAL = 5;
const KEY = 'tester';

/** 지금 이 판이 기념품을 새로 주는가: 시험용 판이고 안전장치 날짜 전 */
export function editionOpen({ edition = TESTER_EDITION, until = TESTER_UNTIL, now = new Date() } = {}) {
  const day = kstDay(now);
  return edition === true && !!day && day < until;
}

export function read(store) {
  const t = store?.get?.(KEY);
  return t && typeof t === 'object' && !Array.isArray(t) ? t : {};
}
export const hasPatch = store => !!read(store).patchAt;
export const hasFrame = store => !!read(store).frameAt;

/** 인증 5일 기념까지의 진척: 서로 다른 날 인증 저장 수(5에서 멈춤) */
export function progress(store, opts = {}) {
  const t = read(store);
  const days = shareDays(store.get('certs'), store.get('runs'), store.get('settings'));
  return { now: Math.min(SHARE_GOAL, days), goal: SHARE_GOAL, done: !!t.frameAt, open: editionOpen(opts) };
}

function ensureOwned(store, ids, at) {
  const inv = store.get('inventory') || [];
  if (!Array.isArray(inv)) return;
  const have = new Set(inv.map(item => item?.id));
  const add = ids.filter(id => !have.has(id)).map(id => ({ id, got: at, paid: false, source: 'tester' }));
  if (add.length) store.set('inventory', [...inv, ...add]);
}

/**
 * 받을 것을 맞춘다. 앱을 열 때·인증을 저장할 때 부른다. 여러 번 불러도 한 번만 준다.
 * @returns {{ patch: boolean, frame: boolean }} 이번에 새로 받은 것
 */
export function sync(store, opts = {}) {
  const now = opts.now ?? new Date();
  const open = editionOpen({ ...opts, now });
  const t = { ...read(store) };
  const got = { patch: false, frame: false };
  if (open && !t.patchAt) { t.patchAt = now.toISOString(); got.patch = true; }
  if (open && t.patchAt && !t.frameAt && progress(store, { ...opts, now }).now >= SHARE_GOAL) { t.frameAt = now.toISOString(); got.frame = true; }
  if (got.patch || got.frame) store.set(KEY, t);
  // 받은 것은 inventory에 있어야 꾸미기·인증 틀에서 고를 수 있다. 정식 판에서도 받은 것은 채워 둔다.
  if (t.patchAt) ensureOwned(store, [PATCH_ID], t.patchAt);
  if (t.frameAt) ensureOwned(store, [FRAME_ID, OUTFIT_ID], t.frameAt);
  // 처음 받을 때만, 가슴이 비어 있으면(다른 패치·번호표 없음) 바로 달아 준다
  if (got.patch) {
    const a = appearance.read(store);
    if (!a.patch && !a.bib) appearance.setPatch(store, PATCH_ID);
  }
  return got;
}

/** 처음 받은 날 한 번만 보이는 조용한 안내(알림은 보내지 않고 앱을 열 때). 보였으면 true */
export function revealGot(ctx, copy) {
  const store = ctx.store, t = read(store);
  if (!t.patchAt || t.seenAt || !ctx.ui?.sheet) return false;
  store.set(KEY, { ...t, seenAt: new Date().toISOString() });
  const { h } = ctx.ui;
  ctx.ui.sheet({
    title: copy.gotSheetTitle,
    body: [...copy.gotSheetBody, copy.deviceOnly].map(line => h('p', { class: 'rn-sub' }, line)),
    actions: [{ label: copy.gotSheetAction, cls: 'primary', onclick: () => ctx.navigate('growth') }, { label: '닫기' }],
  });
  return true;
}
