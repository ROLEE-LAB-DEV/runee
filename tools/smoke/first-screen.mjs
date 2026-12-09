// 첫 화면 시간 재기 (2026-12-09, 정식 판 다듬기 1): 처음 설정 첫 화면과 홈 첫 그림이 뜨기까지를 폰 흉내(CPU 4배 느리게, 412×915)로 잰다.
// 시간 말고도 그때 불러온 파일 수·크기·큰 파일 상위를 함께 적어 원인을 찾는다. 크롬은 한 번에 하나만 띄운다.
// 쓰는 법: node tools/smoke/first-screen.mjs [--slow 4] [--runs 3] [--public] [--label 이름] [--shots 폴더]
//   --public  TESTER_EDITION=false인 정식 판 모양으로 본다(core/tester-edition.js 요청만 바꿔 끼운다. 파일은 고치지 않는다).
//   --shots   정식 판 화면 캡처를 이 폴더에 저장(대회·성장·설정·처음 설정).
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { freemem } from 'node:os';
import { withBrowser, until } from './browser.mjs';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const { values } = parseArgs({ options: {
  slow: { type: 'string', default: '4' }, runs: { type: 'string', default: '3' },
  public: { type: 'boolean' }, label: { type: 'string', default: '' }, shots: { type: 'string' }, native: { type: 'boolean' },
} });
if (freemem() / 1024 ** 3 < 1.5) { console.log('메모리 여유가 1.5GB 아래라 미뤄요.'); process.exit(2); }

const abort = new AbortController();
process.on('SIGINT', () => abort.abort(new Error('중단')));
const out = { label: values.label, slow: Number(values.slow), public: Boolean(values.public), screens: {} };

await withBrowser(repo, 412, 915, abort.signal, async (page, browser, url) => {
  await Promise.all(['Page', 'Runtime', 'Network', 'Fetch'].map(d => page.send(`${d}.enable`, d === 'Fetch' ? { patterns: values.public ? [{ urlPattern: '*core/tester-edition.js*' }] : [] } : {})));
  if (values.public) {
    page.onEvent = async (method, params) => {
      if (method !== 'Fetch.requestPaused') return;
      const body = `export const TESTER_EDITION = false;\nexport const TESTER_UNTIL = '2027-03-01';\n`;
      await page.send('Fetch.fulfillRequest', { requestId: params.requestId, responseCode: 200,
        responseHeaders: [{ name: 'Content-Type', value: 'text/javascript' }, { name: 'Cache-Control', value: 'no-store' }],
        body: Buffer.from(body).toString('base64') }).catch(() => {});
    };
  }
  await page.send('Emulation.setCPUThrottlingRate', { rate: out.slow });
  const ready = route => `document.body?.dataset.route === ${JSON.stringify(route)} && Boolean(document.querySelector('#screen .rn-mount > *'))`;
  const wait = (expr, what, timeout = 60_000) => until(async () => { try { return await page.eval(expr); } catch { return false; } }, what, timeout);

  async function measure(name, hash, route, runs) {
    const times = []; let detail = null;
    for (let i = 0; i < runs; i++) {
      await page.send('Page.navigate', { url: 'about:blank' });
      const t0 = Date.now();
      await page.send('Page.navigate', { url: url + hash });
      await wait(ready(route), `${name} 화면`);
      times.push(Date.now() - t0);
      detail = await page.eval(`(() => {
        const res = performance.getEntriesByType('resource');
        const fcp = performance.getEntriesByType('paint').find(e => e.name === 'first-contentful-paint')?.startTime ?? null;
        const kind = r => /\\.(png|jpe?g|webp|gif|svg)/i.test(r.name) ? 'img' : /\\.js/.test(r.name) ? 'js' : /\\.css/.test(r.name) ? 'css' : 'etc';
        const sum = {}; for (const r of res) { const k = kind(r); sum[k] ??= { n: 0, kb: 0 }; sum[k].n++; sum[k].kb += (r.encodedBodySize || r.transferSize || 0) / 1024; }
        const big = res.map(r => ({ f: r.name.replace(location.origin, ''), kb: Math.round((r.encodedBodySize || 0) / 1024), at: Math.round(r.startTime), end: Math.round(r.responseEnd) }))
          .sort((a, b) => b.kb - a.kb).slice(0, 8);
        const lastJs = Math.max(0, ...res.filter(r => kind(r) === 'js').map(r => r.responseEnd));
        const lastImg = Math.max(0, ...res.filter(r => kind(r) === 'img').map(r => r.responseEnd));
        return { fcp, count: res.length, sum, big, lastJs: Math.round(lastJs), lastImg: Math.round(lastImg) };
      })()`);
    }
    times.sort((a, b) => a - b);
    out.screens[name] = { medianMs: times[Math.floor(times.length / 2)], timesMs: times, ...detail };
  }

  await measure('처음 설정', '', 'onboarding', Number(values.runs));
  await page.eval(`(async () => { const { loadSample } = await import(new URL('./core/sample.js', location.href)); loadSample(window.runee.store, 'active', window.runee.ctx.engine); })()`);
  await measure('홈', '#/home', 'home', Number(values.runs));

  if (values.shots) {
    await mkdir(values.shots, { recursive: true });
    await page.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    const shot = async (file) => { await delay(900); const { data } = await page.send('Page.captureScreenshot', { format: 'png' }); await writeFile(join(values.shots, file), Buffer.from(data, 'base64')); };
    const go = async (hash, route) => { await page.send('Page.navigate', { url: 'about:blank' }); await page.send('Page.navigate', { url: url + hash }); await wait(ready(route), route); };
    await go('#/contests', 'contests'); await shot('대회-대결.png');
    await page.eval(`[...document.querySelectorAll('.rn-seg__item')].find(b => b.textContent.includes('기록 대회'))?.click()`); await shot('대회-기록대회.png');
    await go('#/growth', 'growth');
    await page.eval(`(document.querySelector('[data-section="history"], .rn-growth__medals') ?? document.body).scrollIntoView?.()`);
    await page.eval(`[...document.querySelectorAll('h2,h3')].find(h => h.textContent.includes('메달 진열장'))?.scrollIntoView()`); await shot('성장-메달.png');
    await go('#/settings', 'settings'); await shot('설정.png');
    await go('#/shop', 'shop'); await shot('상점.png');
    // 처음 설정: 저장소를 비우고 다시 연다
    await page.eval(`localStorage.clear()`); await go('', 'onboarding'); await shot('처음설정-첫화면.png');
  }
});
console.log(JSON.stringify(out, null, 1));
