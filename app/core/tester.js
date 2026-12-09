// 비공개 시험 테스터 기념품 (2026-12-07, design/A15 "사용자 결정", briefs/개발-첫업데이트-테스터보상.md)
//   1. 기념 칭호 "첫 길을 함께 뛴 러너" + 가슴 패치 "첫 시험"(patch-first-test): 시험용 판을 연 사람이 자동으로 받는다.
//      패치는 가슴 패치 7종과 같은 칸(slot 'patch', appearance.patch)이라 캐릭터 가슴에 달려 인증 카드에도 그대로 나온다.
//      받을 때 다른 패치·번호표를 달고 있지 않으면 바로 달아 준다(꾸미기에서 뗄 수 있다).
//   2. 인증 2일(12-08 5일→2일, 사용자: 보상 설정·지급이 잘 되는지 시험하는 용도): 서로 다른 날 인증 그림·영상을 2번 저장하면 첫 시험 틀(frame-first-test) + 도심 흑백 배색 러닝복(outfit-city-mono)을 받는다.
//      badges.shareDays로 세고, SNS에 올렸는지는 세지 않는다.
//   - 모두 능력치 0. 배지(store 'badges')가 아니라서 배지 수집 개수(medals.badgeCount)에 들어가지 않는다. 교환권 같은 것은 주지 않는다.
//   - 시험용 판(tester-edition.js)에서만 새로 준다. 정식 판에서는 새로 주지 않고, 받은 것은 지우지 않는다.
//   - 이 기기에만 저장된다(store 'tester', inventory). 백업 파일(core/backup.js)은 store 전체를 담으므로 함께 옮겨진다.
// 2026-12-08 선물함(design/A16 1-4, core/inbox.js): 기념품은 보관함에 바로 넣지 않고 선물함(from 'tester')을 거친다.
//   - 선물함이 들어가기 전에 이미 받은 사람(patchAt·frameAt 있음)은 한 번만 "받은 선물"로 옮겨 적는다(inboxAt). 다시 받기 없음.
//   - 옮긴 뒤에는 보관함을 다시 채우지 않는다(옛 ensureOwned). 받기는 선물함의 [받기]로만.
//   - 패치는 묻지 않고 달지 않는다. [받기]를 누를 때 가슴이 비어 있으면 "달까요?"를 묻는다(screens/inbox.js).
// store 'tester' = { patchAt: ISO, frameAt: ISO|null, seenAt: ISO|null, inboxAt: ISO|null(선물함으로 옮겨 적은 때) }
import { TESTER_EDITION, TESTER_UNTIL } from './tester-edition.js';
import { shareDays } from './badges.js';
import { kstDay } from './kst.js';
import * as inbox from './inbox.js';

export const PATCH_ID = 'patch-first-test';
export const FRAME_ID = 'frame-first-test';
export const OUTFIT_ID = 'outfit-city-mono';   // 인증 2일 기념 옷(앱에 그림이 들어 있어 받을 것 없는 겉모습, 능력치 0). 고른 까닭은 결과 문서 1-2
export const SHARE_GOAL = 2;   // 선물함 id는 그대로 tester:share5(이미 받은 사람이 다시 받지 않게)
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

/** 인증 2일 기념까지의 진척: 서로 다른 날 인증 저장 수(목표에서 멈춤) */
export function progress(store, opts = {}) {
  const t = read(store);
  const days = shareDays(store.get('certs'), store.get('runs'), store.get('settings'));
  return { now: Math.min(SHARE_GOAL, days), goal: SHARE_GOAL, done: !!t.frameAt, open: editionOpen(opts) };
}

/** 선물함 한 줄(A16 1-5). id는 판이 바뀌어도 같다(한 번만 들어온다) */
export function entryOf(kind, at, claimedAt = null) {
  const patch = kind === 'patch';
  return {
    id: patch ? 'tester:patch' : 'tester:share5', from: 'tester', ref: patch ? 'first-test-patch' : 'first-test-share5',
    items: patch ? [PATCH_ID] : [FRAME_ID, OUTFIT_ID],
    title: patch ? '첫 시험 패치' : '도심 흑백 배색 러닝복 + 첫 시험 틀',
    note: '비공개 시험 기념', reason: patch ? '비공개 시험에 함께했어요' : '서로 다른 날 인증을 2번 저장했어요',
    perf: false, addedAt: at, claimedAt,
  };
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
  const got = { patch: false, frame: false };
  const run = s => {
    const t = { ...read(s) };
    let changed = false;
    // 선물함 전에 받은 사람: 한 번만 "받은 선물"로 옮겨 적는다(받은 날짜 그대로). 그때 보관함에 빠진 것이 있으면 한 번 채운다.
    if (!t.inboxAt) {
      if (t.patchAt) { inbox.add(s, entryOf('patch', t.patchAt, t.patchAt)); ensureOwned(s, [PATCH_ID], t.patchAt); }
      if (t.frameAt) { inbox.add(s, entryOf('frame', t.frameAt, t.frameAt)); ensureOwned(s, [FRAME_ID, OUTFIT_ID], t.frameAt); }
      t.inboxAt = now.toISOString(); changed = true;
    }
    if (open && !t.patchAt) { t.patchAt = now.toISOString(); got.patch = true; inbox.add(s, entryOf('patch', t.patchAt)); }
    if (open && t.patchAt && !t.frameAt && progress(s, { ...opts, now }).now >= SHARE_GOAL) {
      t.frameAt = now.toISOString(); got.frame = true; inbox.add(s, entryOf('frame', t.frameAt));
    }
    if (changed || got.patch || got.frame) s.set(KEY, t);
  };
  if (typeof store.transaction === 'function') store.transaction(run); else run(store);
  return got;
}

/** 처음 받은 날 한 번만 보이는 조용한 안내(알림은 보내지 않고 앱을 열 때). 보였으면 true */
export function revealGot(ctx, copy) {
  const store = ctx.store, t = read(store);
  if (!t.patchAt || t.seenAt || !ctx.ui?.sheet) return false;
  if (!inbox.pending(store).some(e => e.id === 'tester:patch')) return false;   // 선물함 전에 이미 받은 사람에게는 띄우지 않는다
  store.set(KEY, { ...t, seenAt: new Date().toISOString() });
  const { h } = ctx.ui;
  ctx.ui.sheet({
    title: copy.gotSheetTitle,
    body: [...copy.gotSheetBody, copy.deviceOnly].map(line => h('p', { class: 'rn-sub' }, line)),
    actions: [{ label: copy.gotSheetAction, cls: 'primary', onclick: () => ctx.navigate('inbox') }, { label: '닫기' }],
  });
  return true;
}
