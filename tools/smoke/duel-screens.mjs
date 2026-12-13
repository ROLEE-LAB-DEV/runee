// 대결 출전·작전·결과 화면을 견본 자료로 찍는다(2026-12-12 대결 공정감). 앱 코드는 바꾸지 않는다.
//   node tools/smoke/duel-screens.mjs [--out briefs/개발-대결공정감-평소기준-그림] [--settling]
// --settling: 바로 아래 칸에서 치른 공식 경기 한 판을 기록에 넣어 "승급 직후 첫 3경기" 상대를 본다.
// --rest: 최근 7일 안에 달린 날이 없는 주(2026-12-12 경제 정리 1차: 공식 대결은 열려 있고 땀방울만 붙지 않는다).
import { fileURLToPath } from 'node:url';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import { withBrowser, until } from './browser.mjs';
import { findControl } from './flow.mjs';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const { values } = parseArgs({ options: { out: { type: 'string', default: 'tmp/duel-screens' }, settling: { type: 'boolean', default: false }, rest: { type: 'boolean', default: false } } });
const outDir = join(repo, values.out);
await mkdir(outDir, { recursive: true });
const tag = values.settling ? '승급직후' : values.rest ? '쉰주' : '보통';

await withBrowser(repo, 412, 915, new AbortController().signal, async (page, browser, url) => {
  await page.send('Page.enable');
  await page.send('Runtime.enable');
  const wait = (expression, what, timeout = 30000) => until(() => page.eval(expression).catch(() => false), what, timeout);
  const click = (label) => wait(`(${findControl})(${JSON.stringify(label)}, 'body', true)`, `‘${label}’ 단추`);
  const shot = async (name, selector) => {
    await delay(500);
    if (selector) await page.eval(`document.querySelector(${JSON.stringify(selector)})?.scrollIntoView({ block: 'start' })`);
    await delay(300);
    const { data } = await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 72 });
    await writeFile(join(outDir, `${tag}-${name}.jpg`), Buffer.from(data, 'base64'));
    const text = await page.eval(`document.querySelector('.rg-screen')?.innerText.replace(/\\n{2,}/g, '\\n') ?? ''`);
    console.log(`\n### ${tag} ${name}\n${text}`);
  };
  await page.send('Page.navigate', { url: url + 'game/dev.html' });
  await wait(`Boolean(document.querySelector('.rg-entry'))`, '출전 화면');
  if (values.settling) {
    // 견본의 "승급 견본"(리그가 막 오른 몸)을 연 뒤, 지금 칸보다 한 칸 아래에서 치른 어제 공식 경기 한 판을 넣고 다시 그린다
    await page.eval(`document.querySelector('#dev-promotion')?.click()`);
    await delay(1500);
    await page.eval(`(() => { const p = 'runee-dev-game:'; const body = JSON.parse(localStorage.getItem(p + 'body'));
      const at = new Date(Date.now() - 86400000).toISOString();
      localStorage.setItem(p + 'battles', JSON.stringify([{ at, official: true, meId: 'me', standing: { cell: Math.max(0, body.cell - 1), ahead: 0, of: 10 }, place: 5, of: 8 }]));
      location.reload(); })()`);
    await delay(1500);
    await wait(`Boolean(document.querySelector('.rg-entry'))`, '출전 화면');
  }
  if (values.rest) {
    // 반영한 달리기를 모두 3주 앞으로 옮긴다(몸은 그대로 두고 "최근 7일 달린 날"만 없앤다)
    await page.eval(`(() => { const p = 'runee-dev-game:'; const runs = JSON.parse(localStorage.getItem(p + 'runs') || '[]');
      const shift = r => ({ ...r, startedAt: new Date(Date.parse(r.startedAt) - 21 * 86400000).toISOString() });
      localStorage.setItem(p + 'runs', JSON.stringify(runs.map(shift))); location.reload(); })()`);
    await delay(1500);
    await wait(`Boolean(document.querySelector('.rg-entry'))`, '출전 화면');
  }
  await wait(`!document.querySelector('.rg-entry')?.innerText.includes('미리 달려 보는 중')`, '경기 전 예상');
  await shot('1-출전', '.rg-entry .rn-card:has(.rn-sub, .rn-cap) + .rg-section, .rg-entry h2');
  // 코스 상성 한 줄(2026-12-13 상성 다시 맞추기)
  await page.eval(`[...document.querySelectorAll('.rg-entry h2')].find(h => h.textContent.includes('코스 고르기'))?.scrollIntoView({ block: 'center' })`);
  await shot('1-출전-코스');
  for (const [i, name] of [[1, '언덕'], [2, '10km'], [0, null]]) {
    await page.eval(`document.querySelectorAll('.rg-course-option')[${i}]?.click()`);
    await wait(`!document.querySelector('.rg-entry')?.innerText.includes('미리 달려 보는 중')`, '경기 전 예상');
    if (!name) continue;
    await page.eval(`[...document.querySelectorAll('.rg-entry h2')].find(h => h.textContent.includes('코스 고르기'))?.scrollIntoView({ block: 'center' })`);
    await shot('1-출전-코스-' + name);
  }
  await page.eval(`[...document.querySelectorAll('.rg-entry h2')].find(h => h.textContent.includes('리그 안 내 위치'))?.scrollIntoView({ block: 'center' })`);
  await shot('1-출전-예상');
  await click('작전 고르기');
  await wait(`[...document.querySelectorAll('h1')].some(h => h.textContent.includes('작전 고르기'))`, '작전 화면');
  await shot('2-작전');
  await click('출발');
  await click('결과 바로 보기');
  await wait(`[...document.querySelectorAll('h1')].some(h => h.textContent.includes('대결 결과'))`, '결과 화면');
  await shot('3-결과');
  await page.eval(`document.querySelector('[aria-label="승부 구간과 다음 작전"]')?.scrollIntoView({ block: 'center' })`);
  await shot('3-결과-다음작전');
});
