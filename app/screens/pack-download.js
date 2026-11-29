// 인물 꾸러미 받기 창 (개발 방, 2026-11-28, briefs/개발-인물꾸러미-내려받기.md 3번).
//   받기 전에 크기를 알리고 묻는다(구글 정책: 추가 자료는 크기를 알린 뒤 동의를 받고 받는다). 모바일 데이터인지도 알린다.
//   받는 동안 진행을 보이고, 실패하면 "지금 입은 옷은 그대로"라고 알리며 다시 시도를 둔다. 받기를 고른 쪽(꾸미기)은
//   결과가 ok일 때만 옷을 바꾼다 → 실패해도 지금 옷을 입은 채로 남는다. 못 받은 옷을 다른 옷으로 바꿔 보이지 않는다.
//
//   ensurePacks(ctx, ids, { required, ask, title, kept }) → Promise<{ ok, installed, failed }>
//     ids: 받을 꾸러미 id(이미 받은 것은 건너뛴다). required: 이것들이 다 있어야 ok(기본 ids 전부).
//     저장소 주소가 비어 있으면(지금 앱) 창 없이 바로 { ok: true }.
//   openRestoreNotice(ctx) 입은 옷의 그림이 이 폰에 없을 때(백업을 다른 폰에서 되살렸을 때) 한 번 묻는다.
import { packs as T } from '../copy/packs.js';

let onCellular = () => null;
import('../core/native-packs.js').then(m => { onCellular = m.onCellular; }).catch(() => {});

function netLine() {
  const cell = onCellular();
  return cell === true ? T.cellular : cell === false ? T.wifi : T.unknownNet;
}

export function ensurePacks(ctx, ids, opts = {}) {
  const P = ctx.character?.packs;
  if (!P?.enabled?.()) return Promise.resolve({ ok: true, installed: [], failed: [] });
  const want = [...new Set(ids)].filter(id => id && !P.ready(id));
  const required = () => (opts.required ?? ids).filter(id => !P.ready(id));
  if (!want.length) return Promise.resolve({ ok: !required().length, installed: [], failed: [] });
  const { h, sheet, toast } = ctx.ui;

  return new Promise(resolve => {
    let settled = false, busy = false, closeSheet = null, installed = [], failed = [], agreed = null;
    const body = h('div', { class: 'rn-stack rn-packs', 'data-packs': 'ask' });
    const finish = () => {
      if (settled) return;
      settled = true;
      observer?.disconnect();
      closeSheet?.();
      resolve({ ok: !required().length, installed, failed });
    };
    // 창을 바깥(뒤로 가기·바탕 누르기)으로 닫으면: 받는 중이면 받기는 이어 가고 끝나면 알린다, 아니면 "나중에"
    const observer = typeof MutationObserver === 'function' ? new MutationObserver(() => { if (!body.isConnected && !busy) finish(); }) : null;
    const btn = (label, onclick, cls = '') => h('button', { type: 'button', class: 'rn-btn rn-btn--block ' + cls, onclick, 'data-control': 'packs-' + label }, label);
    const show = (state, ...children) => { body.dataset.packs = state; body.replaceChildren(...children); };

    async function askSize() {
      show('checking', h('p', { role: 'status' }, T.checking));
      let size;
      try { size = await P.sizeOf(want); }
      catch (error) { return showFail([{ reason: /HTTP 404/.test(String(error?.message)) ? 'missing' : 'offline' }]); }
      if (!size.ids.length) return showFail([{ reason: 'missing' }]);
      const ask = opts.ask ? opts.ask(size.bytes) : size.ids.length > 1 ? T.askMany(size.bytes, size.ids.length) : T.ask(size.bytes);
      show('ask',
        h('p', { class: 'rn-body', 'data-bytes': String(size.bytes) }, ask),
        h('p', { class: 'rn-sub' }, netLine()),
        h('p', { class: 'rn-sub' }, opts.kept || T.keep),
        btn(T.get, () => download(size), 'rn-btn--primary'));
    }

    async function download(size) {
      busy = true;
      agreed = size;   // 이 크기를 받기로 이미 골랐다 → 실패 뒤 "다시 시도"는 다시 묻지 않고 바로 받는다(2026-11-29 실기기)
      const label = h('p', { role: 'status', 'aria-live': 'polite' }, T.progress(0, size.bytes));
      const bar = h('span', { class: 'rn-progress', role: 'progressbar', 'aria-label': T.title, 'aria-valuemin': 0, 'aria-valuemax': size.bytes, 'aria-valuenow': 0 }, h('i', { style: { '--val': 0 } }));
      show('progress', label, bar);
      const result = await P.install(size.ids, {
        onProgress: ({ done, total }) => {
          label.textContent = T.progress(done, total || size.bytes);
          bar.setAttribute('aria-valuenow', String(done));
          bar.firstChild?.style.setProperty('--val', String(total ? done / total : 0));
        },
      });
      busy = false;
      installed = installed.concat(result.ok);
      failed = result.failed;
      if (!failed.length || !required().length) {
        toast?.(T.done);
        return finish();
      }
      if (!body.isConnected) return finish();   // 창을 닫은 뒤에 실패: 옷은 그대로, 옷장에 "받아야 보여요"가 남는다
      showFail(failed);
    }

    function showFail(list) {
      const reason = ['space', 'offline', 'broken', 'missing'].find(r => list.some(f => f.reason === r)) || 'other';
      show('fail-' + reason,
        h('p', { class: 'rn-body', role: 'alert' }, T.fail[reason]),
        h('p', { class: 'rn-sub' }, opts.failKept || T.failKept),
        h('p', { class: 'rn-sub' }, T.failDo[reason]),
        reason === 'missing' ? null : btn(T.retry, () => (agreed ? download(agreed) : askSize()), 'rn-btn--primary'));
    }

    closeSheet = sheet({ title: opts.title || T.title, body, actions: [{ label: T.later, onclick: () => { if (busy) { closeSheet = null; return true; } finish(); return true; } }] });
    if (observer && body.parentElement) observer.observe(document.getElementById('device') || document.body, { childList: true, subtree: true });
    askSize();
  });
}

/** 앱을 열었을 때: 입은 옷·머리 소품의 그림이 이 폰에 없으면(백업을 다른 폰에서 되살린 때, 받은 꾸러미가 사라진 때) 한 번 묻는다 */
export async function openRestoreNotice(ctx) {
  const P = ctx.character?.packs;
  if (!P?.enabled?.() || !ctx.character?.missingPacks) return null;
  const ch = ctx.store.get('character');
  if (!ch) return null;
  const shown = ctx.shownCharacter ? ctx.shownCharacter(ch) : ch;
  const ids = ctx.character.missingPacks(shown);
  if (!ids.length) return null;
  return ensurePacks(ctx, ids, { title: T.restoreTitle, kept: T.restoreNow, ask: bytes => `${T.restoreBody} ${T.ask(bytes)}` });
}
