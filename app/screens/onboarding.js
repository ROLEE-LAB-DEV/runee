import { backupImporter } from './backup-transfer.js';
import * as native from '../core/native.js';
import { healthImportBody, baselineText } from '../core/health-ui.js';
import { ageOn, gate as ageGate } from '../core/friends.js';
import { birthPicker, check as checkBirth } from '../core/birth-picker.js';
import { friends as FRIENDS } from '../copy/friends.js';
import { release as REL } from '../copy/release.js';
import { LEGAL, openLink, ratingText } from '../core/release.js';
import { baselineOf, markPastRuns } from '../core/past-runs.js';
import { josa } from '../copy/josa.js';
import { BUILD_COMPARE } from '../copy/run-8.js';
import { UI_STYLE } from '../copy/ui-style.js';
import { UI_STYLES, styleOf, saveStyle } from '../core/ui-style.js';
import { look as LOOK } from '../copy/look.js';
import { INTRO_SKIP } from '../copy/ko.js';

// 처음 설정의 몸 모양 고르기는 "러너 고르기"다(2026-11-23 방향 점검): 전신 그림이 있는 32명(헤어 × 몸 모양 × 시작 체형)을 완성 그림으로 보고 고른다.
// 얼굴 3종·수염 칸은 내렸다(그림은 인물마다 얼굴·수염이 정해져 있다). 머리색·피부·안경·키는 그대로 고른다.
const NAMES = { hair: '헤어스타일', hairColor: '머리색', skin: '피부색', eyewear: '안경' };
const DEFAULT_LOOK = { hair: 'short-up', hairColor: 'black', face: 'f1', skin: 's2', eyewear: null, beard: null, build: 'a' };
const RUNNER_SIZE = 120;   // 러너 고르기 칸의 그림 높이
const DEFAULT_EQUIPMENT = {
  shoes: 'shoes-1', top: 'top-1', accessory: 'acc-headband',
  medal: null, tattoo: null, charm: null,
};

