// 정식 판(--edition public과 같은 모양: TESTER_EDITION=false, RELEASE=true) 막다른 곳 훑기 (2026-12-10, briefs/개발-출시다듬기-3.md 2번).
// 폰 흉내(가짜 Capacitor) + 견본 자료로 화면마다 열어, 눈에 보이는 글에서 "준비 중·시험판·테스터·곧 열려요" 같은 말과
// 눌러도 아무 일 없는 단추(눌러 본 뒤 화면·창이 안 바뀐 것)를 센다. 쓰는 법: node tools/smoke/public-sweep.mjs [--tester]
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { withBrowser, until } from './browser.mjs';
import { installFakePhone } from './fake-phone.mjs';
const repo = fileURLToPath(new URL('../../', import.meta.url));
const tester = process.argv.includes('--tester');
const words = /준비 중|준비중|시험판|시험 판|테스터|비공개 시험|곧 열려요|나중에 열려요|열 수 없|아직 못|미구현|TODO|undefined|NaN|\[object/;
const routes = ['home', 'growth', 'wardrobe', 'goals', 'shop', 'contests', 'battle', 'records', 'run', 'share', 'settings'];
await withBrowser(repo, 412, 915, new AbortController().signal, async (page, browser, url) => {
  await Promise.all(['Page', 'Runtime', 'Fetch'].map(d => page.send(`${d}.enable`, d === 'Fetch' && !tester ? { patterns: [{ urlPattern: '*core/tester-edition.js*' }, { urlPattern: '*core/release-flag.js*' }] } : {})));
  if (!tester) {
    const body = { 'tester-edition.js': "export const TESTER_EDITION = false;\nexport const TESTER_UNTIL = '2027-03-01';\n", 'release-flag.js': 'export const RELEASE = true;\n' };
    page.onEvent = (m, p) => { if (m === 'Fetch.requestPaused') page.send('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'text/javascript' }, { name: 'Cache-Control', value: 'no-store' }], body: Buffer.from(body[Object.keys(body).find(n => p.request.url.includes('core/' + n))] ?? '').toString('base64') }).catch(() => {}); };
  }
  await installFakePhone(page, 'android', {});
  const ready = r => `document.body?.dataset.route === ${JSON.stringify(r)} && Boolean(document.querySelector('#screen .rn-mount > *'))`;
  const go = async (hash, route) => { await page.send('Page.navigate', { url: 'about:blank' }); await page.send('Page.navigate', { url: url + hash }); await until(() => page.eval(ready(route)).catch(() => false), route, 30000); await delay(900); };
  await go('', 'onboarding');
  await page.eval(`(async () => { const { loadSample } = await import(new URL('./core/sample.js', location.href)); loadSample(window.runee.store, 'active', window.runee.ctx.engine); })()`);
  console.log(`판: ${tester ? '시험 판' : '정식 판'} · TESTER_EDITION=${await page.eval("import(new URL('./core/tester-edition.js', location.href)).then(m => m.TESTER_EDITION)")} RELEASE=${await page.eval("import(new URL('./core/release-flag.js', location.href)).then(m => m.RELEASE)")}`);
  let hits = 0;
  for (const route of routes) {
    await go('#/' + route, route);
    await page.eval(`document.querySelectorAll('#screen details').forEach(d => { d.open = true; })`);
    const found = await page.eval(`(() => { const t = document.querySelector('#screen').innerText.split('\\n').map(x => x.trim()).filter(Boolean); const re = ${words}; return t.filter(x => re.test(x)); })()`);
    const dead = await page.eval(`(() => [...document.querySelectorAll('#screen button')].filter(b => b.disabled || b.getAttribute('aria-disabled') === 'true').map(b => b.textContent.trim().slice(0, 30)))()`);
    hits += found.length;
    console.log(`${route}: 글 ${found.length}곳${found.length ? ' · ' + found.map(x => x.slice(0, 60)).join(' | ') : ''} · 막힌 단추 ${dead.length}${dead.length ? ' · ' + dead.join(' | ') : ''}`);
  }
  console.log(`합계: ${hits}곳`);
});
