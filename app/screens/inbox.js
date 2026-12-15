// 선물함 화면 (2026-12-08, design/A16 1-2·1-3). 홈 머리 줄의 선물 단추로 연다.
//   위에서부터: 받을 선물(+모두 받기) · 소식(원격 공지, ② 방이 자료를 붙인다) · 받은 선물(접힘).
//   받는 순간은 한 줄 + [입어 보기]·[인증 카드에서 보기]뿐이다. 상자 까기·효과음·폭죽·"축하합니다!"·공유 유도·상점 안내는 없다.
//   패치는 받을 때 가슴이 비어 있으면 "달까요?"를 묻는다. 묻지 않고 달지 않는다.
import * as inboxLib from '../core/inbox.js';
import * as events from '../core/events.js';
import * as eventFeed from '../core/event-feed.js';
import * as tester from '../core/tester.js';
import { INBOX as T } from '../copy/inbox.js';
import { kstDay } from '../core/kst.js';
import { isWearable, dressed, previewLook } from './look-preview.js';
import * as faceLib from '../core/face.js';
import { FACE } from '../copy/face.js';
import { receiveFace } from './face.js';

/**
 * 공지 한 건을 시트로 띄운다(A16 4장). ② 방이 앱을 열 때 하루 하나만 부르고 inbox.seenNotices에 적는다.
 * 글자는 textContent로만 넣고(ui.h가 글자 노드로 넣는다), 갈 곳은 앱 안 화면 이름(events.NOTICE_GO)뿐이다.
 */
export function openNotice(ctx, notice) {
  const { h, sheet } = ctx.ui;
  const go = events.NOTICE_GO.includes(notice?.go) ? notice.go : null;
  return sheet({
    title: notice.title,
    body: h('p', { class: 'rn-sub' }, notice.body),
    actions: [...(go ? [{ label: '보러 가기', cls: 'primary', onclick: () => ctx.navigate(go) }] : []), { label: '닫기' }],
  });
}

