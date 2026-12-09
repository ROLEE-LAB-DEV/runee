// 처음 설정 첫 화면이 뜰 때 받은 그림(이름·크기·받은 시각)과 화면에 그려진 캔버스 크기를 적는다. 쓰는 법: node tools/smoke/first-images.mjs [home]
import { fileURLToPath } from 'node:url';
import { withBrowser, until } from './browser.mjs';
const repo = fileURLToPath(new URL('../../', import.meta.url));
const route = process.argv[2] ?? 'onboarding';
await withBrowser(repo, 412, 915, new AbortController().signal, async (page, browser, url) => {
  await page.send('Page.enable'); await page.send('Runtime.enable');
  await page.send('Page.navigate', { url });
  await until(() => page.eval(`Boolean(window.runee?.store)`).catch(() => false), '앱');
  if (route === 'home') await page.eval(`(async () => { const { loadSample } = await import(new URL('./core/sample.js', location.href)); loadSample(window.runee.store, 'active', window.runee.ctx.engine); })()`);
  await page.send('Page.navigate', { url: 'about:blank' });
  await page.send('Page.navigate', { url: url + (route === 'home' ? '#/home' : '') });
  await until(() => page.eval(`document.body?.dataset.route === ${JSON.stringify(route)} && Boolean(document.querySelector('#screen .rn-mount > *'))`).catch(() => false), '화면', 60000);
  await new Promise(r => setTimeout(r, 1500));
  console.log(await page.eval(`JSON.stringify({
    imgs: performance.getEntriesByType('resource').filter(r => /\.(webp|png|jpe?g)/.test(r.name)).map(r => [r.name.replace(location.origin, ''), Math.round((r.encodedBodySize||0)/1024) + 'KB', Math.round(r.responseEnd)]),
    canvases: [...document.querySelectorAll('canvas')].map(c => c.width + 'x' + c.height + (c.dataset.whole ? ' ' + c.dataset.whole : '')),
    domImgs: [...document.images].map(i => (i.currentSrc || i.src).replace(location.origin, '') + ' ' + i.naturalWidth + 'x' + i.naturalHeight).slice(0, 12) }, null, 1)`));
});
