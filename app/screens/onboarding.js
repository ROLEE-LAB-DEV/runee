import { backupImporter } from './backup-transfer.js';
import { josa } from '../copy/josa.js';

const DEFAULT_ORDER = ['hair', 'hairColor', 'face', 'skin', 'eyewear', 'beard', 'build', 'height', 'bodyType'];
const GROUPS = [
  { title: '헤어스타일과 머리색', keys: ['hair', 'hairColor'] },
  { title: '얼굴과 소품', keys: ['face', 'skin', 'eyewear', 'beard'] },
  { title: '체격을 골라요', keys: ['build'] },
  { title: '키를 골라요', keys: ['height'] },
  { title: '어떤 체형으로 시작할까요?', keys: ['bodyType'] },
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

  const redo = ctx.params?.redo === '1';
  const options = character.options ?? {};
  const allowsBeard = hair => options.beardHair?.includes(hair) ?? true;
  const order = options.onboardingOrder ?? DEFAULT_ORDER;
  const allGroups = GROUPS.map(group => ({
    title: group.title,
    keys: order.filter(key => group.keys.includes(key) && options[key]?.length > 1),
  })).filter(group => group.keys.length)
    .sort((a, b) => order.indexOf(a.keys[0]) - order.indexOf(b.keys[0]));
  // B3 6-1: 시작 모습(체형)은 설문 뒤, 얼굴·머리보다 앞에 온다. 다시 만들기(redo)는 예전 순서를 그대로 쓴다.
  const bodyGroup = allGroups.find(group => group.keys.includes('bodyType'));
  const groups = redo ? allGroups : allGroups.filter(group => group !== bodyGroup);

  const OB = ctx.onboardingLib;           // 설문 문항·성향·추천 (core/onboarding-data.js)
  const DRAFT_KEY = 'onboardingDraft';    // 새로 고쳐도 처음 설정이 이어지게 단계를 넘길 때마다 저장한다
  const savedDraft = redo ? null : store.get(DRAFT_KEY);
  const existing = redo ? store.get('character') : null;
  const pets = redo ? [] : catalog.petChoices(ctx.petsPhase2?.()).map(id => catalog.itemById(id)).filter(Boolean);
  const answers = { ...OB.emptyAnswers(), ...savedDraft?.answers };
  const petDraft = { name: savedDraft?.pet?.name ?? ctx.pet.NAME_EXAMPLES[Math.floor(Date.now() / 1000) % ctx.pet.NAME_EXAMPLES.length], role: savedDraft?.pet?.role ?? 'pace' };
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
    id: 'me', bodyType: options.bodyType?.[0]?.id ?? 'round', height: 'mid',
    stage: 1, outfit: 'basic', equipped: { ...DEFAULT_EQUIPMENT, pet: pets[0]?.id ?? null },
    ...existing, look,
    height: savedDraft?.height ?? existing?.height ?? 'mid',
    ...(savedDraft?.bodyType ? { bodyType: savedDraft.bodyType } : {}),
    ...(savedDraft?.look ? { look: { ...look, ...savedDraft.look } } : {}),
    bodyChangeVisible: true,
    // 임시 렌더러에도 사용자 입력이 그림의 마크업으로 넘어가지 않게 한다.
    name: '내 캐릭터',
  };
  let runnerName = existing?.name ?? savedDraft?.name ?? '';

  const intro = redo ? [] : catalog.INTRO;
  const steps = redo ? [
    ...groups.map((group, i) => ({ ...group, id: 'look-' + i })),
    { title: '이름', name: true, id: 'name', last: true },
  ] : [
    ...intro.map((slide, index) => ({ slide, index, id: 'intro-' + index })),
    { title: '이름을 정해요', name: true, id: 'name' },
    ...OB.QUESTIONS.map((q, i) => ({ title: q.title, survey: i, id: 'q-' + i })),
    ...(bodyGroup ? [{ ...bodyGroup, title: '어떤 체형으로 시작할까요?', id: 'body' }] : []),
    ...groups.map((group, i) => ({ ...group, id: 'look-' + i, first: i === 0 })),
    { title: '함께할 친구를 만나요', pet: true, id: 'pet' },
    { title: '헬스 커넥트 연결', health: true, id: 'health' },
    { title: '지난 8주 기록 가져오기', importStep: true, id: 'import', last: true },
  ];
  let step = Math.max(0, steps.findIndex(entry => entry.id === savedDraft?.stepId));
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

  function saveDraft() {
    if (redo || done) return;
    store.set(DRAFT_KEY, { stepId: steps[step]?.id, name: runnerName, answers, bodyType: draft.bodyType, height: draft.height, look: draft.look, pet: petDraft, at: new Date().toISOString() });
  }

  // 같은 자리를 연달아 두 번 눌러도(더블 탭) 한 단계만 가게 한다. 안 그러면 설문 문항을 건너뛴다.
  let lastGoAt = 0;
  function go(index) {
    const now = Date.now();
    if (index > step && now - lastGoAt < 300) return;
    lastGoAt = now;
    step = index;
    saveDraft();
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
      steps[step].slide ? button('건너뛰기', () => go(steps.findIndex(entry => entry.id === 'name')), 'ghost') : null);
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

  function picture(size, draw, fallback, extraClass = '') {
    const slot = h('span', {
      class: ('rn-onboarding__picture ' + extraClass).trim(), 'data-loading': '', 'aria-hidden': 'true',
      style: { '--picture-size': `${size}px` },
    });
    Promise.resolve().then(draw).then(canvas => {
      slot.replaceChildren(canvas);
    }).catch(() => {
      slot.textContent = fallback;
    }).finally(() => slot.removeAttribute('data-loading'));
    return slot;
  }

  function pictureChoices(key, onSelect, recommended = null) {
    const isHeight = key === 'height';
    const size = HEAD_SIZES[key] ?? (key === 'build' ? 230 : isHeight ? 150 : 140);   // 체격은 전신 두 장을 크게 나란히
    const isHead = Boolean(HEAD_SIZES[key]);
    const grid = h('div', { class: `rn-grid-${isHead || isHeight ? 3 : 2} rn-onboarding__picture-grid` + (key === 'build' ? ' rn-onboarding__build-grid' : '') });
    const current = () => (key === 'bodyType' ? draft.bodyType : isHeight ? draft.height : draft.look[key]);
    const choices = options[key].map(option => {
      return h('button', {
        type: 'button',
        class: 'rn-choice rn-onboarding__picture-choice',
        'aria-label': option.name,
        'aria-pressed': String(current() === option.id),
        onclick: event => {
          if (key === 'bodyType') draft.bodyType = option.id;
          else if (isHeight) draft.height = option.id;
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
          : isHeight ? { ...draft, height: option.id }
            : { ...draft, look: { ...draft.look, [key]: option.id } };
        if (!allowsBeard(data.look.hair)) data.look = { ...data.look, beard: null };
        const draw = isHead
          ? () => character.headImage(data, { size, scale: character.pixelScale?.() ?? 1 })
          : isHeight
            // 키는 세 그림을 바닥에 맞춰 나란히 놓아야 차이가 보인다(캔버스 크기를 그대로 CSS 높이로)
            ? () => character.image({ ...data, stage: 1, equipped: {} }, 'stand', { size, scale: character.pixelScale?.() ?? 1 })
              .then(canvas => { canvas.style.height = Math.round(size * (character.options?.heightScale?.(data) ?? 1)) + 'px'; canvas.style.maxHeight = 'none'; return canvas; })
            : () => character.image({ ...data, stage: 1, equipped: {} }, 'stand', { size, scale: character.pixelScale?.() ?? 1 });
        choices[index].replaceChildren(...[picture(size, draw, isHead ? option.name : String(index + 1), isHeight ? 'rn-onboarding__picture--height' : ''),
          isHeight ? h('span', { class: 'rn-onboarding__height-name' }, option.name) : null,
          recommended && option.id === recommended ? h('span', { class: 'rn-onboarding__rec', 'aria-label': '고른 답에 어울리는 체형' }, '추천') : null].filter(Boolean));
      });
    }
    grid.append(...choices);
    refresh();
    return { grid, refresh };
  }

  function bodyContent() {
    const examples = h('div', { class: 'rn-onboarding__body-examples', role: 'group', 'aria-label': '고른 체형의 단계별 모습' });
    function refreshExamples() {
      const start = { ...draft, stage: 1 };
      const grown = { ...draft, stage: 5 };
      const levels = shownStage(start) === shownStage(grown) ? [start] : [start, grown];
      examples.replaceChildren();
      for (const data of levels) {
        const label = `${shownStage(data)}단계`;
        if (examples.childElementCount) examples.append(icon('chevron'));
        examples.append(h('div', { class: 'rn-onboarding__mini' },
          picture(52, () => character.image(data, 'stand', { size: 52, scale: character.pixelScale?.() ?? 1 }), '—'), label));
      }
    }
    refreshExamples();
    const rec = redo ? null : OB.bodyRecommended(answers);
    const mapped = rec ? options.bodyType?.[rec === 'round' ? 0 : 1]?.id ?? null : null;
    const { grid } = pictureChoices('bodyType', refreshExamples, mapped);
    grid.setAttribute('role', 'group');
    grid.setAttribute('aria-label', '시작 체형');
    return [
      examples,
      grid,
      rec ? h('p', { class: 'rn-sub' }, '설문 답에 어울리는 체형을 골라 뒀어요. 마음에 드는 쪽으로 바꿔도 돼요.') : null,
      note('체형은 능력치와 상관없어요. 달릴수록 모습이 바뀌고, 원하는 단계의 모습으로 고정할 수도 있어요.'),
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
      if (key === 'build' || key === 'height' || HEAD_SIZES[key]) {
        const { grid, refresh } = pictureChoices(key, onSelect);
        refreshPictures.set(key, refresh);
        if (key === 'build' || key === 'height') {
          grid.setAttribute('role', 'group');
          grid.setAttribute('aria-label', key === 'build' ? '체격' : '키');
          return key === 'height' ? h('div', { class: 'rn-stack' }, grid, h('p', { class: 'rn-sub' }, '키는 보이는 모습만 달라져요. 능력치와는 상관없어요.')) : grid;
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

  // 펫: 종류(1차는 믹스견) → 이름 → 역할. 능력치는 역할이 정하고 모습 단계(아기·어린·다 큰)에서 0.1 → 0.15 → 0.2로 올라요.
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
    h('strong', {}, catalog.petLabel(item, ctx.petsPhase2?.()))));
    const error = h('p', { class: 'rn-onboarding__error', 'aria-live': 'polite' });
    const name = h('input', { type: 'text', class: 'rn-input', maxlength: 8, value: petDraft.name, 'aria-label': '펫 이름', autocomplete: 'off',
      oninput: event => { petDraft.name = event.target.value; error.textContent = ''; name.removeAttribute('aria-invalid'); } });
    petNameInput = name; petErrorEl = error;
    const roles = h('div', { class: 'rn-stack', role: 'radiogroup', 'aria-label': '펫 역할' }, Object.entries(ctx.pet.ROLES).map(([id, role]) => {
      const choice = h('button', { type: 'button', class: 'rn-choice', role: 'radio', 'aria-checked': String(petDraft.role === id), onclick: () => {
        petDraft.role = id;
        for (const other of roles.children) other.setAttribute('aria-checked', String(other === choice));
      } }, h('strong', {}, role.name), h('span', { class: 'rn-sub' }, role.line));
      return choice;
    }));
    return [
      h('div', { class: 'rn-grid-3 rn-onboarding__picture-grid', role: 'group', 'aria-label': '펫 종류' }, choices),
      h('p', { class: 'rn-sub' }, '함께 달릴수록 아기 → 어린 → 어른 모습으로 성장해요. 한번 성장한 모습은 그대로예요.'),
      h('label', { class: 'rn-stack' }, h('span', {}, '이름(1~8자)'), name, error),
      h('h3', { class: 'rn-body' }, '역할'),
      roles,
      h('p', { class: 'rn-cap' }, '역할에 따라 대결에서 받쳐 주는 능력치가 달라요. 일주일에 한 번 바꿀 수 있어요.'),
    ];
  }
  let petNameInput = null, petErrorEl = null;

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
        const max = 10;
        if (!name || [...name].length > max) {
          error.textContent = `이름을 1~${max}자로 적어 주세요.`;
          input.setAttribute('aria-invalid', 'true');
          input.focus();
          return;
        }
        runnerName = name;
        if (redo) save(name);
        else go(step + 1);
      },
    }, h('label', { for: input.id }, '캐릭터 이름'), input,
    h('p', { id: 'rn-onboarding-name-hint', class: 'rn-sub' }, '1~10자로 적어 주세요. 설정에서 언제든 바꿀 수 있어요.'), error);
  }

  function surveyContent(index) {
    const q = OB.QUESTIONS[index];
    const choose = (value, el) => { answers[q.key] = value; for (const other of el.parentElement.children) other.setAttribute('aria-pressed', String(other === el)); saveDraft(); };
    const list = h('div', { class: 'rn-stack', role: 'group', 'aria-label': q.title },
      [...q.options, OB.UNKNOWN].map(([value, label]) => {
        const btn = h('button', { type: 'button', class: 'rn-choice', 'aria-pressed': String(answers[q.key] === value), onclick: () => choose(value, btn) }, h('strong', {}, label));
        return btn;
      }));
    return [h('p', { class: 'rn-sub' }, `${index + 1} / ${OB.QUESTIONS.length} · ${q.use}`), list,
      h('p', { class: 'rn-cap' }, '달리기 습관만 물어요. 답은 시작 능력치 배분과 추천에만 쓰고, 그 뒤 성장은 달린 기록으로만 정해져요.')];
  }

  function healthContent() {
    return [
      h('p', {}, '달린 기록은 안드로이드의 헬스 커넥트에서 읽어요. 폰 앱에서 쓸 수 있어요.'),
      note('지금은 웹 시험판이라 연결은 준비 중이에요. 견본 기록, 파일 가져오기, 위치 기록은 지금 쓸 수 있어요.'),
      h('p', { class: 'rn-sub' }, '위치·심박 같은 선택 권한은 그 기능을 처음 쓸 때 따로 물어요. 허락하지 않아도 앱은 계속 쓸 수 있어요.'),
    ];
  }

  function importContent() {
    return [
      h('p', {}, '헬스 커넥트를 연결하면 지난 8주 달리기도 성장에 반영해요(하루·주간 한도는 똑같이 적용돼요). 지금은 준비 중이에요.'),
      h('p', { class: 'rn-sub' }, '지금은 오늘부터 시작해요.'),
    ];
  }

  function save(name) {
    if (done) return;
    const changes = { name: name ?? runnerName, look: draft.look, bodyType: draft.bodyType, height: draft.height ?? 'mid' };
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
    // 처음 지급은 이용자마다 한 번이다(처음 설정을 다시 거쳐도 다시 주지 않는다). 지급 기록에 고유 번호를 둔다.
    const profile = store.get('profile') ?? {};
    const granted = Boolean(profile.starterGrant);
    const missing = granted ? [] : giftIds.filter(id => !inventory.some(item => item?.id === id));
    if (missing.length) store.set('inventory', [...inventory, ...missing.map(id => ({ id, got, paid: false }))]);
    if (petId) ctx.pet.adopt(store, { kind: petId, name: petDraft.name.trim() || '콩이', role: petDraft.role, now: new Date(got) });
    store.set('character', { id: 'me', ...changes, stage: 1, outfit: 'basic', equipped: draft.equipped });
    // 설문 답은 6-4 모양으로 저장하고, 성향(lean)으로 시작 몫 profile.growth.start를 정한다(A4 5장, 개발 5차 가). 가입일도 여기서.
    const nextProfile = { ...profile, starterGrant: profile.starterGrant ?? { id: 'sg_' + Date.parse(got).toString(36), at: got },
      onboarding: OB.buildProfile({ answers, bodyPick: draft.bodyType === options.bodyType?.[1]?.id ? 'slim' : 'round', now: new Date(got) }), joinedAt: profile.joinedAt ?? got };
    store.set('profile', ctx.growthProfile ? ctx.growthProfile.withGrowthStart(nextProfile) : nextProfile);
    store.set(DRAFT_KEY, undefined);
    if (store.get('body') == null) {
      const zeros = Object.fromEntries(labels.STAT_KEYS.map(key => [key, 0]));
      store.set('body', ctx.engine.newBody?.() ?? { mastery: { ...zeros }, training: { ...zeros } });
    }
    store.set('app', { ...store.get('app'), onboarded: true });
    ctx.refreshBody?.(); // 시작 몫이 든 몸으로 다시 계산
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
      return h('li', {}, slot, h('span', {}, catalog.petLabel(item, ctx.petsPhase2?.())));
    });
    page.replaceChildren(h('div', { class: 'rn-onboarding__scroll rn-onboarding__gift' },
      title('첫 선물'),
      giftStage,
      h('p', { class: 'rn-sub' }, pet ? `함께할 친구는 ${josa(store.get('pets')?.name ?? pet.name, '이에요/예요')}.` : null, ' 선물은 꾸미기에서 바꿀 수 있어요.'),
      h('ul', { class: 'rn-onboarding__gifts', 'aria-label': '받은 아이템' }, gifts)),
    footer(button('홈으로', () => ctx.navigate('home'), 'lg block'),
      button('주간 목표 고르기', () => ctx.navigate('goals'), 'primary lg block')));
    startPreview(giftRunner, draft, { pose: 'stand', size: 280 });
  }

  const importer = redo ? null : backupImporter(ctx, 'ghost sm');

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
        footer(button(index === intro.length - 1 ? '캐릭터 만들기' : '다음', () => go(step + 1), 'primary lg block'),
          index === 0 ? importer?.element : null));
      startPreview(introRunner, introCharacter, { pose: index === 1 ? 'run' : 'stand', size: 280 });
      return;
    }
    if (!redo && (current.survey != null || current.health || current.importStep || (current.name && !redo))) {
      releasePreview();
      const body = current.name ? [nameForm()] : current.survey != null ? surveyContent(current.survey) : current.health ? healthContent() : importContent();
      heading = h('h1', { class: 'rn-h1', tabindex: '-1' }, current.title);
      const last = current.last;
      const nextBtn = button(last ? '시작하기' : current.health ? '나중에' : '다음', last ? () => save(runnerName) : current.name ? null : () => go(step + 1), 'primary lg block');
      if (current.name) { nextBtn.type = 'submit'; nextBtn.setAttribute('form', 'rn-onboarding-name-form'); }
      page.replaceChildren(top, h('div', { class: 'rn-onboarding__scroll rn-onboarding__options' }, heading, ...body), footer(nextBtn));
      return;
    }
    if (!page.contains(stage)) releasePreview();
    const petOk = () => {
      if (!current.pet) return true;
      const bad = ctx.pet.validName(petDraft.name);
      if (bad) { petErrorEl.textContent = bad; petNameInput.setAttribute('aria-invalid', 'true'); petNameInput.focus(); return false; }
      petDraft.name = petDraft.name.trim();
      return true;
    };
    const next = button(current.name ? '완료' : '다음', current.name ? null : () => { if (petOk()) go(step + 1); }, 'primary lg block');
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
      pickingBody ? bodyContent() : current.pet ? petContent() : current.name ? nameForm() : [
        // 사진으로 만들기 안내는 맨 위에 둔다(아래로 스크롤해야만 보이면 못 찾는다)
        current.first ? h('div', { class: 'rn-card rn-card--tinted rn-card--tight rn-stack' },
          h('strong', {}, '사진으로 만들기 · 준비 중'),
          h('p', { class: 'rn-sub' }, '지금은 사진 없이 아래에서 직접 골라 만들어요.')) : null,
        ...lookContent(current.keys)].filter(Boolean));
    page.replaceChildren(top, h('div', { class: 'rn-onboarding__preview' },
      previewTitle, redo ? note('능력치와 기록은 그대로예요') : null,
      pickingBody ? h('p', { class: 'rn-sub' }, '달린 기록에 따라 캐릭터의 모습이 조금씩 달라져요.') : null,
      stage), content, footer(next));
    if (!preview) startPreview(runner, draft, { pose: 'stand', size: 260 });
  }

  draw();
  return { unmount() { importer?.dispose(); releasePreview(); } };
}
