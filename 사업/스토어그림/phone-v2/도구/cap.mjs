// 스토어 스크린샷용 화면 찍기(임시). 쓰는 법: node tmp/store-v2/cap.mjs <장면이름들 쉼표>
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { until, withBrowser } from '../../tools/smoke/browser.mjs';
import { findControl } from '../../tools/smoke/flow.mjs';
const repo = fileURLToPath(new URL('../../', import.meta.url));
const out = fileURLToPath(new URL('./raw/', import.meta.url));
const scenes = (process.argv[2] || 'body-round').split(',');
const W = 360, H = Number(process.env.H || 596), SCALE = 2.8, DAY = 86_400_000;
await withBrowser(repo, W, H, new AbortController().signal, async (page, _b, url) => {
  await page.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: SCALE, mobile: true, screenWidth: W, screenHeight: H });
  await Promise.all(['Page', 'Runtime', 'Fetch'].map(d => page.send(`${d}.enable`, d === 'Fetch' ? { patterns: [{ urlPattern: '*core/tester-edition.js*' }] } : {})));
  page.onEvent = async (m, p) => { if (m === 'Fetch.requestPaused') await page.send('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'text/javascript' }, { name: 'Cache-Control', value: 'no-store' }], body: Buffer.from("export const TESTER_EDITION = false;\nexport const TESTER_UNTIL = '2027-03-01';\n").toString('base64') }).catch(() => {}); };
  const wait = (expr, d, t) => until(async () => { try { return await page.eval(expr); } catch (e) { if (!/context was destroyed|Cannot find context/i.test(e.message)) throw e; return false; } }, d, t);
  const click = (label, scope = 'body', t) => wait(`(${findControl})(${JSON.stringify(label)}, ${JSON.stringify(scope)}, true)`, `‘${label}’ 버튼`, t);
  const shot = async name => { const { data } = await page.send('Page.captureScreenshot', { format: 'png' }); await writeFile(out + name + (process.env.H ? '-h' + process.env.H : '') + '.png', Buffer.from(data, 'base64')); console.log('저장', name); };
  const route = id => wait(`document.body?.dataset.route === ${JSON.stringify(id)} && Boolean(document.querySelector('#screen .rn-mount > *'))`, id, 30000);
  const go = async hash => { await page.send('Page.navigate', { url: 'about:blank' }); const r = await page.send('Page.navigate', { url: url + hash }); if (r.errorText) throw new Error(r.errorText); await wait('Boolean(window.runee?.ctx?.engine)', '앱 초기화', 30000); };
  const seed = async state => {
    await page.eval(`(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('runee.')) localStorage.removeItem(k); const s = ${JSON.stringify(state)}; for (const [k, v] of Object.entries(s)) localStorage.setItem('runee.v1.' + k, JSON.stringify(v)); })()`);
    const before = await page.eval('performance.timeOrigin'); await page.send('Page.reload');
    await wait(`performance.timeOrigin !== ${before} && Boolean(window.runee?.ctx?.engine?.lookProgress)`, '다시 읽기', 30000);
  };
  const sample = async () => { await go(''); await page.eval(`(async () => { const { loadSample } = await import(new URL('./core/sample.js', location.href)); loadSample(window.runee.store, 'active', window.runee.ctx.engine); const st = window.runee.store; st.set('profile', { ...st.get('profile'), birthDate: '1993-05-12' }); })()`); };
  const iso = t => new Date(t).toISOString();
  const bodyScene = async (name, character) => {
    await go('');
    const now = Date.now();
    const start = { cardio: 1, tempo: 1, endurance: 1, sprint: 1, legs: 1 };
    await seed({
      app: { onboarded: true, storeVersion: 3, introSeen: true }, profile: { joinedAt: iso(now - 3 * DAY), growth: { start } },
      character, settings: { sound: false, vibration: false }, wallet: { sweat: 0, materials: {} }, inventory: [], history: [],
      runs: [{ id: 'r1', startedAt: iso(now - DAY), durationSec: 33 * 60, distanceM: 5280, source: 'health' }],
    });
    await go('#/home'); await route('home');
    await click('성장에 반영하기', '#screen', 15000);
    await wait("Boolean(document.querySelector('[data-look-compare=\"first\"]'))", '첫 달리기 비교', 20000);
    await delay(3200);
    await shot(name);
    await page.eval("document.querySelector('[data-look-compare]').scrollIntoView({ block: 'center' })"); await delay(400);
    await shot(name + '-b');
  };
  for (const s of scenes) {

    if (s === 'battle2') {
      await sample(); await go('#/battle'); await route('battle'); await delay(2500); await shot('battle');
    }
    if (s === 'growth-slim') {
      await go('');
      const now = Date.now(); const start = { cardio: 1, tempo: 1, endurance: 1, sprint: 1, legs: 1 };
      const hist = []; for (let w = 0; w < 6; w++) for (const d of [0, 2, 4]) hist.push({ id: 'h' + w + d, startedAt: iso(now - (5 - w) * 7 * DAY - (4 - d) * DAY - 3600000 * 8), durationSec: 35 * 60, distanceM: 5600, source: 'health', applied: true });
      await seed({ app: { onboarded: true, storeVersion: 3, introSeen: true }, profile: { joinedAt: iso(now - 50 * DAY), growth: { start }, birthDate: '1994-03-02' },
        character: { id: 'me', name: '새벽바람', bodyType: 'slim', stage: 1, outfit: 'basic', look: { person: 'f-slim-bob', hairColor: 'black', eyewear: null }, equipped: {} },
        settings: { sound: false, vibration: false }, wallet: { sweat: 0, materials: {} }, inventory: [], history: [], runs: hist });
      await go('#/growth'); await route('growth'); await delay(2500);
      const info = await page.eval(`(() => { const b = window.runee.store.get('body'); const e = window.runee.ctx.engine; return { built: b && e.stageOf(b), vis: b?.visibleStage, ch: window.runee.store.get('character').stage, has: Boolean(document.querySelector('[data-next-look]')) }; })()`);
      console.log(JSON.stringify(info));
      await shot('growth-slim-a');
      await page.eval("document.querySelector('[data-next-look]')?.scrollIntoView({ block: 'center' })"); await delay(1500); await shot('growth-slim-b');
    }

    if (s === 'sample-screens') {
      await sample();
      const closeSheets = () => page.eval("[...document.querySelectorAll('dialog[open] button, .rn-sheet button')].find(b => ['닫기','나중에'].includes(b.textContent.trim()))?.click()");
      for (const [id, name] of [['home', 'home'], ['wardrobe', 'wardrobe'], ['run', 'run']].filter(x => !process.env.ONLY || x[0] === process.env.ONLY)) {
        await go('#/' + id); await route(id); await delay(2500); await closeSheets(); await delay(600); await shot(name);
      }
    }
    if (s === 'battle') {
      await sample(); await go('#/contests'); await route('contests'); await delay(1500);
      await click('대결 보기', '#screen', 8000).catch(() => {}); await delay(2000); await shot('battle-a');
    }
    if (s === 'share') {
      await sample(); await go('#/run'); await route('run'); await delay(2000);
      await page.eval("[...document.querySelectorAll('dialog[open] button, .rn-sheet button')].find(b => b.textContent.trim() === '닫기')?.click()");
      await click('인증 만들기', '#screen', 8000); await delay(5000);
      await page.eval("(() => { const later = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === '나중에' && b.getClientRects().length); later?.click(); })()"); await delay(1500);
      await click('기록 크게', '#screen', 8000); await delay(4000); await shot('share');
    }
    if (s === 'gift') {
      await sample(); await go('#/home'); await route('home'); await delay(2500);
      await page.eval("[...document.querySelectorAll('dialog[open] button, .rn-sheet button')].find(b => b.textContent.trim() === '닫기')?.click()"); await delay(800);
      const r = await page.eval(`(async () => { const g = await import(new URL('./core/gift-grant.js', location.href)); const st0 = window.runee.store; const lg = st0.get('gifts'); st0.set('gifts', { since: new Date(Date.now() - 25 * 86400000).toISOString(), entries: [] }); const added = g.grantGifts(window.runee.store, window.runee.ctx.engine); window.__gifts = added; return added.length; })()`);
      console.log('선물 수', r);
      await page.eval("window.runee.ctx.openGifts([window.__gifts.filter(g => g.kind === 'daily' && g.items.some(i => i.type === 'gear' && i.quality !== 'plain')).pop() || window.__gifts.filter(g => g.items.some(i => i.type === 'gear')).pop() || window.__gifts.pop()])"); await delay(1500); await shot('gift-a');
      await page.eval("document.querySelector('.gift-wrap')?.click()"); await delay(2500);
      await page.eval("[...document.querySelectorAll('button')].find(b => b.textContent.includes('확률'))?.click()"); await delay(800);
      await page.eval(`(() => { const b = [...document.querySelectorAll('button')].find(b => b.textContent.includes('확률')); b?.scrollIntoView({ block: '${process.env.H ? "center" : "start"}' }); })()`); await delay(800); await shot('gift-b');
    }
    if (s === 'body-round') await bodyScene(s, { id: 'me', name: '새벽바람', bodyType: 'round', stage: 1, outfit: 'basic', look: { person: 'round-side-part', hairColor: 'black', eyewear: null }, equipped: {} });
    if (s === 'body-slim') await bodyScene(s, { id: 'me', name: '새벽바람', bodyType: 'slim', stage: 1, outfit: 'basic', look: { person: 'f-slim-bob', hairColor: 'black', eyewear: null }, equipped: {} });
  }
});
