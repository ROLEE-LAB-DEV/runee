// 12-07 내부 점검 목록(문제 1·4·6, N3·N4)이 지금 코드에서 어떻게 보이는지 360×800 폰 화면으로 확인한다 (2026-12-10, 정식 판 다듬기 2).
// 쓰는 법: node tools/smoke/check-1207.mjs [--shots 폴더] [--width 360] [--height 800]
import { fileURLToPath } from 'node:url';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { freemem } from 'node:os';
import { withBrowser, until } from './browser.mjs';
import { findControl } from './flow.mjs';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const { values } = parseArgs({ options: { shots: { type: 'string', default: '' }, width: { type: 'string', default: '360' }, height: { type: 'string', default: '800' } } });
if (freemem() / 1024 ** 3 < 1.2) { console.log('메모리 여유가 1.2GB 아래라 미뤄요.'); process.exit(2); }
const shots = values.shots ? resolve(values.shots) : '';
if (shots) await mkdir(shots, { recursive: true });
await withBrowser(repo, Number(values.width), Number(values.height), new AbortController().signal, async (page, browser, url) => {
  await Promise.all(['Page', 'Runtime'].map(d => page.send(`${d}.enable`)));
  const wait = (expr, what, timeout = 30_000) => until(async () => { try { return await page.eval(expr); } catch { return false; } }, what, timeout);
  const ready = r => `document.body?.dataset.route === ${JSON.stringify(r)} && Boolean(document.querySelector('#screen .rn-mount > *'))`;
  const go = async (hash, route) => { await page.send('Page.navigate', { url: 'about:blank' }); await page.send('Page.navigate', { url: url + hash }); await wait(ready(route), route); await delay(700); };
  const shot = async (file) => { if (!shots) return; await delay(500); const { data } = await page.send('Page.captureScreenshot', { format: 'png' }); await writeFile(join(shots, file), Buffer.from(data, 'base64')); };
  await go('', 'onboarding');
  await page.eval(`(async () => { const { loadSample } = await import(new URL('./core/sample.js', location.href)); loadSample(window.runee.store, 'active', window.runee.ctx.engine); })()`);
  // 6) 달리기 탭 제목
  await go('#/run', 'run');
  console.log('달리기 탭 제목(문제 6):', await page.eval(`[...document.querySelectorAll('#screen h1, #screen h2')].map(e => e.textContent.trim()).filter(t => /훈련/.test(t)).join(' | ')`));
  await shot('점검-달리기탭.png');
  // 1) 인증 편집 창: 미리보기와 도구 칸의 높이
  await wait(`(${findControl})('인증 만들기', '#screen', true)`, '인증 만들기'); await wait(ready('share'), 'share');
  await delay(1500);
  const m = await page.eval(`(() => { const r = s => document.querySelector(s)?.getBoundingClientRect(); const p = r('.j4-preview'); const f = r('.j4-share-footer'); const tools = [...document.querySelectorAll('.j4-page .rn-chips, .j4-page .j4-tools, .j4-page .j4-edit')].map(e => e.getBoundingClientRect()); return { vh: innerHeight, preview: p && { top: Math.round(p.top), h: Math.round(p.height) }, footer: f && { top: Math.round(f.top), h: Math.round(f.height) }, pageScrolls: document.scrollingElement.scrollHeight > innerHeight }; })()`);
  console.log('인증 화면(문제 1):', JSON.stringify(m));
  await shot('점검-인증-위.png');
  await page.eval(`window.scrollTo(0, document.scrollingElement.scrollHeight); document.querySelector('#screen')?.scrollTo?.(0, 99999)`); await shot('점검-인증-아래.png');
  // N3·N4) 내 기록 목록: 같은 날 같은 이름이면 시각이 붙는다
  await go('#/records', 'records');
  console.log('내 기록 줄(N3):', (await page.eval(`[...document.querySelectorAll('#screen li, #screen .rn-item')].map(e => e.innerText.replace(/\\s+/g, ' ').trim()).filter(Boolean).slice(0, 8).join(' || ')`)));
  await shot('점검-내기록.png');
  // 4) 설정 권한 안내(웹)
  await go('#/settings', 'settings');
  console.log('설정 권한 줄(문제 4, 브라우저):', (await page.eval(`[...document.querySelectorAll('.rn-settings__permission')].map(e => e.innerText.replace(/\\s+/g, ' ').trim()).join(' || ')`)));
});
