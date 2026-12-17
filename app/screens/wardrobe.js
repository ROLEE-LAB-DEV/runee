import { stageBg } from '../core/stage-bg.js';
import { moneyFree } from '../core/release.js';
import { josa } from '../copy/josa.js';
import { petPicture } from './pet-meet.js';
import { FACE as FACE_TEXT } from '../copy/face.js';
const SECTIONS = [['bag', LOOK.bag.tab], ['gear', '장비'], ['history', '배지·메달'], ['pet', '펫'], ['look', '모습']];
// 꾸미기의 모습 고르기도 처음 설정과 같은 "러너 고르기"다(2026-11-23). 얼굴·수염·체격 칸은 내렸다(러너 그림에 정해져 있다).
const LOOK_OPTIONS = [['build', LOOK.pickBuild], ['runner', LOOK.pickRunner], ['hairColor', '머리색'], ['eyewear', '안경']];
const PICTURE_SIZES = { runner: 110 };

export function equippedBonuses(ownedItems, character) {
  const equipped = character?.equipped ?? {};
  return ownedItems
    .filter(item => item.slot !== 'outfit' && equipped[item.slot] === item.id)
    .map(({ id, slot, bonus }) => ({ id, slot, bonus }));
}

import { isWearable, previewLook } from './look-preview.js';
import { look as LOOK } from '../copy/look.js';
import { outfitCards } from './outfit-cards.js';
import { noteOutfitChange, noteSetTap } from '../core/trial-stats.js';
import { ensurePacks } from './pack-download.js';
import { bagGroups, isFresh } from '../core/bag-group.js';
import { petCanWear } from '../core/pet-wear.js';
import { packs as PACK_TEXT } from '../copy/packs.js';
import { ECONOMY, LADDER_TEXT, SHOE_KM } from '../copy/economy.js';
import { onShelf, RETIRE_KM, shelve, shoeKm, shoeKmMap, shoeMark, unshelve } from '../core/shoe-km.js';
/** 지금 낀 조합(current)을 후보 조합(next)으로 바꿨을 때 강변 5km 예상이 몇 초 달라지는가(음수 = 빨라짐). 맨몸 대비가 아니다 */
export function swapSeconds(engine, stats, current, next, course = 'river-5k') {
  return engine.gearTimeDelta(stats, next, course).seconds - engine.gearTimeDelta(stats, current, course).seconds;
}

