import { UI_STYLE } from '../copy/ui-style.js';
import { UI_STYLES, styleOf, saveStyle } from '../core/ui-style.js';
import { RUN_NOTICE } from '../copy/run-8.js';
import { BACKGROUND_MUSIC } from '../copy/ko.js';
import { musicVolume } from '../core/music.js';
import { levelOneEnabled } from '../run/lib/notices.js';
import { loadSample } from '../core/sample.js';
import { PERMISSIONS as ASKABLE, browserState, recorded } from '../core/permissions.js';
import { APP_VERSION, makeBackup } from '../core/backup.js';
import * as native from '../core/native.js';
import * as trialStats from '../core/trial-stats.js';
import { saveJson } from '../core/save-json.js';
import { buildDiagnostics } from '../core/diagnostics.js';
import { readBuildInfo, buildLabel } from '../core/build-info.js';
import * as health from '../core/health.js';
import { BACKUP_WARNING, backupImporter } from './backup-transfer.js';
import { release as REL } from '../copy/release.js';
import { track as TRACK } from '../copy/track.js';
import { nativeGeo } from '../core/native-track.js';
import { RELEASE } from '../core/release-flag.js';
import { LEGAL, openLink, whereLabel } from '../core/release.js';
import { addSampleFriend } from '../core/review-sample.js';
import { friendsCode } from '../core/features.js';
import { openRunStages } from './run-stages.js';
import { mapDownloadsOn, setMapPolicy, shownMapPolicy } from '../run/lib/map-consent.js';
import { gate as ageGate } from '../core/friends.js';

// 지금 앱에서 쓰는 선택 권한(경로·사진)과 폰 앱에서 열릴 것(심박·알림). 쓰는 곳이 없는 권한은 묻지 않는다.
const COMING = [
  ['heartRate', '심박', '달리기 강도를 추정할 때 써요. 폰 앱에서 쓸 수 있어요.'],
  ['notifications', '알림', '앱 소식 알림이에요. 폰 앱에서 쓸 수 있어요.'],
];
const ASKED_TEXT = { granted: '허락했어요', denied: '허락하지 않았어요', informed: '안내를 봤어요' };
const EXPLAIN = {
  route: '달리는 동안 위치를 받아 달린 길을 기록해요. 처음 시작할 때 물어요.',
  photo: '인증 이미지·영상을 저장하거나 보낼 때 써요. 처음 저장할 때 물어요.',
};

const EXPORT_KEYS = ['app', 'character', 'body', 'runs', 'inventory', 'wallet', 'goals', 'pets', 'certs', 'battles', 'history', 'settings', 'skins'];

function exportData(store, includeRoute) {
  const savedKeys = new Set(store.keys());
  const data = Object.fromEntries(EXPORT_KEYS.map(key => [key, savedKeys.has(key) ? store.get(key) : null]));
  data.app = { onboarded: data.app?.onboarded ?? false };
  if (!includeRoute && Array.isArray(data.runs)) {
    data.runs = data.runs.map(({ route, ...run }) => ({
      ...run, routePointCount: Array.isArray(route) ? route.length : 0,
    }));
  }
  return data;
}

