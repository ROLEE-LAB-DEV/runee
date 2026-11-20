const SECTIONS = [['gear', '장비'], ['history', '배지 칸'], ['pet', '펫'], ['look', '얼굴·머리']];
const LOOK_OPTIONS = [['hair', '헤어스타일'], ['hairColor', '머리색'], ['face', '얼굴'], ['eyewear', '안경'], ['beard', '수염'], ['build', '몸 모양']];
const PICTURE_SIZES = { hair: 64, face: 72, build: 140 };

export function equippedBonuses(ownedItems, character) {
  const equipped = character?.equipped ?? {};
  return ownedItems
    .filter(item => item.slot !== 'outfit' && equipped[item.slot] === item.id)
    .map(({ id, slot, bonus }) => ({ id, slot, bonus }));
}

export function mount(container, ctx) {
  const { store, ui, labels, engine, character: characterModule } = ctx;
  const { h, badge, card, empty, icon, itemImg, note, sheet, slotBox, soon } = ui;
  const { GRADES, STATS, SLOTS, GEAR_SLOTS, HISTORY_SLOTS } = labels;
  ui.loadCss(import.meta.url, 'wardrobe.css');

  let section = 'gear';
  let pose = 'stand';
  let previewController;
  let previewRevision = 0;
  let closeSheet;

  const tabs = h('div', { class: 'rn-seg rn-wardrobe__tabs', role: 'group', 'aria-label': '꾸미기 메뉴' });
  const poses = h('div', { class: 'rn-row rn-wardrobe__poses', role: 'group', 'aria-label': '미리보기 자세' });
  const art = h('div', { class: 'rn-stage__char rn-wardrobe__art' });
  const stageLabel = h('span', { class: 'rn-badge rn-wardrobe__stage-label', hidden: true });
  const stage = h('div', { class: 'rn-stage rn-wardrobe__stage' }, h('div', { class: 'rn-stage__floor' }), art, poses, stageLabel);
  const panel = h('div', { class: 'rn-stack-4' });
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
      section = id;
      updatePressed(tabs, section);
      renderPanel();
    } }, name));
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

  function timeEstimate(item, gear, selected) {
    const body = store.get('body');
    if (!body || item.keepsake || typeof engine.gearTimeDelta !== 'function') return null;
    const { seconds, perItem } = engine.gearTimeDelta(engine.displayStats(body), gear, 'river-5k');
    const delta = selected ? -(perItem.find(entry => entry.id === item.id)?.seconds ?? 0) : seconds;
    const rounded = Number(delta.toFixed(1));
    const sign = rounded < 0 ? '−' : rounded > 0 ? '+' : '';
    const time = sign + Math.abs(rounded).toFixed(1) + '초';
    return (selected ? '이 장비 덕분에 강변 5km 예상 ' : '끼면 ') + time;
  }

  function cutNote(gear) {
    const cut = Object.entries(gear.cut ?? {}).filter(([, amount]) => amount > 0);
    return cut.length ? note('상한으로 빠진 보정 · ' + cut.map(stat => statAmount(...stat)).join(' · ')) : null;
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
    const isOutfit = item.slot === 'outfit';
    const progress = item.unlock ? ctx.milestones.progress(store, item) : null;
    const estimate = gear ? timeEstimate(item, gearForItem(item, gear, false), false) : null;
    const entry = itemRow(item, {
      description: isOutfit ? '아직 없어요 · 상점에서 만나요' : `아직 없어요 · 얻는 법 · ${item.how || '준비 중이에요'}`,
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

  function lookPicture(character, key, option, index) {
    const size = PICTURE_SIZES[key];
    const stage = store.get('body')?.mastery ? ctx.stageNow() : character.stage ?? 1;
    const data = ctx.shownCharacter({ ...character, stage, look: { ...character.look, [key]: option.id } });
    const fullBody = key === 'build';
    const slot = h('span', {
      class: 'rn-wardrobe__picture', 'data-loading': '', 'aria-hidden': 'true',
      style: { '--picture-size': `${size}px` },
    });
    Promise.resolve().then(() => fullBody
      ? characterModule.image({ ...data, equipped: {} }, 'stand', { size })
      : characterModule.headImage(data, { size })).then(canvas => {
      slot.replaceChildren(canvas);
    }).catch(() => {
      slot.textContent = fullBody ? String(index + 1) : option.name;
    }).finally(() => slot.removeAttribute('data-loading'));
    return slot;
  }

  function renderLook(character, items) {
    const lookOptions = characterModule.options ?? {};
    const allowsBeard = hair => lookOptions.beardHair?.includes(hair) ?? true;
    const hair = character.look?.hair ?? lookOptions.hair?.[0]?.id;
    const options = LOOK_OPTIONS.flatMap(([key, title]) => {
      const choices = lookOptions[key] ?? [];
      if (!choices.length || (key === 'beard' && !allowsBeard(hair))) return [];
      const value = character.look?.[key] ?? choices[0]?.id;
      const pictured = Boolean(PICTURE_SIZES[key]);
      const groupClass = pictured ? `rn-grid-${key === 'build' ? 2 : 3} rn-wardrobe__picture-grid` : 'rn-wardrobe__choices';
      return [h('div', { class: 'rn-stack' }, h('h3', { class: 'rn-body' }, title),
        h('div', { class: groupClass, role: 'group', 'aria-label': title },
          choices.map((option, index) => {
            const { id, name, hex } = option;
            const selected = id === value;
            const control = h('button', {
              type: 'button', class: pictured ? 'rn-choice rn-wardrobe__picture-choice' : hex ? 'rn-swatch' : 'rn-chip',
              'aria-pressed': String(selected),
              'aria-label': pictured || hex ? name : null, title: hex ? name : null, 'data-control': key + '-' + id,
              onclick: () => {
                if (selected) return;
                saveCharacter(current => {
                  const look = { ...current.look, [key]: id };
                  if (key === 'hair' && !allowsBeard(id)) look.beard = null;
                  delete look.preset;
                  return { look };
                });
              },
            }, pictured ? lookPicture(character, key, option, index)
              : hex ? (selected ? icon('check') : null) : (selected ? [icon('check'), name] : name));
            if (hex) control.style.setProperty('--sw', hex);
            return control;
          })))];
    });
    return [card(h('section', { class: 'rn-stack-4' }, heading('얼굴·머리'), ...options))];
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
    if (item.slot === 'pet') {
      if (removing || !store.get('character')) return;
      const since = new Date().toISOString();
      const history = store.get('pets')?.history ?? [];
      store.set('pets', { current: item.id, since, history: [...history, { id: item.id, since }] });
    }
    if (saveCharacter(character => ({ equipped: { ...character.equipped, [item.slot]: removing ? null : item.id } }))) {
      ctx.toast(removing ? '장착을 해제했어요' : item.slot === 'pet' ? '펫과 함께해요' : '장착했어요');
    }
  }

  function openDetail(item, fromSlot) {
    const selected = equipped(item.slot) === item.id;
    const gear = gearForItem(item, equippedBonuses(ctx.ownedItems(), store.get('character')), selected);
    const estimate = timeEstimate(item, gear, selected);
    const got = item.got && Number.isFinite(Date.parse(item.got)) ? labels.dateKo(item.got) : '날짜 정보 없음';
    openSheet({
      title: item.name,
      body: h('div', { class: 'rn-stack rn-wardrobe__detail' },
        note('장비는 작은 보정이에요. 승부는 달려서 키운 몸이 정해요'),
        h('div', { class: 'rn-row' }, h('span', { class: 'rn-wardrobe__detail-art' }, itemImg(item)), itemBadges(item)),
        h('p', { class: 'rn-num' }, bonusSummary(item)),
        estimate ? h('p', { class: 'rn-sub' }, estimate) : null,
        cutNote(engine.gearBonus(gear)),
        h('dl', { class: 'rn-stack' },
          h('div', { class: 'rn-between' }, h('dt', {}, '얻은 곳'), h('dd', {}, item.how || '정보 없음')),
          h('div', { class: 'rn-between' }, h('dt', {}, '가진 날'), h('dd', {}, got)))),
      actions: [
        { label: selected ? '빼기' : '장착하기', cls: 'primary', onclick: () => {
          changeEquipment(item);
          if (fromSlot) focusSlot(item.slot);
          else panel.querySelector('[data-control="item-' + item.id + '"]')?.focus();
        } },
        ...(fromSlot ? [{ label: '목록으로', onclick: () => { openSlot(item.slot); return false; } }] : []),
      ],
    });
  }

  function equipmentRow(item, equippedGear, fromSlot = false) {
    const selected = equipped(item.slot) === item.id;
    const estimate = timeEstimate(item, gearForItem(item, equippedGear, selected), selected);
    return itemRow(item, {
      description: bonusSummary(item),
      extra: estimate ? h('span', { class: 'rn-item__sub' }, estimate) : null,
      end: h('span', { class: 'rn-wardrobe__item-badges' }, itemBadges(item),
        selected ? badge('장착 중', 'accent') : null),
      onclick: () => openDetail(item, fromSlot),
    });
  }

  function openSlot(slot) {
    const items = ctx.ownedItems();
    const owned = ownedBySlot(items, slot);
    const gear = equippedBonuses(items, store.get('character'));
    openSheet({
      title: SLOTS[slot],
      body: h('div', { class: 'rn-stack' },
        owned.length ? null : h('p', { class: 'rn-sub' }, '아직 가진 아이템이 없어요.'),
        h('ul', { class: 'rn-list' }, [
          ...owned.map(item => equipmentRow(item, gear, true)),
          ...lockedBySlot(items, slot).map(item => lockedRow(item, gear)),
        ])),
      actions: [{ label: '닫기', onclick: () => focusSlot(slot) }],
    });
  }

  // ── 장비 두 겹(B3 1-1): 칸마다 "성능(번 것)"과 "모습(고른 겉모습)"을 따로 보이고 고른다. 대결에는 성능만 들어간다. ──
  const LOOK_NAMES = { shoes: '성능 장비 기본 모습', top: '성능 장비 기본 모습', accessory: '성능 장비 기본 모습' };

  function lookItem(slot) {
    const character = store.get('character');
    if (slot === 'top') return ctx.catalog.ITEMS.find(item => item.slot === 'outfit' && item.key === (character?.outfit ?? 'basic')) ?? null;
    return ctx.appearance.skinOf(store, slot);
  }

  function lookChoices(slot) {
    const owned = new Set(ctx.ownedItems().map(item => item.id));
    return ctx.catalog.ITEMS.filter(item => (slot === 'top' ? item.slot === 'outfit' : item.lookSlot === slot))
      .filter(item => ctx.catalog.visibleItem(item, ctx.petsPhase2(), owned.has(item.id)))   // 2차 겉모습은 스위치가 켜졌고, 보상은 얻었을 때만
      .map(item => ({ item, has: owned.has(item.id) }));
  }

  function openLooks(slot) {
    const current = lookItem(slot);
    const choose = item => {
      if (slot === 'top') saveCharacter(() => ({ outfit: item ? item.key : 'basic' }));
      else ctx.appearance.setSkin(store, slot, item ? item.id : null);
      renderPanel();
      renderPreview();
    };
    const rows = lookChoices(slot).map(({ item, has }) => {
      const selected = current?.id === item.id;
      return itemRow(item, {
        pressed: has ? selected : null, description: has ? (selected ? '입고 있어요' : '능력치 없음') : '아직 없어요 · 상점에서 만나요',
        end: selected ? icon('check') : null,
        onclick: has ? () => { choose(item); closeSheet?.(); } : () => ctx.navigate('shop'),
      });
    });
    const defaultRow = slot === 'top' ? null : h('li', {}, h('button', {
      type: 'button', class: 'rn-item rn-wardrobe__item', 'aria-pressed': String(!current),
      onclick: () => { choose(null); closeSheet?.(); },
    }, h('span', { class: 'rn-item__body' }, h('span', { class: 'rn-item__title' }, '기본 모습'), h('span', { class: 'rn-item__sub' }, '성능 장비의 원래 모습')), !current ? icon('check') : null));
    openSheet({
      title: `${SLOTS[slot]} 모습`,
      body: h('div', { class: 'rn-stack' }, h('p', { class: 'rn-sub' }, '모습은 능력치가 없어요. 어떤 성능 장비에도 입힐 수 있어요.'),
        h('ul', { class: 'rn-list' }, [defaultRow, ...rows].filter(Boolean))),
      actions: [{ label: '닫기' }],
    });
  }

  function nextGearLine(items) {
    const goals = ctx.goals.read();
    const achieved = goals?.achieved ?? 0;
    const nextNo = [1, 2, 3, 4, 6, 8].find(no => no > achieved);
    if (!nextNo) return null;
    const left = nextNo - achieved;
    const grade = ctx.goalsLib.gradeForAchievement(nextNo);
    return `다음 성능 장비까지: 주간 목표 ${left}번 남음 (${GRADES[grade]} 장비)`;
  }

  function renderSlots(items, slots) {
    const cards = slots.map(slot => {
      const item = items.find(entry => entry.id === equipped(slot) && entry.slot === slot);
      const look = lookItem(slot);
      const perf = slotBox(item, { label: item?.name ?? '비어 있어요', onclick: () => openSlot(slot) });
      perf.setAttribute('aria-label', `${SLOTS[slot]} 성능 · ${item?.name ?? '비어 있어요'}`);
      perf.setAttribute('aria-haspopup', 'dialog');
      perf.dataset.control = 'slot-' + slot;
      const lookBtn = h('button', { type: 'button', class: 'rn-btn rn-btn--sm rn-btn--ghost rn-wardrobe__look-btn', 'aria-haspopup': 'dialog', 'data-control': 'look-' + slot, onclick: () => openLooks(slot) },
        look ? look.name : LOOK_NAMES[slot]);
      lookBtn.setAttribute('aria-label', `${SLOTS[slot]} 모습 고르기 · 지금 ${look ? look.name : '기본 모습'}`);
      return h('div', { class: 'rn-wardrobe__layer' },
        h('strong', { class: 'rn-sub' }, SLOTS[slot]),
        perf,
        h('div', { class: 'rn-stack rn-wardrobe__layer-text' },
          h('p', { class: 'rn-cap' }, '성능'),
          h('p', { class: 'rn-body' }, item ? [gradeBadge(item), ' ', item.name] : '비어 있어요'),
          h('p', { class: 'rn-sub rn-num' }, item ? bonusSummary(item) : ''),
          h('p', { class: 'rn-cap' }, '모습'),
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
      h('div', { class: 'rn-between' }, ui.titleWithInfo(heading('장비 보정 합계'), '장비 보정 합계', [
        `상한은 총 +${cap.total}이고, 능력치 하나당 +${cap.perStat}이에요.`,
        '능력치가 같을 때 장비로 얻는 승리 확률에도 상한이 있어요.',
        ...ui.INFO.match.slice(0, 2)]), h('strong', { class: 'rn-num' }, '+' + sum.toFixed(2))),
      h('p', { class: 'rn-sub' }, `상한: 총 +${cap.total}, 능력치 하나당 +${cap.perStat}`),
      cutNote(gear)));
  }

  // 메달 칸(6차): 공식 경기에서 딴 메달 하나를 낀다. 처음에는 엔진이 추천하는 메달이 자동으로 끼워지고, 바꾸면 그 선택을 저장한다.
  function medalCard(items, gear, owned) {
    const medals = ctx.catalog.ITEMS.filter(item => item.slot === 'charm' && item.medal);
    const auto = ui.button('자동으로 끼우기', () => { ctx.medals.resetPick(); ctx.medals.sync(); ctx.toast('추천 메달을 끼웠어요'); }, 'ghost');
    return card(h('section', { class: 'rn-stack' },
      ui.titleWithInfo(heading('메달 칸'), '메달', ['메달은 캐릭터 대결 공식 경기의 순위로 따요. 한 번 따면 계속 남아요.', '칸에는 메달 하나가 들어가고, 능력치는 작게 더해져요. 장비 보정 상한은 그대로예요.', '메달은 사고팔 수 없어요.']),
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
      card(h('section', { class: 'rn-stack' }, ui.titleWithInfo(heading('꾸준함 배지 칸'), '꾸준함 배지', ['달린 날이 쌓이면 얻어요. 칸에는 가장 큰 배지 하나가 들어가요.', '성능은 늘 기록 전체로 다시 센 값이에요.']),
        h('ul', { class: 'rn-list' }, badgesBySlot('medal').map(row)))),
      card(h('section', { class: 'rn-stack' }, ui.titleWithInfo(heading('훈련량 배지 칸'), '훈련량 배지', ['달린 시간과 힘든 정도가 쌓이면 얻어요(달리기 땀방울 누적).']),
        h('ul', { class: 'rn-list' }, badgesBySlot('tattoo').map(row)))),
      medalCard(items, gear, owned),
      h('p', { class: 'rn-sub' }, '배지 모음과 메달 진열장은 성장 화면에서 볼 수 있어요.'),
    ];
  }

  // ── 펫 키우기(B3 5장, 1차): 이름·역할·모습(아기 → 어린 → 다 큰)·꾸미기 칸 자리. 그림이 없으면 지금 강아지 그림으로 대신 보인다. ──
  function renderPets(items) {
    const pets = ctx.pet.read(store);
    if (!pets) return card(h('section', { class: 'rn-stack' }, heading('펫'), h('p', { class: 'rn-sub' }, '아직 함께하는 펫이 없어요. 처음 설정에서 만날 수 있어요.')));
    const phase2 = ctx.petsPhase2();
    const item = ctx.catalog.itemById(pets.kind || pets.current) ?? ctx.catalog.itemById('pet-dog');
    const petName = ctx.catalog.petLabel(item, phase2);
    const { form, next, left, ratio } = ctx.pet.progress(pets.togetherSweat);
    const role = ctx.pet.ROLES[pets.role] ?? ctx.pet.ROLES.pace;
    // 모습 단계(아기·어린·다 큰)와 꾸미기에 맞는 그림. 파일이 없으면 지금 아이콘 그림으로 대신한다.
    const wear = ctx.appearance.petWearOf(store);
    const petImg = new Image();
    petImg.alt = ''; petImg.decoding = 'async';
    petImg.src = characterModule.petImageSrc?.(item.id, { stage: form.n, wear, pose: 'stand' }) ?? '';
    const art = h('div', { class: 'rn-wardrobe__petart', 'aria-hidden': 'true' }, petImg);
    petImg.onerror = () => art.replaceChildren(itemImg(item));
    const canRole = ctx.pet.canChangeRole(pets);
    const roleButtons = Object.entries(ctx.pet.ROLES).map(([id, entry]) => {
      const selected = pets.role === id;
      const control = h('button', {
        type: 'button', class: 'rn-choice', role: 'radio', 'aria-checked': String(selected), disabled: !selected && !canRole ? true : null,
        onclick: () => {
          if (selected) return;
          if (ctx.pet.setRole(store, id)) ctx.toast('역할을 바꿨어요. 다음 바꾸기는 일주일 뒤예요.');
        },
      }, h('strong', {}, entry.name), h('span', { class: 'rn-sub' }, entry.line));
      return control;
    });
    const repick = ctx.pet.needsRepick(pets, phase2) ? card(h('section', { class: 'rn-stack' }, heading('종류를 다시 골라요'),
      h('p', { class: 'rn-sub' }, '지금 목록에는 믹스견이 있어요. 이름과 함께한 달리기는 그대로 두고 모습만 바뀌어요.'),
      ui.button('믹스견으로 바꾸기', () => { ctx.pet.repick(store, 'pet-dog'); ctx.toast('모습을 바꿨어요'); }, 'primary block'))) : null;
    // 2차: 처음 만난 뒤 7일 안에 종류를 한 번 다시 고를 수 있다(같은 펫의 모습 바꾸기: 이름·함께한 달리기 그대로)
    const kindRepick = phase2 && ctx.pet.canRepickKind(pets) ? card(h('section', { class: 'rn-stack' }, heading('종류를 다시 골라요'),
      h('p', { class: 'rn-sub' }, '처음 만난 뒤 7일 안에 한 번 바꿀 수 있어요. 이름과 함께한 달리기는 그대로예요.'),
      h('div', { class: 'rn-stack', role: 'group', 'aria-label': '펫 종류' }, ctx.catalog.petChoices(true).filter(id => id !== (pets.kind || pets.current)).map(id => {
        const choice = ctx.catalog.itemById(id);
        const label = ctx.catalog.petLabel(choice, true);
        const batchim = (label.charCodeAt(label.length - 1) - 0xAC00) % 28; // 받침이 있으면(ㄹ 제외) 으로
        return ui.button(`${label}${batchim > 0 && batchim !== 8 ? '으로' : '로'} 바꾸기`, () => {
          if (!ctx.pet.canRepickKind(store.get('pets'))) return;
          ctx.pet.repick(store, id, { once: true }); ctx.toast('모습을 바꿨어요');
        }, 'block');
      })))) : null;
    const bar = h('div', { class: 'rn-progress rn-progress--lg rn-progress--gold', role: 'progressbar', 'aria-label': '다음 모습까지',
      'aria-valuemin': 0, 'aria-valuemax': next ? next.at : 1, 'aria-valuenow': Math.min(pets.togetherSweat || 0, next ? next.at : 1) }, h('i', {}));
    bar.style.setProperty('--val', ratio);
    const wears = ctx.catalog.ITEMS.filter(entry => entry.slot === 'petWear' && ctx.catalog.visibleItem(entry, phase2, items.some(own => own.id === entry.id)));
    return [
      repick, kindRepick,
      card(h('section', { class: 'rn-stack' },
        h('div', { class: 'rn-row' }, art, h('div', { class: 'rn-stack' },
          h('h2', { class: 'rn-h2' }, pets.name || '펫'),
          h('p', { class: 'rn-sub' }, `${petName} · ${form.name} 모습`),
          h('p', { class: 'rn-sub' }, `능력치 ${ctx.labels.STATS[role.stat].name} +${form.bonus} · ${role.name}`))),
        ui.titleWithInfo(heading('함께한 달리기'), '펫이 자라는 법', ['함께한 달리기 땀방울이 쌓이면 아기 → 어린 → 다 큰 모습으로 자라요.', '펫을 만난 뒤에 시작한 달리기만 세요. 앱을 열거나 쓰다듬는 것은 세지 않아요.', '쉬어도 줄지 않고, 펫은 아프거나 떠나지 않아요.']),
        h('p', { class: 'rn-sub rn-num' }, `${Math.round(pets.togetherSweat || 0)}${next ? ` / ${next.at}` : ''}`),
        bar,
        h('p', { class: 'rn-sub' }, next ? `다음 모습(${next.name})까지 ${Math.ceil(left)}` : '가장 큰 모습이에요'))),
      card(h('section', { class: 'rn-stack' }, ui.titleWithInfo(heading('역할'), '펫 역할', ['역할은 대결에서 어떤 능력치를 조금 받쳐 줄지 정해요. 실제 달리기와는 상관없어요.', '역할은 주 1번 바꿀 수 있고, 이름은 언제든 바꿀 수 있어요.']),
        h('div', { class: 'rn-stack', role: 'radiogroup', 'aria-label': '펫 역할' }, roleButtons),
        canRole ? null : h('p', { class: 'rn-cap' }, '이번 주에는 이미 바꿨어요.'))),
      card(h('section', { class: 'rn-stack' }, ui.titleWithInfo(heading('펫 꾸미기'), '펫 꾸미기', ['목줄 대신 하네스는 늘 하고 있어요. 반다나를 더해 꾸밀 수 있어요.', '꾸미기는 능력치가 없어요. 땀방울로 상점에서 얻어요.']),
        h('div', { class: 'rn-chips', style: { flexWrap: 'wrap' }, role: 'group', 'aria-label': '펫 꾸미기' }, [
          h('button', { type: 'button', class: 'rn-chip', 'aria-pressed': String(!wear), onclick: () => ctx.appearance.setPetWear(store, null) }, '하네스만'),
          ...wears.map(entry => {
            const has = items.some(own => own.id === entry.id);
            return h('button', { type: 'button', class: 'rn-chip', 'aria-pressed': String(has && wear === entry.wear), disabled: has ? null : true,
              onclick: () => ctx.appearance.setPetWear(store, entry.id) }, entry.name, has ? null : ' · 상점');
          })]),
        items.some(own => own.slot === 'petWear') && wears.every(entry => items.some(own => own.id === entry.id)) ? null
          : ui.button('상점에서 반다나 보기', () => ctx.navigate('shop'), 'sm'))),
    ].filter(Boolean);
  }

  function renderPanel() {
    const focused = panel.contains(document.activeElement) ? document.activeElement.dataset.control : null;
    const character = store.get('character');
    if (!character) {
      panel.replaceChildren(empty('아직 캐릭터가 없어요', '처음 설정에서 내 러너를 만들 수 있어요.'));
      return;
    }

    const items = ctx.ownedItems();
    if (section === 'look') panel.replaceChildren(...renderLook(character, items));
    else if (section === 'gear') panel.replaceChildren(
      note('보이는 것은 모습, 대결에 들어가는 것은 성능이에요. 모습은 어떤 성능 장비에도 입혀요.'),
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

  return { unmount() {
    unsubscribe.forEach(stop => stop());
    closeSheet?.();
    ++previewRevision;
    previewController?.destroy();
  } };
}
