// 정식 판을 처음 켠 날부터 폰 교체와 삭제까지. 앱 저장값은 읽기만 한다.
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import { withBrowser, until } from './browser.mjs';
import { firstLine, md, monitor, publicEdition, external } from './lib.mjs';
import { installFakePhone, clearCalls, readCalls } from './fake-phone.mjs';
import { findControl } from './flow.mjs';

const { values } = parseArgs({ options: {
  width: { type: 'string', default: '412' }, out: { type: 'string' }, shots: { type: 'boolean' },
} });
if (!['360', '412'].includes(values.width)) throw new Error('--width는 360 또는 412예요.');
const width = Number(values.width), height = width === 360 ? 780 : 915;
const repo = fileURLToPath(new URL('../../', import.meta.url));
const out = resolve(values.out ?? join(repo, 'tools/smoke/결과/리허설-' + width));
await mkdir(out, { recursive: true });
const rows = ['처음 설정', '첫 달리기와 몸 변화', '인증 공유와 저장', '펫과 선물함', '대결', '옷장과 상점', '백업과 복원', '자료 지우기']
  .map((name, i) => ({ name: `${i + 1}. ${name}`, errors: [], requests: new Set(), issues: [] }));
const log = [], notes = [];
let current = rows[0];
const problem = msg => current.issues.push(msg);
const check = (ok, msg) => { if (!ok) problem(msg); };
const abort = new AbortController();
const interrupt = () => abort.abort(new Error('실행 중단'));
const json = JSON.stringify;

// 첫 세 번 행사 기간. 시각은 문서를 다시 열 때마다 정하고 초는 보통 속도로 흐른다.
function phoneDay(day, fresh) {
  if (location.protocol !== 'http:') return;
  const Real = Date;
  const offset = Real.parse(`2027-02-${day}T20:30:00+09:00`) - Real.now();
  window.Date = class extends Real {
    static now() { return Real.now() + offset; }
    constructor(...args) { super(...(args.length ? args : [Date.now()])); }
  };
  // 앱이 새 폰에서도 빈 저장 칸을 만들기 전에 확인한다.
  window.__beforeApp = Object.keys(localStorage);
  window.__beforeDbs = indexedDB.databases();
  const workouts = fresh ? [] : ['08', '10', '12'].filter(d => d <= day).map(d => ({
    platformId: 'run-' + d, workoutType: 'running', sourceName: 'Samsung Health', recordingMethod: 'active',
    startDate: `2027-02-${d}T19:40:00+09:00`, endDate: `2027-02-${d}T20:12:00+09:00`,
    duration: 1920, totalDistance: 5100,
  }));
  sessionStorage.setItem('__fakeWorkouts', JSON.stringify(workouts));
  // 가짜 폰에서 공유하는 원본을 잡는다. 백업은 파일로 남기지 않는다.
  const fs = Capacitor.registerPlugin('Filesystem');
  const write = fs.writeFile.bind(fs);
  fs.writeFile = async options => {
    const result = await write(options);
    if (options.directory === 'CACHE') window.__file = { uri: result.uri, data: options.data, path: options.path };
    return result;
  };
}

function screenInfo() {
  const modal = [...document.querySelectorAll('dialog[open], .rn-sheet')].filter(e => e.getClientRects().length).at(-1);
  const root = modal ?? document.body;
  const fields = [...root.querySelectorAll('input,textarea')].filter(e => e.getClientRects().length && e.placeholder && !e.value);
  // 크롬의 innerText에는 접힌 생년월일 목록도 들어간다. 지금 보이는 값만 남긴다.
  let text = root.innerText;
  for (const select of root.querySelectorAll('select')) {
    const options = [...select.options].map(o => o.textContent).join('\n');
    text = text.replace(options, select.selectedOptions[0]?.textContent ?? '');
  }
  return {
    text: [text, ...fields.map(e => e.placeholder)].join('\n').replace(/\n{2,}/g, '\n').trim(),
    width: innerWidth, overflow: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth,
    modalOverflow: modal ? modal.scrollWidth - modal.clientWidth : 0,
    error: document.querySelector('.rn-err')?.innerText,
  };
}

function saved() {
  const s = window.runee.store;
  const runs = s.get('runs') ?? [];
  return {
    단계: s.get('body')?.stage, 모습: s.get('character')?.stage,
    기록: runs.length, 반영: runs.filter(r => r.applied).length, 땀방울: s.get('wallet')?.sweat,
    완주선물: s.get('gifts'), 선물함: s.get('inbox')?.entries,
    보관함: (s.get('inventory') ?? []).map(i => i.id).sort(), 펫: s.get('pets')?.active,
  };
}

