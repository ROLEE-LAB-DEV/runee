import { loadSample } from '../core/sample.js';

const PERMISSIONS = [
  ['route', '경로', '달린 길을 지도와 인증 그림에 넣어요.'],
  ['heartRate', '심박', '달리기 강도를 추정할 때 써요.'],
  ['photo', '사진', '인증 그림을 사진으로 꾸며요.'],
  ['notifications', '알림', '앱 소식을 받을 수 있어요.'],
];
const EXPORT_KEYS = ['app', 'character', 'body', 'runs', 'inventory', 'wallet', 'goals', 'pets', 'certs', 'battles', 'history', 'settings'];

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
      h('p', { class: 'rn-cap' }, description),
      h('p', { class: 'rn-cap' }, '그 기능을 처음 쓸 때 물어요'));
  }

  const requiredStatus = button(soon(), () => toast('헬스 커넥트 연결은 준비 중이에요.'), 'ghost');
  requiredStatus.classList.add('rn-settings__soon-button');
  const optionalPermissions = h('ul', { class: 'rn-settings__permissions' });
  function showPermissions(prefs) {
    const asked = prefs?.permissionsAsked;
    optionalPermissions.replaceChildren(...PERMISSIONS.map(([key, title, description]) =>
      permissionRow(title, description, ui.badge(asked?.[key] === true ? '허락했어요(견본)' : '아직 묻지 않았어요'))));
  }

  function settingSwitch(key, text, defaultValue, description) {
    const read = prefs => prefs?.[key] ?? defaultValue;
    const id = 'rn-setting-' + key;
    const input = h('input', {
      id, type: 'checkbox', class: 'rn-switch', role: 'switch',
      onchange: () => {
        store.set('settings', { ...store.get('settings'), [key]: input.checked });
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
    return h('div', { class: 'rn-settings__preference' },
      h('label', { for: id, class: 'rn-settings__switch-row' }, h('span', {}, text), input), description);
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
  const bodyExplanation = sub('끄면 캐릭터가 내가 고른 체형의 처음 모습(1단계)으로 보여요. 능력치와 성장은 그대로예요.');
  bodyExplanation.id = 'rn-settings-body-explanation';
  const loadNoticeExplanation = sub('내 최근 기록만 기준으로 해요. 건강을 판단하지 않아요. 최근 기록이 쌓인 뒤부터 보여요.');
  loadNoticeExplanation.id = 'rn-settings-load-notices-explanation';
  const vibrationExplanation = sub('성장 반영·외형 단계가 오를 때·훈장을 얻을 때 짧게 울려요.');
  vibrationExplanation.id = 'rn-settings-vibration-explanation';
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
  function downloadRecords(event) {
    let url;
    let link;
    try {
      const json = JSON.stringify(exportData(store, includeRoute.checked), null, 2);
      url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
      link = h('a', { href: url, download: `runee-내기록-${localDateStamp()}.json`, hidden: true });
      document.body.append(link);
      link.click();
      if (exportStatus.contains(event.currentTarget)) downloadButton.focus();
      exportStatus.replaceChildren();
    } catch {
      const retry = button('다시 시도', downloadRecords);
      const moveFocus = exportStatus.contains(event.currentTarget);
      exportStatus.replaceChildren(ui.errorBox('파일을 만들지 못했어요', retry));
      if (moveFocus) retry.focus();
    } finally {
      link?.remove();
      if (url) setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }
  const downloadButton = button('내려받기', downloadRecords, 'block');

  const erase = button('자료 지우기', event => {
    confirm('자료를 지울까요?', '이 브라우저에 저장한 runee 자료를 모두 지워요. 되돌릴 수 없어요.', '모두 지우기', () => {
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
          h('p', {}, '내 자료(캐릭터, 달린 기록, 장비)는 이 기기 안에만 저장돼요. 서버로 보내지 않아요.'),
          h('p', {}, '경로는 이 기기 안에서 다뤄요. 공유할 때 출발·도착 근처는 기본으로 가려져요.'),
          h('p', {}, '동의했을 때만 지도 조각을 바깥에서 받아 와요. 이 근처 범위가 지도 서버에 전달돼요.')),
        h('td', {}, '건강 기록은 광고·분석·협찬에 쓰지 않아요.')))),
    h('div', { class: 'rn-settings__data-actions' },
      button('내 기록 내려받기', () => goToControl(downloadButton), 'ghost'),
      button('자료 지우기', () => goToControl(erase), 'ghost')));

  const back = button(icon('back'), () => { if (history.length > 1) history.back(); else navigate('records'); }, 'icon');
  back.setAttribute('aria-label', '뒤로 가기');
  const status = h('div', { 'aria-live': 'polite' }, sub('연결 상태를 확인하고 있어요.'));
  const page = h('div', { class: 'rn-page rn-settings' },
    h('div', { class: 'rn-settings__header' }, back, ui.header('설정')),
    dataUse,
    section('권한 안내',
      h('h3', { class: 'rn-settings__subhead' }, '필수'),
      h('ul', { class: 'rn-settings__permissions' },
        permissionRow('달린 기록 읽기', '안드로이드의 헬스 커넥트에서 달린 기록을 읽을 예정이에요(준비 중). 지금은 견본 기록과 파일만 쓸 수 있어요.', requiredStatus)),
      h('h3', { class: 'rn-settings__subhead' }, '선택'),
      optionalPermissions,
      sub('알림과 건강 권한은 첫 달리기를 본 뒤에 처음 물어요.'),
      sub('선택 권한을 거부해도 앱을 계속 쓸 수 있어요.'),
      note('건강 기록은 광고, 구매 권유, 협찬사 제공에 쓰지 않아요.', 'shield')),
    section('알림·성장 안내',
      settingSwitch('loadNotices', '평소보다 많이 달렸을 때 알려 줘요(내 최근 기록과 견줘요)', true, loadNoticeExplanation),
      settingSwitch('vibration', '진동', true, vibrationExplanation)),
    section('인증·경로',
      settingSwitch('hideRouteEnds', '공유할 때 출발·도착 구간 가리기', true, warning),
      settingSwitch('showPlaceName', '인증 그림에 장소 이름 넣기', false)),
    section('화면', settingSwitch('largeText', '글자 크게', false, largeTextExplanation)),
    section('몸 변화 표현',
      settingSwitch('bodyChangeVisible', '몸 변화 표현 보이기', true, bodyExplanation)),
    section('캐릭터',
      button('캐릭터 다시 만들기', () => navigate('onboarding', { redo: '1' }), 'block')),
    // 그림체는 T5로 확정(2026-11-19 본기지). 고를 묶음이 둘 이상일 때만 이 칸을 보인다.
    (ctx.character?.artPacks?.length > 1) ? section('그림체 미리보기', artPackPicker(),
      sub('고르는 중인 그림체를 미리 보는 기능이에요. 일부 그림은 지금 그림체로 보일 수 있어요.')) : null,
    section('견본 자료(시연용)', sampleStatus, sampleButton('empty'), sampleButton('active')),
    section('내 기록 내려받기',
      h('label', { class: 'rn-settings__export-option' }, includeRoute, '경로 좌표도 포함'),
      downloadButton, exportStatus,
      sub('내 기록은 언제든 이렇게 가져갈 수 있어요. 경로는 이 기기 안에서만 다뤄요.')),
    section('자료 지우기', sub('이 브라우저에 저장한 runee 자료를 모두 지워요.'), erase),
    section('계정',
      sub('지금은 계정이 없고 자료가 이 기기에만 있어요.'),
      h('h3', { class: 'rn-settings__subhead' }, '계정 삭제'),
      button('앱 안에서 자료 지우기로 가기', () => goToControl(erase), 'block'),
      button(['웹에서 계정 삭제 요청', soon()], () => toast('웹에서 계정 삭제 요청은 준비 중이에요.'), 'block')),
    section('설명용 시안 안내',
      sub('지금 앱은 개발 중인 설명용 시안이에요. 결제, 서버 대회, 헬스 커넥트 연결, 계정은 준비 중이고 견본 기록이 들어 있어요.')),
    section('개발 연결 상태', status, h('p', { class: 'rn-cap' }, 'runee 시안 v0')));

  container.replaceChildren(page);
  showSample(store.get('app'));
  showPermissions(store.get('settings'));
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
      closeSheet?.();
      for (const unsubscribe of unsubscribers) unsubscribe();
    },
  };
}
