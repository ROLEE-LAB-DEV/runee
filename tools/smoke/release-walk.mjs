// 정식 판 처음부터 끝까지 리허설 (2026-12-14, briefs/개발-출시판-처음부터-점검.md).
// 정식 판 모양(TESTER_EDITION=false, RELEASE=true) + 폰 흉내(가짜 Capacitor, 412×915), 한국 시각.
//   1부 새 이용자: 처음 설정 → 가짜 헬스 커넥트로 첫 달리기 → 홈에서 성장 반영(2단계 장면) → 인증 화면
//   2부 누르기 훑기: 탭마다 눈에 보이는 단추를 하나씩 눌러 "눌러도 아무 일 없음", 가로로 넘친 것, 깨진 그림, "준비 중" 글을 센다
//   3부 첫 대결: 대회 → 대결 보기 → 상성 한 줄 → 작전 → 결과 → 다음 작전
//   4부 1년 쓴 사람: 1년치 달리기를 한꺼번에 가져와 반영 → 7·8·9단계 받는 줄, 주간 목표 사다리(확정 고르기), 신발 거리, 선물함
//   5부 늦게 들어온 기록(2026-12-14): 월·수에 뛰고 일요일 기록은 정산(화요일) 뒤에 들어온다 → 앱을 열 때 조용히 읽어 그 주 목표 달성으로 세는지, 알림 한 줄
//        (1부 뒤, 4부 앞에 돈다. 4부가 시계를 1년 뒤로 옮기므로)
// 화면 글은 결과 파일(`--out`/_기록.txt)에, 캡처는 꼭 필요한 것만 JPEG로 남긴다. 앱 코드는 바꾸지 않는다.
// 쓰는 법: node tools/smoke/release-walk.mjs [--out tmp/release-walk] [--only 1,2,3,4,5] [--shots]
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
  out: { type: 'string', default: 'tmp/release-walk' }, only: { type: 'string', default: '1,2,3,4,5' }, shots: { type: 'boolean' },
} });
const parts = new Set(values.only.split(','));
const outDir = join(repo, values.out);
await mkdir(outDir, { recursive: true });
const log = [];
const problems = [];
const note = text => { log.push(text); console.log(text); };
const problem = text => { problems.push(text); note('⚠ ' + text); };

const kst = (date, hm) => Date.parse(`${date}T${hm}:00+09:00`);
const dateOf = n => new Date(Date.parse('2027-02-08T12:00:00+09:00') + (n - 1) * 86_400_000).toISOString().slice(0, 10);
const workout = (id, date, hm, minutes, meters) => ({
  platformId: id, workoutType: 'running', startDate: new Date(kst(date, hm)).toISOString(),
  endDate: new Date(kst(date, hm) + minutes * 60000).toISOString(), duration: minutes * 60, totalDistance: meters,
  sourceName: 'Samsung Health', recordingMethod: 'active',
});
const PAST = [
  workout('p-1', '2027-01-12', '20:00', 33, 5000), workout('p-2', '2027-01-19', '19:50', 31, 5100),
  workout('p-3', '2027-01-26', '20:10', 34, 5000), workout('p-4', '2027-02-02', '20:05', 30, 4800),
];
// 1년(365일) 주 3~4회: 월·수·금 저녁 5~6km, 일요일 아침 10km
const YEAR = [];
for (let d = 1; d <= 365; d++) {
  const w = (d - 1) % 7;
  if (w === 6) YEAR.push(workout(`y${d}`, dateOf(d), '08:30', 62, 10000));
  else if ([0, 2, 4].includes(w)) YEAR.push(workout(`y${d}`, dateOf(d), '20:00', 32 + (d % 5), 5200 + (d % 5) * 180));
}

const clockScript = `(() => { const off = Number(sessionStorage.getItem('__clockOff') || 0); if (!off) return;
  const Real = Date; function Fake(...a) { if (!new.target) return new Real(Real.now() + off).toString(); return a.length ? new Real(...a) : new Real(Real.now() + off); }
  Fake.prototype = Real.prototype; Fake.now = () => Real.now() + off; Fake.parse = Real.parse; Fake.UTC = Real.UTC; Object.setPrototypeOf(Fake, Real); window.Date = Fake; })()`;

