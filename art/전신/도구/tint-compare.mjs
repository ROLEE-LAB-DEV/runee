// (가) 미리 칠해 저장한 그림 vs (나) 앱이 마스크로 칠한 그림 견주기 (아트 디렉터 방, 2026-11-23)
// node art/전신/도구/tint-compare.mjs  → art/전신/시범-2026-11-22/색시험/비교/ 에 (나) 그림과 차이 숫자
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { withBrowser } from '../../../tools/smoke/browser.mjs';

const C = 'art/전신/시범-2026-11-22/색시험/';
const out = resolve(C + '비교');
await mkdir(out, { recursive: true });
const cases = [['m-3-stand', 'gray', 's3'], ['w-3-stand', 'brown', 's2'], ['w-5-run', 'ash', 's3'], ['m-1-run', 'gray', 's1'], ['w-1-stand', 'ash', 's2']];
await withBrowser(resolve('.'), 412, 915, new AbortController().signal, async (page, browser, url) => {
  await page.send('Runtime.enable');
  await page.send('Page.navigate', { url });
  await new Promise(r => setTimeout(r, 2500));
  const root = new URL('../', url).href;   // http://localhost:port/
  for (const [id, hair, skin] of cases) {
    const res = await page.eval(`(async () => {
      const T = await import('${root}app/character/tint.js');
      const load = s => new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = no; im.src = s; });
      const stats = await (await fetch('${root}${encodeURI(C)}마스크/stats.json')).json();
      const base = await load('${root}app/assets/character/whole/${id}.webp');
      const mask = await load('${root}${encodeURI(C)}마스크/${id}.png');
      const ref = await load('${root}${encodeURI(C)}칠함/${id}--${hair}-${skin}.webp');
      const c = document.createElement('canvas'); c.width = base.naturalWidth; c.height = base.naturalHeight;
      c.getContext('2d').drawImage(base, 0, 0);
      const t0 = performance.now();
      T.tintCanvas(c, mask, { hair: '${hair}', skin: '${skin}', base: '${id[0] === 'm' ? 's2' : 's1'}', stats: stats['${id}'] });
      const ms = performance.now() - t0;
      const r = document.createElement('canvas'); r.width = c.width; r.height = c.height; r.getContext('2d').drawImage(ref, 0, 0);
      const a = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, b = r.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let sum = 0, n = 0, big = 0;
      for (let i = 0; i < a.length; i += 4) { if (a[i + 3] < 128) continue; const d = (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2])) / 3; sum += d; n++; if (d > 12) big++; }
      return { ms: Math.round(ms), meanDiff: +(sum / n).toFixed(2), over12: +(big / n * 100).toFixed(3), png: c.toDataURL('image/png').split(',')[1] };
    })()`);
    await writeFile(resolve(out, `${id}--${hair}-${skin}-앱칠.png`), Buffer.from(res.png, 'base64'));
    console.log(id, hair, skin, '칠하는 데', res.ms, 'ms · 평균 차이', res.meanDiff, '· 차이 12 넘는 픽셀', res.over12 + '%');
  }
});
