// 2~4주차(8~28일째) 걷기 (2026-12-12, briefs/개발-2~4주차-경험-다듬기.md).
// first-week.mjs와 같은 방식: 정식 판 모양(TESTER_EDITION=false, RELEASE=true) + 폰 흉내(가짜 Capacitor, 412×915),
// 브라우저 시계를 앞당겨(sessionStorage __clockOff) 날을 넘기고, 달린 기록은 가짜 헬스 커넥트(__fakeWorkouts)로 준다.
//   다: 주 3회 꾸준히(1·3·5일, 8·10·12·15·17·19·22·24·26일). 주 3회 목표, 인증 저장 사흘, 대결·리그·배지·선물·펫
//   라: 주 1~2회 들쭉날쭉(2·6·9일 → 9일 쉼 → 19·23·27일). 쉬다 돌아온 화면
//   마: 주 4회 이상 많이 뜀(긴 거리 섞음). 하루·주간 한도 화면에 상점·결제 안내가 없는지
// 화면마다 JPEG와 화면 글(_기록.txt)을 남긴다. 앱 코드는 바꾸지 않는다.
// 쓰는 법: node tools/smoke/weeks-2-4.mjs --person da|ra|ma [--tag 전|후] [--out tmp/weeks24] [--edition public|tester] [--until 28]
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
  person: { type: 'string', default: 'da' }, tag: { type: 'string', default: '전' },
  out: { type: 'string', default: 'tmp/weeks24' }, edition: { type: 'string', default: 'public' },
  until: { type: 'string', default: '28' },
} });
const person = values.person;
const PEOPLE = {
  // run: [날, 시작 시각, 분, 미터]. open: 그날 앱을 여는 시각(달린 뒤). visit: 그날 둘러볼 곳. share: 그날 결과 장면에서 인증 저장
  da: {
    who: '다', onboard: '20:30',
    runs: [[1, '19:40', 32, 5100], [3, '20:00', 30, 5000], [5, '20:10', 35, 5600],
      [8, '20:00', 33, 5300], [10, '20:00', 31, 5100], [12, '20:05', 38, 6100],
      [15, '20:00', 33, 5400], [17, '20:00', 34, 5500], [19, '20:10', 40, 6400],
      [22, '20:00', 34, 5500], [24, '20:00', 33, 5400], [26, '09:00', 55, 8800]],
    visit: { 8: ['contests', 'battle', 'growth'], 9: ['home'], 12: ['inbox'], 14: ['growth', 'goals', 'gifts'], 15: ['battle'], 21: ['growth', 'inbox', 'records'], 22: ['battle'], 28: ['growth', 'inbox', 'contests'] },
    share: [8, 10, 12],
  },
  ra: {
    who: '라', onboard: '12:30',
    runs: [[2, '20:00', 30, 4500], [6, '09:30', 40, 6000], [9, '20:00', 28, 4300],
      [19, '20:00', 30, 4400], [23, '20:00', 33, 5000], [27, '09:30', 42, 6300]],
    visit: { 8: ['home'], 9: ['contests', 'battle'], 13: ['home'], 16: ['home', 'growth'], 19: ['growth', 'battle'], 28: ['growth', 'inbox'] },
    share: [],
  },
  ma: {
    who: '마', onboard: '20:30',
    runs: [[1, '19:30', 35, 6000], [2, '20:00', 40, 7000], [4, '20:00', 45, 8000], [6, '08:00', 70, 12000], [7, '08:00', 50, 8500],
      [8, '19:30', 45, 8000], [9, '19:30', 50, 9000], [10, '19:30', 45, 8000], [11, '19:00', 95, 16000], [13, '07:30', 120, 21100], [14, '08:00', 60, 10000],
      [15, '19:30', 45, 8000], [16, '19:30', 50, 9000], [17, '19:30', 45, 8000], [18, '19:30', 50, 9000], [20, '07:30', 110, 19000], [21, '08:00', 60, 10000],
      [22, '19:30', 45, 8000], [23, '19:30', 50, 9000], [24, '19:30', 45, 8000], [26, '08:00', 90, 15000], [27, '08:00', 60, 10000]],
    visit: { 8: ['battle'], 14: ['growth', 'inbox', 'goals', 'gifts'], 21: ['growth', 'battle'], 28: ['growth', 'inbox'] },
    share: [],
  },
};
const P = PEOPLE[person];
if (!P) throw new Error('--person은 da·ra·ma 가운데 하나예요.');
const pub = values.edition === 'public';
const lastDay = Number(values.until);
const outDir = join(repo, values.out, `${P.who}-${values.tag}`);
await mkdir(outDir, { recursive: true });
const log = [];
const note = text => { log.push(text); console.log(text); };