export function mount(container, ctx) {
  const { store, character, catalog, labels, ui } = ctx;
  const { h, button, icon, itemImg, note } = ui;
  ui.loadCss(import.meta.url, 'onboarding.css');
  ui.loadCss(import.meta.url, 'friends.css');   // 생년월일 고르기 목록

  const redo = ctx.params?.redo === '1';
  const options = character.options ?? {};
  // 러너 고르기는 시작 체형(bodyType)에 따라 보이는 16명이 달라서, 체형 고르기가 러너 고르기보다 앞에 온다(다시 만들기도 같다).
  const canPickRunner = typeof character.runnersOf === 'function';
  const bodyGroup = options.bodyType?.length > 1 ? { title: '어떤 체형으로 시작할까요?', keys: ['bodyType'] } : null;
  // 체격 고르기(2026-11-29): 체형 앞 단계. 남성형·여성형 전신 두 장 중 하나를 고르면, 그 뒤 체형·러너 고르기는 그 체격의 인물(러너 8명)만 보인다. 성별 정보는 받지 않는다.
  const buildGroup = canPickRunner && options.build?.length > 1 ? { title: LOOK.pickBuild, keys: ['build'], buildStep: true } : null;
  const lookGroups = [
    canPickRunner ? { title: LOOK.pickRunner, keys: ['runner'] } : { title: '헤어스타일', keys: ['hair'] },
    { title: '머리색·피부·안경', keys: ['hairColor', 'skin', 'eyewear'] },
    { title: '키를 골라요', keys: ['height'] },
  ].map(group => ({ ...group, keys: group.keys.filter(key => key === 'runner' || options[key]?.length > 1) })).filter(group => group.keys.length);
  const groups = redo ? [...(bodyGroup ? [bodyGroup] : []), ...lookGroups] : lookGroups;
  const earlyGroups = redo ? [...(buildGroup ? [{ ...buildGroup, id: 'build' }] : [])] : [];

  const OB = ctx.onboardingLib;           // 설문 문항·성향·추천 (core/onboarding-data.js)
  const DRAFT_KEY = 'onboardingDraft';    // 새로 고쳐도 처음 설정이 이어지게 단계를 넘길 때마다 저장한다
  const savedDraft = redo ? null : store.get(DRAFT_KEY);
  const existing = redo ? store.get('character') : null;
  const answers = { ...OB.emptyAnswers(), ...savedDraft?.answers };
  const look = { ...DEFAULT_LOOK, ...existing?.look };
  for (const key of Object.keys(DEFAULT_LOOK)) {
    if (!existing?.look || !(key in existing.look)) {
      const choices = options[key] ?? [];
      if (choices.length && !choices.some(choice => choice.id === look[key])) look[key] = choices[0].id;
    }
  }
  look.build ??= 'a';
  const draft = {
    id: 'me', bodyType: options.bodyType?.[0]?.id ?? 'round', height: 'mid',
    stage: 1, outfit: 'basic', equipped: { ...DEFAULT_EQUIPMENT, pet: null },   // 펫은 처음 설정이 아니라 첫 주 만남에서 만난다(7차)
    ...existing, look,
    height: savedDraft?.height ?? existing?.height ?? 'mid',
    ...(savedDraft?.bodyType ? { bodyType: savedDraft.bodyType } : {}),
    ...(savedDraft?.look ? { look: { ...look, ...savedDraft.look } } : {}),
    bodyChangeVisible: true,
    // 임시 렌더러에도 사용자 입력이 그림의 마크업으로 넘어가지 않게 한다.
    name: '내 캐릭터',
  };
  let runnerName = existing?.name ?? savedDraft?.name ?? '';
  // 체격을 이용자가 골랐는지. 처음 설정에서는 미리 골라 두지 않는다(어느 쪽에도 치우치지 않게). 다시 만들기는 지금 체격이 이미 고른 것이다.
  let buildChosen = redo || savedDraft?.buildChosen === true;

  // 고른 러너(look.person)가 시작 체형과 맞게 한다. 옛 저장 자료(person 없음)는 헤어·몸 모양·체형으로 찾아 채운다.
  // 체격(build)이 먼저 맞고, 그 안에서 헤어가 같은 인물(없으면 그 체격의 첫 인물)
  function personFor(bodyType, hair, build) {
    return character.nearestPerson?.(bodyType, hair, build) ?? null;
  }
  function syncPerson() {
    if (!canPickRunner) return;
    const people = character.WHOLE_PEOPLE ?? {};
    const cur = draft.look.person ? people[draft.look.person] : null;
    const wantBuild = draft.look.build ?? 'a';
    if (cur && cur.bodyType === draft.bodyType && cur.build === wantBuild) return;
    const from = cur ?? people[character.personOf?.(draft)] ?? draft.look;
    const next = personFor(draft.bodyType, from.hair, wantBuild);
    if (next) draft.look = { ...draft.look, ...character.lookForPerson(next.id) };
  }
  syncPerson();

  const intro = redo ? [] : catalog.INTRO;
  let birthDate = savedDraft?.birthDate ?? store.get('profile')?.birthDate ?? '';   // 만 14세 확인용. 필수이고 이 폰에만 저장한다
  const allSteps = redo ? [
    ...earlyGroups,
    ...groups.map((group, i) => ({ ...group, id: 'look-' + i })),
    { title: '이름', name: true, id: 'name', last: true },
  ] : [
    ...intro.map((slide, index) => ({ slide, index, id: 'intro-' + index })),
    // 화면 스타일 고르기 단계는 처음 설정에서 뺐다(2026-11-24 화면 방 필수 12): 기본(스포츠)으로 시작하고 설정에서 언제든 바꾼다. 단계 코드(styleStep)는 남겨 둔다.
    { title: '이름을 정해요', name: true, id: 'name' },
    ...OB.QUESTIONS.map((q, i) => ({ title: q.title, survey: i, id: 'q-' + i })),
    ...(buildGroup ? [{ ...buildGroup, id: 'build' }] : []),
    ...(bodyGroup ? [{ ...bodyGroup, title: '어떤 체형으로 시작할까요?', id: 'body' }] : []),
    ...groups.map((group, i) => ({ ...group, id: 'look-' + i, first: i === 0 })),
    // 헬스 커넥트 연결과 "평소 달리기 수준 알아보기"를 한 화면으로 합쳤다(2026-11-24 화면 방 필수 12)
    { title: '헬스 커넥트 연결', health: true, id: 'health', last: true },
  ];
  // 만 14세 미만이면 헬스 커넥트 연결·기록 가져오기 단계를 건너뛰고 짧은 마무리로 끝낸다(친선전 2차, A8 10장 지적 7)
  let steps = allSteps;
  function applyAge() {
    const under = ageGate({ birthDate }) === 'under';
    steps = under && !redo ? [...allSteps.filter(entry => !entry.health && !entry.importStep), { title: FRIENDS.underTitle, endStep: true, id: 'end', last: true }] : allSteps;
  }
  applyAge();
  let step = Math.max(0, steps.findIndex(entry => entry.id === savedDraft?.stepId));
  // 체격 단계를 이미 지난 이어하기(옛 임시 저장 포함)면 고른 것으로 본다
  if (step > steps.findIndex(entry => entry.id === 'build') && steps.some(entry => entry.id === 'build')) buildChosen = true;
  const bodyStep = steps.findIndex(entry => entry.keys?.includes('bodyType'));
  let bodyChosen = redo || (bodyStep >= 0 && step > bodyStep);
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
    store.set(DRAFT_KEY, { stepId: steps[step]?.id, name: runnerName, birthDate, answers, bodyType: draft.bodyType, height: draft.height, look: draft.look, buildChosen, at: new Date().toISOString() });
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
      else if (redo) { if (ctx.back) ctx.back(); else ctx.navigate('settings'); }
    }, 'icon ghost');
    back.setAttribute('aria-label', '뒤로 가기');
    back.disabled = step === 0 && !redo;
    const dots = h('div', {
      class: 'rn-onboarding__dots', role: 'img', 'aria-label': `전체 ${steps.length}단계 중 ${step + 1}단계`,
    }, steps.map((_, index) => h('span', { 'data-current': index === step ? 'true' : null })));
    return h('div', { class: 'rn-onboarding__toolbar' }, back, dots,
      steps[step].slide ? button(INTRO_SKIP, () => go(steps.findIndex(entry => entry.id === 'name')), 'ghost') : null);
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
      // 캔버스는 기기 배율만큼 크게 그려진다 → 화면 높이를 size로 정해 둬야 폰에서 또렷하다(2026-11-23 아트 디렉터 방, smoke 그림 점검 "흐림")
      if (canvas && !canvas.style.height) { canvas.style.height = `${size}px`; canvas.style.width = 'auto'; }
      slot.replaceChildren(canvas);
    }).catch(() => {
      slot.textContent = fallback;
    }).finally(() => slot.removeAttribute('data-loading'));
    return slot;
  }

  // 러너 고르기: 완성 전신 그림을 보고 고른다(글자 이름 없음, 화면 읽어 주기용 번호만)
  function runnerChoices(onSelect) {
    const list = character.runnersOf(draft.bodyType, draft.look.build);   // 고른 체격의 8명
    const grid = h('div', { class: 'rn-grid-4 rn-onboarding__picture-grid rn-onboarding__runner-grid', role: 'group', 'aria-label': LOOK.pickRunner });
    const choices = list.map((person, index) => h('button', {
      type: 'button', class: 'rn-choice rn-onboarding__picture-choice', 'aria-label': `러너 ${index + 1}`,
      'aria-pressed': String(draft.look.person === person.id),
      onclick: event => {
        draft.look = { ...draft.look, ...character.lookForPerson(person.id) };
        for (const choice of choices) choice.setAttribute('aria-pressed', String(choice === event.currentTarget));
        watchPreview(preview?.update(draft), runner);
        onSelect?.('runner');
      },
    }, picture(RUNNER_SIZE, () => character.image({ ...draft, look: { ...draft.look, ...character.lookForPerson(person.id) }, stage: 1, equipped: {} }, 'stand',
      { size: RUNNER_SIZE, scale: character.pixelScale?.() ?? 1 }), String(index + 1))));
    grid.append(...choices);
    return grid;
  }

  function pictureChoices(key, onSelect) {
    const isHeight = key === 'height';
    const size = isHeight ? 150 : 140;
    const grid = h('div', { class: `rn-grid-${isHeight ? 3 : 2} rn-onboarding__picture-grid` });
    const current = () => (key === 'bodyType' ? (bodyChosen ? draft.bodyType : null) : draft.height);
    const choices = options[key].map(option => {
      return h('button', {
        type: 'button',
        class: 'rn-choice rn-onboarding__picture-choice',
        'aria-label': option.name,
        'aria-pressed': String(current() === option.id),
        onclick: event => {
          if (key === 'bodyType') { draft.bodyType = option.id; bodyChosen = true; syncPerson(); }
          else draft.height = option.id;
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
          : { ...draft, height: option.id };
        if (key === 'bodyType') {   // 이 체형으로 시작할 때의 러너(같은 헤어·몸 모양)
          const people = character.WHOLE_PEOPLE ?? {};
          const from = people[draft.look.person] ?? draft.look;
          const next = personFor(option.id, from.hair, draft.look.build ?? from.build ?? 'a');
          if (next) data.look = { ...draft.look, ...character.lookForPerson(next.id) };
        }
        // 키는 세 그림을 바닥에 맞춰 나란히 놓아야 차이가 보인다(캔버스 크기를 그대로 CSS 높이로)
        const draw = isHeight
          ? () => character.image({ ...data, stage: 1, equipped: {} }, 'stand', { size, scale: character.pixelScale?.() ?? 1 })
            .then(canvas => { canvas.style.height = Math.round(size * (character.options?.heightScale?.(data) ?? 1)) + 'px'; canvas.style.maxHeight = 'none'; return canvas; })
          : () => character.image({ ...data, stage: 1, equipped: {} }, 'stand', { size, scale: character.pixelScale?.() ?? 1 });
        choices[index].replaceChildren(...[picture(size, draw, String(index + 1), isHeight ? 'rn-onboarding__picture--height' : ''),
          isHeight ? h('span', { class: 'rn-onboarding__height-name' }, option.name) : null].filter(Boolean));
      });
    }
    grid.append(...choices);
    refresh();
    return { grid, refresh };
  }

  // 체격 고르기: 같은 헤어의 남성형·여성형 전신 두 장을 같은 크기·같은 무게로 나란히(미리 고른 쪽·추천 표시 없음)
  function buildContent(onPick) {
    const size = 112;
    // 처음에는 두 체격이 한눈에 갈리게 대표 헤어(남성형 짧은 올림머리·여성형 높은 포니테일)를 보여 준다. 이미 고른 뒤 돌아오면 고른 헤어 그대로 둘을 견준다.
    const keepHair = buildChosen ? ((character.WHOLE_PEOPLE ?? {})[draft.look.person]?.hair ?? draft.look.hair) : null;
    const hairOf = id => keepHair ?? { a: 'short-up', b: 'ponytail' }[id] ?? draft.look.hair;
    const grid = h('div', { class: 'rn-grid-2 rn-onboarding__picture-grid rn-onboarding__build-grid', role: 'group', 'aria-label': LOOK.pickBuild });
    const buttons = options.build.map(option => {
      const hair = hairOf(option.id);
      const pictures = (options.bodyType ?? [{ id: draft.bodyType }]).map(({ id: bodyType }) => {
        const person = personFor(bodyType, hair, option.id);
        const data = { ...draft, bodyType, look: { ...draft.look, ...(person ? character.lookForPerson(person.id) : { build: option.id }) }, stage: 1, equipped: {} };
        return picture(size, () => character.image(data, 'stand', { size, scale: character.pixelScale?.() ?? 1 }), '');
      });
      const choice = h('button', {
        type: 'button', class: 'rn-choice rn-onboarding__picture-choice', 'data-build': option.id,
        'aria-label': LOOK.buildName[option.id] ?? option.name,
        'aria-pressed': String(buildChosen && draft.look.build === option.id),
        onclick: () => {
          draft.look = { ...draft.look, hair, build: option.id, person: null };
          buildChosen = true;
          syncPerson();
          for (const other of buttons) other.setAttribute('aria-pressed', String(other.dataset.build === option.id));
          saveDraft();
          onPick();
        },
      }, h('span', { class: 'rn-onboarding__build-pair', 'aria-hidden': 'true' }, pictures),
      h('span', { class: 'rn-onboarding__height-name' }, LOOK.buildName[option.id] ?? option.name));
      return choice;
    });
    grid.append(...buttons);
    return [grid, h('p', { class: 'rn-sub' }, LOOK.pickBuildHint)];
  }

  function bodyContent(onPick) {
    const examples = h('div', { class: 'rn-onboarding__body-examples', role: 'group', 'aria-label': '고른 체형의 단계별 모습' });
    function refreshExamples() {
      examples.hidden = !bodyChosen;
      if (!bodyChosen) return;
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
    const { grid } = pictureChoices('bodyType', () => { refreshExamples(); onPick(); });
    grid.setAttribute('role', 'group');
    grid.setAttribute('aria-label', '시작 체형');
    return [
      grid,
      note('체형은 능력치와 상관없어요. 달린 기록에 따라 모습이 조금씩 달라져요.'),
      examples,
    ];
  }

  function lookContent(keys) {
    return keys.map(key => {
      if (key === 'runner') {
        return h('div', { class: 'rn-stack' }, runnerChoices(), h('p', { class: 'rn-sub' }, LOOK.pickRunnerHint));
      }
      if (key === 'height') {
        const { grid } = pictureChoices(key, () => {});
        grid.setAttribute('role', 'group');
        grid.setAttribute('aria-label', BUILD_COMPARE.height);
        return h('div', { class: 'rn-stack' }, grid, h('p', { class: 'rn-sub' }, BUILD_COMPARE.heightInfo));
      }
      return h('fieldset', { class: 'rn-onboarding__choices' },
        h('legend', {}, NAMES[key]), h('div', { class: 'rn-onboarding__chips' }, choiceButtons(key, options[key], () => {})));
    });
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
    const picker = birthPicker(birthDate);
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
        const state = checkBirth(picker.value());
        if (state !== 'ok') {
          error.textContent = state === 'empty' ? FRIENDS.birthPick : FRIENDS.ageBad;
          picker.selects.find(select => !select.value)?.focus();
          return;
        }
        birthDate = picker.value();
        // 헬스 커넥트 권한은 나이 확인 뒤에 묻는다(core/permissions.js): 처음 설정 도중에도 바로 읽히게 지금 저장해 둔다
        store.set('profile', { ...(store.get('profile') ?? {}), birthDate });
        applyAge();
        runnerName = name;
        if (redo) save(name);
        else go(step + 1);
      },
    }, h('label', { for: input.id }, '캐릭터 이름'), input,
    h('p', { id: 'rn-onboarding-name-hint', class: 'rn-sub' }, '1~10자 · 나중에 바꿀 수 있어요'), error,
    h('p', { class: 'rn-onboarding__label' }, FRIENDS.ageLabel), picker.element,
    h('p', { id: 'rn-onboarding-birth-hint', class: 'rn-sub' }, FRIENDS.birthHint));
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
      h('p', { class: 'rn-cap' }, '달리기 습관을 물어요. 답은 시작 능력치와 추천에만 써요.')];
  }

  function healthContent() {
    return [
      h('p', {}, '달린 기록은 헬스 커넥트에서 읽어요.'),
      h('p', { class: 'rn-sub' }, REL.healthPolicy),
      LEGAL.privacyUrl ? button(REL.privacy, () => { if (!openLink(LEGAL.privacyUrl)) ctx.toast?.(REL.openFail); }, 'ghost') : null,
      ...(native.isNative()
        ? [h('div', { class: 'rn-stack' }, ...healthImportBody(ctx))]
        : [note('웹 시험판은 연결이 준비 중이에요. 견본 기록·파일·위치 기록은 쓸 수 있어요.')]),
      h('p', { class: 'rn-sub' }, '성장은 오늘부터 달린 기록으로 쌓여요. 지난 기록은 평소 달리기(속도·시간·거리)를 아는 데만 써요.'),
      baselineLine(),
      h('p', { class: 'rn-sub' }, '위치·심박은 그 기능을 처음 쓸 때 물어요.'),
    ];
  }

  function importContent() {
    return [
      h('p', {}, '성장은 오늘부터 달린 기록으로 쌓여요.'),
      h('p', {}, '지난 기록은 평소 달리기(속도·시간·거리)를 아는 데만 써요.' + (native.isNative() ? '' : ' 지금은 준비 중이에요.')),
      baselineLine(),
      h('p', { class: 'rn-sub' }, native.isNative() ? '나중에 오늘의 훈련에서도 읽을 수 있어요.' : '달릴수록 내 기준이 잡혀요.'),
    ];
  }

  // 앞 단계에서 지난 기록을 읽었으면 평소 달리기를 한 줄로 보여 준다
  function baselineLine() {
    const count = (store.get('runs') ?? []).filter(run => run?.past).length;
    if (!count) return null;
    return h('p', { class: 'rn-note' }, baselineText(baselineOf(store, ctx.engine)));
  }

  function save(name) {
    if (done) return;
    const changes = { name: name ?? runnerName, look: draft.look, bodyType: draft.bodyType, height: draft.height ?? 'mid' };
    if (existing) {
      done = true;
      store.set('character', { ...store.get('character'), ...changes });
      if (birthDate) store.set('profile', { ...(store.get('profile') ?? {}), birthDate });
      ctx.navigate('settings');
      return;
    }

    const giftIds = catalog.STARTER_IDS;
    const inventory = store.get('inventory') ?? [];
    const got = new Date().toISOString();
    // 처음 지급은 이용자마다 한 번이다(처음 설정을 다시 거쳐도 다시 주지 않는다). 지급 기록에 고유 번호를 둔다.
    const profile = store.get('profile') ?? {};
    const granted = Boolean(profile.starterGrant);
    const missing = granted ? [] : giftIds.filter(id => !inventory.some(item => item?.id === id));
    if (missing.length) store.set('inventory', [...inventory, ...missing.map(id => ({ id, got, paid: false }))]);
    store.set('character', { id: 'me', ...changes, stage: 1, outfit: 'basic', equipped: draft.equipped });
    // 설문 답은 6-4 모양으로 저장하고, 성향(lean)으로 시작 몫 profile.growth.start를 정한다(A4 5장, 개발 5차 가). 가입일도 여기서.
    const nextProfile = { ...profile, starterGrant: profile.starterGrant ?? { id: 'sg_' + Date.parse(got).toString(36), at: got },
      onboarding: OB.buildProfile({ answers, bodyPick: draft.bodyType === options.bodyType?.[1]?.id ? 'slim' : 'round', now: new Date(got) }), joinedAt: profile.joinedAt ?? got, ...(birthDate ? { birthDate } : {}) };
    store.set('profile', ctx.growthProfile ? ctx.growthProfile.withGrowthStart(nextProfile) : nextProfile);
    store.set(DRAFT_KEY, undefined);
    if (store.get('body') == null) {
      const zeros = Object.fromEntries(labels.STAT_KEYS.map(key => [key, 0]));
      store.set('body', ctx.engine.newBody?.() ?? { mastery: { ...zeros }, training: { ...zeros } });
    }
    store.set('app', { ...store.get('app'), onboarded: true });
    markPastRuns(store); // 지금까지 읽어 둔 기록은 모두 가입 전의 것: 기준으로만 쓴다
    ctx.refreshBody?.(); // 시작 몫이 든 몸으로 다시 계산
    done = true;
    showGift(giftIds);
    heading.focus({ preventScroll: true });
  }

  function showGift(giftIds) {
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
      h('p', { class: 'rn-sub' }, '선물은 꾸미기에서 바꿀 수 있어요.'),
      h('ul', { class: 'rn-onboarding__gifts', 'aria-label': '받은 아이템' }, gifts)),
    footer(button('홈으로', () => ctx.navigate('home'), 'lg block'),
      button('주간 목표 고르기', () => ctx.navigate('goals'), 'primary lg block')));
    startPreview(giftRunner, draft, { pose: 'stand', size: 280 });
  }

  const importer = redo ? null : backupImporter(ctx, 'ghost sm');

  // 화면 스타일 고르기: 두 스타일의 실제 홈 화면을 나란히 보여 준다. 고르면 바로 앱 전체에 입힌다(설정에서 언제든 바꿈).
  function styleContent() {
    const chosen = () => styleOf(store.get('settings'));
    const cards = UI_STYLES.map(id => h('button', {
      type: 'button', class: 'rn-choice rn-onboarding__style', role: 'radio', 'aria-checked': String(chosen() === id), 'data-ui-style': id,
      onclick: () => {
        saveStyle(store, id);
        for (const card of cards) card.setAttribute('aria-checked', String(card.dataset.uiStyle === chosen()));
      },
    },
    h('img', { class: 'rn-onboarding__style-shot', src: new URL(`../assets/ui/style-${id}.webp`, import.meta.url).href, alt: UI_STYLE.preview(id), width: 180, height: 400, loading: 'eager', decoding: 'async' }),
    h('strong', {}, UI_STYLE[id].name),
    h('span', { class: 'rn-sub' }, UI_STYLE[id].desc)));
    return [h('p', { class: 'rn-sub' }, UI_STYLE.stepBody),
      h('div', { class: 'rn-onboarding__styles', role: 'radiogroup', 'aria-label': UI_STYLE.settingTitle }, cards)];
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
          note('기록을 가져오기 전에 권한을 물어요'),
          ratingText() ? h('p', { class: 'rn-cap' }, ratingText()) : null),
        footer(button(index === intro.length - 1 ? '캐릭터 만들기' : '다음', () => go(step + 1), 'primary lg block'),
          index === 0 ? importer?.element : null));
      startPreview(introRunner, introCharacter, { pose: index === 1 ? 'run' : 'stand', size: 280 });
      return;
    }
    if (current.buildStep) {
      releasePreview();
      heading = h('h1', { class: 'rn-h1', tabindex: '-1' }, current.title);
      const nextBtn = button(LOOK.buildNext, () => { if (buildChosen) go(step + 1); }, 'primary lg block');
      nextBtn.disabled = !buildChosen;
      page.replaceChildren(top, h('div', { class: 'rn-onboarding__scroll rn-onboarding__options' }, heading,
        ...buildContent(() => { nextBtn.disabled = false; })), footer(nextBtn));
      return;
    }
    if (!redo && (current.styleStep || current.survey != null || current.health || current.importStep || current.endStep || (current.name && !redo))) {
      releasePreview();
      const body = current.styleStep ? styleContent() : current.name ? [nameForm()] : current.survey != null ? surveyContent(current.survey) : current.health ? healthContent() : current.endStep ? [h('p', {}, FRIENDS.underEnd)] : importContent();
      heading = h('h1', { class: 'rn-h1', tabindex: '-1' }, current.title);
      const last = current.last;
      const nextBtn = button(last ? '시작하기' : '다음', last ? () => save(runnerName) : current.name ? null : () => go(step + 1), 'primary lg block');
      if (current.name) { nextBtn.type = 'submit'; nextBtn.setAttribute('form', 'rn-onboarding-name-form'); }
      if (current.health) {
        // 헬스 커넥트 단계: 연결(또는 읽기)을 마쳤으면 '다음', 아니면 연결하지 않고 넘어간다는 것이 보이게(2026-11-22 사용자 지적: '나중에'가 애매함)
        const healthLabel = () => {
          const read = (ctx.store.get('runs') ?? []).some(r => r?.source === 'health');
          const granted = ctx.store.get('settings')?.permissionsAsked?.health === 'granted';
          nextBtn.textContent = read || granted ? '시작하기' : '연결하지 않고 시작하기';
        };
        healthLabel();
        const offs = ['runs', 'settings'].map(key => ctx.store.subscribe?.(key, () => { if (!nextBtn.isConnected) { offs.forEach(off => off?.()); return; } healthLabel(); }));
      }
      page.replaceChildren(top, h('div', { class: 'rn-onboarding__scroll rn-onboarding__options' }, heading, ...body), footer(nextBtn));
      return;
    }
    if (current.keys?.includes('bodyType')) {
      releasePreview();
      const next = button('다음', () => { if (bodyChosen) go(step + 1); }, 'primary lg block');
      next.disabled = !bodyChosen;
      page.replaceChildren(top, h('div', { class: 'rn-onboarding__scroll rn-onboarding__options' },
        title(current.title), ...bodyContent(() => { next.disabled = false; })), footer(next));
      return;
    }
    if (!page.contains(stage)) releasePreview();
    const next = button(current.name ? '완료' : '다음', current.name ? null : () => go(step + 1), 'primary lg block');
    if (current.name) {
      next.type = 'submit';
      next.setAttribute('form', 'rn-onboarding-name-form');
    }
    const previewTitle = title(redo ? '캐릭터 다시 만들기' : '캐릭터 만들기');
    heading = h('h2', { class: 'rn-h2', tabindex: '-1' }, current.title);
    const content = h('div', { class: 'rn-onboarding__scroll rn-onboarding__options' },
      heading,
      current.name ? nameForm() : [
        // 사진으로 만들기 안내는 맨 위에 둔다(아래로 스크롤해야만 보이면 못 찾는다)
        current.first ? h('div', { class: 'rn-card rn-card--tinted rn-card--tight rn-stack' },
          h('strong', {}, '사진으로 만들기 · 준비 중'),
          h('p', { class: 'rn-sub' }, '아래에서 직접 골라 만들어요.')) : null,
        ...lookContent(current.keys)].filter(Boolean));
    page.replaceChildren(top, h('div', { class: 'rn-onboarding__preview' },
      previewTitle, redo ? note('능력치와 기록은 그대로예요') : null,
      stage), content, footer(next));
    if (!preview) startPreview(runner, draft, { pose: 'stand', size: 260 });
  }

  draw();
  return { unmount() { importer?.dispose(); releasePreview(); } };
}
