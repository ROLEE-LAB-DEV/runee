import { backupImporter } from './backup-transfer.js';
import * as native from '../core/native.js';
import { healthImportBody, baselineText, HEALTH_COPY } from '../core/health-ui.js';
import { ageOn, gate as ageGate } from '../core/friends.js';
import { birthPicker, check as checkBirth } from '../core/birth-picker.js';
import { friends as FRIENDS } from '../copy/friends.js';
import { release as REL } from '../copy/release.js';
import { LEGAL, ratingText } from '../core/release.js';
import { openLegalDoc } from '../core/legal-view.js';
import { baselineOf, markPastRuns } from '../core/past-runs.js';
import { josa } from '../copy/josa.js';
import { BUILD_COMPARE } from '../copy/run-8.js';
import { UI_STYLE } from '../copy/ui-style.js';
import { UI_STYLES, styleOf, saveStyle } from '../core/ui-style.js';
import { look as LOOK } from '../copy/look.js';
import { INTRO_SKIP } from '../copy/ko.js';
import { characterSetup as COPY } from '../copy/onboarding.js';
import { FEED } from '../copy/inbox.js';
import { TESTER_EDITION } from '../core/tester-edition.js';
import * as eventFeed from '../core/event-feed.js';

// 처음 설정의 몸 모양 고르기는 "러너 고르기"다(2026-11-23 방향 점검): 전신 그림이 있는 32명(헤어 × 몸 모양 × 시작 체형)을 완성 그림으로 보고 고른다.
// 얼굴 3종·수염 칸은 내렸다(그림은 인물마다 얼굴·수염이 정해져 있다). 머리색·피부·안경·키는 그대로 고른다.
const LEGACY_TABS = new Map([['build', 'build'], ['body', 'bodyType'], ['look-0', 'runner'], ['look-1', 'colors'], ['look-2', 'height']]);
const DEFAULT_LOOK = { hair: 'short-up', hairColor: 'black', face: 'f1', skin: 's2', eyewear: null, beard: null, build: 'a' };
const RUNNER_SIZE = 102;   // 러너 고르기 칸의 그림 높이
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
  const canPickRunner = typeof character.runnersOf === 'function';
  const hasChoices = key => options[key]?.length > 1;
  const needsBuild = canPickRunner && hasChoices('build');
  const needsBody = hasChoices('bodyType');
  const colors = ['hairColor', 'skin', 'eyewear'].filter(hasChoices);
  const tabAvailability = {
    build: needsBuild, bodyType: needsBody, runner: canPickRunner || hasChoices('hair'),
    colors: colors.length > 0, height: hasChoices('height'),
  };
  const tabs = Object.keys(tabAvailability).filter(key => tabAvailability[key]);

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
    name: COPY.previewName,
  };
  let runnerName = existing?.name ?? savedDraft?.name ?? '';
  const savedStep = savedDraft?.stepId;
  const legacyTab = LEGACY_TABS.get(savedStep);
  // 옛 임시 저장은 완료 여부를 단계 위치로 알아낸다.
  const afterCharacter = savedStep === 'health' || savedStep === 'end';
  const hadBuild = afterCharacter || Boolean(legacyTab && legacyTab !== 'build');
  const hadBody = afterCharacter || legacyTab === 'runner' || legacyTab === 'colors' || legacyTab === 'height';
  let buildChosen = Boolean(existing) || (savedDraft?.buildChosen ?? hadBuild);
  let bodyChosen = Boolean(existing?.bodyType) || (savedDraft?.bodyChosen ?? hadBody);
  const savedTab = savedDraft?.characterTab ?? legacyTab;
  let activeTab = tabs.includes(savedTab) ? savedTab : tabs[0];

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
  const characterStep = { id: 'character', customize: true };
  const allSteps = redo ? [
    characterStep,
    { title: '이름', name: true, id: 'name', last: true },
  ] : [
    ...intro.map((slide, index) => ({ slide, index, id: 'intro-' + index })),
    // 화면 스타일 고르기 단계는 처음 설정에서 뺐다(2026-11-24 화면 방 필수 12): 기본(스포츠)으로 시작하고 설정에서 언제든 바꾼다. 단계 코드(styleStep)는 남겨 둔다.
    { title: '이름을 정해요', name: true, id: 'name' },
    ...OB.QUESTIONS.map((q, i) => ({ title: q.title, survey: i, id: 'q-' + i })),
    characterStep,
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
  const restoredStep = legacyTab ? 'character' : afterCharacter ? steps.at(-1).id : savedStep;
  let step = Math.max(0, steps.findIndex(entry => entry.id === restoredStep));
  let preview;
  let selectionNotice;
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

  const { stage, runner } = characterStage('rn-onboarding__setup-stage');

  function title(text) {
    heading = h('h1', { class: 'rn-h1', tabindex: '-1' }, text);
    return heading;
  }

  function footer(...actions) {
    return h('footer', { class: 'rn-footer-cta rn-onboarding__footer' }, actions);
  }

  function saveDraft() {
    if (redo || done) return;
    store.set(DRAFT_KEY, {
      stepId: steps[step]?.id, name: runnerName, birthDate, answers,
      bodyType: draft.bodyType, height: draft.height, look: draft.look,
      buildChosen, bodyChosen, characterTab: activeTab, at: new Date().toISOString(),
    });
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

  function toolbar(gift = false) {
    const back = button(icon('back'), () => {
      if (step > 0) go(step - 1);
      else if (redo) { if (ctx.back) ctx.back(); else ctx.navigate('settings'); }
    }, 'icon ghost');
    back.setAttribute('aria-label', '뒤로 가기');
    back.disabled = step === 0 && !redo;
    const total = steps.length + Number(!redo); // 첫 선물은 저장을 마친 뒤에 띄운다.
    const current = gift ? total : step + 1;
    const dots = h('div', {
      class: 'rn-onboarding__dots', role: 'img', 'aria-label': COPY.progress(current, total),
    }, Array.from({ length: total }, (_, index) => h('span', { 'data-current': index + 1 === current ? 'true' : null })));
    return h('div', { class: 'rn-onboarding__toolbar' }, gift ? h('span') : back, dots,
      steps[step].slide ? button(INTRO_SKIP, () => go(steps.findIndex(entry => entry.id === 'name')), 'ghost') : null);
  }

  function updateCharacter() {
    watchPreview(preview?.update(draft), runner);
    selectionNotice.textContent = '';
    saveDraft();
  }

  function choiceButtons(key, choices) {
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
          updateCharacter();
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
  function runnerChoices() {
    const list = character.runnersOf(draft.bodyType, draft.look.build);   // 고른 체격의 8명
    const grid = h('div', { class: 'rn-grid-4 rn-onboarding__picture-grid rn-onboarding__runner-grid', role: 'group', 'aria-label': LOOK.pickRunner });
    const choices = list.map((person, index) => h('button', {
      type: 'button', class: 'rn-choice rn-onboarding__picture-choice', 'aria-label': COPY.runnerChoice(index + 1),
      'aria-pressed': String(draft.look.person === person.id),
      onclick: event => {
        draft.look = { ...draft.look, ...character.lookForPerson(person.id) };
        for (const choice of choices) choice.setAttribute('aria-pressed', String(choice === event.currentTarget));
        updateCharacter();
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
          updateCharacter();
          onSelect?.();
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
    return grid;
  }

  // 체격 고르기: 같은 헤어의 남성형·여성형 전신 두 장을 같은 크기·같은 무게로 나란히(미리 고른 쪽·추천 표시 없음)
  function buildContent() {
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
          updateCharacter();
        },
      }, h('span', { class: 'rn-onboarding__build-pair', 'aria-hidden': 'true' }, pictures),
      h('span', { class: 'rn-onboarding__height-name' }, LOOK.buildName[option.id] ?? option.name));
      return choice;
    });
    grid.append(...buttons);
    return [grid, h('p', { class: 'rn-sub' }, LOOK.pickBuildHint)];
  }

  function bodyContent() {
    const examples = h('div', { class: 'rn-onboarding__body-examples', role: 'group', 'aria-label': COPY.bodyExamples });
    function refreshExamples() {
      examples.hidden = !bodyChosen;
      if (!bodyChosen) return;
      const start = { ...draft, stage: 1 };
      // 가장 높은 단계(외형 9단계). 몸 꾸러미를 쓰는 판에서도 처음 설정 예시는 앱 안에 남긴 9단계 서기 그림으로 보여 준다(인터넷 없이도 되게, 2026-12-10).
      // artPreview: 이 예시(저장하지 않는 임시 자료)에서만 쓰는 표시. 내 러너 본 그림(홈·결과·달리기)은 꾸러미를 받기 전까지 3단계 그림 그대로다
      const grown = { ...draft, stage: 9, artPreview: true };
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
    const grid = pictureChoices('bodyType', refreshExamples);
    grid.setAttribute('role', 'group');
    grid.setAttribute('aria-label', COPY.tabs.bodyType);
    return [
      grid,
      note(COPY.bodyHint),
      examples,
    ];
  }

  function lookContent(keys) {
    return keys.map(key => h('fieldset', { class: 'rn-onboarding__choices' },
      h('legend', {}, COPY.fields[key]), h('div', { class: 'rn-onboarding__chips' }, choiceButtons(key, options[key]))));
  }

  function tabContent(key) {
    switch (key) {
      case 'build': return buildContent();
      case 'bodyType': return bodyContent();
      case 'runner': return [
        ...(canPickRunner ? [runnerChoices(), h('p', { class: 'rn-sub' }, LOOK.pickRunnerHint)] : lookContent(['hair'])),
        redo || !TESTER_EDITION ? null : h('p', { class: 'rn-sub' }, LOOK.photoSoon),
      ];
      case 'colors': return lookContent(colors);
      case 'height': {
        const grid = pictureChoices('height');
        grid.setAttribute('role', 'group');
        grid.setAttribute('aria-label', BUILD_COMPARE.height);
        return [grid, h('p', { class: 'rn-sub' }, BUILD_COMPARE.heightInfo)];
      }
      default: return [];
    }
  }

  function characterScreen(top) {
    releasePreview();
    const panel = h('div', {
      id: 'rn-onboarding-tab-panel', class: 'rn-onboarding__scroll rn-onboarding__options',
      role: 'tabpanel', tabindex: '0',
    });
    selectionNotice = h('p', { class: 'rn-onboarding__error rn-onboarding__required', role: 'status' });
    function showTab(key, focus = false) {
      activeTab = key;
      tabs.forEach((tab, index) => {
        tabButtons[index].setAttribute('aria-selected', String(tab === key));
        tabButtons[index].tabIndex = tab === key ? 0 : -1;
      });
      if (key) panel.setAttribute('aria-labelledby', 'rn-onboarding-tab-' + key);
      panel.replaceChildren(...tabContent(key).filter(Boolean));
      panel.scrollTop = 0;
      selectionNotice.textContent = '';
      if (focus) tabButtons[tabs.indexOf(key)].focus();
    }
    function selectTab(key, focus = false) {
      showTab(key, focus);
      saveDraft();
    }
    const tabButtons = tabs.map((key, index) => h('button', {
      id: 'rn-onboarding-tab-' + key, type: 'button', class: 'rn-btn rn-btn--ghost', role: 'tab',
      'aria-controls': panel.id,
      onclick: () => selectTab(key),
      onkeydown: event => {
        const target = {
          ArrowLeft: (index + tabs.length - 1) % tabs.length,
          ArrowRight: (index + 1) % tabs.length,
          Home: 0, End: tabs.length - 1,
        }[event.key];
        if (target == null) return;
        event.preventDefault();
        selectTab(tabs[target], true);
      },
    }, COPY.tabs[key]));
    const tabBar = h('div', { class: 'rn-onboarding__tabs', role: 'tablist', 'aria-label': COPY.title }, tabButtons);
    const next = button(COPY.next, () => {
      const missing = needsBuild && !buildChosen ? 'build' : needsBody && !bodyChosen ? 'bodyType' : null;
      if (!missing) { go(step + 1); return; }
      selectTab(missing, true);
      selectionNotice.textContent = COPY.required[missing];
    }, 'primary lg block');
    page.replaceChildren(top,
      h('div', { class: 'rn-onboarding__preview' },
        title(redo ? COPY.redoTitle : COPY.title),
        redo ? h('p', { class: 'rn-sub' }, COPY.redoHint) : null,
        stage),
      tabs.length ? tabBar : null, panel, footer(selectionNotice, next));
    showTab(activeTab);
    startPreview(runner, draft, { pose: 'stand', size: 180 });
  }

  function nameForm() {
    const error = h('p', { id: 'rn-onboarding-name-error', class: 'rn-onboarding__error', 'aria-live': 'polite' });
    const input = h('input', {
      id: 'rn-onboarding-name', type: 'text', value: runnerName, required: true,
      autocomplete: 'off', 'aria-describedby': 'rn-onboarding-name-hint rn-onboarding-name-error',
      oninput: event => {
        runnerName = event.target.value;
        saveDraft();
        input.removeAttribute('aria-invalid');
        error.textContent = '';
      },
    });
    const picker = birthPicker(birthDate);
    // 고른 생년월일도 바로 임시 저장한다: 뒤로 갔다 오거나 앱을 닫았다 열어도 이름과 함께 남게(2026-12-17 버그 사냥 1-13)
    picker.selects.forEach(select => select.addEventListener('change', () => {
      const value = picker.value();
      if (value) { birthDate = value; saveDraft(); }
    }));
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
    return [h('p', { class: 'rn-sub' }, `${index + 1} / ${OB.QUESTIONS.length} · ${q.use}`), list];
  }

  function healthContent() {
    return [
      // 폰에서는 아래 가져오기 칸이 같은 말을 한다(2026-12-17 덜어내기)
      !native.isNative() && h('p', {}, '달린 기록은 헬스 커넥트에서 읽어요.'),
      !native.healthReadsHidden() && h('p', { class: 'rn-sub' }, HEALTH_COPY.galaxyWatch),
      h('p', { class: 'rn-sub' }, REL.healthPolicy),
      // 처리방침은 글자 링크(밑줄)로 보이게 하고, 앱 안 창에서 연다(2026-12-07 점검 문제 2·5)
      h('div', { class: 'rn-row' },
        LEGAL.privacyUrl ? h('button', { type: 'button', class: 'rn-textlink', onclick: () => { openLegalDoc(REL.privacy, LEGAL.privacyUrl, ctx.toast); } }, REL.privacy) : null,
        LEGAL.termsUrl ? h('button', { type: 'button', class: 'rn-textlink', onclick: () => openLegalDoc(REL.terms, LEGAL.termsUrl, ctx.toast) }, REL.terms) : null),
      ...(native.isNative()
        ? [h('div', { class: 'rn-stack' }, ...healthImportBody(ctx, { apply: false }))]   // 읽는 사이 설정을 마쳐도 몰래 반영하지 않는다: 첫 반영은 홈에서 첫 성장 장면과 함께(2026-12-17 버그 사냥 1-8)
        : [note('웹에서는 헬스 커넥트를 쓸 수 없어요. 견본 기록·파일·위치 기록은 쓸 수 있어요.')]),
      h('p', { class: 'rn-sub' }, '성장은 오늘부터 달린 기록으로 쌓여요.'),
      baselineLine(),
      feedAsk(),
    ];
  }

  // 처음 설정 끝(권한 안내 화면)에서 "행사·소식 받기"를 한 번 묻는다(2026-12-07 사용자 결정, design/A16 3-2). 미리 고르지 않는다.
  // 고르지 않고 시작해도 된다(그때는 받지 않는 상태). 답하지 않은 채면 대회 탭 행사 칸을 처음 열 때 한 번 더 묻는다. 설정에서 언제든 바꾼다.
  function feedAsk() {
    if (ageGate({ birthDate }) === 'under') return null;   // 만 14세 미만은 묻지 않는다(늘 끔)
    const picked = () => store.get('settings')?.eventFeed;
    const pick = on => {
      eventFeed.setChoice(store, on);
      for (const b of buttons) b.setAttribute('aria-checked', String(b.dataset.feed === String(picked())));
    };
    const buttons = [[true, FEED.yes], [false, FEED.no]].map(([on, label]) => h('button', {
      type: 'button', class: 'rn-choice', role: 'radio', 'data-feed': String(on), 'aria-checked': String(picked() === on), onclick: () => pick(on),
    }, label));
    return h('section', { class: 'rn-card rn-stack rn-onboarding__feed', 'aria-labelledby': 'rn-onboarding-feed-title' },
      h('h2', { class: 'rn-h3', id: 'rn-onboarding-feed-title' }, FEED.askTitle),
      h('p', { class: 'rn-sub' }, FEED.askBody),
      h('p', { class: 'rn-cap' }, FEED.askKeep),
      h('div', { class: 'rn-onboarding__chips rn-onboarding__feed-pick', role: 'radiogroup', 'aria-labelledby': 'rn-onboarding-feed-title' }, buttons));
  }

  function importContent() {
    return [
      h('p', {}, '성장은 오늘부터 달린 기록으로 쌓여요.'),
      h('p', {}, '지난 기록은 평소 달리기(속도·시간·거리)를 아는 데만 써요.' + (native.isNative() ? '' : ' 폰 앱에서 쓸 수 있어요.')),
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
    markPastRuns(store); // 가입한 날짜가 정해지면 기준용 기록과 반영할 기록을 맞춘다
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
    page.replaceChildren(toolbar(true), h('div', { class: 'rn-onboarding__scroll rn-onboarding__gift' },
      title('첫 선물'),
      giftStage,
      h('p', { class: 'rn-sub' }, '선물은 꾸미기에서 바꿀 수 있어요.'),
      h('ul', { class: 'rn-onboarding__gifts', 'aria-label': '받은 아이템' }, gifts)),
    footer(button('주간 목표 고르기', () => ctx.navigate('goals'), 'lg block'),
      button('홈으로', () => ctx.navigate('home'), 'primary lg block')));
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
          title(slide.title), h('p', { class: 'rn-sub' }, slide.body),
          index === 0 ? note(LOOK.introPermission) : null,
          ratingText() ? h('p', { class: 'rn-cap' }, ratingText()) : null),
        footer(button(index === intro.length - 1 ? COPY.title : COPY.next, () => go(step + 1), 'primary lg block'),
          index === 0 ? importer?.element : null));
      startPreview(introRunner, introCharacter, { pose: index === 1 ? 'run' : 'stand', size: 280 });
      return;
    }
    if (current.customize) {
      characterScreen(top);
      return;
    }
    releasePreview();
    const body = current.styleStep ? styleContent() : current.name ? [nameForm()] : current.survey != null ? surveyContent(current.survey) : current.health ? healthContent() : current.endStep ? [h('p', {}, FRIENDS.underEnd)] : importContent();
    heading = h('h1', { class: 'rn-h1', tabindex: '-1' }, current.title);
    const last = current.last;
    const nextLabel = current.name && redo ? COPY.done : last ? '시작하기' : COPY.next;
    const nextAction = current.name ? null : last ? () => save(runnerName) : () => go(step + 1);
    const nextBtn = button(nextLabel, nextAction, 'primary lg block');
    if (current.name) { nextBtn.type = 'submit'; nextBtn.setAttribute('form', 'rn-onboarding-name-form'); }
    let healthLabel = null;
    if (current.health) {
      // 헬스 커넥트 단계: 연결(또는 읽기)을 마쳤으면 '다음', 아니면 연결하지 않고 넘어간다는 것이 보이게(2026-11-22 사용자 지적: '나중에'가 애매함)
      // 큰 주황 단추는 한 번에 하나만: 아직 연결 전에는 "평소 달리기 수준 알아보기"가 주황이고 "연결하지 않고 시작하기"는 테두리 단추,
      // 연결(또는 읽기)을 마치면 "시작하기"가 주황이 되고 읽기 단추는 연한 색으로 물러난다(2026-12-07 점검 문제 5).
      // 읽기 단추가 없는 화면(웹 시험판)은 "시작하기"가 늘 주황이다.
      healthLabel = () => {
        const read = (ctx.store.get('runs') ?? []).some(r => r?.source === 'health');
        const granted = ctx.store.get('settings')?.permissionsAsked?.health === 'granted';
        const connected = read || granted;
        const readBtn = page.querySelector('[data-role="health-go"]');
        nextBtn.textContent = connected ? '시작하기' : '연결하지 않고 시작하기';
        nextBtn.classList.toggle('rn-btn--primary', connected || !readBtn);
        if (readBtn) {
          readBtn.classList.toggle('rn-btn--primary', !connected);
          readBtn.classList.toggle('rn-btn--soft', connected);
        }
      };
      const offs = ['runs', 'settings'].map(key => ctx.store.subscribe?.(key, () => { if (!nextBtn.isConnected) { offs.forEach(off => off?.()); return; } healthLabel(); }));
    }
    page.replaceChildren(top, h('div', { class: 'rn-onboarding__scroll rn-onboarding__options' }, heading, ...body), footer(nextBtn));
    healthLabel?.();
  }

  draw();
  return { unmount() { importer?.dispose(); releasePreview(); } };
}
