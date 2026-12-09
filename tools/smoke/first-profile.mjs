// 첫 화면이 뜨는 동안 자바스크립트 시간을 파일별로 모아 상위를 적는다(CPU 4배 느리게). 쓰는 법: node tools/smoke/first-profile.mjs [#/home] [home]
import { fileURLToPath } from 'node:url';
import { withBrowser, until } from './browser.mjs';
const repo = fileURLToPath(new URL('../../', import.meta.url));
const hash = process.argv[2] === '-' ? '' : (process.argv[2] ?? '');
const route = process.argv[3] ?? 'onboarding';
const abort = new AbortController();
await withBrowser(repo, 412, 915, abort.signal, async (page, browser, url) => {
  await Promise.all(['Page', 'Runtime', 'Profiler'].map(d => page.send(`${d}.enable`)));
  if (route === 'home') {   // 견본 기록을 넣고 다시 연다
    await page.send('Page.navigate', { url }); await until(() => page.eval(`Boolean(window.runee?.store)`).catch(() => false), '앱');
    await page.eval(`(async () => { const { loadSample } = await import(new URL('./core/sample.js', location.href)); loadSample(window.runee.store, 'active', window.runee.ctx.engine); })()`);
  }
  await page.send('Page.navigate', { url: 'about:blank' });
  await page.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.send('Profiler.setSamplingInterval', { interval: 500 });
  await page.send('Profiler.start');
  const t0 = Date.now();
  await page.send('Page.navigate', { url: url + hash });
  await until(() => page.eval(`document.body?.dataset.route === ${JSON.stringify(route)} && Boolean(document.querySelector('#screen .rn-mount > *'))`).catch(() => false), '화면', 60000);
  const ms = Date.now() - t0;
  const { profile } = await page.send('Profiler.stop');
  const by = new Map(), nodes = new Map(profile.nodes.map(n => [n.id, n]));
  const dt = profile.timeDeltas; let total = 0;
  profile.samples.forEach((id, i) => { const n = nodes.get(id); const key = n.callFrame.url.replace(/^.*\/app\//, '') || `(${n.callFrame.functionName || 'native'})`; by.set(key, (by.get(key) ?? 0) + dt[i] / 1000); total += dt[i] / 1000; });
  const fn = new Map();
  profile.samples.forEach((id, i) => { const n = nodes.get(id), c = n.callFrame; if (!/character\/index|game\/lib\/ui|core\/app/.test(c.url)) return; const k = c.url.replace(/^.*\/app\//, '') + ':' + c.lineNumber + ' ' + (c.functionName || '(익명)'); fn.set(k, (fn.get(k) ?? 0) + dt[i] / 1000); });
  for (const [k, v] of [...fn].sort((a, b) => b[1] - a[1]).slice(0, 8)) console.log('  함수', String(Math.round(v)).padStart(5), k);
  const lines = new Map();
  for (const n of profile.nodes) for (const t of n.positionTicks ?? []) if (/character\//.test(n.callFrame.url)) { const k = n.callFrame.url.replace(/^.*\/app\//, '') + ':' + t.line; lines.set(k, (lines.get(k) ?? 0) + t.ticks); }
  for (const [k, v] of [...lines].sort((a, b) => b[1] - a[1]).slice(0, 6)) console.log('  줄', String(v).padStart(5), k);
  console.log(`화면까지 ${ms}ms · 표본 합계 ${Math.round(total)}ms`);
  for (const [k, v] of [...by].sort((a, b) => b[1] - a[1]).slice(0, 22)) console.log(String(Math.round(v)).padStart(6), k);
});
