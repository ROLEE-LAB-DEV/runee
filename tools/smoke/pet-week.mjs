// 펫 첫 주 만남 흐름 (2026-12-11, briefs/개발-펫-첫주만남-다듬기.md 3번).
// 새 이용자로 처음 설정 → 첫 달리기 반영(만남 없음) → 둘째 달리기 반영(결과 끝에 만남 장면) → 고르기에서 "나중에"
// → 홈의 "친구가 기다려요" → 도감(기본 친구 칸의 "만나러 가기") → 이름·역할·함께 달리기 → 도감을 412px로 캡처한다.
// 가입일을 사흘 앞으로 당겨 두 기록이 서로 다른 날(가입 뒤)이 되게 한다(점검용 자료 조작, 앱 코드는 그대로).
// 쓰는 법: node tools/smoke/pet-week.mjs [--edition tester|public] [--out 폴더]
import { fileURLToPath } from 'node:url';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import { withBrowser, until } from './browser.mjs';
import { flow, findControl } from './flow.mjs';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const { values } = parseArgs({ options: { edition: { type: 'string', default: 'tester' }, out: { type: 'string', default: 'briefs/개발-펫-첫주만남-다듬기-그림' } } });
if (!['tester', 'public'].includes(values.edition)) throw new Error('--edition은 tester 또는 public이에요.');
const pub = values.edition === 'public';
const outDir = join(repo, values.out);
await mkdir(outDir, { recursive: true });
const log = [];
const note = text => { log.push(text); console.log(text); };

