// 상점 지도 테마 "미니어처 마을" 캡처 (2026-12-11, 지시문 briefs/지도-미니어처마을-상점테마.md).
// 폰 흉내(412×915)로 견본 자료를 넣고, 상점에서 이 테마를 땀방울로 산 뒤 상점 카드·미리보기·인증 만들기·오늘의 훈련 지도·달리는 중 지도를 찍는다.
//   node tools/smoke/map-theme-diorama.mjs
//   결과: tools/smoke/결과/지도미니어처/NN-이름.png (원본), briefs/지도-미니어처마을-상점테마-그림/ (커밋할 작은 판, 긴 변 1600 이하 JPEG)
// 크롬은 하나만, 포그라운드로 띄운다. 앱 코드·자료는 고치지 않는다(임시 크롬 프로필만 쓴다).
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { withBrowser, until } from './browser.mjs';
import { installFakePhone } from './fake-phone.mjs';
import { driveRoute, makeRoute } from './route.mjs';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const out = fileURLToPath(new URL('./결과/지도미니어처/', import.meta.url));
await mkdir(out, { recursive: true });
const ID = 'frame-map-diorama';
const NAME = '훈련 지도 · 미니어처 마을';
const rows = [];
let n = 0;

await withBrowser(repo, 412, 915, new AbortController().signal, async (page, browser, url) => {
  await Promise.all(['Page', 'Runtime'].map(d => page.send(`${d}.enable`)));
  await installFakePhone(page, 'android');
  await browser.send('Browser.grantPermissions', { origin: new URL(url).origin, permissions: ['geolocation'] });
  const ev = e => page.eval(e);
  const wait = (expr, what, timeout = 20_000) => until(async () => { try { return await ev(expr); } catch { return false; } }, what, timeout);
  const shot = async (name, note) => {
    await delay(900);
    const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
    const id = String(++n).padStart(2, '0');
    await writeFile(join(out, `${id}-${name}.png`), Buffer.from(data, 'base64'));
    rows.push({ id, name, note });
    console.log(id, name);
  };
  const click = (label, scope = 'body', starts = false) => ev(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(scope + ' button')})].find(x => (${starts} ? x.textContent.trim().startsWith(${JSON.stringify(label)}) : x.textContent.trim() === ${JSON.stringify(label)}) && x.getClientRects().length); b?.click(); return Boolean(b); })()`);
  const closeSheets = async () => { await ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); document.querySelectorAll('dialog[open]').forEach(d => d.close())`); await delay(400); };
  const routeReady = id => `document.body?.dataset.route === ${JSON.stringify(id)} && Boolean(document.querySelector('#screen .rn-mount > *'))`;

  // 견본 자료(몇 주 달린 사람) + 땀방울 300
  await page.send('Page.navigate', { url });
  await wait(routeReady('onboarding'), '처음 설정');
  await ev(`(async () => { const { loadSample } = await import(new URL('./core/sample.js', location.href)); loadSample(window.runee.store, 'active', window.runee.ctx.engine); })()`);
  await ev(`(() => { const s = window.runee.store; const w = s.get('wallet') ?? {}; s.set('wallet', { ...w, sweatRun: Math.max(w.sweatRun ?? 0, 300), sweat: Math.max(w.sweat ?? 0, 300) });
    s.set('inventory', (s.get('inventory') ?? []).filter(i => i?.id !== ${JSON.stringify(ID)})); s.set('skins', { frame: 'none', theme: 'default' }); return true; })()`);

  // ───── 상점: 카드 → 미리보기 → 사기 → 다음 인증에 쓰기 ─────
  await page.send('Page.navigate', { url: url + '#/shop' });
  await wait(routeReady('shop'), '상점');
  const card = `[...document.querySelectorAll('.rn-shop__product')].find(a => a.querySelector('h3')?.textContent.trim() === ${JSON.stringify(NAME)})`;
  await ev(`(() => { const d = [...document.querySelectorAll('details')].find(x => x.querySelector('.rn-shop__product')); document.querySelectorAll('details').forEach(x => { if (x.querySelector('.rn-shop__product')) x.open = true; }); return true; })()`);
  await wait(`Boolean(${card})`, '미니어처 마을 상품 카드');
  await wait(`Boolean(${card}.querySelector('canvas.rn-shop__code-icon'))`, '코드로 그린 아이콘');
  await ev(`${card}.scrollIntoView({ block: 'center' })`);
  await shot('상점-카드', `상점 땀방울 목록의 "${NAME}" 카드(코드로 그린 아이콘, 값 200)`);
  await ev(`[...${card}.querySelectorAll('button')].find(b => b.textContent.trim() === '미리보기').click()`);
  await delay(3000);
  await shot('상점-미리보기', '사기 전 미리보기(견본 길 + 앱에 들어 있는 여의도 견본 지도)');
  await closeSheets();
  await ev(`[...${card}.querySelectorAll('button')].find(b => !/미리보기|입어/.test(b.textContent)).click()`);
  await wait(`[...document.querySelectorAll('dialog[open] button, .rn-sheet button')].some(b => b.textContent.trim() === '사기')`, '사기 확인 창');
  await ev(`[...document.querySelectorAll('dialog[open] button, .rn-sheet button')].find(b => b.textContent.trim() === '사기').click()`);
  await wait(`(window.runee.store.get('inventory') ?? []).some(i => i?.id === ${JSON.stringify(ID)})`, '산 것이 가방에 들어감');
  await delay(600);
  await ev(`[...${card}.querySelectorAll('button')].find(b => !/미리보기|입어/.test(b.textContent))?.click()`);   // 다음 인증에 바로 쓰기
  await wait(`window.runee.store.get('skins')?.theme === ${JSON.stringify(ID)}`, '테마 고름');
  const wallet = await ev(`window.runee.ctx.wallet.total()`);
  rows.push({ id: '--', name: '산 뒤', note: `가방에 ${ID}, 고른 테마 ${ID}, 남은 땀방울 ${wallet}` });

  // ───── 인증 만들기(경로가 있는 가장 최근 기록) ─────
  const runId = await ev(`(() => { const r = [...(window.runee.store.get('runs') ?? [])].filter(x => Array.isArray(x.route) && x.route.length > 1 && x.source !== 'manual').sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt))[0]; return r?.id ?? null; })()`);
  if (runId) {
    await page.send('Page.navigate', { url: url + '#/share?runId=' + encodeURIComponent(runId) });
    await wait(routeReady('share'), '인증 만들기');
    await ev(`(() => { const c = document.querySelector('.j4-confirm input'); if (c && !c.checked) c.click(); return true; })()`);
    await delay(2000);
    await click('지도', '#screen');   // 지도 판(길 판)으로
    await delay(3500);
    await shot('인증-만들기', '인증 만들기 "지도" 판: 고른 테마(미니어처 마을)로 그린 인증 그림');
    // 오늘의 훈련 지도(기록 다시 보기)
    await page.send('Page.navigate', { url: url + '#/run?runId=' + encodeURIComponent(runId) });
    await wait(routeReady('run'), '오늘의 훈련');
    await delay(3500);
    await ev(`document.querySelector('#screen canvas')?.scrollIntoView({ block: 'center' })`);
    await shot('오늘의-훈련-지도', '오늘의 훈련 지도(기록 다시 보기)');
  } else rows.push({ id: '--', name: '인증 만들기', note: '경로가 있는 견본 기록이 없어 못 찍음' });

  // ───── 달리는 중 지도 ─────
  await page.send('Page.navigate', { url: url + '#/run' });
  await wait(routeReady('run'), '달리기 탭');
  await delay(800);
  if (!(await click('달리기 시작', '#screen')) && !(await click('시작', '#screen'))) throw new Error('달리기 시작 단추가 없어요');
  await delay(600);
  await click('계속', 'body', true);
  await wait(`Boolean(document.querySelector('.j4-live'))`, '달리는 중 화면', 15_000);
  // 앱의 위치 규칙(초속 8m 아래)을 지키는 속도: 3.5m/0.7초 = 초속 5m(run.mjs 기본값과 같다)
  const points = makeRoute({ km: 0.3, stepM: 3.5 });
  const driving = driveRoute((method, params) => page.send(method, params), points, { intervalMs: 700 });
  await delay(5000);
  await shot('달리는중-숫자', '달리는 중 화면(숫자). 지도 밖은 지금 어두운 바탕 그대로');
  await ev(`[...document.querySelectorAll('.j4-live button')].find(b => b.textContent.trim() === '지도').click()`);
  await driving;
  await delay(3500);   // 지도는 2.5초에 한 번 그린다
  const live = await ev(`(() => { const m = document.querySelector('.j4-live-map'); const t = m?.querySelector('.j4-live-map-metrics'); const cs = t && getComputedStyle(t);
    return { style: m?.dataset.mapStyle ?? null, chipBg: cs?.backgroundColor, chipColor: cs?.color, panelBg: m && getComputedStyle(m).backgroundColor }; })()`);
  rows.push({ id: '--', name: '달리는 중 지도 값', note: JSON.stringify(live) });
  await shot('달리는중-지도', '달리는 중 지도(미니어처 마을). 위 글자 띠를 밝은 바탕용으로 바꿨다');
  // 지도를 끌면 "내 위치" 단추가 나온다
  const box = await ev(`(() => { const r = document.querySelector('.j4-live-map canvas').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1 });
  for (let i = 1; i <= 8; i++) await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x - i * 12, y: box.y - i * 18, button: 'left', buttons: 1 });
  await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x - 96, y: box.y - 144, button: 'left', clickCount: 1 });
  await delay(1200);
  await ev(`document.querySelector('.j4-live-map > button')?.focus()`);
  await shot('달리는중-지도-끌기', '지도를 끈 뒤: "내 위치" 단추(밝은 바탕용 색, 초점 테두리 포함)');
  // 기본 테마로 돌린 같은 장면(견줌)
  await ev(`window.runee.store.set('skins', { frame: 'none', theme: 'default' })`);
  await delay(3500);
  await shot('달리는중-지도-기본', '견줌: 테마를 기본으로 돌린 같은 장면(지금 모습 그대로)');
  await ev(`window.runee.store.set('skins', { frame: 'none', theme: ${JSON.stringify(ID)} })`);
  await delay(800);
  // 기록 끝내기(두 번 누르기)는 하지 않는다. 임시 프로필이라 끝나면 지워진다.
});

const lines = ['# 미니어처 마을 지도 테마 캡처 (폰 흉내 412×915, ' + new Date().toISOString() + ')', '', '| 번호 | 화면 | 설명 |', '| --- | --- | --- |', ...rows.map(r => `| ${r.id} | ${r.name} | ${r.note} |`)];
await writeFile(join(out, '목록.md'), lines.join('\n') + '\n');
console.log(lines.join('\n'));
