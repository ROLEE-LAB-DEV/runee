// 레이스 기념색(금빛 레이스 킷, 2026-12-14 대결·보상 뒷정리) 화면 확인: 412×915에서
//   ① 8단계에 처음 오른 결과 장면의 받는 줄  ② 꾸미기 옷 카드(레이스 킷 카드의 두 번째 색)  ③ 금빛 레이스 킷을 입은 모습
// 을 찍는다. 쓰는 법: node tools/smoke/race-gold.mjs [--out 폴더]
// 크롬은 browser.mjs가 확장 끄기·임시 프로필로 띄우고 끝나면 지운다.
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import { withBrowser, until } from './browser.mjs';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const { values } = parseArgs({ options: { out: { type: 'string' } } });
const outDir = values.out ? resolve(values.out) : fileURLToPath(new URL('./결과/레이스기념색/', import.meta.url));
await mkdir(outDir, { recursive: true });

const DAY = 86_400_000;
const now = Date.now();
const iso = t => new Date(t).toISOString();
const own = ['outfit-basic', 'outfit-jacket', 'outfit-race', 'tint-race-gold'];
const state = {
  app: { onboarded: true, storeVersion: 4, introSeen: true },
  profile: { joinedAt: iso(now - 120 * DAY) },
  character: { id: 'me', name: '민지', bodyType: 'round', stage: 8, outfit: 'race', look: { person: 'f-round-bob', hairColor: 'black', eyewear: null }, equipped: {} },
  appearance: { lockStage: 8 },
  settings: { sound: false, vibration: false }, wallet: { sweat: 0, materials: {} },
  inventory: own.map(id => ({ id, got: iso(now - DAY), paid: false })), history: [], runs: [],
};
const notes = [];

await withBrowser(repo, 412, 915, new AbortController().signal, async (page, _browser, url) => {
  await page.send('Page.enable');
  await page.send('Runtime.enable');
  const wait = (expression, what, timeout = 30000) => until(() => page.eval(expression).catch(() => false), what, timeout);
  const shot = async name => {
    await delay(700);
    const { data } = await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 80 });
    await writeFile(join(outDir, name + '.jpg'), Buffer.from(data, 'base64'));
    notes.push('화면 저장: ' + name);
  };
  const go = async route => {
    await page.eval(`location.hash = '#/${route}'`);
    await wait(`document.body?.dataset.route === ${JSON.stringify(route)} && Boolean(document.querySelector('#screen .rn-mount > *'))`, route + ' 화면');
    await delay(1500);
    await page.eval(`document.querySelectorAll('.rn-scrim').forEach(x => x.click())`);
    await delay(300);
  };
  // 꾸러미 저장소를 끄고(인터넷에서 받지 않음) 앱 안 그림으로 그린다
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: "globalThis.RUNEE_PACK_BASE = '';" });
  await page.send('Page.navigate', { url });
  await wait(`Boolean(window.runee?.store)`, '앱 열기', 60000);
  await page.eval(`(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('runee.')) localStorage.removeItem(k);
    const s = ${JSON.stringify(state)}; for (const [k, v] of Object.entries(s)) localStorage.setItem('runee.v1.' + k, JSON.stringify(v)); })()`);
  const before = await page.eval('performance.timeOrigin');
  await page.send('Page.reload');
  await wait(`performance.timeOrigin !== ${before} && Boolean(window.runee?.ctx?.engine)`, '다시 읽기', 60000);
  await delay(2500);
  await page.eval(`document.querySelectorAll('.rn-scrim').forEach(x => x.click())`);

  // ① 결과 장면: 7 → 8단계, 받은 것 = 금빛 레이스 킷
  await page.eval(`(async () => {
    const { showGrowthMoment } = await import(new URL('run/lib/growth-moment.js', document.baseURI).href);
    showGrowthMoment({ ctx: window.runee.ctx, signal: new AbortController().signal, returnFocus: null, runId: 'r-race-gold',
      result: { gains: { endurance: 0.3, tempo: 0.2 }, sweat: 3, newItems: ['tint-race-gold'], stageUp: { from: 7, to: 8 }, capped: {} },
      summary: { gains: [{ stat: 'endurance', label: '지구력', value: '+0.3' }, { stat: 'tempo', label: '지속력', value: '+0.2' }], reasons: [], notices: [], sweat: 3 } });
  })()`);
  await wait(`Boolean(document.querySelector('[data-race-gold]'))`, '금빛 레이스 킷 줄', 15000).catch(error => notes.push('결과 장면: ' + error.message));
  notes.push('결과 장면 받는 줄: ' + await page.eval(`document.querySelector('[data-race-gold]')?.innerText ?? '(없음)'`));
  await page.eval(`document.querySelector('[data-race-gold]')?.scrollIntoView({ block: 'center' })`);
  await shot('1-결과-받는줄');
  await page.eval(`[...document.querySelectorAll('dialog button, .rn-sheet button')].find(b => b.textContent.trim() === '닫기')?.click()`);
  await delay(800);

  // ② 꾸미기 > 장비 > 옷 칸: 레이스 킷 카드에 색 두 개(파랑·금빛)
  await go('wardrobe');
  await page.eval(`[...document.querySelectorAll('#screen button')].find(b => b.textContent.trim() === '장비')?.click()`);
  await delay(800);
  await page.eval(`document.querySelector('[data-control="look-top"]')?.click()`);
  await delay(1200);
  const card = `[...document.querySelectorAll('.rn-outfits__swatch')].find(b => (b.getAttribute('aria-label') || '').startsWith('금빛 레이스 킷'))`;
  const box = `(${card})?.closest('.rn-outfits__card') ?? (${card})?.parentElement?.parentElement`;
  notes.push('레이스 킷 카드 색: ' + await page.eval(`(() => { const b = ${box}; return b ? [...b.querySelectorAll('.rn-outfits__swatch')].map(x => x.getAttribute('aria-label')).join(' / ') : '(못 찾음)'; })()`));
  await page.eval(`(${card})?.click()`);
  await delay(600);
  await page.eval(`(${card})?.scrollIntoView({ block: 'center' })`);
  await shot('2-꾸미기-레이스킷카드');
  // ③ 입기
  await page.eval(`(() => { const b = ${box}; let el = b; for (let i = 0; i < 4 && el; i++, el = el.parentElement) { const w = [...el.querySelectorAll('button')].find(x => x.textContent.trim() === '입기'); if (w) { w.click(); return; } } })()`);
  await delay(1500);
  notes.push('입은 옷: ' + await page.eval(`window.runee.store.get('character')?.outfit`));
  await page.eval(`document.querySelectorAll('.rn-scrim').forEach(x => x.click())`);
  await delay(800);
  await page.eval(`window.scrollTo(0, 0)`);
  await shot('3-금빛레이스킷-입은모습');
});
console.log(notes.join('\n'));
await writeFile(join(outDir, '_notes.txt'), notes.join('\n'));
