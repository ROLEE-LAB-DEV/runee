// 화면마다 눈에 보이는 글에 "준비 중"·"곧 열려요"가 몇 번 나오는지 센다(정식 판 모양: --public). 쓰는 법: node tools/smoke/sweep-soon.mjs [--public]
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { withBrowser, until } from './browser.mjs';
const repo = fileURLToPath(new URL('../../', import.meta.url));
const pub = process.argv.includes('--public');
await withBrowser(repo, 412, 915, new AbortController().signal, async (page, browser, url) => {
  await Promise.all(['Page', 'Runtime', 'Fetch'].map(d => page.send(`${d}.enable`, d === 'Fetch' ? { patterns: pub ? [{ urlPattern: '*core/tester-edition.js*' }] : [] } : {})));
  if (pub) page.onEvent = async (m, p) => { if (m === 'Fetch.requestPaused') await page.send('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'text/javascript' }, { name: 'Cache-Control', value: 'no-store' }], body: Buffer.from("export const TESTER_EDITION = false;\nexport const TESTER_UNTIL = '2027-03-01';\n").toString('base64') }).catch(() => {}); };
  const ready = r => `document.body?.dataset.route === ${JSON.stringify(r)} && Boolean(document.querySelector('#screen .rn-mount > *'))`;
  const go = async (hash, route) => { await page.send('Page.navigate', { url: 'about:blank' }); await page.send('Page.navigate', { url: url + hash }); await until(() => page.eval(ready(route)).catch(() => false), route, 30000); await delay(700); };
  const text = () => page.eval(`document.querySelector('#screen').innerText + ' ' + [...document.querySelectorAll('#screen details')].map(d => d.textContent).join(' ')`);
  const re = /준비 중|곧 열려요|열릴 예정|다음 업데이트/g;
  const report = async (name) => { const t = await text(); const hits = [...t.matchAll(/.{0,18}(준비 중|곧 열려요|열릴 예정|다음 업데이트).{0,14}/g)].map(m => m[0].replace(/\s+/g, ' ')); console.log(`${name}: ${hits.length}곳${hits.length ? ' · ' + hits.join(' | ') : ''}`); };
  await go('', 'onboarding'); await report('처음 설정');
  await page.eval(`(async () => { const { loadSample } = await import(new URL('./core/sample.js', location.href)); loadSample(window.runee.store, 'active', window.runee.ctx.engine); })()`);
  for (const [r, n] of [['home', '홈'], ['growth', '성장'], ['wardrobe', '꾸미기'], ['goals', '목표'], ['shop', '상점'], ['battle', '대결'], ['records', '내 기록'], ['run', '달리기'], ['settings', '설정'], ['contests', '대회(대결)']]) { await go('#/' + r, r); await report(n); }
  await page.eval(`[...document.querySelectorAll('.rn-seg__item')].find(b => b.textContent.includes('기록 대회'))?.click()`); await delay(500); await report('대회(기록 대회)');
});
