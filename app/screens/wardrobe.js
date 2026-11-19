const SECTIONS = [['gear', '장비'], ['history', '이력'], ['pet', '펫'], ['look', '겉모습']];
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
    const bodyChangeVisible = store.get('settings')?.bodyChangeVisible !== false;
    const stage = store.get('body')?.mastery ? ctx.stageNow() : character.stage ?? 1;
    const data = { ...character, stage, bodyChangeVisible, equipped: character.equipped ?? {} };
    if (characterModule.isLite) delete data.name;
    const shown = characterModule.stageOf?.(data)?.shown ?? (bodyChangeVisible ? stage : 1);
    stageLabel.textContent = `${shown}단계`;
    stageLabel.hidden = false;
    const options = { pose, size: 204 };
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

  function gradeBadge(item) {
    return h('span', { class: 'rn-badge', 'data-grade': (item.grade ?? 0) + 1 }, GRADES[item.grade ?? 0]);
  }

  function itemBadges(item) {
    return [gradeBadge(item), item.paid ? badge('구매품') : null, item.keepsake ? badge('기념') : null];
  }

  const statAmount = (key, value) => (STATS[key]?.name ?? key) + ' +' + Number(value.toFixed(2));

  function bonusSummary(item) {
    if (item.keepsake) return '기념 · 성능 0';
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
    const bodyChangeVisible = store.get('settings')?.bodyChangeVisible !== false;
    const data = { ...character, stage, bodyChangeVisible, look: { ...character.look, [key]: option.id } };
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
    const outfits = ownedBySlot(items, 'outfit').map(item => {
      const selected = item.key === (character.outfit ?? 'basic');
      return itemRow(item, {
        pressed: selected, description: selected ? '입고 있어요' : null,
        end: selected ? icon('check') : null, onclick: () => saveCharacter(() => ({ outfit: item.key })),
      });
    });
    return [
      card(h('section', { class: 'rn-stack-4' }, heading('겉모습'), ...options)),
      card(h('section', { class: 'rn-stack' }, heading('옷'),
        outfits.length ? null : h('p', { class: 'rn-sub' }, '아직 가진 옷이 없어요.'),
        h('ul', { class: 'rn-list' }, [...outfits, ...lockedBySlot(items, 'outfit').map(item => lockedRow(item))]))),
    ];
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

  function renderSlots(items, slots) {
    return h('div', { class: 'rn-grid-3' }, slots.map(slot => {
      const item = items.find(entry => entry.id === equipped(slot) && entry.slot === slot);
      const control = slotBox(item, {
        label: item?.name ?? '비어 있어요',
        onclick: () => openSlot(slot),
      });
      control.setAttribute('aria-label', `${SLOTS[slot]} · ${item?.name ?? '비어 있어요'}`);
      control.setAttribute('aria-haspopup', 'dialog');
      control.dataset.control = 'slot-' + slot;
      return h('div', { class: 'rn-wardrobe__slot' }, h('strong', { class: 'rn-sub' }, SLOTS[slot]), control);
    }));
  }

  function renderGearTotal(items, character) {
    const gear = engine.gearBonus(equippedBonuses(items, character));
    const sum = gear.sum ?? Object.values(gear.total ?? {}).reduce((total, value) => total + value, 0);
    const cap = gear.cap ?? { total: 2, perStat: 1 };
    return card(h('section', { class: 'rn-stack' },
      h('div', { class: 'rn-between' }, heading('장비 보정 합계'), h('strong', { class: 'rn-num' }, '+' + sum.toFixed(2))),
      h('p', { class: 'rn-sub' }, `상한: 총 +${cap.total}, 능력치 하나당 +${cap.perStat}`),
      cutNote(gear),
      h('p', { class: 'rn-sub' }, '능력치가 같을 때 장비로 얻는 승리 확률에도 상한이 있어요.')));
  }

  function renderHistory(items, character) {
    const gear = equippedBonuses(items, character);
    const history = ctx.catalog.ITEMS.filter(item => HISTORY_SLOTS.includes(item.slot));
    const owned = new Map(items.map(item => [item.id, item]));
    const row = item => owned.has(item.id) ? equipmentRow(owned.get(item.id), gear) : lockedRow(item);
    const keepsakes = history.filter(item => item.keepsake);
    return [
      card(h('section', { class: 'rn-stack' }, heading('이력 장비'),
        h('ul', { class: 'rn-list' }, history.filter(item => !item.keepsake).map(row)))),
      keepsakes.length ? card(h('section', { class: 'rn-stack' }, heading('기념'),
        h('ul', { class: 'rn-list' }, keepsakes.map(row)))) : null,
    ].filter(Boolean);
  }

  function renderPets(items) {
    const owned = ownedBySlot(items, 'pet');
    const cards = owned.map(item => {
      const selected = equipped('pet') === item.id;
      const control = slotBox(item, {
        label: selected ? '함께하는 중' : '데려가기', selected,
        onclick: () => changeEquipment(item),
      });
      control.setAttribute('aria-pressed', String(selected));
      control.removeAttribute('aria-selected');
      control.setAttribute('aria-label', `${item.name} · ${selected ? '함께하는 중' : '데려가기'}`);
      control.dataset.control = 'pet-' + item.id;
      return h('div', { class: 'rn-wardrobe__slot' }, h('strong', { class: 'rn-sub' }, item.name), control);
    });
    return card(h('section', { class: 'rn-stack' }, heading('펫'),
      cards.length ? h('div', { class: 'rn-grid-3' }, cards) : h('p', { class: 'rn-sub' }, '아직 가진 펫이 없어요.'),
      h('div', { class: 'rn-row' }, h('strong', {}, '친밀도'), soon()),
      h('p', { class: 'rn-sub' }, '친밀도는 그 펫과 함께 모은 달리기 땀방울이에요. 달리기를 시작한 시각에 함께한 펫에 쌓여요.'),
      h('p', { class: 'rn-sub' }, '펫 성능은 친밀도 단계에 따라 0.1 → 0.15 → 0.2로 올라요.')));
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
    else if (section === 'gear') panel.replaceChildren(renderSlots(items, GEAR_SLOTS), renderGearTotal(items, character));
    else if (section === 'history') panel.replaceChildren(...renderHistory(items, character));
    else panel.replaceChildren(renderPets(items));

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
