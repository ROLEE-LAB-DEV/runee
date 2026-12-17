// "나를 닮은 러너" 화면 (2026-12-16, design/A18 2장). 꾸미기의 입구에서 연다(길 face).
//   차례: 동의(만 19세·본인 사진 확인) → 사진 고르기/찍기(앞모습 1장, 폰에서 긴 변 1024px JPEG로 다시 그려 보냄) → 몸 확인(지금 러너 그대로) → 보냄.
//   사진은 화면을 떠나면 버린다(폰에 저장하지 않는다). 다시 그려 보내므로 사진 속 위치·기기 정보(EXIF)도 빠진다.
//   받기는 선물함 한 줄과 이 화면의 [받기]가 같은 함수(receiveFace)를 쓴다.
//   이 파일은 설정의 "내 그림 코드" 칸(faceSettings)도 내보낸다.
//   (12-18 섞은 안) 머리 고르기: 사진 머리 + 미리보기 머리 칸. 그린 머리는 누르면 바로 바꾸고, 안 그린 머리는 미리보기를 보고 그려 달라고 신청한다.
//     머리색·안경은 꾸미기의 "모습"에서 바로 바꾼다(여기 두지 않는다).
import * as faceLib from '../core/face.js';
import { formatKey } from '../core/face-key.js';
import { FACE as T } from '../copy/face.js';
import * as native from '../core/native.js';
import { hair as HAIRS } from '../character/options.js';

const hairName = id => (id === 'photo' ? T.hairPhoto : HAIRS.find(x => x.id === id)?.name ?? id);

export const PHOTO_EDGE = 1024;
const MIN_EDGE = 256;

