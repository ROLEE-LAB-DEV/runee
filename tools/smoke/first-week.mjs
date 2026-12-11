// 새 이용자 첫 주 걷기 (2026-12-11, briefs/개발-첫주경험-다듬기.md).
// 정식 판 모양(TESTER_EDITION=false, RELEASE=true) + 폰 흉내(가짜 Capacitor, 412×915)로 두 사람의 1~7일을 걷는다.
// 시계는 브라우저의 Date를 앞당겨(sessionStorage __clockOff) 날을 넘기고, 달린 기록은 가짜 헬스 커넥트(__fakeWorkouts)로 준다.
//   가: 출시일(2027-02-08 월) 저녁에 뛰고 와서 앱을 깔고 바로 넣음 → 2일(둘째 달리기·펫 만남) → 4일 → 7일(주간 목표)
//   나: 출시일에 깔고 안 뜀 → 2일·4일에 앱만 엶 → 4일 저녁 첫 달리기 → 7일
// 화면마다 JPEG(긴 변 1024 이하)와 화면 글을 남긴다. 앱 코드는 바꾸지 않는다.
// 쓰는 법: node tools/smoke/first-week.mjs --person ga|na [--tag 전|후] [--out 폴더] [--edition public|tester]
import { fileURLToPath } from 'node:url';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import { withBrowser, until } from './browser.mjs';
import { findControl } from './flow.mjs';
import { installFakePhone } from './fake-phone.mjs';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const { values } = parseArgs({ options: {
  person: { type: 'string', default: 'ga' }, tag: { type: 'string', default: '전' },
  out: { type: 'string', default: 'briefs/개발-첫주경험-다듬기-그림' }, edition: { type: 'string', default: 'public' },
} });
const person = values.person;
if (!['ga', 'na'].includes(person)) throw new Error('--person은 ga 또는 na예요.');
const pub = values.edition === 'public';
const who = person === 'ga' ? '가' : '나';
const outDir = join(repo, values.out, `${who}-${values.tag}`);
await mkdir(outDir, { recursive: true });
const log = [];
const note = text => { log.push(text); console.log(text); };

// 한국 시각 → epoch
const kst = (date, hm) => Date.parse(`${date}T${hm}:00+09:00`);
const workout = (id, date, hm, minutes, meters) => ({
  platformId: id, workoutType: 'running', startDate: new Date(kst(date, hm)).toISOString(),
  endDate: new Date(kst(date, hm) + minutes * 60000).toISOString(), duration: minutes * 60, totalDistance: meters,
  sourceName: 'Samsung Health', recordingMethod: 'active',
});
// 가입 전 평소 기록(지난 몇 주, 기준용)
const PAST = [
  workout('p-1', '2027-01-12', '20:00', 33, 5000), workout('p-2', '2027-01-19', '19:50', 31, 5100),
  workout('p-3', '2027-01-26', '20:10', 34, 5000), workout('p-4', '2027-02-02', '20:05', 30, 4800),
];

const clockScript = `(() => { const off = Number(sessionStorage.getItem('__clockOff') || 0); if (!off) return;
  const Real = Date; function Fake(...a) { if (!new.target) return new Real(Real.now() + off).toString(); return a.length ? new Real(...a) : new Real(Real.now() + off); }
  Fake.prototype = Real.prototype; Fake.now = () => Real.now() + off; Fake.parse = Real.parse; Fake.UTC = Real.UTC; Object.setPrototypeOf(Fake, Real); window.Date = Fake; })()`;