const devWord = /\b(?:undefined|NaN|null|TODO)\b|\[object|준비\s*중|시험\s*판|테스터|\b(?:[a-z]{4,}|[A-Z]+_[A-Z_]+|[a-z]+[A-Z][a-zA-Z0-9]*|[a-zA-Z][a-zA-Z0-9]*(?:[._-][a-zA-Z][a-zA-Z0-9]*)+)\b/;
const route = id => `document.body?.dataset.route === ${json(id)} && !!document.querySelector('#screen .rn-mount > *')`;
const exists = selector => `!!document.querySelector(${json(selector)})?.getClientRects().length`;
const button = (name, scope = 'body', press = false) => `(${findControl})(${json(name)}, ${json(scope)}, ${press})`;
const store = key => `window.runee.store.get(${json(key)})`;
const sheet = '.rn-sheet';
const moment = 'dialog.j4-moment[open]';
const progress = "document.querySelector('.rn-onboarding__dots')?.getAttribute('aria-label')";

async function rehearse(page, browser, url) {
  const events = monitor(page);
  events.begin(current);
  let chooser;
  const onEvent = page.onEvent;
  page.onEvent = (method, data) => {
    if (method === 'Page.fileChooserOpened') chooser = data;
    const count = external.urls.length;
    onEvent(method, data);
    if (external.urls.length > count && data.request.url !== 'about:blank') problem('앱 밖 요청 · ' + data.request.url);
  };
  await Promise.all(['Page', 'Runtime', 'Log', 'Network'].map(d => page.send(d + '.enable')));
  await publicEdition(page);
  await page.send('Emulation.setTimezoneOverride', { timezoneId: 'Asia/Seoul' });
  await installFakePhone(page);
  let clock;
  const day = async (date, fresh = false) => {
    if (clock) await page.send('Page.removeScriptToEvaluateOnNewDocument', clock);
    clock = await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `(${phoneDay})(${json(date)}, ${fresh})` });
  };
  const read = expr => page.eval(expr);
  const state = () => read(`(${saved})()`);
  const wait = (expr, label) => until(async () => {
    try { return await read(expr); }
    catch (error) {
      if (/context was destroyed|Cannot find context/i.test(error.message)) return false;
      throw error;
    }
  }, label, 8000);
  const click = (name, scope) => wait(button(name, scope, true), `‘${name}’ 단추`);
  const press = selector => wait(`(() => {
    const b = document.querySelector(${json(selector)});
    if (!b?.getClientRects().length || b.matches(':disabled, [aria-disabled=true]')) return false;
    b.scrollIntoView({ block: 'center' }); b.click(); return true;
  })()`, selector);
  const inspect = async (name, ms) => {
    const info = await read(`(${screenInfo})()`);
    log.push(`\n## ${name}${ms == null ? '' : ' · ' + ms + 'ms'}\n${info.text}\n`);
    if (ms > 3000) problem(`${name} · 화면이 뜨기까지 ${ms}ms`);
    if (info.error) problem(name + ' · ' + info.error);
    check(info.width === width, `${name} · 화면 폭 ${info.width}px`);
    const extra = Math.max(info.overflow, info.modalOverflow);
    if (extra > 0) problem(`${name} · 가로 넘침 ${extra}px`);
    for (const line of new Set(info.text.split('\n'))) if (devWord.test(line)) problem(`${name} · 화면 글 “${line}”`);
    return info.text;
  };
  // 대기·캡처 시간과 화면 전환 시간을 구분한다. 다음 화면의 고유 요소가 떠야 통과.
  const show = async (name, action, ready) => {
    const start = performance.now();
    await action();
    await wait(ready, name);
    await read('new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))');
    const ms = Math.round(performance.now() - start);
    return inspect(name, ms);
  };
  const go = (id, name, scope = '#tabs') => show(name, () => click(name, scope), route(id));
  const shot = async () => {
    if (!values.shots || current.image) return;
    await delay(350);
    const file = `0${rows.indexOf(current) + 1}.jpg`;
    const { data } = await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 80, captureBeyondViewport: false });
    await writeFile(join(out, file), Buffer.from(data, 'base64'));
    current.image = file;
  };
  const step = async (n, work) => {
    current = rows[n - 1];
    events.begin(current);
    log.push('\n# ' + current.name);
    const start = performance.now();
    try {
      await work();
      await events.settle();
      await shot();
      current.done = true;
    } catch (error) {
      problem('막힘 · ' + firstLine(error.message));
      await inspect('멈춘 화면').catch(() => {});
      await shot().catch(() => {});
    } finally {
      current.ms = Math.round(performance.now() - start);
      console.log(current.name, current.ms + 'ms', ...current.issues);
    }
    abort.signal.throwIfAborted();
    if (!current.done && [1, 7].includes(n)) throw new Error('다음 단계에 필요한 자료 없음');
  };

  const navigate = () => page.send('Page.navigate', { url });
  const level = async selector => Number(await read(`document.querySelector(${json(selector)})?.innerText.match(/([0-9]+)단계/)?.[1]`));
  const homeLevel = () => level('.home-stage-level');
  const input = (selector, value) => read(`(() => {
    const el = document.querySelector(${json(selector)}); el.value = ${json(value)};
    el.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  const closeMoment = name => show(name, () => click('닫기', moment + ' .j4-moment-actions'),
    `!${exists(moment)} && ${exists('.home-stage-level')}`);
  const apply = name => show(name, () => click('성장에 반영하기', '#screen'), exists(moment + ' .j4-moment-actions'));
  const home = async () => {
    if (!await read(route('home'))) await go('home', '홈');
  };
  const settings = async () => {
    await home();
    await go('settings', '설정', '#screen');
    await show('자료 관리', () => press('.rn-settings__more summary'), exists('.rn-settings__more[open]'));
  };

  await step(1, async () => {
    await day('08');
    await show('처음 열기', navigate, `${route('onboarding')} && ${progress}`);
    const ok = await read(`(async () => !(await import('./core/tester-edition.js')).TESTER_EDITION &&
      (await import('./core/release-flag.js')).RELEASE && Capacitor.getPlatform() === 'android' &&
      new Date().getTimezoneOffset() === -540 && !window.__beforeApp.length)()`);
    check(ok, '정식 판·안드로이드·한국 시각·빈 프로필 설정 확인 실패');
    let answers = 0;
    for (let i = 1; i <= 20; i++) {
      const previous = await read(progress);
      if (await read(button('홈으로', '.rn-onboarding'))) break;
      if (await read(exists('#rn-onboarding-name'))) await input('#rn-onboarding-name', '강변러너');
      if (await read(exists('.rn-friends__birth-row select'))) {
        await read(`[...document.querySelectorAll('.rn-friends__birth-row select')].forEach((s,i) => {
          s.value = ['1995','5','5'][i]; s.dispatchEvent(new Event('change', { bubbles: true }));
        })`);
      }
      const answer = '.rn-onboarding [role=group] button.rn-choice:not(.rn-onboarding__picture-choice)';
      if (await read(exists(answer))) {
        await press(answers === 0 ? answer + ':nth-child(3)' : answer);
        answers++;
      }
      if (await read(exists('button[data-build=a]'))) {
        await press('button[data-build=a]');
        await show('체형 고르기', () => press('#rn-onboarding-tab-bodyType'), exists('#rn-onboarding-tab-bodyType[aria-selected=true]'));
        await press('#rn-onboarding-tab-panel .rn-onboarding__picture-choice');
        await shot();
        for (const [tab, name] of [['runner', '러너'], ['colors', '머리색'], ['height', '키']]) {
          const id = '#rn-onboarding-tab-' + tab;
          const choice = '#rn-onboarding-tab-panel button[aria-pressed]:enabled';
          await show(name, () => press(id), exists(id + '[aria-selected=true]') + ' && ' + exists(choice));
          await press(choice);
          await wait(exists(choice + '[aria-pressed=true]'), name + ' 선택');
        }
      }
      const health = '평소 달리기 수준 알아보기';
      if (await read(button(health))) {
        await show('헬스 커넥트 안내', () => click(health), button('계속', sheet));
        const imported = await show('가져온 기록', () => click('계속', sheet),
          `${store('runs')}?.length === 1 && !${exists(sheet)}`);
        check(imported.includes('기록 1개를 가져왔어요'), '가져온 기록 수가 화면과 다름');
      }
      await delay(320); // 처음 설정의 연속 누름 방지
      await show('처음 설정 ' + (i + 1), () => press('.rn-onboarding footer button'),
        `${progress} && ${progress} !== ${json(previous)}`);
    }
    check(answers === 3 && await read(`${store('character')}?.name === '강변러너' && ${store('app')}?.onboarded`), '이름·설문 세 문항·캐릭터 저장 확인 실패');
    await show('첫 홈', () => click('홈으로'), button('성장에 반영하기'));
    check(await homeLevel() === 1, '첫 달리기 전 홈이 1단계가 아님');
  });

  await step(2, async () => {
    const runs = await read(store('runs'));
    check(runs.length === 1 && runs[0].source === 'health' && !runs[0].applied && runs[0].distanceM === 5100 &&
      (await readCalls(page)).some(c => c.plugin === 'Health' && c.method === 'queryWorkouts'), '헬스 커넥트 첫 기록 불일치');
    await apply('첫 달리기 결과');
    await wait(exists('[data-look-compare=first]'), '처음과 지금 비교 장면');
    await events.settle();
    await shot();
    await closeMoment('반영 뒤 홈');
    const before = await homeLevel();
    await go('growth', '캐릭터');
    const growth = await level('.rn-growth__identity .rn-badge');
    const s = await state();
    notes.push(`첫 달리기 뒤 홈 ${before}단계, 성장 ${growth}단계, 저장 ${s.단계}단계`);
    check(s.반영 === 1 && [before, growth, s.단계, s.모습].every(n => n === 2), notes.at(-1) + ' · 첫 기록은 2단계여야 함');
    await home();
  });

  async function sendFile(name, type) {
    await clearCalls(page);
    await read('delete window.__file');
    const sent = "JSON.parse(sessionStorage.getItem('__phoneCalls') || '[]').some(c => c.plugin === 'Share' && c.method === 'share')";
    await show(name, () => click(name), `${button('계속', sheet)} || ${sent}`);
    if (await read(button('계속', sheet))) await show(name + ' 확인', () => click('계속', sheet), sent);
    const calls = await readCalls(page);
    const share = calls.find(c => c.plugin === 'Share' && c.method === 'share');
    const file = await read('window.__file');
    if (!file?.data || share?.info.files !== 1 || file.uri !== share.info.first || !file.path.endsWith('.' + type)) {
      throw new Error(name + ' · 공유 창에 보낸 파일 확인 실패 ' + file?.path);
    }
    const bytes = Buffer.from(file.data, 'base64');
    if (type === 'png' && !bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) throw new Error('PNG 그림 확인 실패');
    notes.push(`${name} · 공유 창에 ${type} 1개 (${bytes.length}바이트)`);
    return bytes;
  }

  await step(3, async () => {
    await home();
    await go('run', '달리기');
    await show('인증 만들기', () => click('인증 만들기', '#screen'), `${route('share')} && ${button('공유하기')}`);
    if (await read(exists('.j4-confirm input'))) await press('.j4-confirm input');
    await wait(button('공유하기'), '인증 그림 완성');
    await inspect('인증 미리보기');
    await shot();
    await sendFile('공유하기', 'png');
    await writeFile(join(out, '인증.png'), await sendFile('저장', 'png'));
    await show('인증 닫기', () => click('오늘의 훈련으로'), route('run'));
    await home();
  });

  async function meet() {
    await show('펫 만나기', () => click('만나러 가기'), exists('.pm__choice'));
    await show('친구 이름', () => press('.pm__choice'), exists('input[aria-label="친구 이름"]'));
    await input('input[aria-label="친구 이름"]', '보리');
    await show('역할', () => click('다음', sheet), exists('.rn-sheet [role=radio]'));
    await press('.rn-sheet [role=radio]');
    await show('함께 달릴 친구', () => click('다음', sheet), button('함께 달려요'));
    await show('펫 선택 완료', () => click('함께 달려요'), `!${exists(sheet)} && !!${store('pets')}?.active`);
  }

  await step(4, async () => {
    // 앱을 다시 열 때의 자동 가져오기. 출시 기념 선물은 서로 다른 세 날에 달려야 한다.
    for (const [dayNo, count] of [['10', 2], ['12', 3]]) {
      await day(dayNo);
      await page.send('Page.navigate', { url: 'about:blank' });
      await show(count + '번째 기록', navigate, `${route('home')} && ${button('성장에 반영하기')}`);
      await apply(count + '번째 결과');
      if (count === 2) await meet();
      await closeMoment('홈으로');
      check((await state()).반영 === count, count + '번째 기록 반영 불일치');
    }
    await show('선물함', () => press('.home-gift-btn'), route('inbox'));
    await show('행사 선물 받기', () => click('받기', '.rn-inbox__gift'), exists('.rn-inbox__done'));
    const s = await state();
    check(s.보관함.includes('outfit-dawn-slate') && !await read(button('받기', '.rn-inbox__gift')), '행사 선물 받기 실패');
    await home();
    const all = await read("document.querySelector('.gift-card button')?.textContent.trim()");
    if (!all?.startsWith('모두 열기')) throw new Error('완주 선물 모두 열기 단추 없음');
    await show('완주 선물 모두 열기', () => click(all), exists('[data-open-all=true]'));
    await shot();
    await show('선물 확인', () => click('확인', sheet), `!${exists(sheet)}`);
    const after = await state();
    check(after.완주선물.entries.length >= 3 && !await read(exists('.gift-card')) &&
      await read('window.runee.ctx.giftsUnseen().length === 0'), '모두 연 뒤 남은 선물 확인 실패');
  });

  await step(5, async () => {
    await go('contests', '대회');
    await show('대결 출전', () => click('대결 보기', '#screen'), exists('.rg-entry .rg-course-option'));
    await show('작전', () => click('작전 고르기'), exists('[aria-label="작전"] button'));
    await press('[aria-label="작전"] button');
    const before = await state();
    await show('출발', () => click('출발'), button('결과 바로 보기'));
    await show('대결 결과', () => click('결과 바로 보기'), "document.querySelector('.rg-screen h1')?.innerText.includes('대결 결과')");
    await events.settle();
    if (await read(button('확인', sheet))) {
      await inspect('메달');
      await show('메달 확인 뒤 대결 결과', () => click('확인', sheet), `!${exists(sheet)}`);
    }
    await shot();
    const podium = await read(`[...document.querySelectorAll('.rg-podium-figure .rg-picture')].map(el => el.getBoundingClientRect().width)`);
    const battle = await read(`${store('battles')}?.at(-1)`);
    if (battle?.place <= 3) check(podium.length === 3 && podium.every(px => px > 0), '대결 시상대 러너 그림 폭 · ' + podium.join(', '));
    const nameOver = await read(`(() => {
      const stage = document.querySelector('.rg-podium');
      return stage && [...stage.querySelectorAll('.rg-podium-name')].some(el => el.getBoundingClientRect().bottom > stage.getBoundingClientRect().bottom + 1);
    })()`);
    check(!nameOver, '시상대 아래로 이름이 넘침');
    const after = await state();
    check(battle?.official && battle.place >= 1 && after.땀방울 === before.땀방울 + 5, `첫 공식 대결 결과와 보상 확인 실패 · ${before.땀방울} → ${after.땀방울}`);
    await show('출전 화면으로', () => click('닫고 출전 화면으로'), exists('.rg-entry'));
  });

  await step(6, async () => {
    await go('growth', '캐릭터');
    await go('wardrobe', '꾸미기', 'body');
    const stage = await level('.rn-wardrobe__stage-label');
    check(stage === (await state()).모습, '옷장과 저장된 모습 단계가 다름');
    for (const [id, name] of [['dawn-slate', '행사 옷 입기'], ['basic', '벗고 기본 옷으로']]) {
      await show(name, () => press(`[data-control=item-outfit-${id}]`), `${store('character')}.outfit === ${json(id)}`);
      if (id !== 'basic' && values.shots) {
        await read("document.querySelector('.rn-wardrobe__stage').scrollIntoView({ block: 'start' })");
        await shot();
      }
    }
    const before = await state();
    await go('shop', '상점', 'body');
    const fold = '[data-fold=frame]';
    if (!await read(exists(fold + '[open]'))) await show('인증 틀', () => press(fold + ' summary'), exists(fold + '[open]'));
    await show('상점 미리보기', () => click('미리보기', fold), exists('.rn-shop__preview-canvas'));
    await show('미리보기 닫기', () => click('닫기', sheet), `!${exists(sheet)}`);
    check(isDeepStrictEqual(before, await state()), '상점을 둘러본 뒤 자료가 바뀜');
    await home();
  });

  const empty = async () => {
    const remaining = await read(`(async () => ({
      local: window.__beforeApp, session: Object.keys(sessionStorage).filter(k => !['__phoneCalls','__fakeWorkouts'].includes(k)),
      db: (await window.__beforeDbs).map(d => d.name), cache: await caches.keys(),
    }))()`);
    for (const [key, list] of Object.entries(remaining)) check(!list.length, `남은 저장 자료 · ${key} ${list.join(', ')}`);
    check(await read(`!${store('app')}?.onboarded && !${store('character')} && !${store('profile')} && !${store('runs')}?.length`), '처음 설정인데 이전 자료가 남음');
  };
  await step(7, async () => {
    await settings();
    const before = await state();
    const backup = await sendFile('백업 파일 만들기', 'json');
    const raw = JSON.parse(backup.toString('utf8'));
    check(raw.data?.runs?.length === before.기록, '백업 파일의 기록 수가 다름');
    await day('12', true);
    await read('sessionStorage.clear()');
    await page.send('Page.navigate', { url: 'about:blank' });
    await page.send('Storage.clearDataForOrigin', { origin: new URL(url).origin, storageTypes: 'all' });
    await show('새 폰', navigate, button('백업 불러오기'));
    await empty();
    await page.send('Page.setInterceptFileChooserDialog', { enabled: true });
    await click('백업 불러오기');
    await until(() => chooser, '백업 파일 선택 창');
    await show('불러올 백업 확인', () => read(`(() => {
      const picker = document.querySelector('.rn-onboarding input[type=file]');
      const transfer = new DataTransfer();
      transfer.items.add(new File([Uint8Array.from(atob(${json(backup.toString('base64'))}), c => c.charCodeAt(0))], '러니.json', { type:'application/json' }));
      picker.files = transfer.files;
      picker.dispatchEvent(new Event('change', { bubbles: true }));
    })()`), button('바꾸기', sheet));
    await show('되살린 홈', () => click('바꾸기', sheet), exists('.home-stage-level'));
    await events.settle();
    const after = await state();
    for (const key of Object.keys(before)) {
      if (!isDeepStrictEqual(before[key], after[key])) problem(`복원 뒤 ${key} 다름 · ${json(before[key])?.slice(0, 140)} → ${json(after[key])?.slice(0, 140)}`);
    }
    const summary = s => `${s.단계}단계 · 기록 ${s.기록}개 · 땀방울 ${s.땀방울} · 완주 선물 ${s.완주선물.entries.length}개 · 선물함 ${s.선물함.length}개`;
    notes.push('내보내기 전 ' + summary(before), '되살린 뒤 ' + summary(after));
    check(await homeLevel() === before.모습, '복원한 홈의 단계가 다름');
  });

  await step(8, async () => {
    await settings();
    await show('지우기 확인', () => click('자료 지우기', '#screen'), button('모두 지우기', sheet));
    await read('window.__oldPhone = true');
    await show('지운 뒤 처음 설정', () => click('모두 지우기', sheet),
      `!window.__oldPhone && ${route('onboarding')} && ${button('백업 불러오기')}`);
    await events.settle();
    await empty();
  });
}

process.on('SIGINT', interrupt);
process.on('SIGTERM', interrupt);
try {
  await withBrowser(repo, width, height, abort.signal, rehearse);
} catch (error) {
  problem('실행·정리 · ' + firstLine(error.message));
} finally {
  process.off('SIGINT', interrupt);
  process.off('SIGTERM', interrupt);
}

const issues = rows.flatMap(r => {
  r.issues.push(...r.errors.map(e => '콘솔 · ' + e), ...[...r.requests].map(e => '요청 실패 · ' + e));
  return r.issues.map(e => '- ' + r.name + ' · ' + md(e));
});
const lines = [
  '# 정식 판 리허설', '',
  `안드로이드 폰 흉내 · 한국 시각 · ${width} × ${height} · 문제 ${issues.length}건 · [화면 글](_화면글.txt)`, '',
  '| 단계 | 문제 | 걸린 시간 | 캡처 |', '| --- | ---: | ---: | --- |',
  ...rows.map(r => `| ${r.name}${r.done ? '' : r.ms == null ? ' (미실행)' : ' (중단)'} | ${r.issues.length} | ${r.ms == null ? '—' : (r.ms / 1000).toFixed(2) + '초'} | ${r.image ? '[보기](' + r.image + ')' : '—'} |`),
  '', '## 문제 목록', '', ...(issues.length ? issues : ['없음']), '', '## 확인한 값', '', ...notes.map(n => '- ' + n), '',
];
await writeFile(join(out, '_화면글.txt'), log.join('\n'));
await writeFile(join(out, '최근.md'), lines.join('\n'));
console.log(join(out, '최근.md'), `문제 ${issues.length}건`, ...issues);
process.exitCode = issues.length ? 1 : 0;