export function mount(container, ctx) {
  const { store, ui, catalog, navigate } = ctx;
  const { h, button, icon, itemImg, header, loadCss, sheet } = ui;
  loadCss(import.meta.url, 'inbox.css');
  // 들어올 것을 맞춰 둔다(앱을 열 때도 부르지만, 시험판 기념품·늦게 채운 행사가 바로 보이게)
  try { tester.sync(store); } catch (e) { console.warn('[tester]', e); }
  try { events.sync(store); } catch (e) { console.warn('[events]', e); }
  // 선물함을 열 때 1시간이 지났으면 행사·소식 목록을 다시 받는다(켜져 있을 때만). 들어오면 아래 store.subscribe('inbox')가 다시 그린다
  eventFeed.sharedEventFeed()?.refresh({ reason: 'open' }).catch(() => {});

  const page = h('div', { class: 'rn-page rn-inbox' });
  container.replaceChildren(page);
  let views = [];
  let doneTimer = null;
  let closeSheet = null;
  const item = id => catalog.itemById(id);
  const doneBar = h('div', { class: 'rn-inbox__done', role: 'status', 'aria-live': 'polite', hidden: true });

  function thumb(entry) {
    const first = item(entry.items[0]);
    const box = h('span', { class: 'rn-inbox__thumb' });
    // 옷·머리 소품·패치는 내 러너가 입은 작은 모습(그림 꾸러미가 없으면 아이콘)
    if (first && isWearable(first) && !(ctx.character?.missingPacks?.(dressed(ctx, first))?.length)) {
      const data = dressed(ctx, first);
      try { views.push(ctx.character.render(box, { ...data, equipped: { ...(data.equipped ?? {}), pet: null } }, { pose: 'stand', size: 64 })); return box; } catch { /* 아이콘으로 */ }
    }
    // 인증 틀은 그림 파일이 없으니(코드로 그림) 작은 카드에 틀만 그려 보인다
    if (first?.slot === 'frame') {
      const canvas = h('canvas', { width: 108, height: 192, class: 'rn-inbox__frame', 'aria-hidden': 'true' });
      box.append(canvas);
      import('../run/lib/skins.js').then(m => { const g = canvas.getContext('2d'); g.fillStyle = '#dfe6ee'; g.fillRect(0, 0, 108, 192); m.drawFrameSkin(g, first.id, 108, 192); }).catch(() => {});
      return box;
    }
    box.append(itemImg(first ?? { name: entry.title }));
    return box;
  }

  function showDone(text, first) {
    clearTimeout(doneTimer);
    const kids = [h('span', {}, text)];
    if (first && isWearable(first)) kids.push(button(T.tryOn, () => { closeSheet?.(); closeSheet = previewLook(ctx, first); }, 'ghost sm'));
    else if (first?.slot === 'frame') kids.push(button(T.inCard, () => frameCard(first), 'ghost sm'));
    doneBar.replaceChildren(...kids);
    doneBar.hidden = false;
    doneTimer = setTimeout(() => { doneBar.hidden = true; }, 3000);
  }

  /** 틀을 견본 길 인증 카드에 입혀 보인다(내 길은 쓰지 않는다) */
  function frameCard(frame) {
    const canvas = h('canvas', { width: 270, height: 480, role: 'img', 'aria-label': frame.name, class: 'rn-inbox__card' });
    closeSheet?.();
    closeSheet = sheet({ title: frame.name, body: [canvas, h('p', { class: 'rn-sub' }, '인증 만들기 › 더 고치기 › 인증 틀에서 골라요.')] });
    import('../run/lib/skin-preview.js').then(m => m.drawSkinPreview(canvas, { skin: { frame: frame.id } })).catch(() => {});
  }

  /** 패치를 받았고 가슴이 비어 있으면 달지 묻는다 */
  function askPatch(patchId) {
    const a = ctx.appearance.read(store);
    if (!patchId || a.patch || a.bib) return false;
    closeSheet?.();
    closeSheet = sheet({
      title: T.patchAskTitle,
      body: h('p', { class: 'rn-sub' }, T.patchAskBody),
      actions: [
        { label: T.patchAttach, cls: 'primary', onclick: () => { ctx.appearance.setPatch(store, patchId); ctx.toast(T.patchAttached); } },
        { label: T.patchLater },
      ],
    });
    return true;
  }

  function receive(entry) {
    const r = inboxLib.claim(store, entry.id);
    if (!r.ok) { if (r.why === 'blocked') ctx.toast(T.blocked); draw(); return; }
    draw();
    showDone(T.received, item(r.items[0]));
    askPatch(r.patch);
  }

  function receiveAll() {
    const r = inboxLib.claimAll(store);
    draw();
    if (r.count) showDone(T.receivedAll(r.count), null);
    askPatch(r.patch);
  }

  function pendingRow(entry) {
    const ok = inboxLib.allowed(entry);
    return h('li', { class: 'rn-card rn-inbox__gift', 'data-entry': entry.id },
      thumb(entry),
      h('div', { class: 'rn-inbox__body' },
        h('strong', { class: 'rn-body' }, entry.title || item(entry.items[0])?.name || ''),
        h('span', { class: 'rn-sub' }, entry.note || T.from[entry.from] || ''),
        entry.reason ? h('span', { class: 'rn-cap' }, entry.reason) : null,
        h('span', { class: 'rn-cap' }, ok ? T.noStats : T.blocked)),
      button(T.receive, () => receive(entry), ok ? 'primary sm' : 'sm'));
  }

  /** 닮은 러너 그림 한 줄(2026-12-16, design/A18): 문지기가 그림이 있다고 했고 이 폰에 아직 없을 때 */
  let faceBusy = false;
  function faceRow() {
    const again = faceLib.read(store).art?.missing;
    const btn = button(faceBusy ? FACE.receiving : FACE.receive, async () => {
      if (faceBusy) return;
      faceBusy = true; draw();
      const r = await receiveFace(ctx);
      faceBusy = false;
      if (page.isConnected) draw();
      if (r.ok) showDone(FACE.received, null);
    }, 'primary sm');
    btn.dataset.control = 'face-receive';
    return h('li', { class: 'rn-card rn-inbox__gift', 'data-entry': 'face' },
      h('span', { class: 'rn-inbox__thumb' }, icon('gift')),
      h('div', { class: 'rn-inbox__body' },
        h('strong', { class: 'rn-body' }, FACE.inboxTitle),
        h('span', { class: 'rn-sub' }, again ? FACE.inboxAgain : FACE.inboxNote),
        h('span', { class: 'rn-cap' }, FACE.aiLine),
        h('span', { class: 'rn-cap', 'data-face-wifi': '' }, FACE.wifiNote)),
      btn);
  }

  function claimedRow(entry) {
    return h('li', { class: 'rn-item rn-inbox__got' },
      h('span', { class: 'rn-item__body' },
        h('span', { class: 'rn-item__title' }, entry.title || item(entry.items[0])?.name || ''),
        h('span', { class: 'rn-item__sub' }, T.claimedLine(entry.note || T.from[entry.from] || '', kstDay(entry.claimedAt) ?? entry.claimedAt.slice(0, 10)))),
      button(T.toWardrobe, () => navigate('wardrobe'), 'ghost sm'));
  }

  function draw() {
    views.forEach(v => v?.destroy?.());
    views = [];
    const pending = inboxLib.pending(store);
    const got = inboxLib.claimed(store);
    const notices = eventFeed.newsList(inboxLib.read(store));
    const showFace = faceLib.enabled(store) && faceLib.receivable(store);   // 시작한 소식, 끝난 지 30일까지(A16 1-2)
    const back = button([icon('back'), '홈'], () => navigate('home'), 'ghost');
    page.replaceChildren(...[
      h('div', {}, back),
      header(T.title, T.sub),
      h('p', { class: 'rn-cap' }, T.lead),
      h('section', { class: 'rn-stack', 'aria-label': T.pendingHead },
        h('h2', { class: 'rn-h2' }, T.pendingHead),
        pending.length || showFace ? h('ul', { class: 'rn-inbox__list' }, showFace ? faceRow() : null, pending.map(pendingRow))
          : h('p', { class: 'rn-sub rn-inbox__empty' }, T.empty),
        pending.filter(inboxLib.allowed).length >= 2 ? button(T.receiveAll, receiveAll, 'block') : null),
      notices.length ? h('section', { class: 'rn-stack rn-inbox__news' },
        h('h2', { class: 'rn-h2' }, T.newsHead),
        h('ul', { class: 'rn-list' }, notices.map(n => h('li', { class: 'rn-item' },
          h('button', { type: 'button', class: 'rn-inbox__notice', onclick: () => { closeSheet?.(); closeSheet = openNotice(ctx, n); } },
            h('span', { class: 'rn-item__title' }, n.title), h('span', { class: 'rn-item__sub' }, T.newsDay(n.from))))))) : null,
      got.length ? h('details', { class: 'rn-card rn-card--flat rn-inbox__claimed' },
        h('summary', {}, `${T.claimedHead} ${got.length}`),
        h('ul', { class: 'rn-list' }, got.map(claimedRow))) : null,
      h('p', { class: 'rn-cap' }, T.deviceOnly),
      doneBar].filter(Boolean));
  }

  draw();
  const stopFace = store.subscribe('face', () => { if (page.isConnected && !faceBusy) draw(); });
  const stop = store.subscribe('inbox', () => { if (!page.isConnected) return; const open = page.querySelector('.rn-inbox__claimed')?.open; draw(); if (open) page.querySelector('.rn-inbox__claimed')?.setAttribute('open', ''); });
  return {
    unmount() {
      stop();
      stopFace();
      clearTimeout(doneTimer);
      closeSheet?.();
      views.forEach(v => v?.destroy?.());
    },
  };
}
