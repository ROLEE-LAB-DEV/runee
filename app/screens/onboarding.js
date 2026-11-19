const DEFAULT_ORDER = ['hair', 'hairColor', 'face', 'skin', 'eyewear', 'beard', 'build', 'bodyType'];
const GROUPS = [
  { title: '헤어스타일과 머리색', keys: ['hair', 'hairColor'] },
  { title: '얼굴과 소품', keys: ['face', 'skin', 'eyewear', 'beard'] },
  { title: '몸 모양', keys: ['build'] },
  { title: '어떤 몸으로 시작할까요?', keys: ['bodyType'] },
];
const NAMES = { hair: '헤어스타일', hairColor: '머리색', face: '얼굴', skin: '피부색', eyewear: '안경', beard: '수염' };
const DEFAULT_LOOK = { hair: 'short-up', hairColor: 'black', face: 'f1', skin: 's2', eyewear: null, beard: null, build: 'a' };
const HEAD_SIZES = { hair: 64, face: 72 };
const DEFAULT_EQUIPMENT = {
  shoes: 'shoes-1', top: 'top-1', accessory: 'acc-headband',
  medal: null, tattoo: null, charm: null,
};

export function mount(container, ctx) {
  const { store, character, catalog, labels, ui } = ctx;
  const { h, button, icon, itemImg, note } = ui;
  ui.loadCss(import.meta.url, 'onboarding.css');

  const options = character.options ?? {};
  const allowsBeard = hair => options.beardHair?.includes(hair) ?? true;
  const order = options.onboardingOrder ?? DEFAULT_ORDER;
  const groups = GROUPS.map(group => ({
    title: group.title,
    keys: order.filter(key => group.keys.includes(key) && options[key]?.length > 1),
  })).filter(group => group.keys.length)
    .sort((a, b) => order.indexOf(a.keys[0]) - order.indexOf(b.keys[0]));

  const redo = ctx.params?.redo === '1';
  const existing = redo ? store.get('character') : null;
  const pets = redo ? [] : catalog.PET_CHOICES.map(id => catalog.itemById(id)).filter(Boolean);
  const look = { ...DEFAULT_LOOK, ...existing?.look };
  for (const key of Object.keys(DEFAULT_LOOK)) {
    if (!existing?.look || !(key in existing.look)) {
      const choices = options[key] ?? [];
      if (choices.length && !choices.some(choice => choice.id === look[key])) look[key] = choices[0].id;
    }
  }
  look.build ??= 'a';
  if (!allowsBeard(look.hair)) look.beard = null;
  const draft = {
    id: 'me', bodyType: options.bodyType?.[0]?.id ?? 'round',
    stage: 1, outfit: 'basic', equipped: { ...DEFAULT_EQUIPMENT, pet: pets[0]?.id ?? null },
    ...existing, look,
    bodyChangeVisible: store.get('settings')?.bodyChangeVisible !== false,
    // 임시 렌더러에도 사용자 입력이 그림의 마크업으로 넘어가지 않게 한다.
    name: '내 러너',
  };
  let runnerName = existing?.name ?? '새벽바람';

  const intro = redo ? [] : catalog.INTRO;
  const steps = [
    ...intro.map((slide, index) => ({ slide, index })),
    ...groups,
    ...(redo ? [] : [{ title: '함께할 친구를 골라요', pet: true }]),
    { title: '이름', name: true },
  ];
  let step = 0;
  let preview;
  let previewRevision = 0;
  let done = false;
  let heading;
  const page = h('div', { class: 'rn-page rn-onboarding' });
  container.replaceChildren(page);

  function releasePreview() {
    ++previewRevision;
    preview?.destroy();
    preview = undefined;
  }

  function watchPreview(ready, target) {
    const revision = ++previewRevision;
    target.querySelector('.rn-onboarding__preview-message')?.remove();
    ready?.catch(() => {
      if (revision === previewRevision) {
        target.append(h('p', { class: 'rn-sub rn-onboarding__preview-message' }, '그림을 불러오지 못했어요'));
      }
    });
  }

  function startPreview(target, data, settings) {
    preview = character.render(target, data, settings);
    watchPreview(preview.ready, target);
  }

  function shownStage(data) {
    return character.stageOf?.(data)?.shown ?? (data.bodyChangeVisible === false ? 1 : data.stage ?? 1);
  }

  function characterStage(kind = '') {
    const runner = h('div', { class: 'rn-onboarding__runner' });
    const stage = h('div', { class: `rn-stage rn-onboarding__stage ${kind}` },
      h('div', { class: 'rn-stage__floor', 'aria-hidden': 'true' }), runner);
    return { stage, runner };
  }

  const { stage, runner } = characterStage();

  function title(text) {
    heading = h('h1', { class: 'rn-h1', tabindex: '-1' }, text);
    return heading;
  }

  function footer(...actions) {
    return h('footer', { class: 'rn-footer-cta rn-onboarding__footer' }, actions);
  }

  function go(index) {
    step = index;
    draw();
    heading.focus({ preventScroll: true });
  }

  function toolbar() {
    const back = button(icon('back'), () => {
      if (step > 0) go(step - 1);
      else if (redo) ctx.navigate('settings');
    }, 'icon ghost');
    back.setAttribute('aria-label', '뒤로 가기');
    back.disabled = step === 0 && !redo;
    const dots = h('div', {
      class: 'rn-onboarding__dots', role: 'img', 'aria-label': `전체 ${steps.length}단계 중 ${step + 1}단계`,
    }, steps.map((_, index) => h('span', { 'data-current': index === step ? 'true' : null })));
    return h('div', { class: 'rn-onboarding__toolbar' }, back, dots,
      steps[step].slide ? button('건너뛰기', () => go(intro.length), 'ghost') : null);
  }

  function choiceButtons(key, choices, onSelect) {
    const entries = [];
    const selected = () => draft.look[key];
    for (const option of choices) {
      const isSwatch = Boolean(option.hex);
      const choice = h('button', {
        type: 'button',
        class: isSwatch ? 'rn-swatch' : 'rn-choice',
        'aria-pressed': String(selected() === option.id),
        'aria-label': isSwatch ? option.name : null,
        title: isSwatch ? option.name : null,
        style: isSwatch ? { '--sw': option.hex } : null,
        onclick: () => {
          draft.look = { ...draft.look, [key]: option.id };
          if (!allowsBeard(draft.look.hair)) draft.look.beard = null;
          for (const [entry, id] of entries) entry.setAttribute('aria-pressed', String(id === selected()));
          watchPreview(preview?.update(draft), runner);
          onSelect(key);
        },
      }, isSwatch
        ? h('span', { class: 'rn-onboarding__swatch-mark' }, icon('check'))
        : option.name);
      entries.push([choice, option.id]);
    }
    return entries.map(([entry]) => entry);
  }

  function picture(size, draw, fallback) {
    const slot = h('span', {
      class: 'rn-onboarding__picture', 'data-loading': '', 'aria-hidden': 'true',
      style: { '--picture-size': `${size}px` },
    });
    Promise.resolve().then(draw).then(canvas => {
      slot.replaceChildren(canvas);
    }).catch(() => {
      slot.textContent = fallback;
    }).finally(() => slot.removeAttribute('data-loading'));
    return slot;
  }

  function pictureChoices(key, onSelect) {
    const size = HEAD_SIZES[key] ?? 140;
    const isHead = Boolean(HEAD_SIZES[key]);
    const grid = h('div', { class: `rn-grid-${isHead ? 3 : 2} rn-onboarding__picture-grid` });
    const choices = options[key].map(option => {
      return h('button', {
        type: 'button',
        class: 'rn-choice rn-onboarding__picture-choice',
        'aria-label': option.name,
        'aria-pressed': String((key === 'bodyType' ? draft.bodyType : draft.look[key]) === option.id),
        onclick: event => {
          if (key === 'bodyType') draft.bodyType = option.id;
          else draft.look = { ...draft.look, [key]: option.id };
          if (!allowsBeard(draft.look.hair)) draft.look.beard = null;
          for (const choice of choices) choice.setAttribute('aria-pressed', String(choice === event.currentTarget));
          watchPreview(preview?.update(draft), runner);
          onSelect(key);
        },
      });
    });
    function refresh() {
      options[key].forEach((option, index) => {
        const data = key === 'bodyType'
          ? { ...draft, bodyType: option.id }
          : { ...draft, look: { ...draft.look, [key]: option.id } };
        if (!allowsBeard(data.look.hair)) data.look = { ...data.look, beard: null };
        const draw = isHead
          ? () => character.headImage(data, { size })
          : () => character.image({ ...data, stage: 1, equipped: {} }, 'stand', { size });
        choices[index].replaceChildren(picture(size, draw, isHead ? option.name : String(index + 1)));
      });
    }
    grid.append(...choices);
    refresh();
    return { grid, refresh };
  }

  function bodyContent() {
    const examples = h('div', { class: 'rn-onboarding__body-examples', role: 'group', 'aria-label': '고른 몸의 변화' });
    function refreshExamples() {
      const start = { ...draft, stage: 1 };
      const grown = { ...draft, stage: 5 };
      const levels = shownStage(start) === shownStage(grown) ? [start] : [start, grown];
      examples.replaceChildren();
      for (const data of levels) {
        const label = `${shownStage(data)}단계`;
        if (examples.childElementCount) examples.append(icon('chevron'));
        examples.append(h('div', { class: 'rn-onboarding__mini' },
          picture(52, () => character.image(data, 'stand', { size: 52 }), '—'), label));
      }
    }
    refreshExamples();
    const { grid } = pictureChoices('bodyType', refreshExamples);
    grid.setAttribute('role', 'group');
    grid.setAttribute('aria-label', '체형');
    return [
      examples,
      grid,
      note('캐릭터의 몸은 게임 속 표현이에요. 실제 몸을 재는 값이 아니고, 설정에서 변화 표현을 끌 수 있어요.'),
    ];
  }

  function lookContent(keys) {
    const refreshPictures = new Map();
    let beardField;
    function onSelect(key) {
      if (beardField) beardField.hidden = !allowsBeard(draft.look.hair);
      for (const [pictureKey, refresh] of refreshPictures) {
        if (pictureKey !== key) refresh();
      }
    }
    return keys.map(key => {
      if (key === 'build' || HEAD_SIZES[key]) {
        const { grid, refresh } = pictureChoices(key, onSelect);
        refreshPictures.set(key, refresh);
        if (key === 'build') {
          grid.setAttribute('role', 'group');
          grid.setAttribute('aria-label', '몸 모양');
          return grid;
        }
        return h('fieldset', { class: 'rn-onboarding__choices' }, h('legend', {}, NAMES[key]), grid);
      }
      const field = h('fieldset', { class: 'rn-onboarding__choices' },
        h('legend', {}, NAMES[key]), h('div', { class: 'rn-onboarding__chips' }, choiceButtons(key, options[key], onSelect)));
      if (key === 'beard') {
        beardField = field;
        field.hidden = !allowsBeard(draft.look.hair);
      }
      return field;
    });
  }

  function petContent() {
    const choices = pets.map(item => h('button', {
      type: 'button',
      class: 'rn-choice rn-onboarding__picture-choice rn-onboarding__pet-choice',
      'aria-pressed': String(draft.equipped.pet === item.id),
      onclick: event => {
        draft.equipped = { ...draft.equipped, pet: item.id };
        for (const choice of choices) choice.setAttribute('aria-pressed', String(choice === event.currentTarget));
        watchPreview(preview?.update(draft), runner);
      },
    }, h('span', { class: 'rn-onboarding__pet-art', 'aria-hidden': 'true' }, itemImg(item)),
    h('strong', {}, item.name)));
    return [
      h('div', { class: 'rn-grid-3 rn-onboarding__picture-grid', role: 'group', 'aria-label': '펫' }, choices),
      h('p', { class: 'rn-sub' }, '친밀도가 쌓이면 작은 보정을 더해요'),
    ];
  }

  function nameForm() {
    const error = h('p', { id: 'rn-onboarding-name-error', class: 'rn-onboarding__error', 'aria-live': 'polite' });
    const input = h('input', {
      id: 'rn-onboarding-name', type: 'text', value: runnerName, required: true,
      autocomplete: 'off', 'aria-describedby': 'rn-onboarding-name-hint rn-onboarding-name-error',
      oninput: event => {
        runnerName = event.target.value;
        input.removeAttribute('aria-invalid');
        error.textContent = '';
      },
    });
    return h('form', {
      id: 'rn-onboarding-name-form', class: 'rn-onboarding__name', novalidate: true,
      onsubmit: event => {
        event.preventDefault();
        const name = input.value.trim().normalize();
        if (!name || [...name].length > 8) {
          error.textContent = '이름을 1~8자로 적어 주세요.';
          input.setAttribute('aria-invalid', 'true');
          input.focus();
          return;
        }
        save(name);
      },
    }, h('label', { for: input.id }, '러너 이름'), input,
    h('p', { id: 'rn-onboarding-name-hint', class: 'rn-sub' }, '1~8자로 적어 주세요.'), error);
  }

  function save(name) {
    if (done) return;
    const changes = { name, look: draft.look, bodyType: draft.bodyType };
    if (existing) {
      done = true;
      store.set('character', { ...store.get('character'), ...changes });
      ctx.navigate('settings');
      return;
    }

    const petId = draft.equipped.pet;
    const giftIds = petId ? [...catalog.STARTER_IDS, petId] : catalog.STARTER_IDS;
    const inventory = store.get('inventory') ?? [];
    const got = new Date().toISOString();
    const missing = giftIds.filter(id => !inventory.some(item => item?.id === id));
    if (missing.length) store.set('inventory', [...inventory, ...missing.map(id => ({ id, got, paid: false }))]);
    if (petId) store.set('pets', { current: petId, since: got, history: [{ id: petId, since: got }] });
    store.set('character', { id: 'me', ...changes, stage: 1, outfit: 'basic', equipped: draft.equipped });
    if (store.get('body') == null) {
      const zeros = Object.fromEntries(labels.STAT_KEYS.map(key => [key, 0]));
      store.set('body', ctx.engine.newBody?.() ?? { mastery: { ...zeros }, training: { ...zeros }, condition: 50 });
    }
    store.set('app', { ...store.get('app'), onboarded: true });
    done = true;
    showGift(giftIds, catalog.itemById(petId));
    heading.focus({ preventScroll: true });
  }

  function showGift(giftIds, pet) {
    releasePreview();
    const { stage: giftStage, runner: giftRunner } = characterStage('rn-onboarding__gift-stage');
    const gifts = giftIds.map(catalog.itemById).filter(Boolean).map((item, index) => {
      const slot = ui.slotBox(item);
      slot.disabled = true;
      slot.classList.add('rn-anim-pop');
      slot.style.animationDelay = `${index * 100}ms`;
      return h('li', {}, slot, h('span', {}, item.name));
    });
    page.replaceChildren(h('div', { class: 'rn-onboarding__scroll rn-onboarding__gift' },
      title('첫 선물'),
      giftStage,
      h('p', { class: 'rn-sub' }, pet ? '함께할 친구는 ' + pet.name + '예요.' : null, ' 선물은 꾸미기에서 바꿀 수 있어요.'),
      h('ul', { class: 'rn-onboarding__gifts', 'aria-label': '받은 아이템' }, gifts)),
    footer(button('홈으로', () => ctx.navigate('home'), 'lg block'),
      button('첫 달리기 해 보기', () => ctx.navigate('run'), 'primary lg block')));
    startPreview(giftRunner, draft, { pose: 'stand', size: 280 });
  }

  function draw() {
    const current = steps[step];
    const top = toolbar();
    if (current.slide) {
      const { slide, index } = current;
      releasePreview();
      const { stage: introStage, runner: introRunner } = characterStage('rn-onboarding__intro-stage');
      const introCharacter = {
        ...(options.defaultCharacter ?? { ...draft, look: DEFAULT_LOOK }),
        bodyChangeVisible: draft.bodyChangeVisible,
      };
      page.replaceChildren(top,
        h('div', { class: 'rn-onboarding__scroll rn-onboarding__intro' },
          introStage,
          h('p', { class: 'rn-sub' }, `${shownStage(introCharacter)}단계`),
          title(slide.title), h('p', { class: 'rn-sub' }, slide.body),
          note('달린 기록을 가져올 때 허락을 물어볼게요')),
        footer(button(index === intro.length - 1 ? '캐릭터 만들기' : '다음', () => go(step + 1), 'primary lg block')));
      startPreview(introRunner, introCharacter, { pose: index === 1 ? 'run' : 'stand', size: 280 });
      return;
    }
    if (!page.contains(stage)) releasePreview();
    const next = button(current.name ? '완료' : '다음', current.name ? null : () => go(step + 1), 'primary lg block');
    if (current.name) {
      next.type = 'submit';
      next.setAttribute('form', 'rn-onboarding-name-form');
    }
    const pickingBody = current.keys?.includes('bodyType') ?? false;
    const previewTitle = title(pickingBody ? current.title : redo ? '캐릭터 다시 만들기' : '캐릭터 만들기');
    stage.classList.toggle('rn-onboarding__body-stage', pickingBody);
    if (!pickingBody) heading = h('h2', { class: 'rn-h2', tabindex: '-1' }, current.title);
    const content = h('div', { class: 'rn-onboarding__scroll rn-onboarding__options' },
      pickingBody ? null : heading,
      pickingBody ? bodyContent() : current.pet ? petContent() : current.name ? nameForm() : lookContent(current.keys));
    page.replaceChildren(top, h('div', { class: 'rn-onboarding__preview' },
      previewTitle, redo ? note('몸 상태는 그대로예요') : null,
      pickingBody ? h('p', { class: 'rn-sub' }, '달린 기록에 따라 캐릭터의 모습이 조금씩 달라져요.') : null,
      stage), content, footer(next));
    if (!preview) startPreview(runner, draft, { pose: 'stand', size: 260 });
  }

  draw();
  return { unmount() { releasePreview(); } };
}
