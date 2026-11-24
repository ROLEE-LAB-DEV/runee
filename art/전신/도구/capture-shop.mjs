// 상점 "내 러너로 보기" 시트 캡처(412, 배율 3)
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { withBrowser, until } from '../../../tools/smoke/browser.mjs';
const out = resolve('art/전신/배색시범/앱화면');
await withBrowser(resolve('.'), 412, 915, new AbortController().signal, async (page, browser, url) => {
  await page.send('Runtime.enable');
  await page.send('Emulation.setDeviceMetricsOverride', { width: 412, height: 915, deviceScaleFactor: 3, mobile: true, screenWidth: 412, screenHeight: 915 });
  await page.send('Page.navigate', { url });
  await until(async () => { try { return await page.eval('Boolean(window.runee?.ctx?.engine)'); } catch { return false; } }, '앱', 20000);
  await page.eval(`(async () => { const { loadSample } = await import(new URL('./core/sample.js', location.href)); loadSample(window.runee.store, 'active', window.runee.ctx.engine); })()`);
  const shot = async n => { const { data } = await page.send('Page.captureScreenshot', { format: 'png' }); await writeFile(resolve(out, n), Buffer.from(data, 'base64')); console.log(n); };
  await page.eval(`location.hash = '#/shop'`); await sleep(2500);
  await page.eval(`(() => { for (const d of document.querySelectorAll('dialog[open]')) d.close(); })()`).catch(() => {});
  const n = await page.eval(`(() => { const b = [...document.querySelectorAll('button')].filter(b => b.textContent.trim() === '내 러너로 보기'); b[1]?.click(); return b.length; })()`);
  console.log('미리 보기 단추', n); await sleep(3500); await shot('상점-미리보기.png');
  const errs = await page.eval(`document.querySelectorAll('.rn-look-preview canvas').length`); console.log('그림', errs);
});
