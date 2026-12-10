// 화면마다 눈에 보이는 글에 원화 값(예: "6,600원", "월 4,900원")이 몇 번 나오는지 센다. 정식 판 모양: --public.
// 쓰는 법: node tools/smoke/sweep-won.mjs [--public] [--shots 폴더]
// 상점은 "나오면 알려 드려요" 칸의 자세히 창까지 열어 센다. 결과 캡처는 --shots 폴더에 상점·자세히 창 두 장.
import { fileURLToPath } from 'node:url';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { withBrowser, until } from './browser.mjs';
const repo = fileURLToPath(new URL('../../', import.meta.url));
const pub = process.argv.includes('--public');
const shotsAt = process.argv.indexOf('--shots');
const shots = shotsAt > 0 ? resolve(process.argv[shotsAt + 1]) : '';
if (shots) await mkdir(shots, { recursive: true });
await withBrowser(repo, 412, 915, new AbortController().signal, async (page, browser, url) => {
  await Promise.all(['Page', 'Runtime', 'Fetch'].map(d => page.send(`${d}.enable`, d === 'Fetch' ? { patterns: pub ? [{ urlPattern: '*core/tester-edition.js*' }] : [] } : {})));
  if (pub) page.onEvent = async (m, p) => { if (m === 'Fetch.requestPaused') await page.send('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'text/javascript' }, { name: 'Cache-Control', value: 'no-store' }], body: Buffer.from("export const TESTER_EDITION = false;\nexport const TESTER_UNTIL = '2027-03-01';\n").toString('base64') }).catch(() => {}); };
  const ready = r => `document.body?.dataset.route === ${JSON.stringify(r)} && Boolean(document.querySelector('#screen .rn-mount > *'))`;
  const go = async (hash, route) => { await page.send('Page.navigate', { url: 'about:blank' }); await page.send('Page.navigate', { url: url + hash }); await until(() => page.eval(ready(route)).catch(() => false), route, 30000); await delay(700); };
  const text = () => page.eval(`document.body.innerText + ' ' + [...document.querySelectorAll('details')].map(d => d.textContent).join(' ')`);
  const pattern = /.{0,16}(\d[\d,]*\s*원|월\s*\d[\d,]*\s*원|₩).{0,10}/g;
  let total = 0;
  const report = async (name) => { const t = await text(); const hits = [...t.matchAll(pattern)].map(m => m[0].replace(/\s+/g, ' ')); total += hits.length; console.log(`${name}: ${hits.length}곳${hits.length ? ' · ' + hits.join(' | ') : ''}`); };
  const shot = async (file) => { if (!shots) return; await delay(600); const { data } = await page.send('Page.captureScreenshot', { format: 'png' }); await writeFile(join(shots, file), Buffer.from(data, 'base64')); };
  const click = txt => page.eval(`(() => { const b = [...document.querySelectorAll('button, summary, .rn-seg__item')].find(x => x.textContent.includes(${JSON.stringify(txt)})); if (b) { b.click(); return true; } return false; })()`);
  await go('', 'onboarding'); await report('처음 설정');
  await page.eval(`(async () => { const { loadSample } = await import(new URL('./core/sample.js', location.href)); loadSample(window.runee.store, 'active', window.runee.ctx.engine); })()`);
  for (const [r, n] of [['home', '홈'], ['growth', '성장'], ['wardrobe', '꾸미기'], ['goals', '목표'], ['shop', '상점'], ['battle', '대결'], ['records', '내 기록'], ['run', '달리기'], ['settings', '설정'], ['contests', '대회(대결)']]) {
    await go('#/' + r, r); await report(n);
    if (r === 'shop') {
      await page.eval(`document.querySelector('#screen').scrollTo?.(0, 0); document.querySelectorAll('#screen details').forEach(d => { d.open = true; })`);
      await page.eval(`(document.querySelector('.rn-shop__wish')||document.body).scrollIntoView({ block: 'center' })`);
      await shot('상점-수요칸.png');
      await page.eval(`document.querySelector('.rn-shop__wish')?.click()`); await delay(500);
      await report('상점 · 수요 신청 자세히 창'); await shot('상점-자세히창.png');
      await page.eval(`document.querySelectorAll('.rn-sheet [aria-label], .rn-sheet button').forEach(() => {}); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`);
      await delay(300);
    }
  }
  await click('기록 대회'); await delay(500); await report('대회(기록 대회)');
  console.log(`합계: ${total}곳 (${pub ? '정식 판' : '시험판'})`);
});