await withBrowser(repo, 412, 915, new AbortController().signal, async (page, browser, url) => {
  await Promise.all(['Page', 'Runtime', ...(pub ? ['Fetch'] : [])].map(d => page.send(`${d}.enable`, d === 'Fetch' ? { patterns: [{ urlPattern: '*core/tester-edition.js*' }, { urlPattern: '*core/release-flag.js*' }] } : {})));
  if (pub) {   // 정식 판 모양: pet-week.mjs·public-sweep.mjs와 같은 방식
    const body = { 'tester-edition.js': "export const TESTER_EDITION = false;\nexport const TESTER_UNTIL = '2027-03-01';\n", 'release-flag.js': 'export const RELEASE = true;\n' };
    page.onEvent = (m, p) => { if (m === 'Fetch.requestPaused') page.send('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'text/javascript' }, { name: 'Cache-Control', value: 'no-store' }], body: Buffer.from(body[Object.keys(body).find(n => p.request.url.includes('core/' + n))] ?? '').toString('base64') }).catch(() => {}); };
  }
  await page.send('Emulation.setTimezoneOverride', { timezoneId: 'Asia/Seoul' });   // 한국 폰
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: clockScript });
  await installFakePhone(page, 'android', {});
  const wait = (expression, what, timeout = 15000) => until(() => page.eval(expression).catch(() => false), what, timeout);
  const click = (label, scope = 'body') => wait(`(${findControl})(${JSON.stringify(label)}, ${JSON.stringify(scope)}, true)`, `‘${label}’ 단추`);
  const has = (label, scope = 'body') => page.eval(`(${findControl})(${JSON.stringify(label)}, ${JSON.stringify(scope)}, false)`);
  const ready = r => `document.body?.dataset.route === ${JSON.stringify(r)} && Boolean(document.querySelector('#screen .rn-mount > *'))`;
  let shot = 0;
  let day = '';
  // 맨 위에 뜬 창: 공통 창(.rn-sheet, 결과 장면 안에 뜬 것 포함) 또는 달리기 결과 장면(<dialog class="j4-moment">)
  const TOP = `([...document.querySelectorAll('.rn-sheet')].at(-1) ?? document.querySelector('dialog[open]'))`;
  const textOf = top => page.eval(`(() => { const e = ${top ? TOP : `document.querySelector('#screen')`}; return e ? e.innerText.replace(/\\n{2,}/g, '\\n').trim() : ''; })()`);
  /** 지금 보이는 화면(창이 열려 있으면 창)을 위에서부터 끝까지 여러 장으로 찍고 화면 글을 남긴다 */
  const capture = async (name, { full = true } = {}) => {
    await delay(800);
    const sheet = await page.eval(`Boolean(${TOP})`);
    const scroller = sheet ? TOP : `(document.scrollingElement)`;
    const info = await page.eval(`(() => { const s = ${scroller}; const scrollEl = [s, ...s.querySelectorAll(':scope > *')].find(x => x.scrollHeight > x.clientHeight + 4) ?? s; return { h: scrollEl.scrollHeight, ch: scrollEl.clientHeight }; })()`);
    const pages = full ? Math.min(6, Math.max(1, Math.ceil(info.h / Math.max(1, info.ch - 80)))) : 1;
    const text = await textOf(sheet);
    note(`\n### ${day} · ${name}${sheet ? ' (창)' : ''} · 높이 ${info.h}px`);
    note(text);
    for (let i = 0; i < pages; i++) {
      await page.eval(`(() => { const s = ${scroller}; const el = [s, ...s.querySelectorAll(':scope > *')].find(x => x.scrollHeight > x.clientHeight + 4) ?? s; el.scrollTop = ${i} * (el.clientHeight - 80); window.scrollTo(0, ${sheet ? 0 : `${i} * (innerHeight - 80)`}); })()`);
      await delay(350);
      const { data } = await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 80 });
      const file = `${String(++shot).padStart(2, '0')}-${day}-${name}${pages > 1 ? `-${i + 1}` : ''}.jpg`;
      await writeFile(join(outDir, file), Buffer.from(data, 'base64'));
    }
    await page.eval(`(() => { const s = ${scroller}; s.scrollTop = 0; window.scrollTo(0, 0); })()`);
  };
  const setClock = async (date, hm) => {
    const off = kst(date, hm) - Date.now();
    await page.eval(`sessionStorage.setItem('__clockOff', ${JSON.stringify(String(off))})`);
  };
  const setWorkouts = list => page.eval(`sessionStorage.setItem('__fakeWorkouts', ${JSON.stringify(JSON.stringify(list))})`);
  /** 앱을 새로 여는 것(폰에서 앱을 다시 켬): 주소를 비웠다가 연다 */
  const openApp = async (hash = '#/home', route = 'home') => {
    await page.send('Page.navigate', { url: 'about:blank' });
    await page.send('Page.navigate', { url: url + hash });
    await wait(ready(route), route, 30000);
    await delay(1200);
  };
  const sheetOpen = () => page.eval(`Boolean(${TOP})`);
  const sheetButtons = () => page.eval(`[...(${TOP})?.querySelectorAll('button') ?? []].filter(b => b.getClientRects().length).map(b => b.textContent.trim())`);
  const continueNotice = async () => {
    for (let i = 0; i < 25; i++) {
      const ok = await page.eval(`(() => { const b = [...document.querySelectorAll('.rn-sheet button')].find(x => x.textContent.trim() === '계속' && x.getClientRects().length); if (b) { b.click(); return true; } return false; })()`);
      if (ok) return true;
      await delay(120);
    }
    return false;
  };
  /** 열린 창을 하나씩 찍고 닫는다(닫기·나중에·확인 같은 단추). 창 이름은 차례대로 */
  const drainSheets = async (prefix) => {
    for (let i = 1; i <= 8 && await sheetOpen(); i++) {
      await capture(`${prefix}-창${i}`);
      note(`창 단추: ${(await sheetButtons()).join(' / ')}`);
      const closed = await page.eval(`(() => { const s = ${TOP}; const bs = [...s.querySelectorAll('button')].filter(b => b.getClientRects().length);
        const b = bs.find(x => /^(닫기|나중에|확인|홈으로|좋아요)$/.test(x.textContent.trim())) ?? bs.at(-1); b?.click(); return b?.textContent.trim(); })()`);
      note(`→ 누름: ${closed}`);
      await delay(700);
    }
  };
  /** 달리기 탭에서 워치 기록 가져오기 */
  const importWatch = async () => {
    await page.eval(`(${findControl})('달리기', '#tabs', true)`);
    await wait(ready('run'), 'run');
    await delay(800);
    await capture('달리기탭', { full: false });
    const label = '워치 기록 가져오기';
    if (!await has(label, '#screen')) { await click('기록 추가', '#screen'); await delay(600); }
    await click(label, '#screen');
    await continueNotice();
    await delay(2500);
    const where = await page.eval('document.body.dataset.route');
    const button = await page.eval(`[...document.querySelectorAll('#screen button')].map(b => b.textContent.trim()).find(t => /성장에 반영하기$/.test(t)) ?? null`);
    note(`가져온 뒤: 화면 ${where} · 반영 단추 ${button ?? '없음'} · 상태 글 ${await page.eval(`[...document.querySelectorAll('#screen [role=status]')].map(e => e.textContent.trim()).filter(Boolean).join(' / ')`)}`);
    await capture('가져온뒤', { full: false });
    if (button) {
      await click(button, '#screen');
      await wait(`Boolean(${TOP})`, '결과 장면');
      await delay(2500);
    }
  };
  const state = () => page.eval(`(() => { const s = window.runee.store; const runs = s.get('runs') ?? []; return JSON.stringify({ runs: runs.map(r => ({ d: Math.round(r.distanceM), at: r.startedAt.slice(5, 16), past: !!r.past, applied: !!r.applied })), stage: s.get('body')?.stage ?? s.get('character')?.stage, pets: s.get('pets')?.queue ?? null, sweat: s.get('wallet')?.sweat ?? s.get('wallet') }); })()`);

  // ───── 1일: 처음 설정 ─────
  day = '1일';
  await page.send('Page.navigate', { url: 'about:blank' });
  await page.send('Page.navigate', { url: new URL(url).origin + '/README.md' });   // sessionStorage를 쓰려면 같은 주소(origin)의 문서가 있어야 한다. 앱은 아직 열지 않는다
  await delay(800);
  await setClock('2027-02-08', person === 'ga' ? '20:30' : '12:30');
  await setWorkouts(person === 'ga' ? [...PAST, workout('d1', '2027-02-08', '19:40', 32, 5100)] : [...PAST]);
  await openApp('', 'onboarding');
  note(`판: ${pub ? '정식' : '시험'} · TESTER_EDITION=${await page.eval("import(new URL('./core/tester-edition.js', location.href)).then(m => m.TESTER_EDITION)")} · 지금(앱 시계) ${await page.eval('new Date().toString()')}`);
  const progress = "document.querySelector('.rn-onboarding__dots')?.getAttribute('aria-label')";
  for (let i = 0; i < 20; i++) {
    const onGift = await page.eval(`[...document.querySelectorAll('#screen h1, #screen h2, #screen h3')].some(el => el.textContent.trim() === '첫 선물')`);
    const label = await page.eval(progress) ?? '';
    if (i === 0 || onGift || /헬스|평소/.test(await page.eval(`document.querySelector('.rn-onboarding')?.innerText ?? ''`))) await capture(`설정${String(i + 1).padStart(2, '0')}`, { full: false });
    if (onGift) break;
    const healthBtn = await page.eval(`Boolean([...document.querySelectorAll('.rn-onboarding button')].find(b => b.textContent.trim() === '평소 달리기 수준 알아보기'))`);
    if (healthBtn && !await page.eval(`Boolean(document.querySelector('.rn-onboarding')?.dataset.fwHealth)`)) {
      await click('평소 달리기 수준 알아보기', '.rn-onboarding');
      await continueNotice();
      await delay(2500);
      await page.eval(`document.querySelector('.rn-onboarding').dataset.fwHealth = '1'`);
      await capture(`설정${String(i + 1).padStart(2, '0')}-연결뒤`, { full: false });
    }
    await delay(320);
    const next = await page.eval(`(() => {
      const page = document.querySelector('.rn-onboarding');
      const name = page.querySelector('#rn-onboarding-name');
      if (name) { name.value = '${who}러너'; name.dispatchEvent(new Event('input', { bubbles: true })); }
      const birth = [...page.querySelectorAll('.rn-friends__birth-row select')];
      if (birth.length === 3) { [[birth[0], '1995'], [birth[1], '5'], [birth[2], '5']].forEach(([s, v]) => { s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); }); }
      page.querySelector('[role="group"] button.rn-choice:not(.rn-onboarding__picture-choice)')?.click();
      page.querySelector('button[data-build="a"]')?.click();
      const bodyTab = page.querySelector('#rn-onboarding-tab-bodyType');
      if (bodyTab) { bodyTab.click(); const panel = page.querySelector('#rn-onboarding-tab-panel'); if (!panel?.querySelector('.rn-onboarding__picture-choice[aria-pressed="true"]')) panel?.querySelector('.rn-onboarding__picture-choice')?.click(); }
      return page.querySelector('footer button')?.textContent.trim() ?? [...page.querySelectorAll('button')].at(-1)?.textContent.trim();
    })()`);
    await click(next, '.rn-onboarding');
    await wait(`(${progress}) !== ${JSON.stringify(label)} || [...document.querySelectorAll('#screen h1, #screen h2, #screen h3')].some(el => el.textContent.trim() === '첫 선물')`, '다음 설정 단계');
  }
  await click('홈으로', '#screen');
  await wait(ready('home'), 'home');
  await delay(1500);
  await drainSheets('첫홈');
  await capture('첫홈');
  note(`상태: ${await state()}`);

  const applyOnHome = async (prefix) => {
    const label = await page.eval(`[...document.querySelectorAll('#screen button')].map(b => b.textContent.trim()).find(t => /성장에 반영하기$/.test(t)) ?? null`);
    note(`홈 반영 단추: ${label}`);
    if (!label) return false;
    await click(label, '#screen');
    await wait(`Boolean(${TOP})`, '결과 창');
    await delay(1800);
    await drainSheets(prefix);
    return true;
  };

  if (person === 'ga') {
    await applyOnHome('첫달리기결과');
    await capture('첫달리기뒤-지금화면');
    await openApp();
    await capture('1일-다시홈');
    note(`상태: ${await state()}`);

    // ───── 2일: 둘째 달리기(펫 만남) ─────
    day = '2일';
    await setClock('2027-02-09', '21:00');
    await setWorkouts([...PAST, workout('d1', '2027-02-08', '19:40', 32, 5100), workout('d2', '2027-02-09', '20:10', 26, 4000)]);
    await openApp();
    await drainSheets('열자마자');
    await capture('홈-뛰기전');
    await importWatch();
    await drainSheets('둘째달리기결과');
    await capture('가져온뒤-지금화면');
    await openApp();
    await drainSheets('홈창');
    await capture('홈-뛴뒤');
    note(`상태: ${await state()}`);
    // 둘째 날 저녁에 주간 목표를 정한다(주 3회): 4일째 셋째 달리기로 처음 채운다
    await openApp('#/goals', 'goals');
    await page.eval(`[...document.querySelectorAll('#screen button, #screen [role=radio]')].find(b => b.textContent.replace(/\\s+/g, ' ').trim().startsWith('주 3회'))?.click()`);
    await delay(400);
    await click('이 목표로 정하기', '#screen').catch(() => note('‘이 목표로 정하기’ 단추를 못 찾음'));
    await delay(800);
    await drainSheets('목표정함');
    await capture('주간목표-정함', { full: false });

    // ───── 4일 ─────
    day = '4일';
    await setClock('2027-02-11', '21:10');
    await setWorkouts([...PAST, workout('d1', '2027-02-08', '19:40', 32, 5100), workout('d2', '2027-02-09', '20:10', 26, 4000), workout('d4', '2027-02-11', '20:20', 38, 6000)]);
    await openApp();
    await drainSheets('열자마자');
    await capture('홈-뛰기전');
    await importWatch();
    await drainSheets('셋째달리기결과');
    await openApp();
    await drainSheets('홈창');
    await capture('홈-뛴뒤');
    note(`상태: ${await state()}`);

    // ───── 7일 ─────
    day = '7일';
    await setClock('2027-02-14', '10:30');
    await setWorkouts([...PAST, workout('d1', '2027-02-08', '19:40', 32, 5100), workout('d2', '2027-02-09', '20:10', 26, 4000), workout('d4', '2027-02-11', '20:20', 38, 6000), workout('d7', '2027-02-14', '09:00', 55, 8200)]);
    await openApp();
    await drainSheets('열자마자');
    await capture('홈-뛰기전');
    await importWatch();
    await drainSheets('넷째달리기결과');
    await openApp();
    await drainSheets('홈창');
    await capture('홈-뛴뒤');
    await openApp('#/goals', 'goals');
    await capture('주간목표');
    await openApp('#/inbox', 'inbox').catch(() => note('선물함 주소 #/inbox 없음'));
    await capture('선물함');
    note(`상태: ${await state()}`);
  } else {
    await openApp();
    await capture('1일-다시홈');
    // ───── 2일·3일: 안 뜀, 앱만 엶 ─────
    for (const [d, date] of [['2일', '2027-02-09'], ['3일', '2027-02-10']]) {
      day = d;
      await setClock(date, '21:00');
      await openApp();
      await drainSheets('열자마자');
      await capture('홈-안뜀');
    }
    await openApp('#/growth', 'growth');
    await capture('캐릭터탭-안뜀');
    await openApp('#/goals', 'goals');
    await capture('주간목표-안뜀');
    // ───── 4일: 첫 달리기 ─────
    day = '4일';
    await setClock('2027-02-11', '21:10');
    await setWorkouts([...PAST, workout('n4', '2027-02-11', '20:20', 30, 4600)]);
    await openApp();
    await drainSheets('열자마자');
    await capture('홈-뛰기전');
    await importWatch();
    await drainSheets('첫달리기결과');
    await openApp();
    await drainSheets('홈창');
    await capture('홈-뛴뒤');
    note(`상태: ${await state()}`);
    // ───── 7일 ─────
    day = '7일';
    await setClock('2027-02-14', '10:30');
    await setWorkouts([...PAST, workout('n4', '2027-02-11', '20:20', 30, 4600), workout('n7', '2027-02-14', '09:00', 35, 5200)]);
    await openApp();
    await drainSheets('열자마자');
    await capture('홈-뛰기전');
    await importWatch();
    await drainSheets('둘째달리기결과');
    await openApp();
    await drainSheets('홈창');
    await capture('홈-뛴뒤');
    note(`상태: ${await state()}`);
  }
});
await writeFile(join(outDir, '_기록.txt'), log.join('\n') + '\n');
console.log(`\n끝: ${outDir}`);
