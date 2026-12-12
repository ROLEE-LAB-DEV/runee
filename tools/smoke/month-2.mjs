// 2달째(29~60일)와 오래 쉰 뒤 돌아온 사람 걷기 (2026-12-12, briefs/개발-2달째·오래쉰뒤-경험-다듬기.md).
// weeks-2-4.mjs와 같은 방식: 정식 판 모양(TESTER_EDITION=false, RELEASE=true) + 폰 흉내(가짜 Capacitor, 412×915),
// 브라우저 시계를 앞당겨 날을 넘기고, 달린 기록은 가짜 헬스 커넥트로 준다.
//   바: 주 3회 60일 · 사: 4주 뛰고 35일 쉬고 62일에 돌아옴 · 아: 2주 뛰고 그만뒀다 50일에 돌아옴 · 자: 주 5회 60일
// 그림은 shots에 든 날만 찍고 나머지 날은 화면 글만 남긴다(_기록.txt). 앱 코드는 바꾸지 않는다.
// 쓰는 법: node tools/smoke/month-2.mjs --person ba|sa|ah|ja [--tag 전|후] [--out tmp/month2] [--until 64]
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
  person: { type: 'string', default: 'ba' }, tag: { type: 'string', default: '전' },
  out: { type: 'string', default: 'tmp/month2' }, edition: { type: 'string', default: 'public' },
  until: { type: 'string', default: '64' }, from: { type: 'string', default: '1' },
} });
const person = values.person;
// 날 n(1일 = 2027-02-08 월요일)마다 [날, 시작 시각, 분, 미터]
const weekly = (days, last, pick) => { const out = []; for (let d = 1; d <= last; d++) { const r = pick(d); if (r && days.includes((d - 1) % 7)) out.push([d, ...r]); } return out; };
const PEOPLE = {
  // 바: 주 3회(월·수·금) 60일. 3월 1일(22일)에 "2월 한 달" 인증, 4월 1일(53일)에 "3월 한 달"
  ba: {
    who: '바', onboard: '20:30',
    runs: weekly([0, 2, 4], 60, d => d % 14 === 5 ? ['09:00', 50, 8000] : ['20:00', 32 + (d % 5), 5100 + (d % 5) * 150]),
    visit: { 22: ['share-month'], 29: ['contests', 'battle', 'growth'], 30: ['inbox'], 45: ['growth', 'wardrobe', 'shop', 'records'], 54: ['share-month'], 57: ['contests', 'battle'], 60: ['growth', 'shop', 'inbox', 'contests'] },
    shots: [22, 29, 30, 31, 45, 54, 57, 60], share: [],
  },
  // 사: 4주 주 3회 뛰고(26일이 마지막) 35일 쉬고 62일에 돌아옴
  sa: {
    who: '사', onboard: '20:30',
    runs: [...weekly([0, 2, 4], 26, d => ['20:00', 33, 5300]), [62, '20:00', 30, 4600], [64, '20:00', 31, 4800], [66, '20:00', 33, 5100]],
    visit: { 26: ['growth'], 33: ['home'], 40: ['home'], 47: ['home', 'growth'], 54: ['home', 'growth', 'contests'], 55: ['home'], 58: ['home', 'growth'], 61: ['home', 'inbox'], 62: ['before', 'growth', 'contests'], 66: ['growth'] },
    shots: [26, 33, 40, 47, 54, 55, 58, 61, 62, 64, 66], share: [],
  },
  // 사2(덧붙임): 사와 같이 4주 뛰고 56일 쉬어(76일째) 외형이 한 단계 내려간 화면과 83일 복귀를 본다. 엔진 규칙상 28일 + 21일 = 마지막 달리기 뒤 49일째에 처음 한 단계 내려간다
  sa2: {
    who: '사2', onboard: '20:30',
    runs: [...weekly([0, 2, 4], 26, d => ['20:00', 33, 5300]), [83, '20:00', 30, 4600], [85, '20:00', 31, 4800]],
    visit: { 74: ['home', 'growth'], 76: ['home', 'growth'], 83: ['before', 'growth'], 85: ['growth'] },
    shots: [74, 76, 83, 85], share: [],
  },
  // 아: 2주 뛰고(12일이 마지막) 앱도 안 엶 → 50일에 돌아옴
  ah: {
    who: '아', onboard: '20:30',
    runs: [...weekly([0, 2, 4], 12, d => ['20:00', 30, 4800]), [50, '20:00', 25, 3600], [52, '20:00', 28, 4100], [55, '09:30', 32, 4800]],
    visit: { 12: ['growth'], 50: ['before', 'growth', 'inbox'], 52: ['home'], 55: ['growth', 'contests'] },
    shots: [12, 50, 52, 55], share: [],
  },
  // 자: 주 5회(월·화·목·토·일, 토요일은 길게) 60일
  ja: {
    who: '자', onboard: '20:30',
    runs: weekly([0, 1, 3, 5, 6], 60, d => (d - 1) % 7 === 5 ? ['07:30', 85 + (d % 3) * 10, 14000 + (d % 3) * 1500] : ['19:30', 45 + (d % 4) * 3, 8000 + (d % 4) * 400]),
    visit: { 29: ['contests', 'battle', 'growth'], 36: ['battle'], 43: ['battle', 'growth'], 50: ['battle'], 57: ['battle', 'contests'], 60: ['growth', 'shop', 'inbox', 'contests'] },
    shots: [29, 30, 36, 43, 45, 50, 57, 60], share: [],
  },
};
const P = PEOPLE[person];
if (!P) throw new Error('--person은 ba·sa·sa2·ah·ja 가운데 하나예요.');
const shotDays = new Set(P.shots);
const pub = values.edition === 'public';
const lastDay = Math.max(Number(values.until), person === 'sa2' ? 85 : 0);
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
const PAST = person === 'ja'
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
    return JSON.stringify({ runs: runs.filter(r => !r.past).length, applied: runs.filter(r => r.applied).length, stage: s.get('character')?.stage, visible: s.get('body')?.visibleStage, lookAvg: s.get('body')?.lookAverage,
      pets: pets ? Object.entries(pets.owned ?? {}).map(([k, v]) => k + ':' + (v?.level ?? v?.stage ?? v?.km ?? '')) : null, petQueue: pets?.queue ?? null,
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
  const first = Number(values.from);
  const days = [...new Set([...runDays, ...Object.keys(P.visit).map(Number), 7, 14, 21, 28, ...(person === 'sa2' ? [] : [35, 42, 49, 56])])].filter(d => d >= Math.max(2, first) && d <= lastDay).sort((a, b) => a - b);
  for (const n of days) {
    day = `${n}일`;
    const quiet = !shotDays.has(n);   // 그림은 정한 날만, 나머지는 글만
    const run = P.runs.find(([d]) => d === n);
    const visits = P.visit[n] ?? [];
    if (visits.includes('before')) {   // 돌아온 날: 뛰기 전에 먼저 앱을 열어 본다(아침)
      await setClock(dateOf(n), '08:00');
      await setWorkouts(runsUpTo(n - 1));
      await openApp();
      await drainSheets('뛰기전-열자마자', { shotOn: !quiet });
      await capture('홈-뛰기전아침', { full: true, shotOn: !quiet });
      await openApp('#/growth', 'growth');
      await drainSheets('뛰기전-캐릭터');
      await capture('캐릭터탭-뛰기전아침', { full: false, shotOn: !quiet });
      note(`상태(뛰기 전): ${await state()}`);
    }
    const hm = run ? addMin(run[1], run[2] + 20) : '21:00';
    await setClock(dateOf(n), hm);
    await setWorkouts(runsUpTo(n));
    await openApp();
    await drainSheets('열자마자', { shotOn: !quiet });
    if (!quiet || !run) await capture(run ? '홈-뛰기전' : '홈', { full: !quiet && (visits.includes('home') || n % 7 === 0), shotOn: !quiet });
    if (run) {
      await importWatch();
      const shareMonth = visits.includes('share-month');
      const went = await drainSheets('결과', { share: shareMonth || P.share.includes(n), shotOn: !quiet });
      if (went === 'share') {
        if (shareMonth) {
          await wait(`document.body?.dataset.route === 'share'`, '인증 화면', 20000).catch(() => note('인증 화면으로 가지 않음'));
          await delay(2500);
          await capture('인증화면-한달권유', { full: false, shotOn: !quiet });
          const hasMonth = await page.eval(`(() => { const b = [...document.querySelectorAll('#screen button, #screen a')].find(x => /한 달 보기|한 달/.test(x.textContent) && x.getClientRects().length); if (b) { b.click(); return b.textContent.trim(); } return null; })()`);
          note(`한 달 권유 단추: ${hasMonth ?? '없음'}`);
          if (hasMonth) { await delay(2500); await capture('인증화면-한달판', { full: true, shotOn: !quiet }); }
        }
        await saveShare();
      }
      await openApp();
      await drainSheets('홈창', { shotOn: !quiet });
      await capture('홈-뛴뒤', { full: !quiet, shotOn: !quiet });
    }
    for (const v of visits) {
      if (v === 'home' || v === 'before' || v === 'share-month') continue;
      if (v === 'battle') { await battle().catch(e => note(`대결 걷기 실패: ${e.message}`)); continue; }
      if (v === 'contests') { await openApp('#/contests', 'contests'); await drainSheets('대회'); await capture('대회탭'); continue; }
      const route = v;
      await openApp(`#/${route}`, route).catch(() => note(`${route} 못 엶`));
      await drainSheets(route);
      await capture({ growth: '캐릭터탭', inbox: '선물함', goals: '주간목표', shop: '상점', wardrobe: '꾸미기', records: '내기록' }[route] ?? route, { shotOn: true });
      if (route === 'growth') {   // 접은 칸이 있으면 펼쳐서도 본다
        const opened = await page.eval(`(() => { const ds = [...document.querySelectorAll('#screen details:not([open])')]; ds.forEach(d => { d.open = true; }); return ds.length; })()`);
        if (opened) await capture('캐릭터탭-더보기펼침');
      }
    }
    note(`상태: ${await state()}`);
  }
});
note(`\n## 자동 점검\n${findings.length ? findings.join('\n') : '한도 말과 상점·결제 낱말이 한 화면에 함께 나온 곳 없음'}`);
await writeFile(join(outDir, '_기록.txt'), log.join('\n') + '\n');
console.log(`\n끝: ${outDir}`);