function localDateStamp() {
  const date = new Date();
  const pad = value => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function mount(container, ctx) {
  const { store, ui, navigate, toast } = ctx;
  const { h, button, card, icon, note, soon } = ui;
  ui.loadCss(import.meta.url, 'settings.css');

  let mounted = true;
  let closeSheet;
  const unsubscribers = [];
  const sub = text => h('p', { class: 'rn-sub' }, text);
  // 그림체 미리보기: 캐릭터 모듈이 그림 묶음을 바꾸는 함수(setArtPack)를 가졌을 때만 고를 수 있다. 값은 settings.artPack에 저장한다.
  function artPackPicker() {
    const NAMES = { default: '지금 그림체', s4: '이모티콘풍 미리보기', s25: '스티커풍 미리보기' };
    const packs = Array.isArray(ctx.character?.artPacks) ? ctx.character.artPacks.map(p => p.id) : ['default'];
    const choices = (packs.includes('default') ? packs : ['default', ...packs]).map(id => [id, NAMES[id] || id]);
    const ready = typeof ctx.character?.setArtPack === 'function' && packs.length > 1;
    const current = () => store.get('settings')?.artPack || 'default';
    const wrap = h('div', { class: 'rn-chips', role: 'group', 'aria-label': '그림체 미리보기' });
    const draw = () => {
      wrap.replaceChildren(...choices.map(([id, label]) => {
        const off = !ready && id !== 'default'; // 캐릭터 모듈에 그 묶음이 없으면 고를 수 없다
        return h('button', {
          type: 'button', class: 'rn-chip', 'aria-pressed': String(current() === id), disabled: off || null,
          onclick: () => {
            if (current() === id) return;
            store.set('settings', { ...store.get('settings'), artPack: id });
            try { ctx.character.setArtPack?.(id); } catch (e) { /* 아래 다시 그리기로 대신 */ }
            toast('저장했어요');
            ctx.reload?.(); // 화면의 캐릭터를 바로 다시 그린다
            draw();
          },
        }, label, off ? ' (준비 중)' : null);
      }));
    };
    draw();
    return h('div', { class: 'rn-stack' }, wrap, ready ? null : h('p', { class: 'rn-sub' }, '새 그림체 미리보기는 준비 중이에요. 고른 값은 저장돼요.'));
  }

  const section = (title, ...contents) => h('section', { class: 'rn-settings__section' },
    card(h('h2', { class: 'rn-h3' }, title), ...contents));

  function permissionRow(title, description, status) {
    return h('li', { class: 'rn-settings__permission' },
      h('div', { class: 'rn-settings__permission-title' }, h('strong', {}, title), status),
      h('p', { class: 'rn-cap' }, description));
  }

  let requiredStatus = ui.soon('폰 앱에서 쓸 수 있어요');
  if (native.isNative()) {
    requiredStatus = ui.badge('확인하는 중');
    health.health.status().then(s => requiredStatus.replaceWith(ui.badge(s.required === null ? `${native.healthStoreName()}에서 확인해 주세요` : s.required ? '허용했어요' : '아직 허용 전이에요')));
  }
  const optionalPermissions = h('ul', { class: 'rn-settings__permissions' });
  let routeBrowser = 'unknown';
  function permissionStatus(key) {
    const state = recorded(ctx, key);
    // 브라우저에서 위치를 막았거나 허용한 것은 우리 기록보다 브라우저 값을 따른다
    const text = key === 'route' && routeBrowser === 'denied' ? ASKED_TEXT.denied
      : key === 'route' && routeBrowser === 'granted' ? ASKED_TEXT.granted
        : ASKED_TEXT[state] ?? '아직 쓰지 않았어요';
    const row = h('div', { class: 'rn-row' }, ui.badge(text));
    if (key === 'route' && (state === 'denied' || routeBrowser === 'denied')) {
      row.append(button('다시 허용하는 방법', () => ui.sheet({ title: '위치를 다시 허용하려면', body: [h('p', { class: 'rn-info__line' }, ASKED_PERM_HOW)] }), 'ghost'));
    }
    return row;
  }
  const ASKED_PERM_HOW = ASKABLE.route.how;
  function showPermissions() {
    optionalPermissions.replaceChildren(
      ...Object.keys(ASKABLE).map(key => permissionRow(ASKABLE[key].title, EXPLAIN[key], permissionStatus(key))),
      ...COMING.map(([, title, description]) => permissionRow(title, description, ui.soon('폰 앱에서 쓸 수 있어요'))));
  }
  browserState('route').then(state => { routeBrowser = state; if (mounted) showPermissions(); });

  function settingSwitch(key, text, defaultValue, description, infoLines) {
    const read = prefs => key === 'loadNotices' ? levelOneEnabled(prefs) : prefs?.[key] ?? defaultValue;
    const id = 'rn-setting-' + key;
    const input = h('input', {
      id, type: 'checkbox', class: 'rn-switch', role: 'switch',
      onchange: () => {
        const prefs = { ...store.get('settings'), [key]: input.checked };
        if (key === 'loadNotices') delete prefs.hideLevel1Notices;
        store.set('settings', prefs);
        toast('저장했어요');
      },
    });
    function sync(prefs) {
      input.checked = read(prefs);
      if (!description) return;
      if (key === 'hideRouteEnds') description.hidden = input.checked;
      if (description.hidden) input.removeAttribute('aria-describedby');
      else input.setAttribute('aria-describedby', description.id);
    }
    sync(store.get('settings'));
    unsubscribers.push(store.subscribe('settings', sync));
    const row = h('label', { for: id, class: 'rn-settings__switch-row' }, h('span', {}, text), input);
    if (infoLines) {
      return h('div', { class: 'rn-settings__preference rn-settings__preference--info' }, row, ui.info(text, infoLines));
    }
    return h('div', { class: 'rn-settings__preference' }, row, description);
  }

  // 화면 스타일(스포츠·포근, 2026-11-22). 고르면 바로 앱 전체에 입힌다.
  function styleSetting() {
    const buttons = UI_STYLES.map(id => h('button', {
      type: 'button', class: 'rn-seg__item', 'aria-pressed': 'false', 'data-ui-style': id,
      onclick: () => { if (styleOf(store.get('settings')) !== id) { saveStyle(store, id); toast('저장했어요'); } },
    }, UI_STYLE[id].name));
    function sync(prefs) { for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.uiStyle === styleOf(prefs))); }
    sync(store.get('settings'));
    unsubscribers.push(store.subscribe('settings', sync));
    return h('div', { class: 'rn-settings__preference rn-settings__preference--info' },
      h('div', { class: 'rn-settings__style' }, h('span', {}, UI_STYLE.settingTitle),
        h('div', { class: 'rn-seg', role: 'group', 'aria-label': UI_STYLE.settingTitle }, buttons)),
      ui.info(UI_STYLE.settingTitle, UI_STYLE.settingInfo));
  }

  // 지도 자료 받기(2026-11-29): 자동 / 누를 때만 / 끄기. 결과 화면에서 처음 묻는 것과 같은 값을 바꾸는 한곳이다.
  function mapSetting() {
    const under = () => ageGate(store.get('profile')) === 'under';
    const choices = ['auto', 'manual', 'off'];
    const buttons = choices.map(id => h('button', {
      type: 'button', class: 'rn-seg__item', 'aria-pressed': 'false', 'data-map-policy': id,
      onclick: () => {
        const prefs = store.get('settings');
        if (shownMapPolicy(prefs, { underFourteen: under() }) === id && prefs?.mapConsent) return;
        // 자동으로 바꿀 때는 결과 화면에서 묻는 것과 같은 안내를 먼저 보인다(해외로 범위가 간다는 것, Codex 검토 11-29)
        if (id === 'auto' && prefs?.mapConsent !== 'granted') {
          closeSheet?.();
          closeSheet = ui.sheet({
            title: REL.mapAskTitle,
            body: REL.mapAskLines.map(line => h('p', { class: 'rn-info__line' }, line)),
            actions: [
              { label: REL.mapAskLater },
              { label: REL.mapAskYes, cls: 'primary', onclick: () => { setMapPolicy(store, 'auto'); toast('저장했어요'); } },
            ],
          });
          return;
        }
        setMapPolicy(store, id);
        toast('저장했어요');
      },
    }, REL.mapChoices[id]));
    function sync(prefs) {
      const shown = shownMapPolicy(prefs, { underFourteen: under() });
      for (const b of buttons) {
        b.setAttribute('aria-pressed', String(b.dataset.mapPolicy === shown));
        if (b.dataset.mapPolicy !== 'off') b.hidden = under();   // 만 14세 미만은 끄기로만
      }
    }
    sync(store.get('settings'));
    unsubscribers.push(store.subscribe('settings', sync));
    return h('div', { class: 'rn-settings__preference rn-settings__preference--info' },
      h('div', { class: 'rn-settings__style' }, h('span', {}, REL.mapSwitch),
        h('div', { class: 'rn-seg', role: 'group', 'aria-label': REL.mapSwitch }, buttons)),
      ui.info(REL.mapSwitch, REL.mapSwitchHint));
  }

  function musicVolumeSetting() {
    const input = h('input', {
      id: 'rn-setting-music-volume', type: 'range', min: 0, max: 100, step: 5,
      oninput: () => store.set('settings', { ...store.get('settings'), musicVolume: Number(input.value) }),
    });
    function sync(prefs) {
      input.value = musicVolume(prefs);
      input.disabled = prefs?.music === false;
    }
    sync(store.get('settings'));
    unsubscribers.push(store.subscribe('settings', sync));
    return h('label', { for: input.id, class: 'rn-settings__music-volume' }, BACKGROUND_MUSIC.volume, input);
  }

  function confirm(title, body, label, action, trigger, cls = 'primary') {
    closeSheet?.();
    closeSheet = ui.sheet({
      title,
      body: h('p', {}, body),
      actions: [
        { label: '취소', onclick: () => trigger.focus() },
        { label, cls, onclick: action },
      ],
    });
  }

  const warning = sub('집 근처가 보일 수 있어요');
  warning.id = 'rn-settings-route-warning';
  warning.classList.add('rn-settings__warning');
  const BODY_INFO = ['열린 단계 중 원하는 모습으로 그림을 고정해요.', '그림만 고정되고 성장은 그대로 이어져요.'];
  const SOUND_INFO = ['버튼, 성장 반영, 단계 오름, 선물, 메달에 짧은 소리가 나요.', '달리기 기록 중에는 꺼져요.'];
  const VIBRATION_INFO = ['성장 반영, 단계 오름, 배지에 짧게 울려요.', '달리기 기록 중에는 꺼져요.'];
  const largeTextExplanation = sub('화면 글자를 조금 키워요.');
  largeTextExplanation.id = 'rn-settings-large-text-explanation';

  const sampleStatus = h('p', { class: 'rn-sub' });
  const sampleNames = { empty: '처음 쓰는 사람', active: '몇 주 달린 사람' };
  function showSample(app) {
    const name = sampleNames[app?.sample];
    sampleStatus.textContent = name ? `현재는 ‘${name}’ 견본을 쓰고 있어요.` : '선택한 견본 자료가 없어요.';
  }
  const sampleButton = kind => button(sampleNames[kind] + '으로 바꾸기', event => {
    confirm('견본 자료를 바꿀까요?', '이 기기에 저장한 runee 자료를 새 견본 자료로 바꿔요.', '바꾸기', () => {
      loadSample(store, kind, ctx.engine);
      navigate('home');
    }, event.currentTarget);
  }, 'block');

  const includeRoute = h('input', { type: 'checkbox' });
  const exportStatus = h('div');
  async function downloadRecords(event) {
    const moveFocus = exportStatus.contains(event?.currentTarget);
    try {
      const json = JSON.stringify(exportData(store, includeRoute.checked), null, 2);
      const out = await saveJson(`runee-기록요약-${localDateStamp()}.json`, json, { title: 'runee 기록 요약' });
      exportStatus.replaceChildren(out.hint && out.ok ? sub(out.hint) : '');
      if (moveFocus) downloadButton.focus();
    } catch (error) {
      ctx.reportError?.(error, 'export-records');
      const retry = button('다시 시도', downloadRecords);
      exportStatus.replaceChildren(ui.errorBox('파일을 만들지 못했어요', retry));
      if (moveFocus) retry.focus();
    }
  }
  const downloadButton = button('요약 내려받기', downloadRecords, 'block');

  const importer = backupImporter(ctx, 'block');
  const backupRoute = h('input', { type: 'checkbox' });
  const backupStatus = h('div');
  async function downloadBackup() {
    const moveFocus = backupStatus.contains(document.activeElement);
    try {
      const json = JSON.stringify(makeBackup(store, { includeRoute: backupRoute.checked }));
      const out = await saveJson(`runee-백업-${localDateStamp()}.json`, json, { title: 'runee 백업' });
      backupStatus.replaceChildren(out.hint && out.ok ? sub(out.hint) : '');
      if (moveFocus) backupButton.focus();
    } catch (error) {
      ctx.reportError?.(error, 'export-backup');
      const retry = button('다시 시도', downloadBackup);
      backupStatus.replaceChildren(ui.errorBox('백업 파일을 만들지 못했어요', retry));
      if (moveFocus) retry.focus();
    }
  }
  const backupButton = button('백업 파일 만들기', downloadBackup, 'block');

  const erase = button('자료 지우기', event => {
    confirm('자료를 지울까요?', native.isNative() ? REL.erasePhoneConfirm : REL.eraseWebConfirm, '모두 지우기', async () => {
      // 폰 앱: 위치 기록 서비스를 멈추고 기기 안 위치 원본(files/track)을 먼저 지운다(2026-11-25 코드 검수 4)
      try { await nativeGeo()?.discard(); } catch { /* 지우지 못해도 아래 삭제는 계속한다 */ }
      store.clearAll();
      // 다른 방이 저장한 것(지도 조각, 인증 그림 등)도 함께 지운다: 이 주소(origin)의 IndexedDB 전체
      const done = (async () => {
        try {
          const dbs = (await indexedDB.databases?.()) || [];
          await Promise.all(dbs.map(d => new Promise(res => { const r = indexedDB.deleteDatabase(d.name); r.onsuccess = r.onerror = r.onblocked = () => res(); })));
        } catch (e) { /* 지울 수 없으면 건너뜀 */ }
      })();
      done.then(() => { location.hash = '#/onboarding'; location.reload(); });
    }, event.currentTarget);
  }, 'block soft');

  function goToControl(control) {
    control.scrollIntoView({ block: 'center' });
    control.focus({ preventScroll: true });
  }

  const dataUse = section('내 자료는 어디에 있나요',
    h('table', { class: 'rn-settings__data-table' },
      h('thead', {}, h('tr', {},
        h('th', { scope: 'col' }, 'runee가 쓰는 것'),
        h('th', { scope: 'col' }, '쓰지 않는 것'))),
      h('tbody', {}, h('tr', {},
        h('td', {},
          h('p', {}, '내 자료(캐릭터·달린 기록·장비)는 이 기기에만 저장돼요.'),
          h('p', {}, '달린 길도 이 기기에만 있어요. 공유할 때는 출발·도착 근처가 자동으로 가려져요.'),
          h('p', {}, REL.mapData)),
        h('td', {}, '건강 기록을 광고·분석·구매 권유·협찬사 제공에 쓰는 일')))),
    h('div', { class: 'rn-settings__data-actions' },
      button('기록 요약 내려받기', () => goToControl(downloadButton), 'ghost'),
      button('자료 지우기', () => goToControl(erase), 'ghost')));

  const back = button(icon('back'), () => { if (history.length > 1) history.back(); else navigate('records'); }, 'icon');
  back.setAttribute('aria-label', '뒤로 가기');
  const status = h('div', { 'aria-live': 'polite' }, sub('연결 상태를 확인하고 있어요.'));
  // 내 모습 고정(B3 6-5): 지금까지 열린 단계 가운데 고른다. 성장과 단계 이름은 그대로 오른다. 기본은 "자라는 대로".
  function lookLockSection() {
    const wrap = h('div', { class: 'rn-chips', style: { flexWrap: 'wrap' }, role: 'group', 'aria-label': '내 모습 고정' });
    const draw = () => {
      const stage = Math.max(1, store.get('character')?.stage ?? 1);
      const lock = ctx.appearance.read(store).lockStage;
      wrap.replaceChildren(...[null, ...[1, 2, 3, 4, 5].filter(n => n <= stage)].map(n => h('button', {
        type: 'button', class: 'rn-chip', 'aria-pressed': String((lock ?? null) === n),
        onclick: () => { ctx.appearance.setLock(store, n); toast('저장했어요'); draw(); },
      }, n ? `${n}단계 모습` : '성장에 맞춰')));
    };
    draw();
    unsubscribers.push(store.subscribe('character', draw), store.subscribe('appearance', draw));
    return section('내 모습',
      h('div', { class: 'rn-info-row' }, sub('원하는 모습으로 그림을 고정할 수 있어요.'), ui.info('내 모습 고정', BODY_INFO)), wrap);
  }

  // 이름 바꾸기 단축(언제든 무료). 펫 이름도 여기서 바꾼다.
  function renameSheet() {
    const character = store.get('character');
    const pet = ctx.pet.active(store);
    const name = h('input', { type: 'text', class: 'rn-input', maxlength: 10, value: character?.name ?? '', 'aria-label': '캐릭터 이름' });
    const petName = pet ? h('input', { type: 'text', class: 'rn-input', maxlength: 8, value: pet.name ?? '', 'aria-label': '펫 이름' }) : null;
    closeSheet?.();
    closeSheet = ui.sheet({
      title: '이름 바꾸기',
      body: [h('label', { class: 'rn-stack' }, h('span', {}, '캐릭터 이름(1~10자)'), name), petName ? h('label', { class: 'rn-stack' }, h('span', {}, '펫 이름(1~8자)'), petName) : null].filter(Boolean),
      actions: [{ label: '저장', cls: 'primary', onclick: () => {
        const n = name.value.trim();
        if (!n || n.length > 10) { toast('캐릭터 이름은 1~10자로 적어 주세요.'); return false; }
        if (petName) { const bad = ctx.pet.validName(petName.value); if (bad) { toast(bad); return false; } }
        if (character) store.set('character', { ...store.get('character'), name: n });
        if (petName) ctx.pet.rename(store, petName.value);
        toast('저장했어요');
      } }, { label: '취소' }],
    });
  }

  // 판 번호: 폰 앱은 빌드마다 올라가는 번호·시각, 웹은 "웹 판"
  const buildLine = h('p', { class: 'rn-cap' }, `runee 시험판 ${APP_VERSION}`);
  readBuildInfo().then(info => { if (mounted) buildLine.textContent = `runee 시험판 ${APP_VERSION} · ${buildLabel(info)}`; });

  // 약관·처리방침 링크와 문의 연락처: 주소·메일은 core/release.js에서 채운다. 비어 있으면 "준비 중".
  function legalSection() {
    const row = (label, url, hrefMail) => {
      const ready = Boolean(url);
      return ready ? button(label, () => { if (!openLink(hrefMail ? 'mailto:' + url : url)) toast(REL.openFail); }, 'block')
        : h('div', { class: 'rn-between' }, h('span', {}, label), ui.soon(REL.soon));
    };
    return section(REL.legalTitle, row(REL.privacy, LEGAL.privacyUrl), row(REL.terms, LEGAL.termsUrl), row(REL.contact, LEGAL.contactEmail, true),
      LEGAL.privacyUrl ? null : sub(REL.legalNote));
  }

  // 심사자용 견본: 빌드 번호 줄을 7번 누르면 맨 아래에 열린다(보통 이용자에게는 보이지 않는다)
  const reviewHolder = h('div');
  function openReview() {
    reviewHolder.replaceChildren(section(REL.reviewTitle, sub(friendsCode(store) ? REL.reviewHint : REL.reviewHintBasic),
      button(REL.reviewRuns, event => confirm(REL.reviewRuns, REL.reviewRunsConfirm, '바꾸기', () => { loadSample(store, 'active', ctx.engine); navigate('home'); }, event.currentTarget), 'block'),
      friendsCode(store) ? button(REL.reviewFriend, () => { addSampleFriend(store); toast(REL.reviewFriendDone); }, 'block') : null));
    toast(REL.reviewOpened);
  }
  let buildTaps = 0;
  buildLine.addEventListener('click', () => { buildTaps += 1; if (buildTaps === 7) openReview(); });

  // 문제 보내기: 진단 파일(빌드 번호·폰 기종·안드로이드·웹뷰 버전·화면 크기·최근 오류·헬스 가져오기 요약)을 보여 주고, 확인하면 공유 창(웹은 내려받기)으로 보낸다.
  // 건강 기록 내용·달린 길·이름은 넣지 않는다(core/diagnostics.js).
  const reportStatus = h('div', { 'aria-live': 'polite' });
  async function openReport() {
    try {
      const diag = await buildDiagnostics({ runs: store.get('runs', []) });
      const usage = store.usage?.();
      if (usage) diag.storage = { chars: usage.chars, limit: usage.limit };
      diag.trial = trialStats.summary(store);   // 비공개 시험 숫자(옷 바꾸기·입어 보기·세트 값표 누름 등, 개인 자료 없음)
      const json = JSON.stringify(diag, null, 2);
      closeSheet?.();
      closeSheet = ui.sheet({
        title: '이 내용을 보낼까요?',
        body: [
          h('p', {}, '아래 내용만 파일로 보내요. 건강 기록 내용, 달린 길, 이름은 들어 있지 않아요.'),
          h('pre', { class: 'rn-settings__report', tabindex: '0' }, json),
        ],
        actions: [
          { label: '취소' },
          { label: '보내기', cls: 'primary', onclick: async () => {
            try {
              const out = await saveJson(`runee-문제보고-${localDateStamp()}.json`, json, { title: 'runee 문제 보고' });
              reportStatus.replaceChildren(out.ok ? sub(out.hint ?? '파일을 만들었어요.') : '');
            } catch (error) {
              ctx.reportError?.(error, 'send-report');
              reportStatus.replaceChildren(ui.errorBox('진단 파일을 보내지 못했어요', button('다시 시도', openReport)));
            }
          } },
        ],
      });
    } catch (error) {
      ctx.reportError?.(error, 'open-report');
      reportStatus.replaceChildren(ui.errorBox('진단 내용을 만들지 못했어요', button('다시 시도', openReport)));
    }
  }

  const page = h('div', { class: 'rn-page rn-settings' },
    h('div', { class: 'rn-settings__header' }, back, ui.header('설정')),
    dataUse,
    section('권한 안내',
      h('h3', { class: 'rn-settings__subhead' }, '필수'),
      h('ul', { class: 'rn-settings__permissions' },
        permissionRow('달린 기록 읽기', '헬스 커넥트에서 달린 기록을 읽어요(폰 앱).', requiredStatus)),
      h('h3', { class: 'rn-settings__subhead' }, '선택'),
      optionalPermissions,
      h('div', { class: 'rn-info-row' }, sub('선택 권한을 거부해도 앱을 계속 쓸 수 있어요.'),
        ui.info('권한 안내', ['위치는 처음 위치 기록 때, 사진은 처음 인증 저장 때 물어요.', '심박·알림은 폰 앱에서 물어요.', '필수 권한은 달린 기록 읽기 하나예요. 폰 앱에서 물어요.'])),
      null),
    section('알림·성장 안내',
      settingSwitch('loadNotices', RUN_NOTICE.setting, true, null, RUN_NOTICE.info),
      settingSwitch('vibration', '진동', true, null, VIBRATION_INFO),
      settingSwitch('sound', '효과음', true, null, SOUND_INFO),
      settingSwitch('music', BACKGROUND_MUSIC.label, true, null, BACKGROUND_MUSIC.info),
      musicVolumeSetting()),
    section('인증·달린 길',
      settingSwitch('hideRouteEnds', '공유할 때 출발·도착 구간 가리기', true, warning),
      settingSwitch('showPlaceName', '인증에 장소 이름 넣기', false),
      mapDownloadsOn() ? mapSetting() : null),
    section('화면', styleSetting(), settingSwitch('largeText', '글자 크게', false, largeTextExplanation),
      settingSwitch('showMedalMark', '메달·칭호·테두리 표시', true, null, ['이름 옆 메달 표지·칭호·캐릭터 테두리를 보여요.', '끄면 화면에서만 숨겨요.'])),
    lookLockSection(),
    section('캐릭터',
      button('이름 바꾸기', renameSheet, 'block'),
      button('캐릭터 다시 만들기', () => navigate('onboarding', { redo: '1' }), 'block')),
    // 그림체는 T5로 확정(2026-11-19 본기지). 고를 묶음이 둘 이상일 때만 이 칸을 보인다.
    (ctx.character?.artPacks?.length > 1) ? section('그림체 미리보기', artPackPicker(),
      sub('고르는 중인 그림체를 미리 보는 기능이에요. 일부 그림은 지금 그림체로 보일 수 있어요.')) : null,
    section('견본 자료(시연용)', sampleStatus, sampleButton('empty'), sampleButton('active')),
    section('기록 요약 내려받기',
      sub('읽기 쉽게 정리한 기록 파일이에요. 전체를 옮기려면 "자료 옮기기"를 써요.'),
      h('label', { class: 'rn-settings__export-option' }, includeRoute, '달린 길(위치 좌표)도 넣기'),
      downloadButton, exportStatus,
      sub('달린 길은 이 기기에만 저장돼요.')),
    section('자료 옮기기',
      sub(BACKUP_WARNING),
      h('label', { class: 'rn-settings__export-option' }, backupRoute, '달린 길도 넣기'),
      backupButton, backupStatus, importer.element),
    section('자료 지우기', sub(native.isNative() ? REL.erasePhone : REL.eraseWeb), erase),
    section('계정',
      sub('지금은 계정이 없고 자료가 이 기기에만 있어요.'),
      h('h3', { class: 'rn-settings__subhead' }, '계정 삭제'),
      button('자료 지우기로 가기', () => goToControl(erase), 'block'),
      sub('계정이 생기면 웹에서도 삭제를 요청할 수 있어요. 지금은 위의 자료 지우기로 모두 지워요.')),
    section('시험판 안내',
      sub('개발 중인 시험판이에요. 결제·온라인 대회·알림·계정은 준비 중이에요.')),
    section('개발 연결 상태', status, buildLine),
    section('문제 보내기',
      sub('앱이 잘 안 될 때 진단 파일을 만들어 보낼 수 있어요. 보내기 전에 내용을 먼저 보여 줘요.'),
      button('문제 보내기', openReport, 'block'), reportStatus),
    legalSection(),
    reviewHolder,
    // 위치 방식 시험 스위치: 시험판(RELEASE 아님)에서만 보인다. 서비스가 다음 달리기부터 읽는다.
    RELEASE ? null : locationModeSection(),
    // 단계별 달리기 비교(2026-11-27, 개발·시험용): 시험판에서만. 내 러너의 1·3·5단계 달리기를 나란히 본다(자료는 안 바뀜)
    RELEASE || !ctx.character?.render ? null : section('단계별 달리기 비교', sub('개발·시험용이에요. 내 러너 모습 그대로 1·3·5단계 달리기를 나란히 봐요.'), button('나란히 보기', () => { closeStages?.(); closeStages = openRunStages(ctx); }, 'block')),
    // 개발용 칸: 기본으로는 보이지 않는다(주소에 ?dev=1 이 있거나 2차 펫이 이미 켜져 있을 때만). 2차 펫 스위치는 core/features.js.
    ctx.features?.showDevPanel(store) ? section('개발용', sub('2차(러닝 조끼, 한정 스킨, 숨은 배지)는 지인 시험 1차 뒤에 열려요. 확인용 스위치예요.'),
      button(ctx.features.petsPhase2(store) ? '2차 끄기' : '2차 켜기', () => { ctx.features.setPetsPhase2(store, !ctx.features.petsPhase2(store)); toast(ctx.features.petsPhase2(store) ? '2차를 켰어요' : '2차를 껐어요'); ctx.reload(); }, 'block'),
      h('p', { class: 'rn-cap' }, ctx.features.petsPhase2(store) ? '지금: 켜짐' : '지금: 꺼짐')) : null);

  let closeStages = null;
  function locationModeSection() {
    const mode = () => (store.get('settings')?.locationMode === 'gps' ? 'gps' : 'auto');
    const now = h('p', { class: 'rn-cap', role: 'status' }, TRACK.modeNow(mode()));
    const pick = value => () => { store.set('settings', { ...(store.get('settings') ?? {}), locationMode: value }); now.textContent = TRACK.modeNow(mode()); toast(TRACK.modeSaved); };
    return section(TRACK.modeTitle, sub(TRACK.modeBody), button(TRACK.modeAuto, pick('auto'), 'block'), button(TRACK.modeGps, pick('gps'), 'block'), now);
  }

  container.replaceChildren(page);
  showSample(store.get('app'));
  showPermissions();
  unsubscribers.push(store.subscribe('app', showSample), store.subscribe('settings', showPermissions));

  async function showModuleStatus() {
    try {
      const entries = Object.entries(await ctx.refreshModuleStatus() ?? {});
      if (!mounted) return;
      const rows = entries.map(([name, state]) => h('tr', {},
        h('th', { scope: 'row' }, name), h('td', {}, state)));
      status.replaceChildren(rows.length ? h('table', {
        class: 'rn-settings__module-table', 'aria-label': '개발 연결 상태',
      }, h('tbody', {}, rows)) : sub('표시할 연결 상태가 없어요.'));
    } catch {
      if (mounted) status.replaceChildren(ui.errorBox('연결 상태를 확인하지 못했어요',
        button('다시 시도', showModuleStatus)));
    }
  }
  showModuleStatus();

  return {
    unmount() {
      mounted = false;
      importer.dispose();
      closeSheet?.();
      closeStages?.();
      for (const unsubscribe of unsubscribers) unsubscribe();
    },
  };
}