const kst = (date, hm) => Date.parse(`${date}T${hm}:00+09:00`);
const dateOf = n => new Date(Date.parse('2027-02-08T12:00:00+09:00') + (n - 1) * 86_400_000).toISOString().slice(0, 10);
const workout = (id, date, hm, minutes, meters) => ({
  platformId: id, workoutType: 'running', startDate: new Date(kst(date, hm)).toISOString(),
  endDate: new Date(kst(date, hm) + minutes * 60000).toISOString(), duration: minutes * 60, totalDistance: meters,
  sourceName: 'Samsung Health', recordingMethod: 'active',
});
const PAST = person === 'ma'
  ? [workout('p-1', '2027-01-12', '20:00', 45, 8000), workout('p-2', '2027-01-16', '08:00', 70, 12000), workout('p-3', '2027-01-19', '20:10', 45, 8000), workout('p-4', '2027-01-23', '08:00', 80, 14000), workout('p-5', '2027-01-26', '20:00', 45, 8000), workout('p-6', '2027-02-02', '20:05', 50, 9000)]
  : [workout('p-1', '2027-01-12', '20:00', 33, 5000), workout('p-2', '2027-01-19', '19:50', 31, 5100), workout('p-3', '2027-01-26', '20:10', 34, 5000), workout('p-4', '2027-02-02', '20:05', 30, 4800)];
