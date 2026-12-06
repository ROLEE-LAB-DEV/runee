// 펫을 만나는 장면(7차, A7 5장). 달리고 돌아오는 길에 친구가 기다린다 → (기본 펫이면 하나 고르기) → 이름 짓기 → (기본 펫이면 역할 고르기) → 함께 달릴지.
// 둘째·셋째 만남과 특별·희귀 펫의 만남도 같은 틀이다(특별·희귀는 역할 고르기가 없고 성격을 한 줄로 보인다). 희귀는 연출이 조금 길다(2초 안).
// 말은 "만났어요", "친해졌어요". "획득"·뽑기·기한·재촉 문구를 쓰지 않는다. 문구는 design/D1-말투기준.md.
import { h, loadCss, sheet } from '../core/ui.js';
import { josa } from '../copy/index.js';
import { stageBg } from '../core/stage-bg.js';
import { look as LOOK } from '../copy/look.js';

const STAT_LINE = {
  cardio: '숨이 가쁠 때 힘이 되는 친구예요',
  tempo: '고르게 달리도록 이끌어 주는 친구예요',
  endurance: '끝까지 버티게 해 주는 친구예요',
  sprint: '막판에 힘이 되는 친구예요',
  legs: '오르막에서 힘이 되는 친구예요',
};

/** 펫 그림 한 장. 그림이 없는 품종은 실루엣(같은 종류의 그림을 검게)으로 물러선다. silhouette=true면 만나기 전의 모습. */
export function petPicture(ctx, id, { size = 96, silhouette = false, stage = 3, wear = null } = {}) {   // stage·wear: 이미 만난 펫의 지금 모습·꾸미기(2026-12-06, 예전에는 늘 다 큰 기본 차림)
  const item = ctx.catalog.itemById(id);
  const hasArt = Boolean(ctx.character?.hasPetFrames?.(id));
  const art = hasArt ? id : (item?.kind === 'cat' ? 'pet-cat' : 'pet-dog');
  const img = new Image();
  img.alt = silhouette ? '' : item?.name ?? '';
  img.decoding = 'async';
  // 폰 배율(2~3)에서는 높이 96 작은 그림이 뿌옇다 → 화면 픽셀로 96 이하일 때만 작은 그림(2026-11-22)
  const dpr = ctx.character?.pixelScale?.() ?? 1;
  try { img.src = ctx.character.petImageSrc(art, { stage: hasArt ? stage : 3, wear: hasArt ? wear : null, pose: 'stand', small: size * dpr <= 96 }); } catch { /* 아래 */ }
  img.onerror = () => { img.replaceWith(h('span', { class: 'pm-fallback', 'aria-hidden': 'true' }, (item?.name ?? '펫').slice(0, 1))); };
  const sil = silhouette || !hasArt;
  const box = h('span', { class: 'pm-pic' + (sil ? ' is-silhouette' : ''), style: { '--pm-size': size + 'px' }, 'aria-hidden': 'true' }, img);
  // 실루엣: 그 품종 그림의 모양으로 다듬어 그린 캔버스로 바꾼다(character.petSilhouette). 그리기 전·실패 때는 예전 CSS 실루엣 그대로
  if (sil && ctx.character?.petSilhouette) {
    ctx.character.petSilhouette(art, { size }).then(c => { if (img.isConnected || box.contains(img)) img.replaceWith(c); }).catch(() => {});
  }
  return box;
}

/** 능력치 한 줄: "스퍼트 +0.2 · 지속력 +0.05"(친구가 단짝이 됐을 때 기준) */
export function traitText(ctx, id) {
  const entry = ctx.engine.PETS.find(pet => pet.id === id);
  const traits = entry?.traits ?? null;
  if (!traits) return '';
  return Object.entries(traits).map(([stat, value]) => `${ctx.labels.STATS[stat]?.name ?? stat} +${value}`).join(' · ');
}
export function traitSentence(ctx, id) {
  const entry = ctx.engine.PETS.find(pet => pet.id === id);
  const first = entry?.traits ? Object.keys(entry.traits)[0] : null;
  return first ? STAT_LINE[first] : '';
}