await withBrowser(repo, 412, 915, new AbortController().signal, async (page, browser, url) => {
  await Promise.all(['Page', 'Runtime', 'Fetch'].map(d => page.send(`${d}.enable`, d === 'Fetch' ? { patterns: [{ urlPattern: '*core/tester-edition.js*' }, { urlPattern: '*core/release-flag.js*' }] } : {})));
  const body = { 'tester-edition.js': "export const TESTER_EDITION = false;\nexport const TESTER_UNTIL = '2027-03-01';\n", 'release-flag.js': 'export const RELEASE = true;\n' };
  page.onEvent = (m, p) => { if (m === 'Fetch.requestPaused') page.send('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'text/javascript' }, { name: 'Cache-Control', value: 'no-store' }], body: Buffer.from(body[Object.keys(body).find(n => p.request.url.includes('core/' + n))] ?? '').toString('base64') }).catch(() => {}); };
  await page.send('Emulation.setTimezoneOverride', { timezoneId: 'Asia/Seoul' });
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: clockScript });
  await installFakePhone(page, 'android', {});
  const wait = (expression, what, timeout = 15000) => until(() => page.eval(expression).catch(() => false), what, timeout);
  const click = (label, scope = 'body') => wait(`(${findControl})(${JSON.stringify(label)}, ${JSON.stringify(scope)}, true)`, `‘${label}’ 단추`);
  const has = (label, scope = 'body') => page.eval(`(${findControl})(${JSON.stringify(label)}, ${JSON.stringify(scope)}, false)`);
  const ready = r => `document.body?.dataset.route === ${JSON.stringify(r)} && Boolean(document.querySelector('#screen .rn-mount > *'))`;
  const TOP = `([...document.querySelectorAll('.rn-sheet')].filter(e => e.getClientRects().length).at(-1) ?? document.querySelector('dialog[open]'))`;
  const textOf = top => page.eval(`(() => { const e = ${top ? TOP : `document.querySelector('#screen')`}; return e ? e.innerText.replace(/\\n{2,}/g, '\\n').trim() : ''; })()`);
  let shotNo = 0;
  const shot = async name => {
    if (!values.shots) return;
    await delay(500);
    const { data } = await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 78 });
    await writeFile(join(outDir, `${String(++shotNo).padStart(2, '0')}-${name}.jpg`), Buffer.from(data, 'base64'));
  };
  const sheetOpen = () => page.eval(`Boolean(${TOP})`);
  const setClock = async (date, hm) => page.eval(`sessionStorage.setItem('__clockOff', ${JSON.stringify(String(kst(date, hm) - Date.now()))})`);
  const setWorkouts = list => page.eval(`sessionStorage.setItem('__fakeWorkouts', ${JSON.stringify(JSON.stringify(list))})`);
  const openApp = async (hash = '#/home', route = 'home') => {
    await page.send('Page.navigate', { url: 'about:blank' });
    await page.send('Page.navigate', { url: url + hash });
    await wait(ready(route), route, 60000);
    await delay(1200);
  };
  const continueNotice = async () => {
    for (let i = 0; i < 25; i++) {
      if (await page.eval(`(() => { const b = [...document.querySelectorAll('.rn-sheet button')].find(x => x.textContent.trim() === '계속' && x.getClientRects().length); if (b) { b.click(); return true; } return false; })()`)) return true;
      await delay(120);
    }
    return false;
  };
  /** 열린 창을 글로 남기고 닫는다 */
  const drainSheets = async prefix => {
    for (let i = 1; i <= 10 && await sheetOpen(); i++) {
      note(`\n#### ${prefix} 창${i}\n${await textOf(true)}`);
      await layoutCheck(`${prefix} 창${i}`, TOP);
      const pressed = await page.eval(`(() => { const s = ${TOP}; const bs = [...s.querySelectorAll('button')].filter(b => b.getClientRects().length);
        const b = bs.find(x => /^(닫기|나중에|확인|홈으로|좋아요|계속)$/.test(x.textContent.trim())) ?? bs.at(-1); b?.click(); return b?.textContent.trim(); })()`);
      note(`→ 누름: ${pressed}`);
      await delay(800);
    }
  };
  /** 가로로 넘친 것·깨진 그림·글이 잘린 것을 센다(scope 안) */
  const layoutCheck = async (where, scope = `document.querySelector('#screen')`) => {
    const r = await page.eval(`(() => { const root = ${scope}; if (!root) return null; const W = innerWidth;
      const vis = el => { const s = getComputedStyle(el); return el.getClientRects().length && s.visibility !== 'hidden' && s.display !== 'none'; };
      const inScroller = el => { for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o === 'auto' || o === 'scroll' || o === 'hidden' || o === 'clip') return true; } return false; };
      const over = [...root.querySelectorAll('*')].filter(el => vis(el) && el.children.length === 0 && el.textContent.trim() && !inScroller(el)).filter(el => { const b = el.getBoundingClientRect(); return b.right > W + 1 || b.left < -1; }).map(el => el.textContent.trim().slice(0, 40));
      const broken = [...root.querySelectorAll('img')].filter(img => vis(img) && img.complete && img.getAttribute('src') && img.naturalWidth === 0).map(img => img.getAttribute('src').slice(-50));
      const clipped = [...root.querySelectorAll('button, h1, h2, h3, p, span, li')].filter(el => vis(el) && el.children.length === 0 && el.textContent.trim().length > 1).filter(el => { const s = getComputedStyle(el); return el.clientWidth > 2 && el.clientHeight > 2 && s.position !== 'absolute' && (s.overflow === 'hidden' || s.overflowX === 'hidden') && s.textOverflow !== 'ellipsis' && el.scrollWidth > el.clientWidth + 2 && !/-webkit-box/.test(s.display); }).map(el => el.textContent.trim().slice(0, 40));
      const docOver = document.documentElement.scrollWidth > W + 1;
      return { over: [...new Set(over)].slice(0, 8), broken: [...new Set(broken)].slice(0, 8), clipped: [...new Set(clipped)].slice(0, 8), docOver }; })()`).catch(() => null);
    if (!r) return;
    if (r.docOver) problem(`${where}: 문서 가로 넘침`);
    if (r.over.length) problem(`${where}: 화면 밖으로 나간 글 ${r.over.join(' | ')}`);
    if (r.broken.length) problem(`${where}: 깨진 그림 ${r.broken.join(' | ')}`);
    if (r.clipped.length) problem(`${where}: 잘린 글(넘침 숨김) ${r.clipped.join(' | ')}`);
  };
  const soonWords = /준비 중|준비중|시험판|시험 판|테스터|비공개 시험|미구현|TODO|undefined|NaN|\[object/;
  const wordCheck = async (where, top = false) => {
    const t = await textOf(top);
    const hits = t.split('\n').filter(x => soonWords.test(x));
    if (hits.length) problem(`${where}: 걸리는 글 ${hits.slice(0, 5).join(' | ')}`);
  };
  const state = () => page.eval(`(() => { const s = window.runee.store; const runs = s.get('runs') ?? []; const w = s.get('wallet') ?? {};
    return JSON.stringify({ runs: runs.length, applied: runs.filter(r => r.applied).length, stage: s.get('body')?.stage, sweat: w.sweat, inv: (s.get('inventory') ?? []).length, goals: s.get('goals')?.achieved ?? null }); })()`);
  const applyOnHome = async prefix => {
    const label = await page.eval(`[...document.querySelectorAll('#screen button')].map(b => b.textContent.trim()).find(t => /성장에 반영하기$/.test(t)) ?? null`);
    note(`홈 반영 단추: ${label}`);
    if (!label) return false;
    await wait(`(${findControl})(${JSON.stringify(label)}, '#screen', true)`, `‘${label}’ 단추`, 180000);   // 기록이 많으면 반영 준비 동안 단추가 잠깐 잠긴다
    await wait(`Boolean(${TOP})`, '결과 창', 300000);
    await delay(2500);
    await shot(prefix);
    await drainSheets(prefix);
    return true;
  };
  const step = async (name, fn) => { try { await fn(); } catch (error) { problem(`${name}: 흐름 실패 ${error.message.split('\n')[0]}`); } };

  // ───── 1부: 새 이용자 ─────
  await page.send('Page.navigate', { url: 'about:blank' });
  await page.send('Page.navigate', { url: new URL(url).origin + '/README.md' });
  await delay(800);
  await setClock('2027-02-08', '20:30');
  await setWorkouts([...PAST, workout('d1', '2027-02-08', '19:40', 32, 5100)]);
  await openApp('', 'onboarding');
  note(`판: TESTER_EDITION=${await page.eval("import(new URL('./core/tester-edition.js', location.href)).then(m => m.TESTER_EDITION)")} RELEASE=${await page.eval("import(new URL('./core/release-flag.js', location.href)).then(m => m.RELEASE)")}`);
  await step('처음 설정', async () => {
    const progress = "document.querySelector('.rn-onboarding__dots')?.getAttribute('aria-label')";
    for (let i = 0; i < 20; i++) {
      const onGift = await page.eval(`[...document.querySelectorAll('#screen h1, #screen h2, #screen h3')].some(el => el.textContent.trim() === '첫 선물')`);
      const label = await page.eval(progress) ?? '';
      note(`\n### 처음 설정 ${i + 1} (${label})\n${await textOf(false)}`);
      await layoutCheck(`처음 설정 ${i + 1}`);
      await wordCheck(`처음 설정 ${i + 1}`);
      if (i === 0 || onGift) await shot(`설정${i + 1}`);
      if (onGift) break;
      if (await page.eval(`Boolean([...document.querySelectorAll('.rn-onboarding button')].find(b => b.textContent.trim() === '평소 달리기 수준 알아보기')) && !document.querySelector('.rn-onboarding').dataset.rw`)) {
        await click('평소 달리기 수준 알아보기', '.rn-onboarding');
        await continueNotice();
        await delay(2500);
        await page.eval(`document.querySelector('.rn-onboarding').dataset.rw = '1'`);
        note(`(헬스 커넥트 뒤) ${await textOf(false)}`);
      }
      await delay(300);
      const next = await page.eval(`(() => {
        const page = document.querySelector('.rn-onboarding');
        const name = page.querySelector('#rn-onboarding-name');
        if (name) { name.value = '처음러너'; name.dispatchEvent(new Event('input', { bubbles: true })); }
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
    await drainSheets('첫 홈');
    note(`\n### 첫 홈\n${await textOf(false)}`);
    note(`상태: ${await state()}`);
  });
  await step('첫 달리기 반영', async () => {
    const before = JSON.parse(await state()).stage;
    if (!await applyOnHome('첫 달리기 결과')) problem('첫 달리기: 홈에 "성장에 반영하기" 단추가 없음');
    const after = JSON.parse(await state()).stage;
    note(`몸 단계: ${before} → ${after}`);
    if (after !== 2) problem(`첫 달리기 뒤 몸 단계가 ${after} (2단계여야 함)`);
    await openApp('#/home', 'home');
    await drainSheets('첫 달리기 뒤 홈');
    note(`\n### 첫 달리기 뒤 홈\n${await textOf(false)}`);
    await shot('첫달리기뒤-홈');
  });
  await step('인증 화면', async () => {
    await openApp('#/share', 'share');
    await delay(2500);
    note(`\n### 인증\n${await textOf(false)}`);
    await layoutCheck('인증');
    await wordCheck('인증');
    for (const label of ['인증 저장하기', '저장하기', '이미지 저장']) {
      if (await has(label, '#screen')) { await click(label, '#screen'); await delay(2500); note(`인증 "${label}" 누름 → 공유 호출 ${await page.eval('JSON.stringify((window.__fakeShares ?? window.__shares ?? []).length ?? null)').catch(() => '?')}`); break; }
    }
    await drainSheets('인증 뒤');
  });

  await step('주간 목표 정하기', async () => {
    await openApp('#/goals', 'goals');
    await drainSheets('목표 열 때');
    await click('주 3회', '#screen');
    await delay(300);
    await click('이 목표로 정하기', '#screen');
    await delay(1200);
    await drainSheets('목표 정한 뒤');
    note(`\n### 주간 목표 정한 뒤\n${await textOf(false)}`);
  });

  // ───── 2부: 누르기 훑기 ─────
  const ROUTES = ['home', 'growth', 'wardrobe', 'goals', 'shop', 'contests', 'records', 'run', 'settings', 'inbox'];
  const sweep = async who => {
    for (const route of ROUTES) {
      await step(`${who} ${route}`, async () => {
        await openApp('#/' + route, route);
        await drainSheets(`${who} ${route} 열 때`);
        await page.eval(`document.querySelectorAll('#screen details').forEach(d => { d.open = true; })`);
        await delay(300);
        note(`\n### ${who} · ${route}\n${await textOf(false)}`);
        await layoutCheck(`${who} ${route}`);
        await wordCheck(`${who} ${route}`);
        const labels = await page.eval(`[...document.querySelectorAll('#screen button, #screen a[href], #screen [role="button"]')].filter(b => b.getClientRects().length && !b.matches(':disabled,[aria-disabled="true"]')).map(b => (b.textContent.replace(/\\s+/g, ' ').trim() || b.getAttribute('aria-label') || '').slice(0, 40))`);
        const seen = new Map();
        const dead = [];
        for (let i = 0; i < Math.min(labels.length, 70); i++) {
          const label = labels[i];
          const nth = seen.get(label) ?? 0; seen.set(label, nth + 1);
          if (/삭제|지우기|초기화|계정|모두 지우|처음부터|백업 되살리기|불러오기|^[1-9]단계$/.test(label)) continue;   // "내 모습 고정"의 단계 칸은 누르면 모습이 고정돼 뒤 장면(1년)이 흐려진다   // 되돌리기 어려운 것은 누르지 않는다
          if (i > 0) { await openApp('#/' + route, route).catch(() => {}); await drainSheets(`${who} ${route} 다시`); await page.eval(`document.querySelectorAll('#screen details').forEach(d => { d.open = true; })`); await delay(200); }
          const before = await page.eval(`JSON.stringify([location.hash, document.querySelector('#screen')?.innerText.length, [...document.querySelectorAll('.rn-sheet, dialog[open]')].filter(e => e.getClientRects().length).length, document.activeElement?.outerHTML?.length ?? 0, document.querySelector('#screen')?.innerHTML.length])`);
          const ok = await page.eval(`(() => { const bs = [...document.querySelectorAll('#screen button, #screen a[href], #screen [role="button"]')].filter(b => b.getClientRects().length && !b.matches(':disabled,[aria-disabled="true"]') && ((b.textContent.replace(/\\s+/g, ' ').trim() || b.getAttribute('aria-label') || '').slice(0, 40)) === ${JSON.stringify(label)}); const b = bs[${nth}]; if (!b) return false; b.scrollIntoView({ block: 'center' }); b.click(); return true; })()`).catch(() => false);
          if (!ok) continue;
          await delay(900);
          const after = await page.eval(`JSON.stringify([location.hash, document.querySelector('#screen')?.innerText.length, [...document.querySelectorAll('.rn-sheet, dialog[open]')].filter(e => e.getClientRects().length).length, document.activeElement?.outerHTML?.length ?? 0, document.querySelector('#screen')?.innerHTML.length])`).catch(() => 'navigated');
          if (after === before) dead.push(label);
          if (await sheetOpen()) {
            const t = await textOf(true);
            note(`  [${label}] → 창: ${t.slice(0, 300).replace(/\n/g, ' / ')}`);
            await layoutCheck(`${who} ${route} [${label}] 창`, TOP);
            await wordCheck(`${who} ${route} [${label}] 창`, true);
          } else if (!/^navigated$/.test(after) && JSON.parse(after)[0] !== JSON.parse(before)[0]) {
            note(`  [${label}] → ${JSON.parse(after)[0]}`);
            await layoutCheck(`${who} ${route} [${label}] → ${JSON.parse(after)[0]}`);
            await wordCheck(`${who} ${route} [${label}] → ${JSON.parse(after)[0]}`);
          }
        }
        note(`  단추 ${labels.length}개 눌러 봄${labels.length > 70 ? '(앞 70개)' : ''} · 반응 없음 ${dead.length}: ${dead.join(' | ')}`);
        if (dead.length) problem(`${who} ${route}: 눌러도 반응 없는 단추 ${dead.join(' | ')}`);
      });
    }
  };
  if (parts.has('2')) await sweep('새 이용자');

  // ───── 3부: 첫 대결 ─────
  if (parts.has('3')) await step('첫 대결', async () => {
    await openApp('#/contests', 'contests');
    await drainSheets('대회 열 때');
    note(`\n### 대회\n${await textOf(false)}`);
    await click('대결 보기', '#screen');
    await wait(`Boolean(document.querySelector('.rg-entry'))`, '출전 화면', 30000);
    await wait(`Boolean(document.querySelector('.rg-entry .rg-course-option'))`, '코스 단추', 30000);   // 경기 전 예상은 2026-12-16에 뺐다
    await delay(800);
    const entry = await page.eval(`document.querySelector('.rg-entry').innerText.replace(/\\n{2,}/g, '\\n')`);
    note(`\n### 대결 출전\n${entry}`);
    await layoutCheck('대결 출전', `document.querySelector('.rg-entry')`);
    await wordCheck('대결 출전');
    await shot('대결-출전');
    await click('작전 고르기');
    await wait(`[...document.querySelectorAll('h1')].some(h => h.textContent.includes('작전 고르기'))`, '작전 화면');
    note(`\n### 대결 작전\n${await page.eval(`document.querySelector('.rg-screen')?.innerText.replace(/\\n{2,}/g, '\\n') ?? ''`)}`);
    await layoutCheck('대결 작전', `document.querySelector('.rg-screen') ?? document.body`);
    await page.eval(`document.querySelector('[aria-label="작전"] button')?.click()`);
    await click('출발');
    await click('결과 바로 보기');
    await wait(`[...document.querySelectorAll('h1')].some(h => h.textContent.includes('대결 결과'))`, '결과 화면', 30000);
    await delay(1200);
    note(`\n### 대결 결과\n${await page.eval(`document.querySelector('.rg-screen')?.innerText.replace(/\\n{2,}/g, '\\n') ?? document.body.innerText`)}`);
    await layoutCheck('대결 결과', `document.querySelector('.rg-screen') ?? document.body`);
    await wordCheck('대결 결과');
    await page.eval(`document.querySelector('[aria-label="승부 구간과 다음 작전"]')?.scrollIntoView({ block: 'center' })`);
    await shot('대결-결과');
    // 이 칸은 2위 아래일 때만 있다(1위면 만들지 않는다)
    const lastPlace = await page.eval(`(window.runee.store.get('battles') ?? []).at(-1)?.place ?? 0`);
    if (lastPlace > 1 && !await page.eval(`Boolean(document.querySelector('[aria-label="승부 구간과 다음 작전"]'))`)) problem('대결 결과: "승부 구간과 다음 작전" 칸 없음');
    note(`상태: ${await state()} · 대결 ${await page.eval(`JSON.stringify((window.runee.store.get('battles') ?? []).map(b => ({ official: b.official, place: b.place, sweat: b.rewards?.sweat ?? b.sweat ?? null })))`)}`);
  });

  // ───── 5부: 늦게 들어온 기록 ─────
  if (parts.has('5')) await step('늦게 들어온 기록', async () => {
    const early = [...PAST, workout('d1', '2027-02-08', '19:40', 32, 5100), workout('l-wed', '2027-02-10', '20:00', 31, 5000)];
    const goalsNow = () => page.eval(`JSON.stringify((({ achieved, missed, settled }) => ({ achieved, missed, settled }))(window.runee.store.get('goals') ?? {}))`);
    // 수요일 밤: 앱을 열면 수요일 기록을 조용히 읽어 온다(가져오기 단추를 누르지 않음)
    await setClock('2027-02-10', '21:00');
    await setWorkouts(early);
    await openApp('#/home', 'home');
    await drainSheets('늦은 기록 수요일');
    await wait(`(window.runee.store.get('runs') ?? []).some(r => r.startedAt?.startsWith('2027-02-10'))`, '수요일 기록 조용히 읽기', 20000)
      .catch(() => problem('늦은 기록: 앱을 열 때 수요일 기록을 읽지 않음'));
    // 다음 주 화요일: 일요일 기록은 아직 폰에 없다 → 지난주(2회)는 못 채움으로 정산
    await setClock('2027-02-16', '12:00');
    await openApp('#/home', 'home');
    await drainSheets('늦은 기록 화요일');
    note(`늦은 기록 · 화요일 정산 뒤 ${await goalsNow()}`);
    // 그날 저녁 워치가 일요일 기록을 늦게 올렸다 → 앱을 다시 열면 조용히 읽고 그 주 목표 달성으로 센다
    await setClock('2027-02-16', '20:00');
    await setWorkouts([...early, workout('l-sun', '2027-02-14', '08:30', 60, 10000)]);
    await page.send('Page.navigate', { url: 'about:blank' });
    await page.send('Page.navigate', { url: url + '#/home' });
    const seen = await until(() => page.eval(`(t => /늦게 들어온 기록/.test(t) ? t : '')(document.getElementById('rn-toast')?.innerText ?? '')`).catch(() => ''), '늦은 기록 알림', 20000).catch(() => '');
    note(`늦은 기록 · 알림: ${seen || '(없음)'}`);
    await shot('늦은기록-알림');
    if (!/늦게 들어온 기록/.test(seen)) problem('늦은 기록: 알림 한 줄이 안 보임');
    await delay(3000);
    const g = JSON.parse(await goalsNow());
    note(`늦은 기록 · 다시 연 뒤 ${JSON.stringify(g)}`);
    if (g.achieved !== 1) problem(`늦은 기록: 달성 ${g.achieved}번(1번이어야 함)`);
    await openApp('#/goals', 'goals');
    await drainSheets('늦은 기록 목표');
    note(`\n### 늦은 기록 · 목표\n${await textOf(false)}`);
    await shot('늦은기록-목표');
    await layoutCheck('늦은 기록 목표');
  });

  // ───── 4부: 1년 쓴 사람 ─────
  if (parts.has('4')) await step('1년 쓴 사람', async () => {
    await setClock(dateOf(366), '21:30');
    await setWorkouts([...PAST, workout('d1', '2027-02-08', '19:40', 32, 5100), ...YEAR.filter(w => !w.platformId.endsWith('y1'))]);
    await openApp('#/run', 'run');
    await drainSheets('1년 달리기 탭');
    const label = '워치 기록 가져오기';
    if (!await has(label, '#screen')) { await click('기록 추가', '#screen').catch(() => {}); await delay(600); }
    await click(label, '#screen');
    await continueNotice();
    await delay(5000);
    await drainSheets('1년 가져온 뒤');
    await openApp('#/home', 'home');
    await drainSheets('1년 홈 열 때');
    await applyOnHome('1년 반영 결과');
    note(`1년 상태: ${await state()}`);
    const st = JSON.parse(await state());
    const inv = await page.eval(`JSON.stringify((window.runee.store.get('inventory') ?? []).map(i => i.id))`);
    note(`가진 것: ${inv}`);
    for (const id of ['outfit-race', 'tint-race-gold', 'patch-race-day']) if (st.stage >= 9 && !inv.includes(id)) problem(`1년: 9단계인데 ${id} 없음`);
    // 홈의 완주 선물 모두 열기(겹친 장비가 땀방울 5로 바뀌는 장면)
    await openApp('#/home', 'home');
    await drainSheets('1년 홈 선물 앞');
    const all = await page.eval(`[...document.querySelectorAll('#screen button')].map(b => b.textContent.trim()).find(t => /^모두 열기/.test(t)) ?? null`);
    if (all) {
      const sweatBefore = JSON.parse(await state()).sweat;
      await click(all, '#screen');
      await wait(`Boolean(${TOP})`, '선물 창', 120000);
      await delay(2500);
      await shot('1년-선물모두열기');
      await drainSheets('1년 선물 모두 열기');
      note(`선물 연 뒤 땀방울 ${sweatBefore} → ${JSON.parse(await state()).sweat}`);
    } else problem('1년: 홈에 "모두 열기" 단추 없음');
    for (const route of ['home', 'growth', 'wardrobe', 'goals', 'inbox', 'contests', 'records', 'shop']) {
      await openApp('#/' + route, route);
      await drainSheets(`1년 ${route} 열 때`);
      await page.eval(`document.querySelectorAll('#screen details').forEach(d => { d.open = true; })`);
      await delay(400);
      note(`\n### 1년 · ${route}\n${await textOf(false)}`);
      await layoutCheck(`1년 ${route}`);
      await wordCheck(`1년 ${route}`);
      if (['goals', 'wardrobe', 'inbox'].includes(route)) await shot(`1년-${route}`);
    }
  });
  if (parts.has('2') && parts.has('4')) await sweep('1년');
});

await writeFile(join(outDir, '_기록.txt'), log.join('\n'));
await writeFile(join(outDir, '_문제.txt'), problems.join('\n') || '없음');
console.log(`\n문제 ${problems.length}개 · ${join(outDir, '_문제.txt')}`);
