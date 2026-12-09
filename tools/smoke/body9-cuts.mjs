// 몸 9단계 그림의 근사값 눈 확인(2026-12-09): 달리기 세 컷(run·run-mid·run2)을 1~9단계로 늘어놓고 모자를 씌워,
//   발 높이(whole-runcuts FOOT)와 컷의 모자 자리(whole-cut-extras CUT_HEAD)가 단계마다 어긋나지 않는지 본다.
// 쓰는 법: node tools/smoke/body9-cuts.mjs [--people m,f-round-bob] [--out 폴더]
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { until, withBrowser } from './browser.mjs';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const { values } = parseArgs({ options: { out: { type: 'string' }, people: { type: 'string' } } });
const outDir = values.out ? resolve(values.out) : fileURLToPath(new URL('./결과/몸9단계/', import.meta.url));
const people = (values.people ?? 'm,f-round-bob,slim-buzz,round-short-curly').split(',');
await mkdir(outDir, { recursive: true });

await withBrowser(repo, 1400, 1000, new AbortController().signal, async (page, _browser, url) => {
  await page.send('Page.navigate', { url });
  await until(async () => { try { return await page.eval('Boolean(window.runee?.ctx?.character?.image)'); } catch { return false; } }, '앱 초기화');
  for (const person of people) {
    const info = await page.eval(`(async () => {
      // 머리 소품은 내려받는 꾸러미다: 저장소 주소를 비워 앱 안 그림으로 그린다(시험 packs.test.js와 같은 길)
      try { (await import(new URL('character/packs.js', location.href).href))._reset({ base: '' }); } catch {}
      const c = window.runee.ctx.character;
      const P = c.WHOLE_PEOPLE[${JSON.stringify(person)}];
      if (!P) return { error: '인물 없음' };
      document.body.innerHTML = '';
      document.body.style.cssText = 'margin:0;background:#2a2f36;color:#fff;font:14px sans-serif';
      const grid = document.createElement('div');
      grid.style.cssText = 'display:grid;grid-template-columns:70px repeat(9, 140px);gap:2px;padding:8px';
      document.body.append(grid);
      const cell = t => { const d = document.createElement('div'); d.textContent = t; d.style.cssText = 'display:flex;align-items:center;justify-content:center'; grid.append(d); return d; };
      cell(${JSON.stringify(person)});
      for (let s = 1; s <= 9; s++) cell('L' + s);
      const poses = ['stand', 'run', 'run-mid', 'run2'];
      let drawn = 0, failed = 0;
      for (const pose of poses) {
        cell(pose);
        for (let s = 1; s <= 9; s++) {
          const box = document.createElement('div');
          box.style.cssText = 'height:220px;position:relative;background:linear-gradient(#3a414a 0 85%,#555 85% 100%);display:flex;align-items:flex-end;justify-content:center;border-bottom:1px solid #f60';
          grid.append(box);
          const ch = { look: { person: ${JSON.stringify(person)} }, bodyType: P.bodyType, stage: s, outfit: 'basic', head: 'cap-black', equipped: {}, bodyChangeVisible: true };
          try {
            const img = await c.image(ch, pose, { size: 210, scale: 1 });
            if (img?.nodeType) { img.style.height = '210px'; img.style.width = 'auto'; box.append(img); drawn++; } else failed++;
            // 앱이 쓰지 않는 컷(2026-12-09: 사이 단계 L2~L8의 run2, run-cuts.js RUN2_OFF)은 흐리게 하고 표시한다
            const cuts = c.runCutsOf(ch);
            if ((pose === 'run-mid' && !cuts.mid) || (pose === 'run2' && !cuts.run2)) {
              if (img?.style) img.style.opacity = '0.4';
              const tag = document.createElement('span'); tag.textContent = '앱에서 안 씀';
              tag.style.cssText = 'position:absolute;top:4px;left:4px;background:#f60;color:#000;padding:1px 4px;font-size:12px;opacity:1';
              box.append(tag);
            }
          } catch (e) { failed++; box.textContent = String(e.message).slice(0, 40); }
        }
      }
      return { drawn, failed };
    })()`);
    await delay(800);
    const { data } = await page.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: 1340, height: 960, scale: 1 } });
    const file = `5-컷모음-${person}.png`;
    await writeFile(join(outDir, file), Buffer.from(data, 'base64'));
    console.log(person, JSON.stringify(info), file);
  }
});
