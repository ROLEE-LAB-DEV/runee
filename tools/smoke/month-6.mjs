// 3달째 이후(61~180일) 걷기 (2026-12-12, briefs/개발-3달째이후-경험.md). month-2.mjs를 바탕으로 늘렸다.
// 정식 판 모양(TESTER_EDITION=false, RELEASE=true) + 폰 흉내(가짜 Capacitor, 412×915), 브라우저 시계를 앞당겨 날을 넘기고
// 달린 기록은 가짜 헬스 커넥트로 준다. 180일을 하루씩 걸으면 사람마다 2시간 가까이 걸려서, 평소에는 일요일마다
// 한 주치를 몰아 가져오고(홈의 한 장 요약), 재는 날(90·120·180일) 전날까지 몰아 가져온 뒤 그날 하나만 따로 가져와 결과 장면을 본다.
//   가: 주 2회 가볍게(화·토 3~5km) · 나: 주 4회 꾸준히(월·수·금 5~6km, 일 10km) · 다: 주 5회 많이(토요일 14~17km)
//   라: 주 3회 70일 뛰고 35일 쉬었다(71~105일) 106일부터 다시
// 재는 날에는 CPU를 4배 느리게 하고 탭마다 화면 길이(px)·그리는 시간(ms)·글을 남기고, 저장 크기(키별)를 잰다(_숫자.json).
// --stress를 주면 180일 뒤에 "모든 기록이 앱으로 잰 경로를 가졌다면"과 "기록·인증·대결 300개"를 더해 다시 잰다.
// 재는 날마다 저장소를 _store-<날>.json으로 남긴다. --view <그 파일>을 주면 걷지 않고 그 저장소를 넣어 그날만 다시 잰다
// (같은 자료를 고치기 전 앱 사본과 지금 앱에 넣어 전·후 숫자를 견준다. --open-gifts: 쌓인 완주 선물을 모두 연 뒤 잰다).
// 쓰는 법: node tools/smoke/month-6.mjs --person ga|na|da|ra [--tag 전|후] [--out tmp/month6] [--until 180] [--stress] [--view 파일 [--open-gifts]]
import { fileURLToPath } from 'node:url';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import { withBrowser, until } from './browser.mjs';
import { findControl } from './flow.mjs';
import { installFakePhone } from './fake-phone.mjs';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const { values } = parseArgs({ options: {
  person: { type: 'string', default: 'na' }, tag: { type: 'string', default: '전' },
  out: { type: 'string', default: 'tmp/month6' }, edition: { type: 'string', default: 'public' },
  until: { type: 'string', default: '180' }, from: { type: 'string', default: '1' },
  checks: { type: 'string', default: '90,120,180' }, stress: { type: 'boolean' }, shots: { type: 'boolean' },
  view: { type: 'string' }, 'open-gifts': { type: 'boolean' }, profile: { type: 'boolean' }, 'profile-apply': { type: 'string' },
  'first-open': { type: 'boolean' }, 'apply-one': { type: 'boolean' },
} });
const person = values.person;
const CHECKS = values.checks.split(',').map(Number).filter(Boolean);
// 날 n(1일 = 2027-02-08 월요일)마다 [날, 시작 시각, 분, 미터]. 재는 날에는 꼭 하나 뛴다.
const weekly = (days, last, pick, skip = () => false) => { const out = []; for (let d = 1; d <= last; d++) { if (skip(d)) continue; const r = pick(d); if (r && (days.includes((d - 1) % 7) || CHECKS.includes(d))) out.push([d, ...r]); } return out; };
const PEOPLE = {
  ga: { who: '가', goal: '주 2회', runs: weekly([1, 5], 180, d => ['20:00', 24 + (d % 4) * 3, 3500 + (d % 4) * 450]) },
  na: { who: '나', goal: '주 3회', runs: weekly([0, 2, 4, 6], 180, d => (d - 1) % 7 === 6 ? ['08:30', 62, 10000] : ['20:00', 32 + (d % 5), 5200 + (d % 5) * 180]) },
  da: { who: '다', goal: '주 3회', battleEvery: 14, runs: weekly([0, 1, 3, 5, 6], 180, d => (d - 1) % 7 === 5 ? ['07:30', 85 + (d % 3) * 10, 14000 + (d % 3) * 1500] : ['19:30', 45 + (d % 4) * 3, 8000 + (d % 4) * 400]) },
  ra: { who: '라', goal: '주 3회', runs: weekly([0, 2, 4], 180, d => ['20:00', 33, 5300], d => d > 70 && d < 106), extra: [70, 91, 105, 106, 107] },
};
const P = PEOPLE[person];
if (!P) throw new Error('--person은 ga·na·da·ra 가운데 하나예요.');
P.onboard = '20:30';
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
const PAST = person === 'da'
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
  // 첫 화면이 그려진 때(문서가 열린 뒤 ms)를 window.__readyAt에 남긴다
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { const tick = () => { if (document.querySelector('#screen .rn-mount > *') && document.body?.dataset.route !== 'onboarding') { window.__readyAt = performance.now(); return; } requestAnimationFrame(tick); }; requestAnimationFrame(tick); })()` });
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
      const t0 = Date.now();
      await click(button, '#screen');
      await wait(`Boolean(${TOP})`, '결과 장면', 180000);
      note(`반영 시간: ${button} → 결과 장면 ${Date.now() - t0}ms`);
      applyTimes.push({ day, button, ms: Date.now() - t0 });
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

  // ───── 재기 도구(재는 날·보기 모드가 같이 쓴다) ─────
  const metrics = {};
  const applyTimes = [];
  const slow = on => page.send('Emulation.setCPUThrottlingRate', { rate: on ? 4 : 1 });
  // 저장 크기: localStorage 전체 글자 수와 키별(한 칸 __transaction 안) 글자 수, 저장 한 번(store.set)에 걸리는 시간
  const storage = () => page.eval(`(() => { let total = 0; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); total += k.length + (localStorage.getItem(k) ?? '').length; }
    const raw = localStorage.getItem('runee.v1.__transaction') ?? '{}'; const snap = JSON.parse(raw); const keys = {};
    for (const [k, v] of Object.entries(snap)) keys[k] = JSON.stringify(v).length;
    // 칸을 나눈 형식(2026-12-13): 키마다 칸 하나 + 달린 길은 달마다 칸 하나. snapshotChars는 가장 큰 칸(한 번에 다시 쓰는 가장 큰 글)
    const head = JSON.parse(localStorage.getItem('runee.v2.head') ?? 'null'); let largest = raw.length; let routeChars = 0; let routeSlots = 0;
    if (head) { largest = 0; for (const [k, tag] of Object.entries(head.keys)) { const n = (localStorage.getItem('runee.v2.k.' + k + '~' + tag) ?? '').length; keys[k] = n; largest = Math.max(largest, n); }
      for (const [m, tag] of Object.entries(head.routes)) { const n = (localStorage.getItem('runee.v2.r.' + m + '~' + tag) ?? '').length; routeChars += n; routeSlots++; largest = Math.max(largest, n); }
      keys['(달린 길 ' + routeSlots + '칸)'] = routeChars; }
    const top = Object.entries(keys).sort((a, b) => b[1] - a[1]).slice(0, 8);
    const s = window.runee.store; const t0 = performance.now(); for (let i = 0; i < 5; i++) s.set('settings', { ...(s.get('settings') ?? {}) }); const writeMs = (performance.now() - t0) / 5;
    const runs = s.get('runs') ?? [];
    return { totalChars: total, snapshotChars: largest, layout: head ? 'v2' : 'v1', top, writeMs: Math.round(writeMs * 10) / 10, runs: runs.length, routed: runs.filter(r => r.route?.length).length, certs: (s.get('certs') ?? []).length, battles: (s.get('battles') ?? []).length, history: (s.get('history') ?? []).length, inventory: (s.get('inventory') ?? []).length }; })()`);
  // 탭 하나: 해시로 옮겨 가서 화면이 그려질 때까지(두 번의 그리기 뒤) 시간과 길이
  const measureRoute = async (route, prep = '') => {
    await slow(true);
    const r = await page.eval(`(async () => { ${prep}; const t0 = performance.now(); location.hash = '#/${route}';
      const ok = () => document.body?.dataset.route === ${JSON.stringify(route)} && document.querySelector('#screen .rn-mount > *');
      for (let i = 0; i < 600 && !ok(); i++) await new Promise(r => setTimeout(r, 5));
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      return { ms: Math.round(performance.now() - t0), h: (() => { const s = document.scrollingElement; const el = [s, ...document.querySelectorAll('#screen, .rn-scroll')].filter(x => x.scrollHeight > x.clientHeight + 4 && (x === s || /auto|scroll/.test(getComputedStyle(x).overflowY))).sort((a, b) => b.clientHeight - a.clientHeight)[0] ?? s; return el.scrollHeight; })(), nodes: document.querySelectorAll('#screen *').length }; })()`);
    await slow(false);
    return r;
  };
  const measureClick = async label => {
    await slow(true);
    const r = await page.eval(`(async () => { const b = [...document.querySelectorAll('#screen button')].find(x => x.textContent.trim() === ${JSON.stringify(label)} && x.getClientRects().length); if (!b) return null;
      const t0 = performance.now(); b.click(); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      return { ms: Math.round(performance.now() - t0), h: (() => { const s = document.scrollingElement; const el = [s, ...document.querySelectorAll('#screen, .rn-scroll')].filter(x => x.scrollHeight > x.clientHeight + 4 && (x === s || /auto|scroll/.test(getComputedStyle(x).overflowY))).sort((a, b) => b.clientHeight - a.clientHeight)[0] ?? s; return el.scrollHeight; })(), nodes: document.querySelectorAll('#screen *').length }; })()`);
    await slow(false);
    return r;
  };
  const coldHome = async () => {
    await slow(true);
    await page.send('Page.navigate', { url: 'about:blank' });
    await page.send('Page.navigate', { url: url + '#/home' });
    await wait(`window.__readyAt > 0`, '홈 첫 화면', 60000);
    const ms = await page.eval('Math.round(window.__readyAt)');
    await slow(false);
    await delay(1500);
    await drainSheets(`재기-열자마자`, { shotOn: values.shots });
    return ms;
  };
  const checkpoint = async n => {
    const m = { day: n, coldHomeMs: await coldHome() };
    m.againHomeMs = await coldHome();   // 같은 날 다시 연 때(몸 다시 세기를 건너뛰는지)
    m.storage = await storage();
    const routes = [['home', '홈'], ['growth', '캐릭터탭'], ['wardrobe', '꾸미기'], ['goals', '주간목표'], ['contests', '대회'], ['shop', '상점'], ['inbox', '선물함'], ['records', '내기록']];
    m.tabs = {};
    for (const [route, name] of routes) {
      await openApp('#/run', 'run');   // 다른 화면에서 옮겨 가는 시간을 재려고 늘 달리기 탭에서 출발
      await drainSheets(`${name}-앞`, { shotOn: false });
      const r = await measureRoute(route, route === 'records' ? `sessionStorage.removeItem('runee.memo')` : '');
      await delay(600);
      await drainSheets(name, { shotOn: false });
      await capture(name, { full: true, shotOn: values.shots });
      if (route === 'growth') {
        const opened = await page.eval(`(() => { const ds = [...document.querySelectorAll('#screen details:not([open])')]; ds.forEach(d => { d.open = true; }); return ds.length; })()`);
        r.open = await page.eval(`(() => { const s = document.scrollingElement; const el = [s, ...document.querySelectorAll('#screen, .rn-scroll')].filter(x => x.scrollHeight > x.clientHeight + 4 && (x === s || /auto|scroll/.test(getComputedStyle(x).overflowY))).sort((a, b) => b.clientHeight - a.clientHeight)[0] ?? s; return el.scrollHeight; })()`);
        if (opened) await capture('캐릭터탭-더보기펼침', { full: false, shotOn: false });
      }
      if (route === 'records') {
        for (const label of ['인증', '대결']) {
          const sub = await measureClick(label);
          if (sub) { r[label] = sub; await capture(`내기록-${label}`, { full: false, shotOn: values.shots }); }
        }
      }
      m.tabs[name] = r;
      note(`재기 ${n}일 ${name}: ${JSON.stringify(r)}`);
    }
    note(`재기 ${n}일 저장: ${JSON.stringify(m.storage)} · 홈 첫 화면 ${m.coldHomeMs}ms · 다시 열면 ${m.againHomeMs}ms`);
    if (!values.view) await writeFile(join(outDir, `_store-${n}.json`), await page.eval(`JSON.stringify({ off: sessionStorage.getItem('__clockOff'), workouts: sessionStorage.getItem('__fakeWorkouts'), ls: Object.fromEntries(Object.keys(localStorage).map(k => [k, localStorage.getItem(k)])) })`));
    metrics[n] = m;
  };


  // ───── 덧붙임: 쌓인 기록 300개·경로 흉내(--stress) ─────
  async function stress() {
    day = '덧붙임';
    const added = await page.eval(`(async () => {
      const { slimRoute } = await import(new URL('./run/lib/route-slim.js', location.href));
      const s = window.runee.store; const runs = s.get('runs') ?? [];
      // 1초마다 점 하나인 동네 고리 길(5~10km)을 만들어 앱이 저장하는 방식(slimRoute)으로 줄인다
      const loop = (minutes, meters, seed) => { const pts = []; const n = minutes * 60; const r = meters / (2 * Math.PI) / 111320; for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI; const wob = Math.sin(i / 37 + seed) * 0.00004 + Math.sin(i / 11 + seed * 3) * 0.00001;
        pts.push({ lat: 37.52 + (r + wob) * Math.sin(a) + Math.sin(i / 90) * 0.0002, lon: 127.0 + (r + wob) * Math.cos(a) / Math.cos(37.5 * Math.PI / 180), t: i, ele: 20 + Math.sin(i / 200) * 3 }); } return slimRoute(pts); };
      const real = runs.filter(r => !r.past);
      const extra = [];
      for (let i = real.length; i < 300; i++) { const b = real[i % real.length]; extra.push({ ...b, id: b.id + '-x' + i, platformId: (b.platformId ?? b.id) + '-x' + i, startedAt: new Date(Date.parse(b.startedAt) - (Math.floor(i / real.length)) * 200 * 86400000).toISOString() }); }
      const all = [...runs, ...extra].map((r, i) => r.past ? r : ({ ...r, route: loop(Math.round((r.durationS ?? r.duration ?? 1800) / 60), r.distanceM ?? 5000, i) }));
      const certs = all.filter(r => !r.past).map((r, i) => ({ id: 'c' + i, runId: r.id, kind: i % 3 ? 'image' : 'video', at: r.startedAt }));
      const battles = s.get('battles') ?? []; const moreB = []; for (let i = battles.length; i < 120 && battles.length; i++) moreB.push({ ...battles[i % battles.length], id: 'b' + i, at: new Date(Date.parse(battles[i % battles.length].at) - i * 86400000).toISOString() });
      try { s.set('runs', all); s.set('certs', certs); if (moreB.length) s.set('battles', [...battles, ...moreB]); return { ok: true, runs: all.length, points: all.reduce((a, r) => a + (r.route?.length ?? 0), 0) }; } catch (e) { return { ok: false, error: String(e) }; }
    })()`);
    note(`덧붙임: ${JSON.stringify(added)}`);
    if (added.ok) await checkpoint('300' + (values.view ? '-보기' : ''));
  }

  // 프로파일 요약: 함수별 자기 시간·포함 시간 상위(앱 .js만)
  function summarize(profile) {
    const byId = new Map(profile.nodes.map(node => [node.id, node]));
    const parent = new Map(); for (const node of profile.nodes) for (const c of node.children ?? []) parent.set(c, node.id);
    const name = f => `${f.functionName || '(익명)'} ${f.url.split('/').slice(-2).join('/')}:${f.lineNumber + 1}`;
    const self = new Map(), total = new Map();
    profile.samples.forEach((id, i) => { const dt = profile.timeDeltas[i] ?? 0; const key = name(byId.get(id).callFrame); self.set(key, (self.get(key) ?? 0) + dt);
      const seen = new Set(); for (let cur = id; cur != null; cur = parent.get(cur)) { const k = name(byId.get(cur).callFrame); if (!seen.has(k)) { seen.add(k); total.set(k, (total.get(k) ?? 0) + dt); } } });
    const top = (m, k) => [...m].filter(([key]) => /\.js:/.test(key)).sort((a, b) => b[1] - a[1]).slice(0, k).map(([key, v]) => `${Math.round(v / 1000)}ms ${key}`).join('\n');
    return `### 자기 시간\n${top(self, 20)}\n### 포함 시간\n${top(total, 45)}`;
  }

  // ───── 보기 모드(--view 파일): 걷기에서 남긴 저장소를 넣고 그날을 다시 잰다(고치기 전·후 앱을 같은 자료로 견줄 때) ─────
  if (values.view) {
    const saved = JSON.parse(await readFile(values.view, 'utf8'));
    await page.send('Page.navigate', { url: 'about:blank' });
    await page.send('Page.navigate', { url: new URL(url).origin + '/README.md' });
    await delay(800);
    await page.eval(`(() => { const d = ${JSON.stringify(JSON.stringify(saved))}; const s = JSON.parse(d); localStorage.clear(); for (const [k, v] of Object.entries(s.ls)) localStorage.setItem(k, v); sessionStorage.setItem('__clockOff', s.off); if (s.workouts) sessionStorage.setItem('__fakeWorkouts', s.workouts); })()`);
    // 시계는 남긴 차이를 그대로 쓰면 지금 시각만큼 밀리므로, 파일 이름의 날로 다시 맞춘다
    const n = Number((values.view.match(/_store-(\d+)/) ?? [])[1]) || 180;
    day = `보기 ${n}일`;
    await setClock(dateOf(n), '21:00');
    if (values['open-gifts']) {   // 쌓인 완주 선물을 모두 연 사람(꾸미기 가방이 가득 찬 화면)
      await openApp();
      await drainSheets('보기-열자마자', { shotOn: false });
      const opened = await page.eval(`(() => { const b = [...document.querySelectorAll('#screen button')].find(x => /^모두 열기/.test(x.textContent.trim())); if (b) { b.click(); return b.textContent.trim(); } return null; })()`);
      note(`선물 모두 열기: ${opened}`);
      await delay(2500);
      await drainSheets('보기-선물', { shotOn: true });
    }
    if (values.profile) {   // 첫 화면까지 무엇에 시간이 드는지(4배 느리게): 함수별 자기 시간·포함 시간 상위. 한 번 열어 둔 뒤(같은 날 다시 연 때)를 잰다
      await openApp(); await drainSheets('프로파일앞', { shotOn: false });
      await page.send('Profiler.enable'); await page.send('Profiler.setSamplingInterval', { interval: 500 });
      await slow(true);
      await page.send('Page.navigate', { url: 'about:blank' });
      await page.send('Profiler.start');
      await page.send('Page.navigate', { url: url + '#/home' });
      await wait(`window.__readyAt > 0`, '홈 첫 화면', 60000);
      const { profile } = await page.send('Profiler.stop');
      await slow(false);
      note(`\n## 첫 화면 프로파일(4배 느리게) · 첫 화면 ${await page.eval('Math.round(window.__readyAt)')}ms\n${summarize(profile)}`);
      await delay(1500);
    }
    if (values['profile-apply']) {   // 새 기록 N개를 더해 "성장에 반영하기"를 누른 때부터 결과 창까지(4배 느리게)
      const k = Number(values['profile-apply']);
      const list = JSON.parse(saved.workouts || '[]');
      const last = list.at(-1);
      for (let i = 1; i <= k; i++) list.push({ ...last, platformId: last.platformId + '-p' + i, startDate: new Date(Date.parse(last.startDate) + i * 86400000).toISOString(), endDate: new Date(Date.parse(last.endDate) + i * 86400000).toISOString() });
      await setWorkouts(list);
      await setClock(new Date(Date.parse(list.at(-1).endDate) + 3600000 + 9 * 3600000).toISOString().slice(0, 10), '22:00');
      await openApp(); await drainSheets('반영앞', { shotOn: false });
      await page.send('Profiler.enable'); await page.send('Profiler.setSamplingInterval', { interval: 500 });
      await slow(true);
      await page.send('Profiler.start');
      await importWatch();
      if (k > 1) { await openApp(); const label = await page.eval(`[...document.querySelectorAll('#screen button')].map(b => b.textContent.trim()).find(t => /성장에 반영하기$/.test(t)) ?? null`);
        if (label) { const t0 = Date.now(); await click(label, '#screen'); await wait(`Boolean(${TOP})`, '요약 창', 300000); note(`반영 시간(4배): ${label} ${Date.now() - t0}ms`); } }
      const { profile } = await page.send('Profiler.stop');
      await slow(false);
      note(`\n## 반영 프로파일(4배 느리게, 새 기록 ${k}개)\n${summarize(profile)}`);
      await writeFile(join(outDir, `_반영-${k}.txt`), log.join('\n'));
      return;
    }
    // --first-open: 넣은 저장소를 처음 여는 시간(4배 느리게). 옛 형식 저장이면 새 앱은 여기서 칸 나누기 옮기기를 한 번 한다(2026-12-13)
    if (values['first-open']) { metrics.firstOpenMs = await coldHome(); note(`보기 첫 열기(4배): ${metrics.firstOpenMs}ms`); }
    await checkpoint(String(n));
    if (values.stress) await stress();
    // --apply-one: 다음 날 기록 하나를 가져와 "성장에 반영하기"를 누른 때부터 결과 장면까지(4배 느리게)
    if (values['apply-one']) {
      const list = JSON.parse(saved.workouts || '[]');
      const last = list.at(-1);
      const next = { ...last, platformId: last.platformId + '-one', startDate: new Date(Date.parse(last.startDate) + 86400000).toISOString(), endDate: new Date(Date.parse(last.endDate) + 86400000).toISOString() };
      await setWorkouts([...list, next]);
      await setClock(new Date(Date.parse(next.endDate) + 3600000 + 9 * 3600000).toISOString().slice(0, 10), '22:00');
      await openApp(); await drainSheets('반영앞', { shotOn: false });
      await slow(true);
      await importWatch();
      await slow(false);
      metrics.applyOne = applyTimes.at(-1) ?? null;
      note(`보기 기록 하나 반영(4배): ${JSON.stringify(metrics.applyOne)}`);
    }
    await writeFile(join(outDir, `_보기-${n}.json`), JSON.stringify(metrics, null, 1) + '\n');
    return;
  }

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
  const goalLabel = P.goal;
  await page.eval(`[...document.querySelectorAll('#screen button, #screen [role=radio]')].find(b => b.textContent.replace(/\\s+/g, ' ').trim().startsWith(${JSON.stringify(goalLabel)}))?.click()`);
  await delay(400);
  await click('이 목표로 정하기', '#screen').catch(() => note('‘이 목표로 정하기’ 단추를 못 찾음'));
  await delay(800);
  await drainSheets('목표정함', { shotOn: false });
  note(`상태: ${await state()}`);

  const runDays = new Set(P.runs.map(([d]) => d));
  const first = Number(values.from);
  const sundays = []; for (let d = 7; d <= lastDay; d += 7) sundays.push(d);
  const visitDays = [...new Set([...sundays, ...CHECKS.flatMap(c => [c - 1, c]), ...(P.extra ?? []), ...(P.battleEvery ? sundays.filter(d => d % P.battleEvery === 0) : [])])]
    .filter(d => d >= Math.max(2, first) && d <= lastDay).sort((a, b) => a - b);
  for (const n of visitDays) {
    day = `${n}일`;
    const run = P.runs.find(([d]) => d === n);
    const check = CHECKS.includes(n);
    const hm = run ? addMin(run[1], run[2] + 20) : '21:00';
    await setClock(dateOf(n), hm);
    await setWorkouts(runsUpTo(n));
    await openApp();
    await drainSheets('열자마자', { shotOn: false });
    const waiting = await page.eval(`(window.runee.store.get('runs') ?? []).filter(r => !r.past).length`);
    const fresh = P.runs.filter(([d]) => d <= n).length - waiting;
    if (fresh > 0) {
      await importWatch();
      await drainSheets(fresh > 1 ? '몰아반영' : '결과', { shotOn: check && values.shots });
      if (fresh > 1) {   // 여럿이면 홈으로 가서 한 장 요약
        await openApp();
        const label = await page.eval(`[...document.querySelectorAll('#screen button')].map(b => b.textContent.trim()).find(t => /성장에 반영하기$/.test(t)) ?? null`);
        if (label) { const t0 = Date.now(); await click(label, '#screen'); await wait(`Boolean(${TOP})`, '요약 창', 180000).catch(() => {}); note(`반영 시간: ${label} → 요약 창 ${Date.now() - t0}ms`); applyTimes.push({ day, button: label, ms: Date.now() - t0 }); await delay(1800); }
        await drainSheets('몰아반영-요약', { shotOn: false });
      }
      note(`${n}일: 새 기록 ${fresh}개 가져옴`);
    }
    if (P.battleEvery && n % P.battleEvery === 0 && !check) await battle().catch(e => note(`대결 걷기 실패: ${e.message}`));
    if (check) {
      await openApp();
      await drainSheets('홈창', { shotOn: false });
      await capture('홈', { full: true, shotOn: values.shots });
      await battle().catch(e => note(`대결 걷기 실패: ${e.message}`));
      await checkpoint(n);
    }
    note(`상태: ${await state()}`);
  }

  if (values.stress) await stress();
  await writeFile(join(outDir, '_숫자.json'), JSON.stringify({ metrics, applyTimes }, null, 1) + '\n');
});
note(`\n## 자동 점검\n${findings.length ? findings.join('\n') : '한도 말과 상점·결제 낱말이 한 화면에 함께 나온 곳 없음'}`);
await writeFile(join(outDir, '_기록.txt'), log.join('\n') + '\n');
console.log(`\n끝: ${outDir}`);
