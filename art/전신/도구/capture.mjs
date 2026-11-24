// 전신 그림 시범 화면 캡처 (아트 디렉터 방, 2026-11-22). 폰 폭 412, 기기 배율 3(픽셀 1236).
// 쓰는 법(프로젝트 맨 위): node art/전신/도구/capture.mjs <출력 폴더> [whole|old]
//   whole = 전신 그림(기본), old = 예전 조립 그림(setWholeMode(false))으로 같은 화면을 찍어 견준다.
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { withBrowser, until } from '../../../tools/smoke/browser.mjs';

const out = resolve(process.argv[2] || 'art/전신/시범-2026-11-22/화면');
const mode = process.argv[3] || 'whole';
const extra = JSON.parse(process.argv[4] || '{}');   // 고른 모습 덧붙이기(예: {"hairColor":"gray","skin":"s3"})
const tag = process.argv[5] ? '-' + process.argv[5] : '';
const chExtra = JSON.parse(process.argv[6] || '{}');   // 캐릭터 자료 덧붙이기(예: {"outfit":"sunset"})
const appExtra = JSON.parse(process.argv[7] || 'null'); // store 'appearance' 덧붙이기(예: {"bib":true})
await mkdir(out, { recursive: true });
const W = 412, H = 915;
const PEOPLE = {
  m: { look: { hair: 'short-up', hairColor: 'black', face: 'f1', skin: 's2', eyewear: null, beard: null, build: 'a' }, bodyType: 'round', stage: 3 },
  w: { look: { hair: 'ponytail', hairColor: 'black', face: 'f1', skin: 's1', eyewear: null, beard: null, build: 'b' }, bodyType: 'slim', stage: 4 },
};
const abort = new AbortController();
await withBrowser(resolve('.'), W, H, abort.signal, async (page, browser, url) => {
  await Promise.all(['Page', 'Runtime'].map(d => page.send(`${d}.enable`)));
  await page.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 3, mobile: true, screenWidth: W, screenHeight: H });
  const ev = expr => page.eval(expr).catch(e => (console.log('  !', e.message), null));
  const wait = (expr, what, t = 20_000) => until(async () => { try { return await page.eval(expr); } catch { return false; } }, what, t);
  const shot = async name => {
    const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
    await writeFile(join(out, `${mode}${tag}-${name}.png`), Buffer.from(data, 'base64'));
    console.log(mode, name);
  };
  const closeSheets = async () => {
    for (let i = 0; i < 4; i++) {
      await ev(`(() => { for (const d of document.querySelectorAll('dialog[open]')) d.close();
        for (const b of document.querySelectorAll('.rn-sheet button, [role=dialog] button')) if (/닫기|나중에|확인|다음에/.test(b.textContent)) b.click(); })()`);
      await sleep(250);
    }
  };
  const go = async (route, ms = 1500) => {
    await ev(`location.hash = '#/${route}'`);
    await wait(`document.body?.dataset.route === '${route.split('?')[0]}'`, route);
    await sleep(ms); await closeSheets(); await ev('window.scrollTo(0,0); document.getElementById("screen")?.scrollTo?.(0,0)');
  };
  await page.send('Page.navigate', { url });
  await wait('Boolean(window.runee?.ctx?.engine)', '앱 초기화');
  for (const [pid, P] of Object.entries(PEOPLE)) {
    await page.eval(`(async () => { const { loadSample } = await import(new URL('./core/sample.js', location.href));
      const s = window.runee.store; loadSample(s, 'active', window.runee.ctx.engine);
      const c = s.get('character'); s.set('character', { ...c, look: ${JSON.stringify({ ...P.look, ...extra })}, bodyType: '${P.bodyType}', stage: ${P.stage}, ...${JSON.stringify(chExtra)} });
      const ap = ${JSON.stringify(appExtra)}; if (ap) s.set('appearance', { ...(s.get('appearance') || {}), ...ap });
      const ch = await import(new URL('./character/index.js', location.href)); ch.setWholeMode(${mode === 'whole'}); })()`);
    await go('home', 2500); await shot(`${pid}-홈`);
    await go('wardrobe', 2500); await shot(`${pid}-꾸미기-서기`);
    await ev(`[...document.querySelectorAll('.rn-wardrobe__poses button')].find(b => b.dataset.choice === 'run')?.click()`);
    await sleep(1500); await shot(`${pid}-꾸미기-달리기`);
    await go('battle', 3000); await shot(`${pid}-대결-1`);
    await ev(`[...document.querySelectorAll('button')].find(b => /작전 고르기/.test(b.textContent))?.click()`);
    await sleep(1200);
    await ev(`[...document.querySelectorAll('button')].reverse().find(b => /출발|시작|달리기 시작|대결 시작/.test(b.textContent))?.click()`);
    await sleep(3500); await shot(`${pid}-대결-2`);
    await go('run', 4000); await shot(`${pid}-오늘의훈련`);
    await go('share', 5000); await shot(`${pid}-인증`);
    // 처음 설정 미리보기(다시 하기)
    await go('onboarding?redo=1', 2500); await shot(`${pid}-처음설정-1`);
  }
});
