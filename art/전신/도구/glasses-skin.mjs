// 안경 × 피부 3색 확인: 앱의 character.image()로 그린 그림(높이 360 CSS × 배율 3)을 저장한다
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { withBrowser } from '../../../tools/smoke/browser.mjs';
const out = resolve('art/전신/안경피부'); await mkdir(out, { recursive: true });
const cases = [
  ['m', { hair: 'short-up', build: 'a' }, 'round', 3, 'stand'], ['m', { hair: 'short-up', build: 'a' }, 'round', 3, 'run'],
  ['w', { hair: 'ponytail', build: 'b' }, 'slim', 4, 'stand'], ['fb', { hair: 'bob', build: 'b' }, 'round', 3, 'stand'],
  ['fl', { hair: 'long-straight', build: 'b' }, 'round', 4, 'stand'],
];
await withBrowser(resolve('.'), 412, 915, new AbortController().signal, async (page, browser, url) => {
  await page.send('Runtime.enable'); await page.send('Page.navigate', { url }); await new Promise(r => setTimeout(r, 2500));
  for (const [n, look, bodyType, stage, pose] of cases) for (const skin of ['s1', 's2', 's3']) {
    const b64 = await page.eval(`(async () => { const C = await import(new URL('./character/index.js', location.href));
      const ch = { look: { ...${JSON.stringify(look)}, hairColor: 'black', skin: '${skin}', eyewear: 'glasses', face: 'f1' }, bodyType: '${bodyType}', stage: ${stage}, equipped: {} };
      const c = await C.image(ch, '${pose}', { size: 360, scale: 3 }); return c.toDataURL('image/png').split(',')[1]; })()`);
    await writeFile(resolve(out, `${n}-${stage}-${pose}-${skin}.png`), Buffer.from(b64, 'base64'));
  }
});
console.log('끝');
