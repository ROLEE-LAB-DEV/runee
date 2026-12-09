// 몸 9단계 화면 확인(2026-12-09, briefs/개발-몸9단계.md 4번): 폰 크기(412×915)에서
//   ① 첫 달리기 반영 → "처음 ↔ 지금" 비교와 다음 모습 미리보기  ② 성장 화면 "다음 모습까지" 칸
//   ③ 오래 쉰 사람의 성장 화면(쉬는 중 한 줄)  ④ 다시 달린 첫 반영 → 돌아온 모습 비교
// 를 차례로 띄우고 화면을 저장한다. 쓰는 법: node tools/smoke/body9.mjs [--out 폴더]
// 크롬은 browser.mjs가 확장 끄기·임시 프로필로 띄우고 끝나면 지운다.
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { until, withBrowser } from './browser.mjs';
import { findControl } from './flow.mjs';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const { values } = parseArgs({ options: { out: { type: 'string' } } });
const outDir = values.out ? resolve(values.out) : fileURLToPath(new URL('./결과/몸9단계/', import.meta.url));
const DAY = 86_400_000;
const notes = [];

await mkdir(outDir, { recursive: true });
const abort = new AbortController();
await withBrowser(repo, 412, 915, abort.signal, async (page, _browser, url) => {
  const wait = (expression, description, timeout) => until(async () => {
    try { return await page.eval(expression); } catch (error) { if (!/context was destroyed|Cannot find context/i.test(error.message)) throw error; return false; }
  }, description, timeout);
  const click = (label, scope = 'body', timeout) => wait(`(${findControl})(${JSON.stringify(label)}, ${JSON.stringify(scope)}, true)`, `‘${label}’ 버튼`, timeout);
  const shot = async name => {
    const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
    await writeFile(join(outDir, name), Buffer.from(data, 'base64'));
    notes.push('화면 저장: ' + name);
  };
  const go = async hash => {
    const result = await page.send('Page.navigate', { url: url + hash });
    if (result.errorText) throw new Error(result.errorText);
    await wait('Boolean(window.runee?.ctx?.engine)', '앱 초기화');
    const info = await page.eval('({ version: window.runee.ctx.engine.VERSION, look: typeof window.runee.ctx.engine.lookProgress, status: window.runee.ctx.moduleStatus?.() })');
    if (info.look !== 'function') throw new Error('엔진 3.0이 아니에요: ' + JSON.stringify(info));
  };
  /** 저장소를 비우고 state를 넣은 뒤 다시 연다 */
  const seed = async state => {
    await page.eval(`(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('runee.')) localStorage.removeItem(k);
      const s = ${JSON.stringify(state)}; for (const [k, v] of Object.entries(s)) localStorage.setItem('runee.v1.' + k, JSON.stringify(v)); })()`);
    const before = await page.eval('performance.timeOrigin');
    await page.send('Page.reload');
    await wait(`performance.timeOrigin !== ${before} && Boolean(window.runee?.ctx?.engine?.lookProgress)`, '다시 읽기');
  };
  const route = id => wait(`document.body?.dataset.route === ${JSON.stringify(id)} && Boolean(document.querySelector('#screen .rn-mount > *'))`, id + ' 화면');

  await go('');
  const now = Date.now();
  const iso = t => new Date(t).toISOString();
  const start = { cardio: 1, tempo: 1, endurance: 1, sprint: 1, legs: 1 };
  const base = (extra = {}) => ({
    app: { onboarded: true, storeVersion: 3, introSeen: true },
    profile: { joinedAt: iso(now - 3 * DAY), growth: { start } },
    character: { id: 'me', name: '민지', bodyType: 'round', stage: 1, outfit: 'basic', look: { person: 'f-round-bob', hairColor: 'black', eyewear: null }, equipped: {} },
    settings: { sound: false, vibration: false }, wallet: { sweat: 0, materials: {} }, inventory: [], history: [],
    ...extra,
  });
  const run = (t, minutes = 33, extra = {}) => ({ id: 'r' + t, startedAt: iso(t), durationSec: minutes * 60, distanceM: minutes * 160, source: 'health', ...extra });

  // ⓪ 10분이 안 된 첫 달리기(엔진 3.1): 1단계 그대로 + "10분 넘게 달린 날, 처음으로 모습이 바뀌어요" 한 줄
  await seed(base({ runs: [run(now - DAY, 3)] }));
  await go('#/home');
  await route('home');
  await click('성장에 반영하기', '#screen', 15_000);
  await wait("Boolean(document.querySelector('[data-first-look-later]'))", '10분 안내 한 줄');
  await delay(1200);
  const short = await page.eval(`(() => ({ line: document.querySelector('[data-first-look-later]').textContent, compare: Boolean(document.querySelector('[data-look-compare]')),
    stage: window.runee.store.get('character').stage, stamped: window.runee.store.get('body').stamped }))()`);
  notes.push('⓪ 3분 첫 달리기: ' + JSON.stringify(short));
  if (short.stage !== 1 || short.compare || short.stamped !== false) throw new Error('3분 첫 달리기가 기대와 달라요: ' + JSON.stringify(short));
  await page.eval("document.querySelector('[data-first-look-later]').scrollIntoView({ block: 'center' })");
  await delay(300);
  await shot('0-첫달리기-10분미만.png');

  // ① 첫 달리기
  await seed(base({ runs: [run(now - DAY)] }));
  await go('#/home');
  await route('home');
  await click('성장에 반영하기', '#screen', 15_000);
  await wait("Boolean(document.querySelector('[data-look-compare=\"first\"]'))", '첫 달리기 비교');
  await delay(2600);   // 그림·선 밀기 연출
  const first = await page.eval(`(() => { const c = document.querySelector('[data-look-compare]'); return { text: c.textContent.replace(/\\s+/g, ' ').trim(), pics: c.querySelectorAll('canvas, img').length,
    stage: window.runee.store.get('character').stage }; })()`);
  notes.push('① 첫 달리기: ' + JSON.stringify(first));
  if (first.stage !== 2 || first.pics < 3) throw new Error('첫 달리기 비교가 기대와 달라요: ' + JSON.stringify(first));
  await shot('1-첫달리기-처음과지금.png');
  // 비교 칸만 크게
  await page.eval("document.querySelector('[data-look-compare]').scrollIntoView({ block: 'center' })");
  await delay(300);
  await shot('1b-첫달리기-비교칸.png');

  // ② 성장 화면: 다음 모습까지
  await go('#/growth');
  await route('growth');
  await wait("Boolean(document.querySelector('[data-next-look]'))", '다음 모습까지 칸');
  await page.eval("document.querySelector('[data-next-look]').scrollIntoView({ block: 'center' })");
  await delay(1500);
  notes.push('② 다음 모습까지: ' + await page.eval("document.querySelector('[data-next-look]').textContent.replace(/\\s+/g, ' ').trim()"));
  await shot('2-성장-다음모습까지.png');

  // ③ 30주(주 3회 33분) 달리고 75일 쉰 사람
  const lastRun = now - 75 * DAY;
  const history = [];
  for (let w = 0; w < 30; w++) for (const d of [0, 2, 4]) history.push(run(lastRun - (29 - w) * 7 * DAY - (4 - d) * DAY, 33, { applied: true }));
  await seed(base({ profile: { joinedAt: iso(history[0].startedAt ? Date.parse(history[0].startedAt) - DAY : now), growth: { start } }, runs: history, character: { ...base().character, stage: 8 } }));
  await go('#/growth');
  await route('growth');
  await wait("Boolean(document.querySelector('[data-next-look]'))", '다음 모습까지 칸');
  const rest = await page.eval(`(() => { const b = window.runee.store.get('body'); const e = window.runee.ctx.engine; return { built: e.stageOf(b), visible: b.visibleStage, character: window.runee.store.get('character').stage,
    rest: document.querySelector('[data-next-look]').dataset.restLook ?? null, text: document.querySelector('[data-next-look]').textContent.replace(/\\s+/g, ' ').trim() }; })()`);
  notes.push('③ 쉬는 중: ' + JSON.stringify(rest));
  if (rest.visible >= rest.built || rest.rest !== 'true') throw new Error('쉬는 중 표시가 기대와 달라요: ' + JSON.stringify(rest));
  await page.eval("document.querySelector('[data-next-look]').scrollIntoView({ block: 'center' })");
  await delay(1500);
  await shot('3-쉬는중-성장화면.png');
  await go('#/home');
  await route('home');
  await delay(1500);
  await shot('3b-쉬는중-홈.png');

  // ④ 다시 달린 첫 반영
  await page.eval(`(() => { const s = window.runee.store; s.set('runs', [...s.get('runs'), ${JSON.stringify(run(now - 2 * 3_600_000))}]); })()`);
  await go('#/growth');
  await go('#/home');
  await route('home');
  await click('성장에 반영하기', '#screen', 15_000);
  await wait("Boolean(document.querySelector('[data-look-compare]'))", '돌아온 모습 비교');
  await delay(2600);
  const back = await page.eval(`(() => ({ text: document.querySelector('#device .rn-sheet, .rn-sheet')?.textContent.replace(/\\s+/g, ' ').trim().slice(0, 200), stage: window.runee.store.get('character').stage,
    kind: document.querySelector('[data-look-compare]').dataset.lookCompare }))()`);
  notes.push('④ 돌아옴: ' + JSON.stringify(back));
  await shot('4-돌아옴-비교.png');
});
await writeFile(join(outDir, '기록.txt'), notes.join('\n') + '\n');
console.log(notes.join('\n'));