const runsUpTo = n => [...PAST, ...P.runs.filter(([d]) => d <= n).map(([d, hm, min, m]) => workout(`r${d}`, dateOf(d), hm, min, m))];
const addMin = (hm, min) => { const [h, m] = hm.split(':').map(Number); const t = h * 60 + m + min; return `${String(Math.min(23, Math.floor(t / 60))).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };

const clockScript = `(() => { const off = Number(sessionStorage.getItem('__clockOff') || 0); if (!off) return;
  const Real = Date; function Fake(...a) { if (!new.target) return new Real(Real.now() + off).toString(); return a.length ? new Real(...a) : new Real(Real.now() + off); }
  Fake.prototype = Real.prototype; Fake.now = () => Real.now() + off; Fake.parse = Real.parse; Fake.UTC = Real.UTC; Object.setPrototypeOf(Fake, Real); window.Date = Fake; })()`;

// 상점·결제 안내 낱말(원칙 9-1: 한도 화면에 두지 않는다)
const SHOP_WORDS = /상점|결제|구매|사러 가기|유료|패스/;
const findings = [];

await withBrowser(repo, 412, 915, new AbortController().signal, async (page, browser, url) => {
  await Promise.all(['Page', 'Runtime', ...(pub ? ['Fetch'] : [])].map(d => page.send(`${d}.enable`, d === 'Fetch' ? { patterns: [{ urlPattern: '*core/tester-edition.js*' }, { urlPattern: '*core/release-flag.js*' }] } : {})));
  if (pub) {
    const body = { 'tester-edition.js': "export const TESTER_EDITION = false;\nexport const TESTER_UNTIL = '2027-03-01';\n", 'release-flag.js': 'export const RELEASE = true;\n' };
    page.onEvent = (m, p) => { if (m === 'Fetch.requestPaused') page.send('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'text/javascript' }, { name: 'Cache-Control', value: 'no-store' }], body: Buffer.from(body[Object.keys(body).find(n => p.request.url.includes('core/' + n))] ?? '').toString('base64') }).catch(() => {}); };
  }
  await page.send('Emulation.setTimezoneOverride', { timezoneId: 'Asia/Seoul' });
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: clockScript });
  await installFakePhone(page, 'android', {});
  const wait = (expression, what, timeout = 15000) => until(() => page.eval(expression).catch(() => false), what, timeout);
  const click = (label, scope = 'body') => wait(`(${findControl})(${JSON.stringify(label)}, ${JSON.stringify(scope)}, true)`, `‘${label}’ 단추`);
  const has = (label, scope = 'body') => page.eval(`(${findControl})(${JSON.stringify(label)}, ${JSON.stringify(scope)}, false)`);
  const ready = r => `document.body?.dataset.route === ${JSON.stringify(r)} && Boolean(document.querySelector('#screen .rn-mount > *'))`;
  let shot = 0;
  let day = '';
  const TOP = `([...document.querySelectorAll('.rn-sheet')].filter(e => e.getClientRects().length).at(-1) ?? [...document.querySelectorAll('dialog[open]')].find(e => e.getClientRects().length && e.offsetHeight > 0) ?? null)`;
  const textOf = top => page.eval(`(() => { const e = ${top ? TOP : `document.querySelector('#screen')`}; return e ? e.innerText.replace(/\\n{2,}/g, '\\n').trim() : ''; })()`);
  const capture = async (name, { full = true, shotOn = true } = {}) => {
    await delay(700);
    const sheet = await page.eval(`Boolean(${TOP})`);
    const scroller = sheet ? TOP : `(document.scrollingElement)`;
    const info = await page.eval(`(() => { const s = ${scroller}; const scrollEl = ([s, ...s.querySelectorAll('*')].filter(x => x.scrollHeight > x.clientHeight + 4 && (x === document.scrollingElement || /auto|scroll/.test(getComputedStyle(x).overflowY))).sort((a, b) => b.clientHeight - a.clientHeight)[0] ?? s); return { h: scrollEl.scrollHeight, ch: scrollEl.clientHeight }; })()`);
    const pages = !shotOn ? 0 : full ? Math.min(6, Math.max(1, Math.ceil(info.h / Math.max(1, info.ch - 80)))) : 1;
    const text = await textOf(sheet);
    note(`\n### ${day} · ${name}${sheet ? ' (창)' : ''} · 높이 ${info.h}px`);
    note(text);
    if (sheet && SHOP_WORDS.test(text) && /한도|여유|오늘은 여기까지|충분히/.test(text)) findings.push(`${day} ${name}: 한도 말과 상점·결제 낱말이 한 화면에 — ${text.match(SHOP_WORDS)[0]}`);
    for (let i = 0; i < pages; i++) {
      await page.eval(`(() => { const s = ${scroller}; const el = ([s, ...s.querySelectorAll('*')].filter(x => x.scrollHeight > x.clientHeight + 4 && (x === document.scrollingElement || /auto|scroll/.test(getComputedStyle(x).overflowY))).sort((a, b) => b.clientHeight - a.clientHeight)[0] ?? s); el.scrollTop = ${i} * (el.clientHeight - 80); window.scrollTo(0, ${sheet ? 0 : `${i} * (innerHeight - 80)`}); })()`);
      await delay(300);
      const { data } = await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 70 });
      const file = `${String(++shot).padStart(3, '0')}-${day}-${name}${pages > 1 ? `-${i + 1}` : ''}.jpg`;
      await writeFile(join(outDir, file), Buffer.from(data, 'base64'));
    }
    await page.eval(`(() => { const s = ${scroller}; [s, ...s.querySelectorAll('*')].forEach(x => { if (x.scrollTop) x.scrollTop = 0; }); window.scrollTo(0, 0); })()`);
  };
  const setClock = async (date, hm) => {
    const off = kst(date, hm) - Date.now();
    await page.eval(`sessionStorage.setItem('__clockOff', ${JSON.stringify(String(off))})`);
  };
  const setWorkouts = list => page.eval(`sessionStorage.setItem('__fakeWorkouts', ${JSON.stringify(JSON.stringify(list))})`);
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
  /** 열린 창을 하나씩 찍고 닫는다. share=true면 결과 장면의 "인증으로 남기기"를 누르고 멈춘다(그 뒤 인증 화면) */
  const drainSheets = async (prefix, { share = false, shotOn = true } = {}) => {
    for (let i = 1; i <= 14 && await sheetOpen(); i++) {
      await capture(`${prefix}-창${i}`, { shotOn });
      const buttons = await sheetButtons();
      note(`창 단추: ${buttons.join(' / ')}`);
      // 펫 만남: 만나러 가기 → 첫 친구 → 이름 → 역할 → 함께 달려요 (사람은 보통 만난다)
      const meet = buttons.find(b => b === '만나러 가기') ?? buttons.find(b => /^(믹스견|웰시코기|코리안 숏헤어)/.test(b)) ?? (buttons.includes('함께 달려요') ? '함께 달려요' : null) ?? (buttons.includes('다음') ? '다음' : null);
      if (meet) {
        await page.eval(`(() => { const s = ${TOP}; const i = s.querySelector('input.rn-input'); if (i && !i.value) { i.value = '보리'; i.dispatchEvent(new Event('input', { bubbles: true })); } [...s.querySelectorAll('button')].find(b => b.textContent.trim() === ${JSON.stringify(meet)} && b.getClientRects().length)?.click(); })()`);
        note(`→ 누름(만남): ${meet}`);
        await delay(900);
        continue;
      }
      if (share && buttons.includes('인증으로 남기기')) {
        await page.eval(`[...(${TOP}).querySelectorAll('button')].find(b => b.textContent.trim() === '인증으로 남기기').click()`);
        note('→ 누름: 인증으로 남기기');
        await delay(1500);
        return 'share';
      }
      const closed = await page.eval(`(() => { const s = ${TOP}; const bs = [...s.querySelectorAll('button')].filter(b => b.getClientRects().length);
        const b = bs.find(x => /^(닫기|나중에|확인|홈으로|좋아요)$/.test(x.textContent.trim())) ?? bs.at(-1); b?.click(); return b?.textContent.trim(); })()`);
      note(`→ 누름: ${closed}`);
      await delay(700);
    }
    return null;
  };
  const importWatch = async () => {
    await page.eval(`(${findControl})('달리기', '#tabs', true)`);
    await wait(ready('run'), 'run');
    await delay(700);
    const label = '워치 기록 가져오기';
    if (!await has(label, '#screen')) { await click('기록 추가', '#screen'); await delay(500); }
    await click(label, '#screen');
    await continueNotice();
    await delay(2200);
    const button = await page.eval(`[...document.querySelectorAll('#screen button')].map(b => b.textContent.trim()).find(t => /성장에 반영하기$/.test(t)) ?? null`);
    note(`가져온 뒤: 화면 ${await page.eval('document.body.dataset.route')} · 반영 단추 ${button ?? '없음'} · 상태 글 ${await page.eval(`[...document.querySelectorAll('#screen [role=status]')].map(e => e.textContent.trim()).filter(Boolean).join(' / ')`)}`);
    if (button) {
      await click(button, '#screen');
      await wait(`Boolean(${TOP})`, '결과 장면');
      await delay(2300);
    } else {
      await capture('가져온뒤-반영단추없음', { full: false });
    }
  };
  const saveShare = async () => {
    await wait(`document.body?.dataset.route === 'share'`, '인증 화면', 20000).catch(() => note('인증 화면으로 가지 않음'));
    await delay(2500);
    note(`인증 화면 주소: ${await page.eval('document.body.dataset.route')} · 단추 ${await page.eval(`[...document.querySelectorAll('#screen button')].filter(b => b.getClientRects().length).map(b => b.textContent.trim()).join(' / ')`)}`);
    await capture('인증화면', { full: false });
    const before = await page.eval(`(window.runee.store.get('certs') ?? []).length`);
    await wait(`(() => { const b = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === '공유하기' && x.getClientRects().length && !x.disabled); if (b) { b.click(); return true; } return false; })()`, '공유하기 단추', 30000).catch(() => note('저장 단추를 못 찾음'));
    await wait(`JSON.parse(sessionStorage.getItem('__phoneCalls') || '[]').some(c => c.plugin === 'Share') || (window.runee.store.get('certs') ?? []).length > ${before}`, '공유', 40000).then(() => delay(2500)).catch(() => note('저장 호출을 못 봄'));
    await delay(1500);
    await page.eval(`sessionStorage.removeItem('__phoneCalls')`);
    note(`인증 저장: certs ${before} → ${await page.eval(`(window.runee.store.get('certs') ?? []).length`)}`);
    await drainSheets('인증저장뒤');
  };
  const state = () => page.eval(`(() => { const s = window.runee.store; const runs = s.get('runs') ?? []; const pets = s.get('pets');
    const badges = s.get('badges'); const medals = s.get('medals'); const inbox = s.get('inbox');
    return JSON.stringify({ runs: runs.filter(r => !r.past).length, applied: runs.filter(r => r.applied).length, stage: s.get('character')?.stage,
      pets: pets ? Object.keys(pets.owned ?? {}) : null, petQueue: pets?.queue ?? null,
      badges: badges ? (Array.isArray(badges) ? badges.length : Object.keys(badges.earned ?? badges).length) : null,
      medals: medals ? (Array.isArray(medals) ? medals.length : Object.keys(medals.earned ?? medals).length) : null,
      inbox: inbox ? (Array.isArray(inbox) ? inbox.length : (inbox.items ?? []).length) : null,
      certs: (s.get('certs') ?? []).length, battles: (s.get('battles') ?? []).length, sweat: s.get('wallet')?.sweat, ladder: s.get('ladder') }); })()`);

  const battle = async () => {
    await openApp('#/contests', 'contests');
    await drainSheets('대회탭');
    await capture('대회탭', { full: true });
    await click('대결 보기', '#screen');
    await wait(`document.body?.dataset.route === 'battle' && Boolean(document.querySelector('.rg-screen'))`, '대결 화면', 30000);
    await delay(1500);
    await drainSheets('대결입장');
    await capture('대결-출전', { full: true });
    await click('작전 고르기', '#screen');
    await delay(800);
    await capture('대결-작전', { full: false });
    await click('출발', '#screen');
    for (let i = 0; i < 80; i++) {
      if (await page.eval(`(${findControl})('결과 바로 보기', 'body', true)`)) break;
      if (await has('다시 하기', 'body')) break;
      await delay(250);
    }
    await wait(`(${findControl})('다시 하기', 'body', false)`, '대결 결과', 30000);
    await delay(1500);
    await capture('대결-결과', { full: true });
    await drainSheets('대결결과');
    note(`상태: ${await state()}`);
  };

  // ───── 1일: 처음 설정 ─────
  day = '1일';
  await page.send('Page.navigate', { url: 'about:blank' });
  await page.send('Page.navigate', { url: new URL(url).origin + '/README.md' });
  await delay(800);
  await setClock(dateOf(1), P.onboard);
  await setWorkouts(runsUpTo(P.runs[0][0] === 1 ? 1 : 0));
  await openApp('', 'onboarding');
  note(`판: ${pub ? '정식' : '시험'} · TESTER_EDITION=${await page.eval("import(new URL('./core/tester-edition.js', location.href)).then(m => m.TESTER_EDITION)")} · 사람 ${P.who}`);
  const progress = "document.querySelector('.rn-onboarding__dots')?.getAttribute('aria-label')";
  for (let i = 0; i < 20; i++) {
    const onGift = await page.eval(`[...document.querySelectorAll('#screen h1, #screen h2, #screen h3')].some(el => el.textContent.trim() === '첫 선물')`);
    const label = await page.eval(progress) ?? '';
    if (onGift) break;
    const healthBtn = await page.eval(`Boolean([...document.querySelectorAll('.rn-onboarding button')].find(b => b.textContent.trim() === '평소 달리기 수준 알아보기'))`);
    if (healthBtn && !await page.eval(`Boolean(document.querySelector('.rn-onboarding')?.dataset.fwHealth)`)) {
      await click('평소 달리기 수준 알아보기', '.rn-onboarding');
      await continueNotice();
      await delay(2500);
      await page.eval(`document.querySelector('.rn-onboarding').dataset.fwHealth = '1'`);
    }
    await delay(300);
    const next = await page.eval(`(() => {
      const page = document.querySelector('.rn-onboarding');
      const name = page.querySelector('#rn-onboarding-name');
      if (name) { name.value = '${P.who}러너'; name.dispatchEvent(new Event('input', { bubbles: true })); }
      const birth = [...page.querySelectorAll('.rn-friends__birth-row select')];
      if (birth.length === 3) { [[birth[0], '1994'], [birth[1], '5'], [birth[2], '5']].forEach(([s, v]) => { s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); }); }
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
  await drainSheets('첫홈', { shotOn: false });
  // 1일에 뛴 사람은 홈에서 반영
  if (P.runs[0][0] === 1) {
    const label = await page.eval(`[...document.querySelectorAll('#screen button')].map(b => b.textContent.trim()).find(t => /성장에 반영하기$/.test(t)) ?? null`);
    if (label) { await click(label, '#screen'); await wait(`Boolean(${TOP})`, '결과 창'); await delay(1800); await drainSheets('첫달리기결과', { shotOn: false }); }
  }
  // 주간 목표: 다·마는 주 3회, 라는 주 2회
  await openApp('#/goals', 'goals');
  const goalLabel = person === 'ra' ? '주 2회' : '주 3회';
  await page.eval(`[...document.querySelectorAll('#screen button, #screen [role=radio]')].find(b => b.textContent.replace(/\\s+/g, ' ').trim().startsWith(${JSON.stringify(goalLabel)}))?.click()`);
  await delay(400);
  await click('이 목표로 정하기', '#screen').catch(() => note('‘이 목표로 정하기’ 단추를 못 찾음'));
  await delay(800);
  await drainSheets('목표정함', { shotOn: false });
  note(`상태: ${await state()}`);

  // ───── 2일~ ─────
  const runDays = new Set(P.runs.map(([d]) => d));
  const days = [...new Set([...runDays, ...Object.keys(P.visit).map(Number), 7, 14, 21, 28])].filter(d => d >= 2 && d <= lastDay).sort((a, b) => a - b);
  for (const n of days) {
    day = `${n}일`;
    const quiet = n < 8;   // 첫 주는 글만 남기고 그림은 찍지 않는다
    const run = P.runs.find(([d]) => d === n);
    const hm = run ? addMin(run[1], run[2] + 20) : '21:00';
    await setClock(dateOf(n), hm);
    await setWorkouts(runsUpTo(n));
    await openApp();
    await drainSheets('열자마자', { shotOn: !quiet });
    if (!quiet || !run) await capture(run ? '홈-뛰기전' : '홈', { full: !quiet && (P.visit[n]?.includes('home') || [8, 14, 21, 28].includes(n)), shotOn: !quiet });
    if (run) {
      await importWatch();
      const went = await drainSheets('결과', { share: P.share.includes(n), shotOn: !quiet });
      if (went === 'share') await saveShare();
      await openApp();
      await drainSheets('홈창', { shotOn: !quiet });
      await capture('홈-뛴뒤', { full: !quiet && [8, 15, 22].includes(n), shotOn: !quiet });
    }
    for (const v of P.visit[n] ?? []) {
      if (v === 'home') continue;
      if (v === 'battle') { await battle().catch(e => note(`대결 걷기 실패: ${e.message}`)); continue; }
      if (v === 'gifts') {   // 홈의 "선물 받기"(완주 선물): 확률·보장 공개를 본다
        await openApp(); await drainSheets('홈창', { shotOn: false });
        if (await has('선물 받기', '#screen')) {
          await click('선물 받기', '#screen'); await delay(1200);
          await capture('선물받기-처음', { full: false });
          await page.eval(`document.querySelector('.rn-sheet .gift-wrap')?.click()`); await delay(1500);
          await page.eval(`[...document.querySelectorAll('.rn-sheet button')].find(b => b.textContent.trim() === '확률 보기')?.click()`); await delay(600);
          await capture('선물받기-연뒤-확률', { full: true });
          await drainSheets('선물받기');
        }
        else note('홈에 선물 받기 없음');
        continue;
      }
      if (v === 'contests') { await openApp('#/contests', 'contests'); await drainSheets('대회'); await capture('대회탭'); continue; }
      const route = v;
      await openApp(`#/${route}`, route).catch(() => note(`${route} 못 엶`));
      await drainSheets(route);
      await capture(route === 'growth' ? '캐릭터탭' : route === 'inbox' ? '선물함' : route === 'goals' ? '주간목표' : route);
      if (route === 'growth') {   // 접은 칸이 있으면 펼쳐서도 본다
        const opened = await page.eval(`(() => { const d = document.querySelector('#screen details.rn-growth__more:not([open])'); if (d) { d.open = true; return true; } return false; })()`);
        if (opened) await capture('캐릭터탭-더보기펼침');
      }
    }
    note(`상태: ${await state()}`);
  }
});
note(`\n## 자동 점검\n${findings.length ? findings.join('\n') : '한도 말과 상점·결제 낱말이 한 화면에 함께 나온 곳 없음'}`);
await writeFile(join(outDir, '_기록.txt'), log.join('\n') + '\n');
console.log(`\n끝: ${outDir}`);
