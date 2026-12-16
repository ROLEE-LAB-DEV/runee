// 엔진 속도 재기: 4배 느린 폰 흉내(크롬 CPU 늦추기, tools/smoke/perf.mjs와 같은 방식)
//   node tools/engine-check/bench-phone.mjs [--engine engine|tmp/engine-before] [--slow 4] [--n 100,300,600] [--reps 3]
// --engine은 저장소 안의 폴더(서버가 저장소를 통째로 내준다). 앞 판과 견주려면 저장소 tmp/ 아래에 사본을 두고 끝나면 지운다.
// 크롬은 하나만 띄운다. 메모리 여유가 1.5GB 아래면 돌리지 않는다.
import { freemem } from 'node:os';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { until, withBrowser } from '../smoke/browser.mjs';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const { values } = parseArgs({ options: {
  engine: { type: 'string', default: 'engine' }, slow: { type: 'string', default: '4' },
  n: { type: 'string', default: '100,300,600' }, reps: { type: 'string', default: '3' },
} });
if (freemem() < 1.5 * 2 ** 30) throw new Error('메모리 여유가 1.5GB 아래라 크롬을 띄우지 않는다');
const abort = new AbortController();
await withBrowser(repo, 412, 915, abort.signal, async (page, _browser, url) => {
  await page.send('Runtime.enable');
  const root = new URL('../', url).href;   // 서버 주소의 /app/ 위 = 저장소 맨 위
  await page.send('Page.navigate', { url: root + 'tools/engine-check/README.md' });
  await until(() => page.eval('document.readyState === "complete"').catch(() => false), '빈 쪽');
  await page.send('Emulation.setCPUThrottlingRate', { rate: Number(values.slow) });
  // 한 번의 응답 시간 한도가 있어 페이지 안에서 시작만 해 두고, 끝났는지 나눠서 묻는다
  await page.eval(`window.__bench = { rows: [], done: false, error: null }; (async () => {
    const engine = await import(${JSON.stringify(root + values.engine + '/index.js')});
    const { clearGrowthCache } = await import(${JSON.stringify(root + values.engine + '/lib/growth.js')});
    const { runBench } = await import(${JSON.stringify(root + 'tools/engine-check/bench-core.mjs')});
    for (const n of ${JSON.stringify(values.n.split(',').map(Number))}) {
      await new Promise((r) => setTimeout(r, 50));
      window.__bench.rows.push(...runBench(engine, clearGrowthCache, [n], ${Number(values.reps)}));
    }
  })().then(() => { window.__bench.done = true; }, (e) => { window.__bench.error = String(e?.stack ?? e); }); true`);
  let shown = 0;
  await until(async () => {
    const state = await page.eval('JSON.stringify(window.__bench)').then(JSON.parse).catch(() => null);
    if (!state) return false;
    if (state.error) throw new Error(state.error);
    for (; shown < state.rows.length; shown++) console.log(JSON.stringify(state.rows[shown]));
    return state.done;
  }, '재기 끝', 20 * 60_000);
});