await withBrowser(repo, 412, 915, new AbortController().signal, async (page, browser, url) => {
  await Promise.all(['Page', 'Runtime', ...(pub ? ['Fetch'] : [])].map(d => page.send(`${d}.enable`, d === 'Fetch' ? { patterns: [{ urlPattern: '*core/tester-edition.js*' }, { urlPattern: '*core/release-flag.js*' }] } : {})));
  if (pub) {   // 정식 판 모양: build-release.mjs가 복사본에 쓰는 값과 같다(body-pack.mjs·public-sweep.mjs와 같은 방식)
    const body = { 'tester-edition.js': "export const TESTER_EDITION = false;\nexport const TESTER_UNTIL = '2027-03-01';\n", 'release-flag.js': 'export const RELEASE = true;\n' };
    page.onEvent = (m, p) => { if (m === 'Fetch.requestPaused') page.send('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'text/javascript' }, { name: 'Cache-Control', value: 'no-store' }], body: Buffer.from(body[Object.keys(body).find(n => p.request.url.includes('core/' + n))] ?? '').toString('base64') }).catch(() => {}); };
  }
  const wait = (expression, what, timeout = 15000) => until(() => page.eval(expression).catch(() => false), what, timeout);
  const click = (label, scope = 'body') => wait(`(${findControl})(${JSON.stringify(label)}, ${JSON.stringify(scope)}, true)`, `‘${label}’ 단추`);
  let shot = 0;
  const capture = async (name, selector) => {
    if (selector) await page.eval(`document.querySelector(${JSON.stringify(selector)})?.scrollIntoView({ block: 'center' })`);
    await delay(700);
    const { data } = await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 72 });
    const file = `${values.edition}-${String(++shot).padStart(2, '0')}-${name}.jpg`;
    await writeFile(join(outDir, file), Buffer.from(data, 'base64'));
    note(`  캡처 ${file}`);
  };
  const ready = r => `document.body?.dataset.route === ${JSON.stringify(r)} && Boolean(document.querySelector('#screen .rn-mount > *'))`;
  const go = async (hash, route) => { await page.send('Page.navigate', { url: 'about:blank' }); await page.send('Page.navigate', { url: url + hash }); await wait(ready(route), route, 30000); await delay(800); };

  // 1. 처음 설정(점검 도구의 흐름 그대로)
  const fails = [];
  await flow(page, url, new Set(['onboarding']), async (label, requested, action) => { if (!requested) return; try { await action(); } catch (error) { fails.push(`${label}: ${error.message}`); throw Object.assign(error, { name: 'SmokeStepError' }); } });
  if (fails.length) throw new Error('처음 설정 실패: ' + fails.join(' / '));
  note(`판: ${pub ? '정식 판' : '시험 판'} · TESTER_EDITION=${await page.eval("import(new URL('./core/tester-edition.js', location.href)).then(m => m.TESTER_EDITION)")}`);
  note(`처음 설정 뒤 펫: ${await page.eval("JSON.stringify(window.runee.store.get('pets') ?? null)")}`);

  // 가입일을 사흘 앞으로(두 기록이 서로 다른 날이 되게), 기록 넣기
  const DAY = 86400000;
  await page.eval(`(() => { const s = window.runee.store; const p = s.get('profile'); s.set('profile', { ...p, joinedAt: new Date(Date.now() - 3 * ${DAY}).toISOString() }); })()`);
  const addRun = (id, agoMs) => page.eval(`(() => { const s = window.runee.store; const runs = s.get('runs') ?? [];
    s.set('runs', [...runs, { id: ${JSON.stringify(id)}, startedAt: new Date(Date.now() - ${agoMs}).toISOString(), durationSec: 1980, distanceM: 5200, source: 'health', activity: 'run', applied: false }]); })()`);
  const applyOnHome = async () => {
    await go('#/home', 'home');
    await click('성장에 반영하기', '#screen');
    await wait(`Boolean(document.querySelector('dialog.j4-moment[open]'))`, '결과 장면');   // 2026-12-12: 홈도 달리기 탭과 같은 결과 장면
    await delay(1500);
  };

  // 2. 첫 달리기(이틀 전): 만남이 없어야 한다
  await addRun('pw-1', 2 * DAY);
  await applyOnHome();
  const firstHasCard = await page.eval(`Boolean(document.querySelector('dialog.j4-moment .pm-card'))`);
  note(`첫 달리기 결과에 만남 카드: ${firstHasCard ? '있음(틀림)' : '없음(맞음)'}`);
  await capture('첫달리기-결과');
  await click('닫기', 'dialog.j4-moment .j4-moment-actions');
  await delay(500);

  // 3. 둘째 달리기(오늘, 한 시간 전): 결과 끝에 만남 장면
  await addRun('pw-2', 3600000);
  await applyOnHome();
  await wait(`Boolean(document.querySelector('dialog.j4-moment .pm-card'))`, '결과의 만남 장면');
  note(`둘째 달리기 결과의 만남 장면: ${await page.eval(`document.querySelector('dialog.j4-moment .pm-card').innerText.replace(/\\s+/g, ' ')`)}`);
  await capture('둘째달리기-결과끝-만남장면', 'dialog.j4-moment .pm-card');
  await click('만나러 가기', 'dialog.j4-moment .pm-card');
  await wait(`Boolean(document.querySelector('.pm__grid'))`, '고르기');
  note(`고르기: ${await page.eval(`document.querySelector('.pm').innerText.replace(/\\s+/g, ' ')`)}`);
  await capture('고르기');
  // 건너뛰기: 만남 창의 "나중에", 그다음 결과 창 닫기
  await page.eval(`[...document.querySelectorAll('.rn-sheet')].at(-1).querySelector(':scope > .rn-stack:last-child > button:last-child').click()`);
  await delay(400);
  while (await page.eval(`Boolean(document.querySelector('.rn-sheet'))`)) { await page.eval(`[...document.querySelectorAll('.rn-sheet')].at(-1).querySelector(':scope > .rn-stack:last-child > button:last-child')?.click()`); await delay(400); }
  if (await page.eval(`Boolean(document.querySelector('dialog.j4-moment[open]'))`)) { await click('닫기', 'dialog.j4-moment .j4-moment-actions'); await delay(400); }
  note(`건너뛴 뒤 대기열: ${await page.eval("JSON.stringify(window.runee.store.get('pets')?.queue ?? null)")}`);

  // 4. 홈: 친구가 기다려요
  await go('#/home', 'home');
  await wait(`Boolean(document.querySelector('#screen .pm-card'))`, '홈의 만남 카드');
  note(`홈 카드: ${await page.eval(`document.querySelector('#screen .pm-card').innerText.replace(/\\s+/g, ' ')`)}`);
  await capture('홈-친구가기다려요', '#screen .pm-card');

  // 5. 도감: 기본 친구 칸에서 바로 만나기
  await go('#/wardrobe?section=pet', 'wardrobe');
  if (!await page.eval(`Boolean(document.querySelector('.pd__grid'))`)) { await click('펫', '#screen'); await wait(`Boolean(document.querySelector('.pd__grid'))`, '도감'); }
  note(`도감(만나기 전) 기본 칸: ${await page.eval(`[...document.querySelectorAll('.pd')][0].innerText.replace(/\\s+/g, ' ')`)}`);
  await capture('도감-만나기전', '.pd');
  await page.eval(`[...document.querySelectorAll('.pd__card')].find(c => c.getAttribute('aria-label') === '웰시코기')?.querySelector('button')?.click()`);
  await wait(`Boolean(document.querySelector('.rn-sheet input.rn-input'))`, '이름 짓기');
  await capture('이름짓기');
  await page.eval(`(() => { const i = document.querySelector('.rn-sheet input.rn-input'); i.value = '보리'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await click('다음', '.rn-sheet');
  await wait(`Boolean(document.querySelector('.rn-sheet [role="radiogroup"]'))`, '역할 고르기');
  await capture('역할고르기');
  await click('다음', '.rn-sheet');
  await click('함께 달려요', '.rn-sheet');
  await delay(800);
  note(`만난 뒤 펫: ${await page.eval("(() => { const p = window.runee.store.get('pets'); return JSON.stringify({ active: p.active, owned: Object.keys(p.owned), queue: p.queue }); })()")}`);
  await go('#/wardrobe?section=pet', 'wardrobe');
  if (!await page.eval(`Boolean(document.querySelector('.pd__grid'))`)) { await click('펫', '#screen'); await wait(`Boolean(document.querySelector('.pd__grid'))`, '도감'); }
  note(`도감(만난 뒤) 기본 칸: ${await page.eval(`[...document.querySelectorAll('.pd')][0].innerText.replace(/\\s+/g, ' ')`)}`);
  await capture('도감-만난뒤', '.pd');
  note(`도감 특별 칸 첫 카드: ${await page.eval(`[...document.querySelectorAll('.pd')][1].querySelector('.pd__card').innerText.replace(/\\s+/g, ' ')`)}`);
  await page.eval(`[...document.querySelectorAll('.pd')][1].scrollIntoView({ block: 'start' })`);
  await capture('도감-특별칸');
  // 홈: 만남 카드가 사라졌는지
  await go('#/home', 'home');
  note(`만난 뒤 홈의 만남 카드: ${await page.eval(`Boolean(document.querySelector('#screen .pm-card'))`) ? '남음(틀림)' : '없음(맞음)'}`);
  const words = await page.eval(`(() => [...document.querySelectorAll('#screen')].map(e => e.innerText).join(' '))()`);
  if (/획득|뽑기/.test(words)) note('홈 글에 "획득·뽑기"가 있어요(틀림)');
});
await writeFile(join(outDir, `${values.edition}-기록.txt`), log.join('\n') + '\n');