export function openPetMeet(ctx, entry, { onDone } = {}) {
  if (!entry) return null;
  loadCss(import.meta.url, 'pet-meet.css');
  const { engine, store, ui } = ctx;
  const PM = ctx.pet;
  const isBasic = entry.kind === 'basic';
  let petId = entry.id ?? null;
  let name = '';
  let role = 'pace';
  let close = null;
  const rare = !isBasic && engine.PETS.find(pet => pet.id === petId)?.tier === 'rare';
  const body = h('div', { class: 'pm' + (rare ? ' pm--rare' : '') });
  const leave = () => { close?.(); };

  function finish(bring) {
    const meetOpts = { id: petId, name, role, bring, basic: isBasic };
    const ok = PM.meet(store, meetOpts);
    ctx.pets.sync();
    const entryItem = ctx.catalog.itemById(petId);
    ctx.ui.sound?.('gift', store.get('settings'));
    ctx.toast(ok ? `${josa(name, '과/와')} 만났어요` : '이미 만난 친구예요');
    leave();
    onDone?.(entryItem);
  }

  function pickStep() {
    const meets = ctx.pets.sync().meets;
    const choices = meets.basic.choices.filter(ctx.pets.isOpen);
    body.replaceChildren(
      h('h3', { class: 'pm__title' }, '새 펫을 만날 수 있어요'),
      h('p', { class: 'rn-sub' }, '마음에 드는 친구를 골라요.'),
      h('div', { class: 'pm__grid', role: 'group', 'aria-label': '친구' }, choices.map(id => {
        const item = ctx.catalog.itemById(id);
        const btn = h('button', { type: 'button', class: 'rn-choice pm__choice', 'aria-label': item?.name, onclick: () => { petId = id; nameStep(); } },
          petPicture(ctx, id, { size: 110 }), h('strong', {}, item?.name ?? id));
        return btn;
      })));
    body.querySelector('button.pm__choice')?.focus({ preventScroll: true });
  }

  function nameStep() {
    const item = ctx.catalog.itemById(petId);
    const input = h('input', { type: 'text', class: 'rn-input', maxlength: 8, autocomplete: 'off', 'aria-label': '친구 이름',
      placeholder: LOOK.petNamePh, value: name });
    const error = h('p', { class: 'pm__error', 'aria-live': 'polite' });
    const next = ui.button('다음', () => {
      const bad = PM.validName(input.value);
      if (bad) { error.textContent = bad; input.setAttribute('aria-invalid', 'true'); input.focus(); return; }
      name = input.value.trim();
      isBasic ? roleStep() : bringStep();
    }, 'primary block');
    input.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); next.click(); } });
    body.replaceChildren(...[
      h('div', { class: 'pm__stage rn-anim-pop', style: stageBg('pet') ? { '--rn-moment-bg': `url('${stageBg('pet')}')` } : null, 'data-bg': stageBg('pet') ? '1' : null }, petPicture(ctx, petId, { size: rare ? 170 : 140 })),
      h('h3', { class: 'pm__title' }, isBasic ? `${josa(item?.name ?? '친구', '이/가')} 함께하고 싶어 해요` : `${josa(item?.name ?? '친구', '을/를')} 만났어요`),
      !isBasic ? h('p', { class: 'pm__trait' }, `${traitSentence(ctx, petId)} · ${traitText(ctx, petId)}`) : null,
      h('label', { class: 'rn-stack' }, h('span', {}, '이름(1~8자)'), input, error),
      next].filter(Boolean));
    input.focus({ preventScroll: true });
  }

  function roleStep() {
    const radios = Object.entries(PM.ROLES).map(([id, info]) => {
      const choice = h('button', { type: 'button', class: 'rn-choice', role: 'radio', 'aria-checked': String(role === id), onclick: () => {
        role = id;
        for (const other of group.children) other.setAttribute('aria-checked', String(other === choice));
      } }, h('strong', {}, info.name), h('span', { class: 'rn-sub' }, info.line));
      return choice;
    });
    const group = h('div', { class: 'rn-stack', role: 'radiogroup', 'aria-label': '역할' }, radios);
    body.replaceChildren(
      h('h3', { class: 'pm__title' }, `${name}의 역할을 골라요`),
      group,
      h('p', { class: 'rn-cap' }, '역할은 대결 효과예요. 나중에 바꿀 수 있어요.'),
      ui.button('다음', bringStep, 'primary block'));
  }

  function bringStep() {
    body.replaceChildren(
      h('div', { class: 'pm__stage rn-anim-pop' }, petPicture(ctx, petId, { size: 120 })),
      h('h3', { class: 'pm__title' }, `${josa(name, '과/와')} 함께 달릴까요?`),
      h('p', { class: 'rn-sub' }, '함께 달린 펫만 친밀도가 올라요. 도감에서 바꿀 수 있어요.'),
      ui.button('함께 달려요', () => finish(true), 'primary block'),
      ui.button('집에 두기', () => finish(false), 'block'));
  }

  isBasic && !petId ? pickStep() : nameStep();
  close = sheet({ title: '', body, actions: [{ label: '나중에' }] });   // 어느 단계에서든 나중에를 누르면 홈에 "친구가 기다려요"로 남는다
  return close;
}

/** 결과·홈에 끼우는 카드: 만날 차례가 있을 때 한 줄과 단추. 없으면 null. 만난 뒤에는 저절로 사라진다. */
export function petMeetCard(ctx, { compact = false } = {}) {
  const queue = ctx.pets.queue();
  if (!queue.length) return null;
  const first = queue[0];
  const text = first.kind === 'basic' ? '새 펫을 만날 수 있어요' : `${ctx.catalog.itemById(first.id)?.name ?? '새 친구'}가 기다려요`;
  const card = h('section', { class: 'rn-card rn-card--tinted rn-stack pm-card' },
    h('p', { class: compact ? 'rn-body' : 'rn-h3' }, first.kind === 'basic' ? text : `${josa(ctx.catalog.itemById(first.id)?.name ?? '새 친구', '이/가')} 기다려요`),
    ctx.ui.button('만나러 가기', () => ctx.pets.openMeet(first, { onDone: () => card.remove() }), 'primary block'));
  return card;
}
