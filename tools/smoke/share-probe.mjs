// 인증 그림 만들기가 느린 폰에서 오래 걸리는 원인 재기 (2026-12-10, 정식 판 다듬기 2).
// CPU를 N배 느리게 하고, 인증 만들기 화면이 "저장"을 열 수 있을 때(러너 그림 준비 끝)까지 걸리는 시간과,
// 그 준비에 들어가는 조각(달리기 컷 12장 · 스티커용 러너 한 장 · 펫 끝 그림 · 메달)을 따로 잰다.
// 쓰는 법: node tools/smoke/share-probe.mjs [--slow 4] [--runs 2] [--limit 180]
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { freemem } from 'node:os';
import { withBrowser, until } from './browser.mjs';
import { findControl } from './flow.mjs';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const { values } = parseArgs({ options: { slow: { type: 'string', default: '4' }, runs: { type: 'string', default: '2' }, limit: { type: 'string', default: '180' }, save: { type: 'boolean' }, cold: { type: 'boolean' }, dwell: { type: 'string', default: '0' }, chip: { type: 'string', default: '' } } });
if (freemem() / 1024 ** 3 < 1.5) { console.log('메모리 여유가 1.5GB 아래라 미뤄요.'); process.exit(2); }
const slow = Number(values.slow);
await withBrowser(repo, 412, 915, new AbortController().signal, async (page, browser, url) => {
  await Promise.all(['Page', 'Runtime'].map(d => page.send(`${d}.enable`)));
  await page.send('Emulation.setCPUThrottlingRate', { rate: slow });
  const wait = (expr, what, timeout = 60_000) => until(async () => { try { return await page.eval(expr); } catch { return false; } }, what, timeout);
  const routeReady = id => `document.body?.dataset.route === ${JSON.stringify(id)} && Boolean(document.querySelector('#screen .rn-mount > *'))`;
  const control = (label, scope = 'body') => wait(`(${findControl})(${JSON.stringify(label)}, ${JSON.stringify(scope)}, true)`, `‘${label}’ 버튼`);
  await page.send('Page.navigate', { url });
  await wait(routeReady('onboarding'), '처음 설정');
  await page.eval(`(async () => { const { loadSample } = await import(new URL('./core/sample.js', location.href)); loadSample(window.runee.store, 'active', window.runee.ctx.engine); })()`);
  if (values.cold) {
    // 처음 부른 그림(캐시가 비어 있는 상태)으로 조각별 시간: 새로 열어 홈에서 바로 잰다
    await page.send('Page.navigate', { url: url + '#/home' });
    await wait(routeReady('home'), '홈');
    const cold = await page.eval(`(async () => {
      const ctx = window.runee.ctx; const out = [];
      const t = (name, p0) => out.push(name + ' ' + Math.round(performance.now() - p0) + 'ms');
      const p0 = performance.now(); const m = await import(new URL('./run/index.js', location.href)); t('run/index.js 불러오기', p0);
      const look = ctx.shownCharacter ? ctx.shownCharacter(ctx.store.get('character')) : ctx.store.get('character');
      const a = performance.now(); const s1 = await m.runnerSprite(ctx, { forShare: true, withPet: false }); t('runnerSprite(공유용, 처음)', a);
      const b = performance.now(); await m.runnerSprite(ctx, { forShare: true, withPet: false }); t('runnerSprite(두 번째)', b);
      const c = performance.now(); await ctx.character.image(look, 'run', { size: 400, outline: false, shadow: false }); t('스티커용 러너 그림', c);
      return out;
    })()`);
    console.log('처음 부를 때: ' + cold.join(' · '));
  }
  for (let i = 0; i < Number(values.runs); i++) {
    await page.send('Page.navigate', { url: url + '#/home' });
    await wait(routeReady('home'), '홈');
    await control('달리기', '#tabs'); await wait(routeReady('run'), '오늘의 훈련');
    await delay(Number(values.dwell));   // 기록 화면에 머무는 시간(앞서 데우기가 돌 틈)
    await control('인증 만들기', '#screen');
    const t0 = Date.now();
    await wait(routeReady('share'), '인증 만들기 화면', 60_000);
    const shown = Date.now() - t0;
    // 러너 그림 준비 끝 = "러너 그림을 불러오는 중" 글이 없고 저장 단추가 눌리는 상태
    const ready = await until(async () => {
      try { return await page.eval(`(() => { const b = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === '저장' && x.getClientRects().length); return Boolean(b) && !b.disabled; })()`); } catch { return false; }
    }, '러너 그림 준비', Number(values.limit) * 1000).then(() => Date.now() - t0, () => -1);
    if (values.save && ready >= 0) {
      await wait(`(() => { const box = document.querySelector('.j4-confirm input'); if (!box) return true; if (!box.checked) box.click(); return box.checked; })()`, '가려진 결과 확인', 30_000);
      if (values.chip) await control(values.chip, '.rn-chips');
      await page.eval('window.__runeeProfile = true; window.__runeeGifTimings = null');
      const s0 = Date.now(); await control('저장');
      const log = [];
      const state = await until(async () => {
        try {
          const r = await page.eval(`(() => { const done = document.querySelector('.j4-result h3')?.textContent; const go = [...document.querySelectorAll('#device .rn-sheet button')].find(x => x.textContent.trim() === '계속' && x.getClientRects().length); if (go) go.click(); return { done: Boolean(done && /만들었어요|만들기 완료/.test(done)), txt: (document.querySelector('.j4-share-footer')?.innerText ?? '').replace(/\s+/g, ' ').slice(0, 120), res: done ?? '' }; })()`);
          const at = Math.round((Date.now() - s0) / 1000);
          if (!log.length || log.at(-1).txt !== r.txt) log.push({ at, txt: r.txt });
          return r.done;
        } catch { return false; }
      }, '만들기', Number(values.limit) * 1000).then(() => Date.now() - s0, () => -1);
      console.log(`  저장 → ${state < 0 ? `${values.limit}초 안에 안 끝남` : `만들기 완료 ${state}ms`}`);
      console.log('  진행 글: ' + log.map(l => `${l.at}s「${l.txt}」`).join(' → '));
      const parts2 = await page.eval('window.__runeeGifTimings'); if (parts2) console.log('  단계별: ' + JSON.stringify(parts2));
    }
    console.log(`회차 ${i + 1}: 화면 뜸 ${shown}ms · 저장 열림 ${ready < 0 ? `${values.limit}초 안에 안 열림` : `${ready}ms`}`);
  }
  // 조각별: 같은 인수로 직접 불러 본다(첫 호출 = 따뜻하지 않은 상태가 아니라, 앞 단계에서 이미 데워졌을 수 있다)
  const parts = await page.eval(`(async () => {
    const ctx = window.runee.ctx;
    const look = ctx.shownCharacter ? ctx.shownCharacter(ctx.store.get('character')) : ctx.store.get('character');
    const time = async (name, fn) => { const t = performance.now(); let n = ''; try { const r = await fn(); n = r?.length ? r.length + '장' : r ? (r.naturalWidth || r.width || 'ok') + '' : 'null'; } catch (e) { n = '오류 ' + e.message; } return name + ' ' + Math.round(performance.now() - t) + 'ms (' + n + ')'; };
    const out = [];
    out.push(await time('runFrames 400×12', () => ctx.character.runFrames(look, { size: 400, count: 12, outline: false, withPet: false })));
    out.push(await time('runFrames 400×12(두 번째)', () => ctx.character.runFrames(look, { size: 400, count: 12, outline: false, withPet: false })));
    out.push(await time('image run 400', () => ctx.character.image(look, 'run', { size: 400, outline: false, shadow: false })));
    return out;
  })()`);
  console.log(parts.join('\n'));
});