export function mount(container, ctx0) {
  let ctx = ctx0;
  const { store, ui, labels, engine, character: characterModule } = ctx0;
  const { h, badge, card, empty, icon, itemImg, note, sheet, slotBox, soon } = ui;
  const { GRADES, STATS, SLOTS, GEAR_SLOTS, HISTORY_SLOTS } = labels;
  ui.loadCss(import.meta.url, 'wardrobe.css');
  ui.loadCss(import.meta.url, 'pet-meet.css');
  // 함께 달리는 펫은 지금 모습 단계·꾸미기로 그린다(2026-12-06: 아기 코기에 반다나를 채워도 다 큰 기본 차림이 보였다)
  const activePetLook = id => {
    if (store.get('character')?.equipped?.pet !== id) return {};
    try { const { petStage, petWear } = ctx0.petLook?.() ?? {}; return { ...(petStage ? { stage: petStage } : {}), wear: petWear ?? null }; } catch { return {}; }
  };
  ctx = { ...ctx, petPicture: (id, opts = {}) => petPicture(ctx0, id, opts.silhouette ? opts : { ...activePetLook(id), ...opts }) };

  // 꾸미기의 첫 화면은 "내 가방": 받은 것이 어디 들어갔는지 한눈에(2026-11-24). 주소의 section 값이나 마지막으로 본 칸을 따른다.
  const wanted = ctx.params?.section ?? ctx.memo?.get('section');
  let section = SECTIONS.some(([id]) => id === wanted) ? wanted : 'bag';
  let pose = 'stand';
  let previewController;
  let previewRevision = 0;
  let closeSheet;

  const tabs = h('div', { class: 'rn-seg rn-wardrobe__tabs', role: 'group', 'aria-label': '꾸미기 메뉴' });
  const poses = h('div', { class: 'rn-row rn-wardrobe__poses', role: 'group', 'aria-label': '미리보기 자세' });
  const art = h('div', { class: 'rn-stage__char rn-wardrobe__art' });
  const stageLabel = h('span', { class: 'rn-badge rn-wardrobe__stage-label', hidden: true });
  const stage = h('div', { class: 'rn-stage rn-wardrobe__stage', style: stageBg('home') ? { '--rn-stage-bg': `url('${stageBg('home')}')` } : null, 'data-bg': stageBg('home') ? '1' : null }, h('div', { class: 'rn-stage__floor' }), art, poses, stageLabel);
  const panel = h('div', { class: 'rn-stack-4' });
  // 나를 닮은 러너 입구(2026-12-16, design/A18). 스위치가 꺼진 판에서는 없다
  import('./face.js').then(m => { const el = m.faceEntry(ctx0); if (el && page.isConnected) page.insertBefore(el, panel); }).catch(() => {});
  const page = h('div', { class: 'rn-page rn-wardrobe' }, stage, tabs, panel);
  container.replaceChildren(page);

  const heading = title => h('h2', { class: 'rn-h3' }, title);
  const ownedBySlot = (items, slot) => items.filter(item => item.slot === slot);
  const equipped = slot => store.get('character')?.equipped?.[slot];
  const lockedBySlot = (items, slot) => ctx.catalog.ITEMS.filter(item =>
    item.slot === slot && !items.some(owned => owned.id === item.id));

  function saveCharacter(change) {
    const character = store.get('character');
    if (!character) return false;
    store.set('character', { ...character, ...change(character) });
    return true;
  }

  function renderPreview() {
    const character = store.get('character');
    const revision = ++previewRevision;
    if (!character) {
      stageLabel.hidden = true;
      previewController?.destroy();
      previewController = null;
      art.replaceChildren(h('p', { class: 'rn-sub' }, '캐릭터를 만들면 여기에 보여요.'));
      return;
    }
    art.querySelector('.rn-wardrobe__preview-message')?.remove();
    const stage = store.get('body')?.mastery ? ctx.stageNow() : character.stage ?? 1;
    const data = ctx.shownCharacter({ ...character, stage, equipped: character.equipped ?? {} });
    if (characterModule.isLite) delete data.name;
    const shown = data.stage;
    stageLabel.textContent = `${shown}단계`;
    stageLabel.hidden = false;
    const options = { pose, size: 204, ...ctx.petLook() };
    let ready;
    if (previewController) {
      ready = previewController.update(data, options);
    } else {
      art.replaceChildren();
      previewController = characterModule.render(art, data, options);
      ready = previewController.ready;
    }
    ready?.catch(() => {
      if (revision !== previewRevision) return;
      art.append(h('p', { class: 'rn-sub rn-wardrobe__preview-message' }, '그림을 불러오지 못했어요'));
    });
  }

  function updatePressed(group, selected) {
    for (const control of group.children) {
      control.setAttribute('aria-pressed', String(control.dataset.choice === selected));
    }
  }

  for (const [id, name] of [['stand', '서기'], ['run', '달리기']]) {
    poses.append(h('button', { type: 'button', class: 'rn-chip', 'data-choice': id, onclick: () => {
      pose = id;
      updatePressed(poses, pose);
      renderPreview();
    } }, name));
  }

  for (const [id, name] of SECTIONS) {
    tabs.append(h('button', { type: 'button', class: 'rn-seg__item', 'data-choice': id, onclick: () => {
      if (section === 'bag' && id !== 'bag') { markBagSeen(); bagSince = null; }
      section = id;
      ctx.memo?.set('section', id);
      updatePressed(tabs, section);
      renderPanel();
    } }, name, id === 'bag' ? h('i', { class: 'rn-wardrobe__new', 'aria-hidden': 'true', hidden: true }) : null));
  }
  updatePressed(poses, pose);
  updatePressed(tabs, section);

  // 등급은 이름 앞의 작은 표지로 따로 보여 준다(B3 3-2). 겉모습·기념·메달은 등급 표지 없이 "능력치 없음"으로 안내한다.
  function gradeBadge(item) {
    if (item.slot === 'outfit' || item.lookSlot || item.keepsake || item.medal) return null;
    return h('span', { class: 'rn-badge', 'data-grade': (item.grade ?? 0) + 1 }, GRADES[item.grade ?? 0]);
  }

  function itemBadges(item) {
    return [gradeBadge(item), item.quality && ctx.giftCopy ? badge(ctx.giftCopy.QUALITY[item.quality], item.quality === 'select' ? 'solid' : item.quality === 'fine' ? 'primary' : '') : null, item.paid ? badge('구매품') : null, item.keepsake || item.medal ? badge(item.contestMedal ? '메달' : '기록 기념') : null];
  }

  const wornLabel = item => (item.badge || item.medal || ['medal', 'tattoo', 'charm'].includes(item.slot) ? LOOK.pinOn : LOOK.wearOn);
  const statAmount = (key, value) => (STATS[key]?.name ?? key) + ' +' + Number(value.toFixed(2));

  function bonusSummary(item) {
    if (item.keepsake) return '능력치 없음';
    const [stat] = Object.entries(item.bonus ?? {});
    return stat ? statAmount(...stat) : '';
  }

  function gearForItem(item, gear, selected) {
    return selected ? gear : [
      ...gear.filter(entry => entry.slot !== item.slot),
      { id: item.id, slot: item.slot, bonus: item.bonus },
    ];
  }

  // current: 지금 낀 조합. 끼지 않은 후보는 "지금 조합에서 이 칸만 바꿨을 때"의 차이를 보인다(2026-12-12 경제 정리 1차.
  // 예전에는 맨몸 대비 전체 장비 효과를 보여 실제로 바꿔 끼는 효과를 부풀렸다)
  function timeEstimate(item, gear, selected, current = null) {
    const body = store.get('body');
    if (!body || item.keepsake || typeof engine.gearTimeDelta !== 'function') return null;
    const stats = engine.displayStats(body);
    const delta = selected ? -(engine.gearTimeDelta(stats, gear, 'river-5k').perItem.find(entry => entry.id === item.id)?.seconds ?? 0)
      : swapSeconds(engine, stats, current ?? [], gear);
    const rounded = Number(delta.toFixed(1));
    const sign = rounded < 0 ? '−' : rounded > 0 ? '+' : '';
    const time = sign + Math.abs(rounded).toFixed(1) + '초';
    const swapping = !selected && current?.some(entry => entry?.slot === item.slot);
    return (selected ? (item.badge ? LOOK.badgeEffect : LOOK.gearEffect) : swapping ? ECONOMY.ifSwapped : LOOK.ifWorn) + time;
  }

  function cutNote(gear) {
    const cut = Object.entries(gear.cut ?? {}).filter(([, amount]) => amount > 0);
    return cut.length ? note('최대치를 넘어 빠진 효과 · ' + cut.map(stat => statAmount(...stat)).join(' · ')) : null;
  }

  function itemRow(item, { description, extra, end, onclick, pressed } = {}) {
    const row = h(onclick ? 'button' : 'div', {
      class: 'rn-item rn-wardrobe__item',
      type: onclick ? 'button' : null,
      'aria-pressed': pressed == null ? null : String(pressed),
      'aria-haspopup': onclick && pressed == null && item.slot !== 'outfit' ? 'dialog' : null,
      'data-control': onclick ? 'item-' + item.id : null,
      onclick,
    },
    h('span', { class: 'rn-item__thumb', 'aria-hidden': 'true' }, itemImg(item)),
    h('span', { class: 'rn-item__body' },
      h('span', { class: 'rn-item__title' }, item.name),
      description ? h('span', { class: 'rn-item__sub' }, description) : null, extra),
    end ? h('span', { class: 'rn-item__end' }, end) : null);
    return h('li', {}, row);
  }

  function lockedRow(item, gear) {
    const isOutfit = item.slot === 'outfit' && ctx.catalog.acquireOf(item).kind === 'shop';
    const progress = item.unlock ? ctx.milestones.progress(store, item) : null;
    const estimate = gear ? timeEstimate(item, gearForItem(item, gear, false), false, gear) : null;
    const entry = itemRow(item, {
      description: isOutfit ? '아직 없어요 · 상점에서 살 수 있어요' : `아직 없어요 · 받는 법: ${item.how || LOOK.shape.earn}`,
      onclick: isOutfit ? () => ctx.navigate('shop') : null,
      extra: isOutfit ? null : [
        h('span', { class: 'rn-item__sub' }, bonusSummary(item)),
        estimate ? h('span', { class: 'rn-item__sub' }, estimate) : null,
        progress ? milestoneProgress(item, progress) : null,
      ],
      end: isOutfit ? icon('chevron') : h('span', { class: 'rn-wardrobe__item-badges' }, itemBadges(item)),
    });
    entry.classList.add('rn-wardrobe__locked');
    return entry;
  }

  function milestoneProgress(item, { now, goal, unit }) {
    const value = goal.toLocaleString('ko-KR') + unit + ' 중 ' + now.toLocaleString('ko-KR') + unit;
    const ratio = Math.max(0, Math.min(1, now / goal));
    return h('span', { class: 'rn-stack' },
      h('span', { class: 'rn-item__sub' }, value),
      h('span', { class: 'rn-progress', role: 'progressbar', 'aria-label': item.name + ' 진행',
        'aria-valuemax': goal, 'aria-valuenow': Math.min(goal, now), 'aria-valuetext': value },
      h('i', { style: { '--val': ratio } })));
  }

  function lookPicture(character, option, index) {
    const size = PICTURE_SIZES.runner;
    const stage = store.get('body')?.mastery ? ctx.stageNow() : character.stage ?? 1;
    const data = ctx.shownCharacter({ ...character, stage, look: { ...character.look, ...characterModule.lookForPerson?.(option.id) } });
    const slot = h('span', {
      class: 'rn-wardrobe__picture', 'data-loading': '', 'aria-hidden': 'true',
      style: { '--picture-size': `${size}px` },
    });
    Promise.resolve().then(() => characterModule.image({ ...data, equipped: {} }, 'stand', { size, scale: characterModule.pixelScale?.() ?? 1 })).then(canvas => {
      if (canvas && !canvas.style.height) { canvas.style.height = `${size}px`; canvas.style.width = 'auto'; }
      slot.replaceChildren(canvas);
    }).catch(() => {
      slot.textContent = String(index + 1);
    }).finally(() => slot.removeAttribute('data-loading'));
    return slot;
  }

  // 내 인물 꾸러미(2026-11-28): 러너(헤어·몸)를 바꾸면 그 러너 몫의 옷 그림이 따로 있다. 입은 옷·소품은 꼭, 가진 옷들은 함께 받는다.
  // 마지막 선택만 저장한다(2026-12-06): 러너 A의 그림을 받는 중에 그림이 이미 있는 B를 고르면, A의 받기가 끝나는 순간 선택이 A로 되돌아갔다.
  const choiceTokens = {};
  function latestChoice(kind) {
    const my = (choiceTokens[kind] = (choiceTokens[kind] ?? 0) + 1);
    return () => choiceTokens[kind] === my;
  }

  async function runnerPackGate(nextPerson) {
    if (!characterModule.missingPacks) return true;
    const shown = ctx.shownCharacter(store.get('character'));
    const owned = ctx.ownedItems();
    const outfits = owned.filter(item => item.slot === 'outfit').map(item => item.key);
    const heads = owned.filter(item => item.lookSlot === 'head').map(item => item.look);
    const required = characterModule.missingPacks(shown, { person: nextPerson });
    const all = characterModule.missingPacks(shown, { person: nextPerson, outfits, heads });
    if (!all.length) return true;
    const before = characterModule.personOf?.(store.get('character'));
    const { ok } = await ensurePacks(ctx, all, { required, title: PACK_TEXT.hairTitle, ask: PACK_TEXT.hairAsk, failKept: PACK_TEXT.hairKept });
    if (ok) characterModule.packs?.prune?.([nextPerson, before].filter(Boolean)).catch?.(() => {});   // 지금·바로 전 러너 몫만 남긴다
    return ok;
  }

  // 지금 캐릭터의 시작 체형과 같은 러너 16명 (전신 그림이 있는 인물). 고르면 look.person·헤어·몸 모양을 함께 저장한다.
  function renderRunnerPicker(character) {
    const build = (characterModule.WHOLE_PEOPLE ?? {})[characterModule.personOf?.(character)]?.build ?? character.look?.build;
    const people = characterModule.runnersOf?.(character.bodyType, build) ?? [];   // 고른 체격의 8명(체격은 위 "체격" 칸에서 바꾼다)
    const selectedId = characterModule.personOf?.(character) ?? null;
    return [h('div', { class: 'rn-stack' }, h('h3', { class: 'rn-body' }, LOOK.pickRunner),
      h('div', { class: 'rn-grid-4 rn-wardrobe__picture-grid', role: 'group', 'aria-label': LOOK.pickRunner },
        people.map((person, index) => {
          const selected = person.id === selectedId;
          return h('button', {
            type: 'button', class: 'rn-choice rn-wardrobe__picture-choice', 'aria-pressed': String(selected),
            'aria-label': `러너 ${index + 1}`, 'data-control': 'runner-' + person.id,
            onclick: async () => {
              if (selected) return;
              const isLatest = latestChoice('person');
              if (!(await runnerPackGate(person.id))) return;   // 입은 옷을 새 러너로 못 받으면 러너를 바꾸지 않는다
              if (!isLatest()) return;
              saveCharacter(current => {
                const look = { ...current.look, ...characterModule.lookForPerson(person.id) };
                delete look.preset;
                return { look };
              });
            },
          }, lookPicture(character, person, index));
        })))];
  }

  // 체격 바꾸기(처음 설정과 같은 순서: 체격 → 러너). 같은 헤어의 다른 체격 인물로 옮기고, 시작 체형은 그대로다. 체격은 겉모습이고 성별 정보가 아니다.
  function renderBuildPicker(character) {
    const people = characterModule.WHOLE_PEOPLE ?? {};
    const currentPerson = people[characterModule.personOf?.(character)];
    const hair = currentPerson?.hair ?? character.look?.hair;
    const selectedBuild = currentPerson?.build ?? character.look?.build ?? 'a';
    const choices = characterModule.options?.build ?? [];
    if (!characterModule.nearestPerson || choices.length < 2) return [];
    return [h('div', { class: 'rn-stack' }, h('h3', { class: 'rn-body' }, LOOK.pickBuild),
      h('div', { class: 'rn-grid-2 rn-wardrobe__picture-grid', role: 'group', 'aria-label': LOOK.pickBuild },
        choices.map(option => {
          const person = characterModule.nearestPerson(character.bodyType, hair, option.id);
          const selected = option.id === selectedBuild;
          return h('button', {
            type: 'button', class: 'rn-choice rn-wardrobe__picture-choice', 'aria-pressed': String(selected),
            'aria-label': LOOK.buildName[option.id] ?? option.name, 'data-control': 'build-' + option.id,
            onclick: async () => {
              if (selected || !person) return;
              const isLatest = latestChoice('person');
              if (!(await runnerPackGate(person.id))) return;
              if (!isLatest()) return;
              saveCharacter(current => {
                const look = { ...current.look, ...characterModule.lookForPerson(person.id) };
                delete look.preset;
                return { look };
              });
            },
          }, lookPicture(character, person ?? { id: '' }, 0), h('span', { class: 'rn-sub' }, LOOK.buildName[option.id] ?? option.name));
        })))];
  }

  function renderLook(character, items) {
    const lookOptions = characterModule.options ?? {};
    const options = LOOK_OPTIONS.flatMap(([key, title]) => {
      if (key === 'build') return renderBuildPicker(character);
      if (key === 'runner') return characterModule.runnersOf ? renderRunnerPicker(character) : [];
      const choices = lookOptions[key] ?? [];
      if (!choices.length) return [];
      const value = character.look?.[key] ?? choices[0]?.id;
      // 닮은 러너를 입었으면 "검정"은 칠하지 않는 칸이라 그린 머리색 그대로다 → "내 머리색"이라고 글로 보인다(2026-12-18 본기지 결정)
      const myHair = key === 'hairColor' && !!characterModule.faceFor?.(character);
      return [h('div', { class: 'rn-stack' }, h('h3', { class: 'rn-body' }, title),
        h('div', { class: 'rn-wardrobe__choices', role: 'group', 'aria-label': title },
          choices.map(option => {
            const mine = myHair && option.id === 'black';
            const { id } = option, name = mine ? FACE_TEXT.myHairColor : option.name, hex = mine ? null : option.hex;
            const selected = id === value;
            const control = h('button', {
              type: 'button', class: hex ? 'rn-swatch' : 'rn-chip',
              'aria-pressed': String(selected),
              'aria-label': hex ? name : null, title: hex ? name : null, 'data-control': key + '-' + id,
              onclick: () => {
                if (selected) return;
                saveCharacter(current => {
                  const look = { ...current.look, [key]: id };
                  delete look.preset;
                  return { look };
                });
              },
            }, hex ? (selected ? icon('check') : null) : (selected ? [icon('check'), name] : name));
            if (hex) control.style.setProperty('--sw', hex);
            return control;
          })))];
    });
    return [card(h('section', { class: 'rn-stack-4' }, heading('모습'), ...options))];
  }

  function openSheet(options) {
    closeSheet?.();
    closeSheet = sheet(options);
  }

  function focusSlot(slot) {
    panel.querySelector(`[data-control="slot-${slot}"]`)?.focus();
  }

  function changeEquipment(item) {
    if (!ctx.ownedItems().some(entry => entry.id === item.id && entry.slot === item.slot)) return;
    const removing = equipped(item.slot) === item.id;
    if (item.slot === 'pet') {   // 함께 달릴 펫 고르기(7차): 만난 펫 가운데 한 마리, 횟수 제한 없음
      ctx.pet.setActive(store, removing ? null : item.id);
      ctx.toast(removing ? '집에서 기다려요' : '함께 달려요');
      return;
    }
    if (!removing && item.slot === 'shoes') unshelve(store, item.id);   // 선반의 신발을 다시 신으면 선반에서 내린다
    if (saveCharacter(character => ({ equipped: { ...character.equipped, [item.slot]: removing ? null : item.id } }))) {
      ctx.toast(removing ? '장착을 해제했어요' : item.slot === 'pet' ? '펫과 함께해요' : '장착했어요');
    }
  }

  const isGift = item => item.source === 'gift' || item.from;
  function openDetail(item, fromSlot) {
    const selected = equipped(item.slot) === item.id;
    const current = equippedBonuses(ctx.ownedItems(), store.get('character'));
    const gear = gearForItem(item, current, selected);
    const estimate = timeEstimate(item, gear, selected, current);
    const got = item.got && Number.isFinite(Date.parse(item.got)) ? labels.dateKo(item.got) : '날짜 정보 없음';
    const km = item.slot === 'shoes' ? shoeKm(store, item.id) : 0;
    const shelvedNow = item.slot === 'shoes' && onShelf(store, item.id);
    const canShelve = km >= RETIRE_KM && !shelvedNow;
    const shelfAction = canShelve && !selected ? [{ label: SHOE_KM.shelve, onclick: () => {
      if (shelve(store, item.id)) ctx.toast(SHOE_KM.shelved(item.name));
      if (fromSlot) { openSlot(item.slot); return false; }
    } }] : [];
    openSheet({
      title: item.name,
      body: h('div', { class: 'rn-stack rn-wardrobe__detail' },
        note('장비 효과는 작아요. 승부는 달리기로 올린 능력치가 정해요.'),
        h('div', { class: 'rn-row' }, h('span', { class: 'rn-wardrobe__detail-art' }, itemImg(item)), itemBadges(item)),
        h('p', { class: 'rn-num' }, bonusSummary(item)),
        estimate ? h('p', { class: 'rn-sub' }, estimate) : null,
        cutNote(engine.gearBonus(gear)),
        h('dl', { class: 'rn-stack' },
          h('div', { class: 'rn-between' }, h('dt', {}, '받은 곳'), h('dd', {}, item.ladder ? LADDER_TEXT.pickSub(item.ladder, item.quality) : isGift(item) ? bagWhere(item) : moneyFree(item.how) || '정보 없음')),
          h('div', { class: 'rn-between' }, h('dt', {}, '받은 날'), h('dd', {}, got)),
          km > 0 ? h('div', { class: 'rn-between', 'data-shoe-km': String(km) }, h('dt', {}, SHOE_KM.label),
            h('dd', { class: 'rn-num' }, SHOE_KM.value(km) + (shoeMark(km) ? ' · ' + SHOE_KM.markShort(shoeMark(km)) : ''))) : null),
        km > 0 ? h('p', { class: 'rn-cap' }, SHOE_KM.info) : null,
        canShelve && selected ? h('p', { class: 'rn-cap' }, SHOE_KM.shelveWorn) : null),
      actions: [
        ...shelfAction,
        { label: shelvedNow && !selected ? SHOE_KM.wearAgain : selected ? '빼기' : '장착하기', cls: 'primary', onclick: () => {
          changeEquipment(item);
          if (fromSlot) focusSlot(item.slot);
          else panel.querySelector('[data-control="item-' + item.id + '"]')?.focus();
        } },
        ...(fromSlot ? [{ label: '목록으로', onclick: () => { openSlot(item.slot); return false; } }] : []),
      ],
    });
  }

  // 함께 달린 신발(2026-12-13 경제 정리 2차): 신발마다 함께 달린 km와 100·300·500km 기념 표시. 성능과 상관없다
  function shoeLine(item, kmMap) {
    if (item.slot !== 'shoes') return null;
    const km = shoeKm(store, item.id, kmMap);
    if (!(km > 0)) return null;
    const mark = shoeMark(km);
    return h('span', { class: 'rn-item__sub rn-wardrobe__shoe-km', 'data-shoe-km': String(km) }, SHOE_KM.together(km) + (mark ? ' · ' + SHOE_KM.markShort(mark) : ''));
  }

  function equipmentRow(item, equippedGear, fromSlot = false, kmMap = null) {
    const selected = equipped(item.slot) === item.id;
    const estimate = timeEstimate(item, gearForItem(item, equippedGear, selected), selected, equippedGear);
    return itemRow(item, {
      description: bonusSummary(item),
      extra: [estimate ? h('span', { class: 'rn-item__sub' }, estimate) : null, shoeLine(item, kmMap)],
      end: h('span', { class: 'rn-wardrobe__item-badges' }, itemBadges(item),
        selected ? badge(wornLabel(item), 'accent') : null),
      onclick: () => openDetail(item, fromSlot),
    });
  }

  function openSlot(slot) {
    const items = ctx.ownedItems();
    const owned = ownedBySlot(items, slot);
    const gear = equippedBonuses(items, store.get('character'));
    const kmMap = slot === 'shoes' ? shoeKmMap(store.get('runs') ?? [], store.get('gearLine')) : null;
    // 은퇴 선반에 올린 신발은 목록 아래 따로 모은다(언제든 다시 신을 수 있다)
    const shelved = owned.filter(item => slot === 'shoes' && onShelf(store, item.id) && equipped('shoes') !== item.id);
    openSheet({
      title: SLOTS[slot],
      body: h('div', { class: 'rn-stack' },
        owned.length ? null : h('p', { class: 'rn-sub' }, '아직 가진 아이템이 없어요.'),
        h('ul', { class: 'rn-list' }, [
          ...owned.filter(item => !shelved.includes(item)).map(item => equipmentRow(item, gear, true, kmMap)),
          ...lockedBySlot(items, slot).map(item => lockedRow(item, gear)),
        ]),
        shelved.length ? h('section', { class: 'rn-stack', 'data-shoe-shelf': '' },
          h('h3', { class: 'rn-body' }, SHOE_KM.shelfTitle), h('p', { class: 'rn-sub' }, SHOE_KM.shelfLead),
          h('ul', { class: 'rn-list' }, shelved.map(item => equipmentRow(item, gear, true, kmMap)))) : null),
      actions: [{ label: '닫기', onclick: () => focusSlot(slot) }],
    });
  }

  // ── 장비 두 겹(B3 1-1): 칸마다 "성능(번 것)"과 "모습(고른 겉모습)"을 따로 보이고 고른다. 대결에는 성능만 들어간다. ──
  const LOOK_NAMES = { shoes: '기본 스킨', top: '기본 스킨', accessory: '기본 스킨' };

  function lookItem(slot) {
    const character = store.get('character');
    if (slot === 'top') return ctx.catalog.ITEMS.find(item => item.slot === 'outfit' && item.key === (character?.outfit ?? 'basic')) ?? null;
    return ctx.appearance.skinOf(store, slot);
  }

  function lookChoices(slot) {
    const owned = new Set(ctx.ownedItems().map(item => item.id));
    return ctx.catalog.ITEMS.filter(item => (slot === 'top' ? item.slot === 'outfit' : item.lookSlot === slot))
      .filter(item => ctx.catalog.visibleItem(item, ctx.petsPhase2(), owned.has(item.id)))   // 2차 겉모습은 스위치가 켜졌고, 보상은 얻었을 때만
      .filter(item => owned.has(item.id) || ctx.catalog.acquireOf(item).kind !== 'closed')   // 지금 얻을 길이 없는 것(상점에서 감춘 배색)은 안 보인다
      .map(item => ({ item, has: owned.has(item.id) }));
  }

  // 가슴 번호표(겉모습, 2026-11-23 시범): 러너복 스킨 목록 끝에 켜고 끄는 줄
  function bibRow() {
    const on = ctx.appearance.read(store).bib;
    return h('li', {}, h('button', {
      type: 'button', class: 'rn-item rn-wardrobe__item', 'aria-pressed': String(on),
      onclick: () => { ctx.appearance.setBib(store, !on); closeSheet?.(); renderPanel(); renderPreview(); },
    }, h('span', { class: 'rn-item__body' }, h('span', { class: 'rn-item__title' }, LOOK.bibTitle),
      h('span', { class: 'rn-item__sub' }, on ? LOOK.bibOn(ctx.appearance.bibNumber(store.get('character'))) : LOOK.bibOff)), on ? icon('check') : null));
  }

  // 가슴 패치(2026-11-24 밤샘 그림): 번호표와 같은 자리에 하나만 단다. 가진 것은 눌러 달고 떼고, 없는 것은 받는 법을 보여 준다.
  function patchRows() {
    const owned = new Set(ctx.ownedItems().map(item => item.id));
    const current = ctx.appearance.read(store).patch;
    return ctx.catalog.ITEMS.filter(item => item.patch && (!item.secret || owned.has(item.id))).map(item => {   // 숨김 기념 패치(첫 시험)는 가진 사람에게만
      const has = owned.has(item.id), selected = has && current === item.id;
      return itemRow(item, {
        pressed: has ? selected : null,
        description: has ? (selected ? LOOK.patchOn : LOOK.patchNone) : LOOK.patchHow(item.how),
        end: selected ? icon('check') : null,
        onclick: has ? () => { ctx.appearance.setPatch(store, selected ? null : item.id); closeSheet?.(); renderPanel(); renderPreview(); }
          : item.source === 'shop' ? () => { closeSheet?.(); ctx.navigate('shop'); } : null,
      });
    });
  }

  // 한 벌(코디) 단위로 입기(2026-11-26): 옷에 맞춘 신발·양말 색으로 돌리고, 세트 머리 소품을 가졌으면 함께 쓴다. 옷을 바꾼 횟수·날은 기기에 센다
  // 내 인물 꾸러미(2026-11-28): 입으려는 옷·소품의 그림이 이 폰에 없으면 먼저 받는다. 받지 못하면 지금 옷 그대로(false).
  const ownsHead = look => ctx.ownedItems().some(entry => entry.lookSlot === 'head' && entry.look === look);
  function packsForOutfit(item) {
    const base = ctx.shownCharacter(store.get('character'));
    if (!base || !characterModule.missingPacks) return [];
    const head = item ? ctx.character?.COORDI?.[item.key]?.head : null;
    return characterModule.missingPacks({ ...base, outfit: item ? item.key : 'basic', head: head && ownsHead(head) ? head : base.head ?? null });
  }
  async function packGate(ids) {
    if (!ids.length) return true;
    return (await ensurePacks(ctx, ids)).ok;
  }
  const missingFor = item => item && (item.slot === 'outfit' ? packsForOutfit(item)
    : item.lookSlot === 'head' && characterModule.missingPacks ? characterModule.missingPacks({ ...ctx.shownCharacter(store.get('character')), outfit: 'basic', head: item.look }) : []);
  async function wearOutfit(item) {
    const isLatest = latestChoice('outfit');
    if (!(await packGate(packsForOutfit(item)))) return false;
    if (!isLatest()) return false;   // 받는 동안 다른 옷을 골랐으면 늦게 끝난 이 선택은 저장하지 않는다
    const before = store.get('character')?.outfit ?? 'basic';
    const key = ctx.appearance.wearOutfit(store, item, item ? ctx.character?.COORDI?.[item.key] : null);
    saveCharacter(() => ({ outfit: key }));
    noteOutfitChange(store, before, key);
    return true;
  }
  async function wearHead(item) {
    const isLatest = latestChoice('head');
    if (item && !(await packGate(missingFor(item)))) return false;
    if (!isLatest()) return false;
    ctx.appearance.setSkin(store, 'head', item ? item.id : null);
    return true;
  }
  // 세트 값표: 결제가 아직 없어 "곧 열려요"만 보이고 누른 횟수를 기기에 센다
  function openSetSoon(set) {
    noteSetTap(store, set.id);
    closeSheet?.();
    closeSheet = ui.sheet({ title: LOOK.shape.setSoonTitle, body: h('p', {}, LOOK.shape.setSoonBody), actions: [{ label: LOOK.close }] });
  }
  // 옷·머리 소품 그림이 아직 없는 러너(2026-12-05 새로 그린 18명): 입을 수는 있지만 기본 옷·소품 없이 보인다는 것을 알린다
  //   옷(kitsOf)과 머리 소품(extrasOf)을 따로 본다. 옷 6벌과 머리 소품 3종은 같은 날 저녁 18명 모두 들어가 두 안내 모두 지금은 나오지 않는다
  const meNow = () => characterModule.personOf?.(store.get('character'));
  const extrasNote = () => (characterModule.extrasOf && !characterModule.extrasOf(meNow()) ? h('p', { class: 'rn-sub', 'data-note': 'extras-soon' }, LOOK.extrasSoon) : null);
  const kitsNote = () => (characterModule.kitsOf && !characterModule.kitsOf(meNow()) ? h('p', { class: 'rn-sub', 'data-note': 'kits-soon' }, LOOK.kitsSoon) : null);
  const pieceTitle = slot => (slot === 'head' ? LOOK.shape.head : slot === 'socks' ? LOOK.shape.socks : `${SLOTS[slot]} 스킨`);

  function openLooks(slot) {
    const current = lookItem(slot);
    const choose = async item => {
      if (slot === 'top') await wearOutfit(item);
      else if (slot === 'head') await wearHead(item);
      else ctx.appearance.setSkin(store, slot, item ? item.id : null);
      renderPanel();
      renderPreview();
    };
    const rows = lookChoices(slot).map(({ item, has }) => {
      const selected = current?.id === item.id;
      const way = ctx.catalog.acquireOf(item), inShop = way.kind === 'shop';
      return itemRow(item, {
        pressed: has ? selected : null,
        description: has ? (missingFor(item)?.length ? PACK_TEXT.needTag : selected ? '입고 있어요' : '능력치 없음')
          : inShop ? '아직 없어요 · 상점에서 살 수 있어요' : way.kind === 'soon' ? '아직 없어요 · 곧 열려요' : LOOK.patchHow(item.how || LOOK.shape.earn),
        end: selected ? icon('check') : null,
        // 아직 없는 입는 상품은 바로 상점으로 가지 않고 내 러너로 미리 보여 준다(2026-11-23). 상점에서 안 파는 것은 상점 단추를 두지 않는다.
        onclick: has ? () => { choose(item); closeSheet?.(); } : isWearable(item)
          ? () => { closeSheet?.(); closeSheet = previewLook(ctx, item, { actions: [...(inShop ? [{ label: LOOK.toShop, cls: 'primary', onclick: () => ctx.navigate('shop') }] : []), { label: LOOK.close }] }); }
          : inShop ? () => ctx.navigate('shop') : null,
      });
    });
    if (slot === 'top') {
      const cards = outfitCards(ctx, {
        mode: 'wardrobe',
        onWear: async item => { await choose(item); cards.refresh(); },
        onFetch: async item => { await packGate(missingFor(item)); cards.refresh(); renderPreview(); },
        needsPack: item => (missingFor(item)?.length ?? 0) > 0,
        onPreview: item => { closeSheet?.(); closeSheet = previewLook(ctx, item, { actions: [{ label: LOOK.close }] }); },
        onSetTap: set => openSetSoon(set),
      });
      const pieceBtn = piece => h('button', { type: 'button', class: 'rn-btn rn-btn--sm rn-btn--ghost', 'aria-haspopup': 'dialog', 'data-control': 'look-' + piece,
        onclick: () => { closeSheet?.(); openLooks(piece); } }, `${pieceTitle(piece)} · ${lookItem(piece)?.name ?? (piece === 'head' ? LOOK.shape.none : LOOK.shape.socksNone)}`);
      openSheet({
        title: `${SLOTS[slot]} 스킨`,
        body: h('div', { class: 'rn-stack' }, h('p', { class: 'rn-sub' }, '스킨은 능력치가 없어요. 어떤 장비에든 입힐 수 있어요.'), kitsNote(), cards.el,
          h('div', { class: 'rn-row', style: { flexWrap: 'wrap', gap: '8px' } }, pieceBtn('head'), lookChoices('socks').length ? pieceBtn('socks') : null),   // 양말 색은 상점에서 감춰 두었다(2026-11-26), 가진 것이 있을 때만
          h('ul', { class: 'rn-list' }, [bibRow(), ...patchRows()])),
        actions: [{ label: '닫기' }],
      });
      return;
    }
    const defaultRow = slot === 'top' ? null : h('li', {}, h('button', {
      type: 'button', class: 'rn-item rn-wardrobe__item', 'aria-pressed': String(!current),
      onclick: () => { choose(null); closeSheet?.(); },
    }, h('span', { class: 'rn-item__body' }, h('span', { class: 'rn-item__title' }, slot === 'head' ? LOOK.shape.headNone : slot === 'socks' ? LOOK.shape.socksNone : '기본 스킨'),
      slot === 'head' || slot === 'socks' ? null : h('span', { class: 'rn-item__sub' }, '장비 원래 모습 그대로')), !current ? icon('check') : null));
    openSheet({
      title: pieceTitle(slot),
      body: h('div', { class: 'rn-stack' }, h('p', { class: 'rn-sub' }, '스킨은 능력치가 없어요. 어떤 장비에든 입힐 수 있어요.'), slot === 'head' ? extrasNote() : null,
        h('ul', { class: 'rn-list' }, [defaultRow, ...rows, slot === 'top' ? bibRow() : null, ...(slot === 'top' ? patchRows() : [])].filter(Boolean))),
      actions: [{ label: '닫기' }],
    });
  }

  function nextGearLine(items) {
    const goals = ctx.goals.read();
    const achieved = goals?.achieved ?? 0;
    const ladderOn = Boolean(ctx.goals.ladderOn?.());
    const nextNo = ctx.goalsLib.rewardCounts(ladderOn).find(no => no > achieved);
    if (!nextNo) return null;
    const left = nextNo - achieved;
    const step = ladderOn ? ctx.goalsLib.ladderStep(nextNo) : null;   // 주간 목표 12·16·20번째(2026-12-13 경제 정리 2차)
    if (step) return LADDER_TEXT.next(nextNo, step.quality, left);
    const grade = ctx.goalsLib.gradeForAchievement(nextNo);
    return `다음 ${GRADES[grade]} 장비까지 주간 목표 달성 ${left}번`;
  }

  function renderSlots(items, slots) {
    const cards = slots.map(slot => {
      const item = items.find(entry => entry.id === equipped(slot) && entry.slot === slot);
      const look = lookItem(slot);
      const perf = slotBox(item, { label: item?.name ?? '비어 있어요', onclick: () => openSlot(slot) });
      perf.setAttribute('aria-label', `${SLOTS[slot]} 장비 · ${item?.name ?? '비어 있어요'}`);
      perf.setAttribute('aria-haspopup', 'dialog');
      perf.dataset.control = 'slot-' + slot;
      const lookBtn = h('button', { type: 'button', class: 'rn-btn rn-btn--sm rn-btn--ghost rn-wardrobe__look-btn', 'aria-haspopup': 'dialog', 'data-control': 'look-' + slot, onclick: () => openLooks(slot) },
        look ? look.name : LOOK_NAMES[slot]);
      lookBtn.setAttribute('aria-label', `${SLOTS[slot]} 스킨 고르기 · 지금 ${look ? look.name : '기본 스킨'}`);
      return h('div', { class: 'rn-wardrobe__layer' },
        h('strong', { class: 'rn-sub' }, SLOTS[slot]),
        perf,
        h('div', { class: 'rn-stack rn-wardrobe__layer-text' },
          h('p', { class: 'rn-cap' }, '장비'),
          h('p', { class: 'rn-body' }, item ? [gradeBadge(item), ' ', item.name] : '비어 있어요'),
          h('p', { class: 'rn-sub rn-num' }, item ? bonusSummary(item) : ''),
          slot === 'shoes' && item && shoeMark(shoeKm(store, item.id)) ? h('p', { class: 'rn-cap rn-wardrobe__shoe-mark', 'data-shoe-mark': '' }, SHOE_KM.mark(shoeMark(shoeKm(store, item.id)))) : null,
          h('p', { class: 'rn-cap' }, '스킨'),
          lookBtn,
          h('p', { class: 'rn-cap rn-wardrobe__gray' }, '능력치 없음')));
    });
    return h('div', { class: 'rn-stack' }, ...cards);
  }

  function renderGearTotal(items, character) {
    const gear = engine.gearBonus(equippedBonuses(items, character));
    const sum = gear.sum ?? Object.values(gear.total ?? {}).reduce((total, value) => total + value, 0);
    const cap = gear.cap ?? { total: 2, perStat: 1 };
    return card(h('section', { class: 'rn-stack' },
      h('div', { class: 'rn-between' }, ui.titleWithInfo(heading('장비 효과 합계'), '장비 효과 합계', [
        `최대 총 +${cap.total}, 능력치 하나당 +${cap.perStat}`,
        '장비가 승부에 주는 영향에도 최대치가 있어요.',
        ...ui.INFO.match.slice(0, 2)]), h('strong', { class: 'rn-num' }, '+' + sum.toFixed(2))),
      h('p', { class: 'rn-sub' }, `최대 총 +${cap.total} · 능력치당 +${cap.perStat}`),
      cutNote(gear)));
  }

  // 메달 칸(6차): 공식 경기에서 딴 메달 하나를 낀다. 처음에는 엔진이 추천하는 메달이 자동으로 끼워지고, 바꾸면 그 선택을 저장한다.
  function medalCard(items, gear, owned) {
    const medals = ctx.catalog.ITEMS.filter(item => item.slot === 'charm' && item.medal);
    const auto = ui.button('추천 메달 장착하기', () => { ctx.medals.resetPick(); ctx.medals.sync(); ctx.toast('추천 메달을 장착했어요'); }, 'ghost');
    return card(h('section', { class: 'rn-stack' },
      ui.titleWithInfo(heading('메달'), '메달', ['메달은 캐릭터 대결 공식 경기의 순위로 따요. 한 번 따면 계속 남아요.', '메달은 하나만 장착해요. 능력치가 조금 더해지고, 장비 효과 최대치 안에서 계산해요.', '메달은 사고팔 수 없어요.']),
      h('ul', { class: 'rn-list' }, medals.map(item => owned.has(item.id) ? equipmentRow(owned.get(item.id), gear) : lockedRow(item))),
      medals.some(item => owned.has(item.id)) ? auto : h('p', { class: 'rn-sub' }, '공식 경기에서 순위권에 들면 메달을 따요.')));
  }

  // 배지 칸: 꾸준함 배지 칸·훈련량 배지 칸(성능이 붙는 배지)과 메달 칸. 모음은 성장 화면의 배지 보드.
  function renderHistory(items, character) {
    try { ctx.medals.sync(); } catch { /* 메달을 못 맞춰도 화면은 열린다 */ }
    const gear = equippedBonuses(items, character);
    const badgesBySlot = slot => ctx.catalog.ITEMS.filter(item => item.slot === slot && item.badge);
    const owned = new Map(items.map(item => [item.id, item]));
    const row = item => owned.has(item.id) ? equipmentRow(owned.get(item.id), gear) : lockedRow(item);
    return [
      card(h('section', { class: 'rn-stack' }, ui.titleWithInfo(heading('꾸준함 배지'), '꾸준함 배지', ['달린 날이 쌓이면 받아요. 가장 높은 배지 하나가 장착돼요.', '배지 효과는 늘 전체 기록으로 다시 계산해요.']),
        h('ul', { class: 'rn-list' }, badgesBySlot('medal').map(row)))),
      card(h('section', { class: 'rn-stack' }, ui.titleWithInfo(heading('훈련량 배지'), '훈련량 배지', ['달린 시간과 강도가 쌓이면 받아요(달려서 모은 땀방울 기준).']),
        h('ul', { class: 'rn-list' }, badgesBySlot('tattoo').map(row)))),
      medalCard(items, gear, owned),
      h('p', { class: 'rn-sub' }, '배지 모음과 메달 진열장은 성장 화면에서 볼 수 있어요.'),
    ];
  }

  // ── 펫 도감(7차, A7): 함께 달리는 친구와 만난 친구들, 아직 못 만난 친구의 조건과 진행. 등급은 작게(기본·특별·희귀). ──
  const TIER_NAME = { basic: '기본', special: '특별', rare: '희귀' };
  const hearts = index => '♥'.repeat(index + 1) + '♡'.repeat(2 - index);
  function bondText(bond) {
    return bond.next ? `${bond.label} · ${bond.next.label}까지 땀방울 ${Math.ceil(bond.left)}` : `${bond.label}`;
  }
  function statText(id, entry) {
    try {
      const { bonus } = engine.petItem({ petId: id, sweat: entry.sweat || 0, role: entry.role });
      return Object.entries(bonus).map(([key, value]) => `${STATS[key].name} +${value}`).join(' · ');
    } catch { return ''; }
  }

  function openPetSheet(id) {
    const state = ctx.pet.read(store);
    const entry = state.owned[id];
    if (!entry) return;
    const item = ctx.catalog.itemById(id);
    const meta = engine.PETS.find(pet => pet.id === id);
    const bond = engine.petBond(entry.sweat || 0);
    const isActive = state.active === id;
    const name = h('input', { type: 'text', class: 'rn-input', maxlength: 8, value: entry.name, 'aria-label': '이름' });
    const error = h('p', { class: 'pm__error', 'aria-live': 'polite' });
    const roleBox = meta?.tier === 'basic' ? h('div', { class: 'rn-stack', role: 'radiogroup', 'aria-label': '역할' },
      Object.entries(ctx.pet.ROLES).map(([key, info]) => h('button', {
        type: 'button', class: 'rn-choice', role: 'radio', 'aria-checked': String(entry.role === key),
        disabled: entry.role !== key && !ctx.pet.canChangeRole(entry) ? true : null,
        onclick: () => { if (ctx.pet.setRole(store, key, new Date(), id)) { ctx.toast('역할을 바꿨어요. 일주일 뒤에 다시 바꿀 수 있어요.'); closeSheet?.(); } },
      }, h('strong', {}, info.name), h('span', { class: 'rn-sub' }, info.line)))) : null;
    openSheet({
      title: '',
      body: h('div', { class: 'pm' },
        h('div', { class: 'pm__stage' }, ctx.petPicture(id, { size: 130 })),
        h('h3', { class: 'pm__title' }, entry.name),
        h('p', { class: 'rn-sub', style: { textAlign: 'center' } }, `${item?.name ?? ''} · ${TIER_NAME[meta?.tier] ?? ''}`),
        h('p', { class: 'pd__hearts', style: { textAlign: 'center' } }, hearts(bond.index), ' ', bondText(bond)),
        h('p', { class: 'rn-sub rn-num', style: { textAlign: 'center' } }, `능력치 ${statText(id, entry)}`),
        isActive ? null : h('p', { class: 'rn-cap', style: { textAlign: 'center' } }, '친밀도는 함께 달린 펫만 올라요.'),
        ui.button(isActive ? '집에 두기' : '함께 달려요', () => { ctx.pet.setActive(store, isActive ? null : id); ctx.toast(isActive ? '집에서 기다려요' : '함께 달려요'); closeSheet?.(); }, isActive ? 'block' : 'primary block'),
        h('label', { class: 'rn-stack' }, h('span', {}, '이름(1~8자)'), name, error),
        ui.button('이름 바꾸기', () => {
          const bad = ctx.pet.validName(name.value);
          if (bad) { error.textContent = bad; return; }
          ctx.pet.rename(store, name.value, id); ctx.toast('이름을 바꿨어요'); closeSheet?.();
        }, 'block'),
        roleBox ? h('div', { class: 'rn-stack' }, h('h4', { class: 'rn-body' }, '역할'), roleBox, h('p', { class: 'rn-cap' }, '역할은 대결 효과예요. 일주일에 한 번 바꿀 수 있어요.')) : null),
      actions: [{ label: '닫기' }],
    });
  }

  function dexCard(entryMeta, state, meets, items) {
    const id = entryMeta.id;
    const own = state.owned[id];
    const item = ctx.catalog.itemById(id);
    const open = ctx.pets.isOpen(id);
    const info = meets.pets.find(pet => pet.id === id);
    if (own) {
      const bond = engine.petBond(own.sweat || 0);
      return h('button', { type: 'button', class: 'pd__card' + (state.active === id ? ' is-active' : ''), 'aria-haspopup': 'dialog', onclick: () => openPetSheet(id) },
        ctx.petPicture(id, { size: 96 }),
        h('span', { class: 'pd__name' }, own.name),
        h('span', { class: 'pd__tier' }, `${item?.name ?? ''} · ${TIER_NAME[entryMeta.tier]}`),
        h('span', { class: 'pd__hearts', 'aria-label': bond.label }, hearts(bond.index)),
        h('span', { class: 'pd__how rn-num' }, statText(id, own)),
        state.active === id ? badge('함께 달려요', 'accent') : null);
    }
    const basic = entryMeta.tier === 'basic';
    // 기본 친구: 기본 만남이 기다리고 있으면 이 친구를 골라 바로 만난다. 아니면 다음 기본 만남의 진행(예: 인증 저장 1 / 3일)
    const basicQueued = basic && open ? state.queue.find(q => q.kind === 'basic') : null;
    const queued = state.queue.find(q => q.id === id) ?? (basicQueued ? { ...basicQueued, id } : null);
    const nextMeet = basic && !basicQueued ? meets.basic.next : null;
    const nextNeed = nextMeet ? engine.BASIC_MEETS?.find(meet => meet.id === nextMeet.id)?.need ?? 0 : 0;
    const progress = basic ? (nextMeet && nextNeed ? { have: nextNeed - nextMeet.left, need: nextNeed } : null) : info;
    const bar = progress ? h('div', { class: 'rn-progress', role: 'progressbar', 'aria-label': `${item?.name} 진행`, 'aria-valuemin': 0, 'aria-valuemax': progress.need, 'aria-valuenow': progress.have }, h('i', {})) : null;
    bar?.style.setProperty('--val', progress ? progress.have / progress.need : 0);
    return h('div', { class: 'pd__card', role: 'group', 'aria-label': item?.name },
      ctx.petPicture(id, { size: 96, silhouette: true }),
      h('span', { class: 'pd__name' }, item?.name ?? id),
      h('span', { class: 'pd__tier' }, TIER_NAME[entryMeta.tier]),
      basicQueued ? null : h('span', { class: 'pd__how' }, basic ? '기본 친구 만남에서 골라요' : info?.how ?? ''),
      basic ? (basicQueued ? h('span', { class: 'pd__how' }, '지금 만날 수 있어요')
        : nextMeet ? h('span', { class: 'pd__how rn-num' }, `다음 만남: ${nextMeet.how}${nextNeed > 1 ? ` · ${nextNeed - nextMeet.left} / ${nextNeed}` : ''}`) : null)
        : h('span', { class: 'pd__how rn-num' }, `${info?.have ?? 0} / ${info?.need ?? 0}`),
      bar,
      !open ? h('span', { class: 'pd__soon' }, '곧 만날 수 있어요') : null,
      queued ? ui.button('만나러 가기', () => ctx.pets.openMeet(queued), 'primary sm') : null);
  }

  function renderPets(items) {
    const { meets } = ctx.pets.sync();
    const state = ctx.pet.read(store);
    const activeEntry = state.active ? state.owned[state.active] : null;
    const phase2 = ctx.petsPhase2();
    const wear = ctx.appearance.petWearOf(store);
    const wears = ctx.catalog.ITEMS.filter(entry => entry.slot === 'petWear' && ctx.catalog.visibleItem(entry, phase2, items.some(own => own.id === entry.id)));
    const waiting = ctx.pets.card();
    const top = activeEntry
      ? card(h('section', { class: 'rn-stack' },
        h('div', { class: 'rn-row' },
          h('div', { class: 'rn-wardrobe__petart' }, ctx.petPicture(state.active, { size: 96 })),
          h('div', { class: 'rn-stack' },
            h('h2', { class: 'rn-h2' }, activeEntry.name),
            h('p', { class: 'rn-sub' }, `${ctx.catalog.itemById(state.active)?.name ?? ''} · 함께 달리는 친구`),
            h('p', { class: 'rn-sub rn-num' }, `능력치 ${statText(state.active, activeEntry)}`))),
        (() => { const bond = engine.petBond(activeEntry.sweat || 0); return h('p', { class: 'pd__hearts' }, hearts(bond.index), ' ', bondText(bond)); })(),
        h('p', { class: 'rn-cap' }, '친밀도는 함께 달린 펫만 올라요.'),
        ui.button('자세히 보기', () => openPetSheet(state.active), 'block')))
      : card(h('section', { class: 'rn-stack' }, heading('함께 달리는 친구'),
        h('p', { class: 'rn-sub' }, Object.keys(state.owned).length ? '지금은 집에 있어요. 도감에서 함께 달릴 펫을 골라요.' : '달리다 보면 친구를 만나요.')));
    const dex = ['basic', 'special', 'rare'].map(tier => card(h('section', { class: 'rn-stack pd' },
      ui.titleWithInfo(heading(`${TIER_NAME[tier]} 친구`), `${TIER_NAME[tier]} 친구`, tier === 'basic'
        ? ['기본 친구는 조건을 채우면 차례로 만나요. 만날 때마다 하나를 골라요.', '역할에 따라 대결에서 오르는 능력치가 달라요.']
        : ['정해진 조건을 채우면 만나요. 뽑기나 판매는 없어요.', '펫마다 올려 주는 능력치가 달라요.']),
      h('div', { class: 'pd__grid' }, engine.PETS.filter(pet => pet.tier === tier).map(pet => dexCard(pet, state, meets, items))))));
    return [
      waiting, top, ...dex,
      // 함께 달리는 펫에게 꾸미기 그림이 없으면(말티즈 등) 카드를 두지 않는다. 상점에서도 가린다(2026-12-17 결정 ㉲)
      !petCanWear(state.active) ? null : card(h('section', { class: 'rn-stack' }, ui.titleWithInfo(heading('펫 꾸미기'), '펫 꾸미기', ['기본은 하네스예요. 반다나를 더할 수 있어요.', '펫 꾸미기는 능력치가 없어요. 상점에서 땀방울로 살 수 있어요.']),
        h('div', { class: 'rn-chips', style: { flexWrap: 'wrap' }, role: 'group', 'aria-label': '펫 꾸미기' }, [
          h('button', { type: 'button', class: 'rn-chip', 'aria-pressed': String(!wear), onclick: () => ctx.appearance.setPetWear(store, null) }, '하네스만'),
          ...wears.map(entry => {
            const has = items.some(own => own.id === entry.id);
            return h('button', { type: 'button', class: 'rn-chip', 'aria-pressed': String(has && wear === entry.wear), disabled: has ? null : true,
              onclick: () => ctx.appearance.setPetWear(store, entry.id) }, entry.name, has ? null : ' · 상점');
          })]),
        items.some(own => own.slot === 'petWear') && wears.every(entry => items.some(own => own.id === entry.id)) ? null
          : ui.button('반다나 보러 가기', () => ctx.navigate('shop'), 'sm'))),
    ].filter(Boolean);
  }

  // ── 내 가방: 가진 것을 최근 받은 순으로. 새로 받은 것은 NEW 점, 받은 날·받은 곳, 바로 입기. ──
  const bagItems = items => items.filter(item => item.got && Number.isFinite(Date.parse(item.got)) && item.slot !== 'pet' && !item.pet && item.slot !== 'petWear')
    .sort((a, b) => Date.parse(b.got) - Date.parse(a.got));
  const bagSeenAt = () => Date.parse(store.get('bag')?.seenAt ?? '') || 0;
  const isNewInBag = item => isFresh(item, bagSeenAt());   // 탭의 NEW 점(아직 안 연 것)
  function markBagSeen() { store.set('bag', { seenAt: new Date().toISOString() }); }
  function isWorn(item) {
    const character = store.get('character');
    if (item.slot === 'outfit') return (character?.outfit ?? 'basic') === item.key;
    if (item.lookSlot) return ctx.appearance.skinOf(store, item.lookSlot)?.id === item.id;
    if (item.patch) return ctx.appearance.read(store).patch === item.id;
    return equipped(item.slot) === item.id;
  }
  async function wearNow(item) {
    if (item.slot === 'outfit') await wearOutfit(item);
    else if (item.lookSlot === 'head') await wearHead(item);
    else if (item.lookSlot) ctx.appearance.setSkin(store, item.lookSlot, item.id);
    else if (item.patch) ctx.appearance.setPatch(store, item.id);
    else if (!isWorn(item) && ['shoes', 'top', 'accessory', 'medal', 'tattoo', 'charm'].includes(item.slot)) changeEquipment(item);
    renderPreview();
    renderPanel();
  }
  // 7·9단계에 처음 올라 받은 것(레이스 킷·레이스 패치)은 "단계 기념"(2026-12-14). 나머지 기록으로 받은 것은 "기록 기념"
  const bagWhere = item => LOOK.bag.where[isGift(item) ? 'gift' : item.unlock?.stage && LOOK.bag.where.stage ? 'stage' : item.source === 'weekly-goal' ? 'weekly' : (LOOK.bag.where[item.source] ? item.source : 'other')];
  const isWearableItem = item => item.slot === 'outfit' || item.lookSlot || item.patch || ['shoes', 'top', 'accessory', 'medal', 'tattoo', 'charm'].includes(item.slot);
  const bagOpen = new Set();   // 펼친 묶음(화면을 다시 그려도 유지)
  let bagSince = null;         // 이번에 가방을 연 시점의 "마지막으로 본 때". 이보다 뒤에 받은 것만 NEW
  const bagMark = item => (ctx.giftCopy?.QUALITY?.[item.quality] ?? null);

  function bagRow(item, { member = false } = {}) {
    const worn = isWorn(item);
    const fresh = isFresh(item, bagSince);
    const effect = item.bonus && Object.keys(item.bonus).length && !item.keepsake ? bonusSummary(item) : LOOK.bag.noEffect;
    return itemRow(item, {
      description: labels.dateKo(item.got) + ' · ' + bagWhere(item),
      extra: h('span', { class: 'rn-item__sub rn-wardrobe__effect' }, member && bagMark(item) ? `${effect} · ${bagMark(item)}` : effect),
      end: h('span', { class: 'rn-wardrobe__item-badges' }, fresh ? badge(LOOK.bag.fresh, 'accent') : null, worn ? badge(wornLabel(item), 'accent') : null),
      onclick: isWearableItem(item) ? () => (item.slot === 'outfit' || item.lookSlot || item.patch ? wearNow(item) : openDetail(item)) : null,
    });
  }

  function bagGroupRow({ key, members }) {
    const best = members[0];
    const open = bagOpen.has(key);
    const anyWorn = members.some(isWorn);
    const anyFresh = members.some(item => isFresh(item, bagSince));
    const effect = best.bonus && Object.keys(best.bonus).length && !best.keepsake ? bonusSummary(best) : LOOK.bag.noEffect;
    const entry = itemRow(best, {
      description: LOOK.bag.groupHint(members.length),
      extra: h('span', { class: 'rn-item__sub rn-wardrobe__effect' }, `${LOOK.bag.groupBest} · ${bagMark(best) ? bagMark(best) + ' · ' : ''}${effect}`),
      end: h('span', { class: 'rn-wardrobe__item-badges' }, badge(`×${members.length}`), anyFresh ? badge(LOOK.bag.fresh, 'accent') : null, anyWorn ? badge(LOOK.bag.groupWorn, 'accent') : null, icon('chevron')),
      onclick: () => { if (bagOpen.has(key)) bagOpen.delete(key); else bagOpen.add(key); renderPanel(); },
    });
    const control = entry.querySelector('button');
    control.setAttribute('aria-expanded', String(open));
    control.removeAttribute('aria-haspopup');
    control.dataset.control = 'bag-group-' + best.id;
    entry.dataset.group = String(members.length);
    if (open) entry.append(h('ul', { class: 'rn-list rn-wardrobe__bag-members' }, members.map(item => bagRow(item, { member: true }))));
    return entry;
  }

  function renderBag(items) {
    const list = bagItems(items);
    if (!list.length) return [empty(LOOK.bag.emptyTitle, LOOK.bag.emptyBody, null, 'ui/empty-wardrobe.webp')];
    if (bagSince == null) bagSince = bagSeenAt();   // 가방을 열면 이 시점까지가 "본 것". 이번 화면에서는 NEW로 보이고, 다음에 열면 지워진다
    const rows = bagGroups(list).slice(0, 40).map(group => (group.members.length > 1 ? bagGroupRow(group) : bagRow(group.members[0])));
    if (list.some(item => Date.parse(item.got) > bagSeenAt())) markBagSeen();
    return [h('p', { class: 'rn-sub' }, LOOK.bag.hint), h('ul', { class: 'rn-list rn-wardrobe__bag' }, rows)];
  }

  function renderPanel() {
    const focused = panel.contains(document.activeElement) ? document.activeElement.dataset.control : null;
    const character = store.get('character');
    if (!character) {
      panel.replaceChildren(empty('아직 캐릭터가 없어요', '처음 설정에서 캐릭터를 만들 수 있어요.', null, 'ui/empty-wardrobe.webp'));
      return;
    }

    const items = ctx.ownedItems();
    if (section === 'bag') panel.replaceChildren(...renderBag(items));
    else if (section === 'look') panel.replaceChildren(...renderLook(character, items));
    else if (section === 'gear') panel.replaceChildren(
      note('장비는 능력치를, 스킨은 모습을 바꿔요. 스킨은 어떤 장비에든 입힐 수 있어요.'),
      h('p', { class: 'rn-sub' }, LOOK.gearShow),
      renderSlots(items, GEAR_SLOTS), h('p', { class: 'rn-sub' }, nextGearLine(items)), renderGearTotal(items, character));
    else if (section === 'history') panel.replaceChildren(...renderHistory(items, character));
    else panel.replaceChildren(...[renderPets(items)].flat());

    if (focused) {
      const next = [...panel.querySelectorAll('[data-control]')].find(control => control.dataset.control === focused);
      next?.focus({ preventScroll: true });
    }
  }

  function refreshCharacter() {
    renderPreview();
    renderPanel();
  }

  refreshCharacter();
  const unsubscribe = [
    store.subscribe('character', refreshCharacter),
    store.subscribe('body', refreshCharacter),
    store.subscribe('settings', renderPreview),
    store.subscribe('inventory', renderPanel),
    store.subscribe('pets', renderPanel),
    store.subscribe('appearance', renderPreview),
    store.subscribe('appearance', renderPanel),
    store.subscribe('runs', () => { if (section === 'history') renderPanel(); }),
    store.subscribe('wallet', () => { if (section === 'history') renderPanel(); }),
  ];

  // 탭의 NEW 점: 가방에 아직 못 본 것이 있으면
  function refreshNewDot() {
    const dot = tabs.querySelector('[data-choice="bag"] .rn-wardrobe__new');
    if (dot) dot.hidden = section === 'bag' || !bagItems(ctx.ownedItems()).some(isNewInBag);
  }
  refreshNewDot();
  unsubscribe.push(store.subscribe('inventory', refreshNewDot), store.subscribe('bag', refreshNewDot));

  return { unmount() {
    if (section === 'bag') markBagSeen();   // 가방을 봤으니 NEW는 지운다
    unsubscribe.forEach(stop => stop());
    closeSheet?.();
    ++previewRevision;
    previewController?.destroy();
  } };
}
