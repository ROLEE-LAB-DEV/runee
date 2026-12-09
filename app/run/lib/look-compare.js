// "처음 ↔ 지금" 몸 모습 비교(2026-12-09, briefs/개발-몸9단계.md 2번).
//   두 그림을 같은 자리에 겹쳐 두고 가운데 선(가로 막대)을 밀어 견준다. 몸 차이가 작아도 겹쳐 보면 잘 보인다.
//   첫 2단계(첫 달리기): 큰 비교 + "달린 만큼 몸이 바뀌어요" + 다음 모습 미리보기와 "다음 모습까지 약 N번".
//   그 뒤 단계가 오를 때·쉬었다 돌아올 때: 같은 비교를 짧게(설명·미리보기 없이).
// 그림은 ctx.character.image(캐릭터, 'stand', { size, scale })로 그린다. 못 그리면 비교 칸을 비워 둔다(결과 화면은 그대로).
import { h } from '../../core/ui.js';
import { LOOK } from '../../copy/ko.js';

const at = (character, stage) => ({ ...character, stage, bodyChangeVisible: true, equipped: { ...(character.equipped ?? {}), pet: null } });

function picture(ctx, data, size, signal) {
  const box = h('div', { class: 'j4-look-pic', style: { position: 'absolute', inset: '0', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' } });
  Promise.resolve()
    .then(() => ctx.character.image(data, 'stand', { size, scale: ctx.character.pixelScale?.() ?? 1 }))
    .then(image => {
      if (signal?.aborted || !image?.nodeType) return;
      image.style.height = '100%';
      image.style.width = 'auto';
      image.setAttribute('aria-hidden', 'true');
      box.replaceChildren(image);
    })
    .catch(() => {});
  return box;
}

/**
 * 아직 10분 이상 달린 날이 없어 1단계인 사람에게 결과 창에서 한 줄(2026-12-09, 엔진 3.1 body.stamped).
 * 이미 2단계 이상이거나, 몸 변화 표현을 껐거나(내 모습 고정 포함), 엔진이 stamped를 모르면 보이지 않는다.
 * @param body 반영 뒤의 몸 @param engine 엔진(stageOf) @param settings·appearance 저장값
 */
export function needsFirstLookLine(body, engine, { settings, appearance } = {}) {
  if (body?.stamped !== false) return false;
  if (settings?.bodyChangeVisible === false || appearance?.lockStage) return false;
  const stage = engine?.stageOf?.(body) ?? body?.stage ?? 1;
  return stage < 2 && (body?.visibleStage ?? 1) < 2;
}
export function firstLookLine(ctx, body = ctx?.store?.get('body')) {
  const store = ctx?.store;
  if (!needsFirstLookLine(body, ctx?.engine, { settings: store?.get('settings'), appearance: store?.get('appearance') })) return null;
  return h('p', { class: 'j4-caption', 'data-first-look-later': 'true', style: { textAlign: 'center' } }, LOOK.firstLater);
}

/**
 * @param ctx 앱 ctx(character.image 필요)
 * @param o { character: 그릴 캐릭터(ctx.shownCharacter를 거친 것), from, to, first: 첫 2단계인가, next: { stage, runs } | null, signal }
 * @returns 요소 또는 null(그릴 수 없을 때)
 */
export function lookCompare(ctx, { character, from, to, first = false, next = null, size = 300, signal } = {}) {
  if (!character || !ctx?.character?.image || !(to > from)) return null;
  const height = first ? size : Math.round(size * 0.8);
  const before = picture(ctx, at(character, from), height, signal);
  const after = picture(ctx, at(character, to), height, signal);
  const top = h('div', { style: { position: 'absolute', inset: '0', clipPath: 'inset(0 0 0 50%)' } }, after);
  const line = h('div', { 'aria-hidden': 'true', style: { position: 'absolute', top: '0', bottom: '0', left: '50%', width: '2px', background: 'rgba(255,255,255,.9)', boxShadow: '0 0 4px rgba(0,0,0,.25)' } });
  const label = (text, side) => h('span', { class: 'rn-badge', style: { position: 'absolute', top: '6px', [side]: '6px' } }, text);
  const range = h('input', { type: 'range', min: '0', max: '100', value: '50', 'aria-label': LOOK.compare, class: 'j4-look-range',
    style: { width: '100%', margin: '6px 0 0' } });
  const set = value => {
    top.style.clipPath = `inset(0 0 0 ${value}%)`;
    line.style.left = `${value}%`;
  };
  range.addEventListener('input', () => set(Number(range.value)));
  range.addEventListener('click', event => event.stopPropagation());   // 결과 창을 눌러 연출을 끝내는 동작과 섞이지 않게
  range.addEventListener('pointerdown', event => event.stopPropagation());
  const frame = h('div', { class: 'j4-look-compare__frame', role: 'img',
    'aria-label': `${first ? LOOK.before : LOOK.stageLabel(from)} → ${first ? LOOK.after : LOOK.stageLabel(to)}`,
    style: { position: 'relative', height: height + 'px', overflow: 'hidden' } },
  before, top, line, label(first ? LOOK.before : LOOK.stageLabel(from), 'left'), label(first ? LOOK.after : LOOK.stageLabel(to), 'right'));
  const parts = [frame, range];
  if (first) {
    parts.unshift(h('p', { class: 'rn-h3', style: { textAlign: 'center' } }, LOOK.firstLine));
    parts.push(h('p', { class: 'j4-caption', style: { textAlign: 'center' } }, LOOK.compareHint));
    if (next?.stage) {
      const preview = h('div', { style: { position: 'relative', width: '72px', height: '96px', flex: '0 0 auto' } }, picture(ctx, at(character, next.stage), 96, signal));
      parts.push(h('div', { class: 'j4-look-next', style: { display: 'flex', gap: '12px', alignItems: 'center', justifyContent: 'center' } },
        preview,
        h('div', {},
          h('p', { class: 'rn-sub' }, LOOK.nextPreview),
          next.runs ? h('p', { class: 'j4-caption rn-num' }, LOOK.nextRuns(next.runs)) : null)));
    }
  }
  // 처음 열 때 선을 한 번 밀어 보여 준다(움직임 줄이기 설정이면 그대로)
  if (!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) {
    const steps = [70, 30, 50];
    steps.forEach((value, i) => setTimeout(() => { if (!signal?.aborted) { range.value = String(value); set(value); } }, 600 + i * 450));
  }
  return h('div', { class: 'j4-look-compare' + (first ? ' j4-look-compare--first' : ''), 'data-look-compare': first ? 'first' : 'short' }, ...parts);
}