/** 고른 사진을 긴 변 1024px JPEG(품질 0.85)로 다시 그린다. → { ok, bytes, url } | { ok: false, reason: 'bad'|'small' } */
export async function shrinkPhoto(file, { edge = PHOTO_EDGE } = {}) {
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { return { ok: false, reason: 'bad' }; }
  if (Math.min(bmp.width, bmp.height) < MIN_EDGE) { bmp.close?.(); return { ok: false, reason: 'small' }; }
  const k = Math.min(1, edge / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  const blob = await new Promise(res => c.toBlob(res, 'image/jpeg', 0.85));
  c.width = c.height = 0;
  if (!blob) return { ok: false, reason: 'bad' };
  return { ok: true, bytes: new Uint8Array(await blob.arrayBuffer()), url: URL.createObjectURL(blob) };
}

/** [받기] 한 번: 받아서 입히고 알린다. 선물함·이 화면이 같이 쓴다 */
export async function receiveFace(ctx) {
  const r = await faceLib.receive(ctx.store);
  ctx.toast(r.ok ? T.received : (T.receiveFail[r.reason] ?? T.receiveFail.other));
  return r;
}

export function mount(container, ctx) {
  const { store, ui, navigate } = ctx;
  const { h, button, icon, header, sheet, note } = ui;
  ui.loadCss(import.meta.url, 'face.css');
  if (!faceLib.enabled(store)) { queueMicrotask(() => navigate('wardrobe')); return { unmount() {} }; }

  const page = h('div', { class: 'rn-page rn-face' });
  container.replaceChildren(page);
  let step = 'home';
  let photo = null;          // { bytes, url } 이 화면에만
  let views = [];
  let closeSheet = null;
  let busy = false;
  const checks = { agree: false, adult: false, own: false };
  const gate = () => !!faceLib.gateUrl(store);

  const dropPhoto = () => { if (photo?.url) URL.revokeObjectURL(photo.url); photo = null; };
  const runner = size => {
    const box = h('div', { class: 'rn-face__runner', 'aria-hidden': 'true' });
    const ch = ctx.shownCharacter?.(store.get('character')) ?? store.get('character');
    if (ch && ctx.character?.render) { try { views.push(ctx.character.render(box, ch, { pose: 'stand', size })); } catch { /* 그림 없이 */ } }
    return box;
  };
  const go = next => { step = next; draw(); page.querySelector('h1, h2')?.focus?.(); };

  // ── 사진 고르기 ───────────────
  const pickInput = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp,image/heic,image/*', hidden: true, 'data-control': 'face-pick' });
  const shootInput = h('input', { type: 'file', accept: 'image/*', capture: 'user', hidden: true, 'data-control': 'face-shoot' });
  const photoStatus = h('div', { role: 'status', 'aria-live': 'polite' });
  const onPhoto = async input => {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const r = await shrinkPhoto(file);
    if (!r.ok) { photoStatus.replaceChildren(h('p', { class: 'rn-sub' }, r.reason === 'small' ? T.photoSmall : T.photoBad)); return; }
    dropPhoto();
    photo = r;
    go('confirm');
  };
  pickInput.addEventListener('change', () => onPhoto(pickInput));
  shootInput.addEventListener('change', () => onPhoto(shootInput));

  // ── 가져오기(시범) ─────────────
  const importInput = h('input', { type: 'file', accept: native.isNative() ? '*/*' : '.face,application/octet-stream', hidden: true, 'data-control': 'face-import' });
  importInput.addEventListener('change', async () => {
    const file = importInput.files?.[0];
    importInput.value = '';
    if (!file || busy) return;
    busy = true;
    try {
      const r = await faceLib.importFile(store, new Uint8Array(await file.arrayBuffer()));
      ctx.toast(r.ok ? T.importDone : (T.importFail[r.reason] ?? T.importFail.other));
    } finally { busy = false; draw(); }
  });

  async function send() {
    if (!photo || busy) return;
    busy = true; draw();
    const r = await faceLib.sendPhoto(store, photo.bytes, { consent: checks });
    busy = false;
    if (r.ok) { dropPhoto(); go('sent'); return; }
    draw();
    photoStatus.replaceChildren(h('p', { class: 'rn-sub', role: 'alert' }, T.sendFail[r.reason] ?? T.sendFail.other));
  }

  function askRemove() {
    if (busy) return;   // 받는 중에는 지우지 않는다(받은 뒤에 지운다)
    closeSheet?.();
    closeSheet = sheet({
      title: T.removeAskTitle,
      body: h('p', { class: 'rn-sub' }, T.removeAskBody),
      actions: [
        { label: T.removeYes, cls: 'primary', onclick: () => { faceLib.removeFace(store).then(r => { ctx.toast(r.server === 'later' ? T.removedLater : T.removed); draw(); }); } },
        { label: T.removeNo },
      ],
    });
  }

  const back = () => button([icon('back'), T.back], () => navigate('wardrobe'), 'ghost');
  const foot = () => h('div', { class: 'rn-stack rn-face__foot' }, h('p', { class: 'rn-cap' }, T.aiLine), h('p', { class: 'rn-cap' }, T.friendsNote));

  function homeView() {
    const st = faceLib.status(store), f = faceLib.read(store);
    const kids = [runner(180)];
    const line = { wearing: T.entryWearing, have: '', ready: T.entryReady, sent: T.entryWaiting, none: '' }[st];
    if (line) kids.push(h('p', { class: 'rn-body', 'data-face-state': st }, line));
    const acts = h('div', { class: 'rn-stack' });
    const drawnHere = Object.values(f.arts).some(a => !a.missing);
    // 신청: 문지기에 보냈으면(또는 문지기가 없는 시범이면) "그리는 중", 못 보냈으면 "연결되면 보낼게요"
    if (f.ask && drawnHere) kids.push(h('p', { class: 'rn-sub', 'data-face-ask': f.ask.hair, 'data-face-ask-sent': f.ask.sent ? '1' : '0' }, gate() && !f.ask.sent ? T.entryAskWait : T.entryAsked));
    if ((st === 'wearing' || st === 'have' || (st === 'ready' && drawnHere)) && faceLib.hairChoices(store).length > 1) acts.append(button(T.hairOpen, () => go('hair'), 'block'));
    if (st === 'wearing') acts.append(button(T.unwear, () => { faceLib.unwearFace(store); ctx.toast(T.unworn); draw(); }, 'block'));
    if (st === 'have') {
      if (f.art?.person && f.art.person !== ctx.character?.personOf?.(store.get('character'))) acts.append(h('p', { class: 'rn-sub' }, T.otherBody));
      acts.append(button(T.wear, () => { faceLib.wearFace(store); ctx.toast(T.worn); draw(); }, 'primary block'));
    }
    if (st === 'ready') acts.append(h('p', { class: 'rn-cap', 'data-face-wifi': '' }, T.wifiNote), button(T.receive, async () => { if (busy) return; busy = true; draw(); await receiveFace(ctx); busy = false; draw(); }, 'primary block'));
    if (st === 'none' && gate()) acts.append(h('p', { class: 'rn-sub' }, T.entryHint), h('p', { class: 'rn-cap' }, T.free), button(T.entry, () => go('consent'), 'primary block'));
    if (st === 'sent') acts.append(h('p', { class: 'rn-sub' }, T.sentBody));
    if (st !== 'none') acts.append(button(st === 'sent' ? T.waitingCancel : T.remove, askRemove, 'ghost block'));
    kids.push(acts);
    return [
      h('section', { class: 'rn-card rn-stack rn-face__now' }, ...kids),
      h('section', { class: 'rn-card rn-stack rn-face__import' },
        h('h2', { class: 'rn-h3' }, T.importHead), h('p', { class: 'rn-sub' }, T.importHint),
        button(T.importPick, () => importInput.click(), 'block'), importInput),
      foot(),
    ];
  }

  function askSheet(c) {
    const f = faceLib.read(store);
    closeSheet?.();
    closeSheet = sheet({
      title: hairName(c.hair),
      body: h('div', { class: 'rn-stack' },
        c.preview ? h('img', { class: 'rn-face__hair-big', src: c.preview, alt: '' }) : null,
        h('p', { class: 'rn-sub' }, T.askBody),
        f.ask && f.ask.hair !== c.hair ? h('p', { class: 'rn-cap' }, T.askReplace(hairName(f.ask.hair))) : null),
      actions: c.asked
        ? [{ label: T.askCancel, onclick: () => { faceLib.cancelAsk(store).catch(() => {}); ctx.toast(T.askCanceled); draw(); } }, { label: T.close }]
        : [{ label: T.askYes, cls: 'primary', onclick: async () => {
          if (!faceLib.askHair(store, c.hair)) return;
          if (!gate()) { ctx.toast(T.askedNoGate); draw(); return; }
          const r = await faceLib.sendAsk(store).catch(() => ({ ok: false }));   // 못 보내면 앱을 열 때 다시 보낸다
          ctx.toast(r.ok ? T.asked : T.askedLater); draw();
        } }, { label: T.later }],
    });
  }
  function askRemoveHair(hair) {
    closeSheet?.();
    closeSheet = sheet({
      title: T.removeHairAsk,
      body: h('p', { class: 'rn-sub' }, T.removeHairBody),
      actions: [
        { label: T.removeYes, cls: 'primary', onclick: () => { if (busy) return; faceLib.removeHair(store, hair).then(() => { ctx.toast(T.removedHair); draw(); }); } },
        { label: T.removeNo },
      ],
    });
  }

  /**
   * 그린 머리 칸: 전신 그림에서 얼굴 둘레를 잘라 정사각 칸에 그린다(미리보기 칸과 같은 크기로 보이게).
   *   안경 자리(높이 1080 기준 [x,y,w,h])를 눈 둘레로 보고, 그 너비의 약 3.3배 정사각(머리카락·턱까지)을 자른다.
   */
  function faceCrop({ src, box }) {
    const SIZE = 192;
    const cv = h('canvas', { class: 'rn-face__hair-pic', width: SIZE, height: SIZE, 'aria-hidden': 'true', 'data-face-crop': '1' });
    const img = new Image();
    img.onload = () => {
      const s = img.naturalHeight / 1080, [x, y, w, bh] = box;
      const side = Math.min(w * 3.3, img.naturalWidth / s), cx = x + w / 2, cy = y + bh / 2 - w * 0.2;
      const sx = Math.max(0, Math.min(img.naturalWidth / s - side, cx - side / 2)), sy = Math.max(0, cy - side / 2);
      cv.getContext('2d')?.drawImage(img, sx * s, sy * s, side * s, side * s, 0, 0, SIZE, SIZE);
    };
    img.onerror = () => cv.replaceWith(h('span', { class: 'rn-face__hair-pic is-body', style: { backgroundImage: `url("${src}")` }, 'aria-hidden': 'true' }));
    img.src = src;
    return cv;
  }

  function hairView() {
    const choices = faceLib.hairChoices(store);
    const drawn = choices.filter(c => c.drawn);
    const tile = c => {
      const thumb = !c.preview && c.drawn ? faceLib.artThumb(store, c.hair) : null;
      const pic = c.preview ?? thumb?.src ?? null;
      return h('button', {
        type: 'button', class: 'rn-choice rn-face__hair', 'aria-pressed': String(c.current), 'data-control': 'face-hair-' + c.hair,
        'data-drawn': c.drawn ? '1' : null, 'data-asked': c.asked ? '1' : null,
        onclick: async () => {
          if (busy || c.current) return;
          if (!c.drawn) { askSheet(c); return; }
          busy = true;
          try { if (await faceLib.chooseHair(store, c.hair)) ctx.toast(T.hairChanged); } finally { busy = false; draw(); }
        },
      },
      thumb?.box ? faceCrop(thumb) : h('span', { class: 'rn-face__hair-pic' + (c.preview ? '' : ' is-body'), style: pic ? { backgroundImage: `url("${pic}")` } : null, 'aria-hidden': 'true' }),
      h('span', { class: 'rn-sub' }, hairName(c.hair)),
      c.current ? h('span', { class: 'rn-badge' }, T.hairNow) : c.asked ? h('span', { class: 'rn-badge' }, gate() && !faceLib.read(store).ask?.sent ? T.hairQueued : T.hairDrawing) : null);
    };
    const cur = choices.find(c => c.current);
    return [h('section', { class: 'rn-card rn-stack rn-face__hairs' },
      h('h2', { class: 'rn-h2', tabindex: '-1' }, T.hairHead),
      choices.some(c => !c.drawn) ? h('p', { class: 'rn-sub' }, T.hairLine) : null,
      h('div', { class: 'rn-face__hair-grid', role: 'group', 'aria-label': T.hairHead }, choices.map(tile)),
      drawn.length > 1 && cur ? button(T.removeHair, () => askRemoveHair(cur.hair), 'ghost block') : null,
      button(T.close, () => go('home'), 'block'))];
  }

  function consentView() {
    const under = faceLib.ageOk(store) === false;
    if (under) return [h('section', { class: 'rn-card rn-stack' }, h('p', { class: 'rn-body' }, T.underAge), button(T.close, () => go('home'), 'block'))];
    const next = button(T.next, () => go('photo'), 'primary block');
    const sync = () => { next.disabled = !(checks.agree && checks.adult && checks.own); };
    const box = (k, label) => {
      const input = h('input', { type: 'checkbox', 'data-control': 'face-' + k, onchange: () => { checks[k] = input.checked; sync(); } });
      input.checked = checks[k];
      return h('label', { class: 'rn-face__check' }, input, h('span', {}, label));
    };
    sync();
    return [h('section', { class: 'rn-card rn-stack rn-face__consent' },
      h('h2', { class: 'rn-h2', tabindex: '-1' }, T.consentHead),
      h('ul', { class: 'rn-face__list' }, T.consent.map(t => h('li', { class: 'rn-sub' }, t))),
      box('agree', T.consentCheck), box('adult', T.adultCheck), box('own', T.ownCheck),
      next, button(T.later, () => go('home'), 'ghost block')), foot()];
  }

  function photoView() {
    return [h('section', { class: 'rn-card rn-stack' },
      h('h2', { class: 'rn-h2', tabindex: '-1' }, T.photoHead),
      h('ul', { class: 'rn-face__list' }, T.photoTips.map(t => h('li', { class: 'rn-sub' }, t))),
      button(T.pick, () => pickInput.click(), 'primary block'),
      native.isNative() ? button(T.shoot, () => shootInput.click(), 'block') : null,
      pickInput, shootInput, photoStatus,
      button(T.later, () => { dropPhoto(); go('home'); }, 'ghost block'))];
  }

  function confirmView() {
    return [h('section', { class: 'rn-card rn-stack rn-face__confirm' },
      h('h2', { class: 'rn-h2', tabindex: '-1' }, T.confirmHead),
      h('div', { class: 'rn-face__pair' },
        photo?.url ? h('img', { class: 'rn-face__photo', src: photo.url, alt: '' }) : null,
        runner(160)),
      h('p', { class: 'rn-sub' }, T.confirmBody), h('p', { class: 'rn-cap' }, T.confirmChange),
      photoStatus,
      button(busy ? T.sending : T.send, send, 'primary block'),
      button(T.repick, () => { dropPhoto(); go('photo'); }, 'block'),
      button(T.later, () => { dropPhoto(); go('home'); }, 'ghost block'))];
  }

  function sentView() {
    return [h('section', { class: 'rn-card rn-stack' },
      h('h2', { class: 'rn-h2', tabindex: '-1' }, T.sentHead),
      h('p', { class: 'rn-body' }, T.sentBody), h('p', { class: 'rn-cap' }, T.sentKeep),
      button(T.close, () => go('home'), 'primary block'))];
  }

  function draw() {
    views.forEach(v => v?.destroy?.());
    views = [];
    const body = { home: homeView, hair: hairView, consent: consentView, photo: photoView, confirm: confirmView, sent: sentView }[step]();
    page.replaceChildren(h('div', {}, back()), header(T.title), ...body.filter(Boolean));
  }
  draw();
  // 이 화면을 열면 그림이 왔는지 바로 묻는다(앱을 열 때 3시간 규칙과 별개, 같은 화면에서 1분 안 다시 묻기는 막는다)
  faceLib.onOpen(store, { every: faceLib.SCREEN_CHECK_EVERY_MS }).catch(() => {});
  const stop = store.subscribe('face', () => { if (page.isConnected && (step === 'home' || step === 'hair') && !busy) draw(); });
  return { unmount() { stop(); dropPhoto(); closeSheet?.(); views.forEach(v => v?.destroy?.()); } };
}

/** 꾸미기의 입구 한 줄(기능이 꺼져 있으면 null) */
export function faceEntry(ctx) {
  const { store, ui } = ctx;
  if (!faceLib.enabled(store)) return null;
  const st = faceLib.status(store);
  const line = (st === 'wearing' || st === 'have') && faceLib.read(store).ask ? T.entryAsked
    : { wearing: T.entryWearing, ready: T.entryReady, sent: T.entryWaiting, have: T.entryHave }[st] ?? T.entryHint;
  return ui.h('button', { type: 'button', class: 'rn-card rn-face__entry', 'data-control': 'face-entry', onclick: () => ctx.navigate('face') },
    ui.h('span', { class: 'rn-body' }, T.title), ui.h('span', { class: 'rn-sub' }, line));
}

/** 설정 › 캐릭터의 "내 그림 코드" 칸(기능이 꺼져 있으면 null) */
export function faceSettings(ctx) {
  const { store, ui } = ctx;
  const { h, button, sheet, toast } = ui;
  if (!faceLib.enabled(store)) return null;
  let close = null;
  const show = () => {
    const key = faceLib.read(store).key;
    close?.();
    close = sheet({
      title: T.codeHead,
      body: key ? [h('p', { class: 'rn-face__code', 'data-face-code': '' }, formatKey(key)), h('p', { class: 'rn-sub' }, T.codeHint), h('p', { class: 'rn-cap' }, T.codeWarn)]
        : [h('p', { class: 'rn-sub' }, T.codeNone)],
      actions: key ? [{ label: T.codeCopy, cls: 'primary', onclick: () => { navigator.clipboard?.writeText(formatKey(key)).then(() => toast(T.codeCopied)).catch(() => {}); return false; } }, { label: T.close }] : [],
    });
  };
  const restore = () => {
    const input = h('input', { type: 'text', class: 'rn-input', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', 'aria-label': T.codeHead, 'data-control': 'face-code-input' });
    const msg = h('p', { class: 'rn-sub', role: 'status' });
    close?.();
    close = sheet({
      title: T.restore,
      body: [h('p', { class: 'rn-sub' }, T.restoreHint), input, msg, faceLib.read(store).key ? h('p', { class: 'rn-cap' }, T.restoreKeep) : null].filter(Boolean),
      actions: [
        { label: T.restoreDo, cls: 'primary', onclick: () => {
          if (!faceLib.setKey(store, input.value)) { msg.textContent = T.restoreBad; return false; }
          toast(T.restoreOk);
          faceLib.onOpen(store, { force: true }).catch(() => {});
        } },
        { label: T.close },
      ],
    });
    input.focus();
  };
  return h('div', { class: 'rn-stack', 'data-face-settings': '' },
    h('p', { class: 'rn-body' }, T.title),
    button(T.codeShow, show, 'block'),
    faceLib.gateUrl(store) ? button(T.restore, restore, 'block') : null,
    button(T.open, () => ctx.navigate('face'), 'ghost block'));
}
