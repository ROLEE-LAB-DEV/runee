// 경제 정리 2차(2026-12-13) 화면 확인: 상점 길이(접힘·모두 펼침), 주간 목표 사다리 칸, 꾸미기 신발의 함께 달린 거리.
// 견본 저장(가입 84일, 주 3회 9km, 땀방울 420, 주간 목표 12번 달성, 사다리 스위치 켬)을 넣고 412×915로 찍는다.
//   node tools/smoke/economy-2.mjs [--out briefs/개발-경제정리-2차-그림] [--repo <다른 앱 사본 폴더>] [--tag 후] [--shots]
// --repo: 고치기 전 앱 사본(git archive HEAD app engine)으로 같은 저장을 넣어 상점 길이를 견줄 때.
import { fileURLToPath } from 'node:url';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import { withBrowser, until } from './browser.mjs';

const here = fileURLToPath(new URL('../../', import.meta.url));
const { values } = parseArgs({ options: { out: { type: 'string', default: 'tmp/economy-2' }, repo: { type: 'string' }, tag: { type: 'string', default: '후' }, shots: { type: 'boolean', default: false } } });
const repo = values.repo ? resolve(values.repo) : here;
const outDir = join(here, values.out);
await mkdir(outDir, { recursive: true });

const DAY = 86_400_000;
const now = Date.now();
const iso = t => new Date(t).toISOString();
const runs = [];
for (let w = 12; w >= 1; w--) for (const d of [1, 3, 5]) {
  const t = now - w * 7 * DAY + d * DAY;
  runs.push({ id: `r${w}-${d}`, startedAt: iso(t), endedAt: iso(t + 50 * 60000), durationSec: 3000, distanceM: 9000, source: 'health', applied: true, appliedAt: iso(t + 3600000),
    gearWorn: { shoes: 'shoes-1', top: 'top-1', accessory: 'acc-headband' } });
}
const monday = (() => { const d = new Date(now + 9 * 3600000); const k = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); k.setUTCDate(k.getUTCDate() - ((k.getUTCDay() + 6) % 7)); return k.toISOString().slice(0, 10); })();
const state = {
  app: { onboarded: true, storeVersion: 4, introSeen: true },
  dev: { goalLadder: true },
  profile: { joinedAt: iso(now - 84 * DAY), growth: { start: { cardio: 1, tempo: 1, endurance: 1, sprint: 1, legs: 1 } } },
  character: { id: 'me', name: '민지', bodyType: 'round', stage: 4, outfit: 'basic', look: { person: 'p1', hairColor: 'black', eyewear: null },
    equipped: { shoes: 'shoes-1', top: 'top-1', accessory: 'acc-headband' } },
  settings: { sound: false, vibration: false },
  wallet: { sweat: 420, sweatRun: 420, sweatBattle: 0, runSweatEarned: 420, materials: {} },
  inventory: ['shoes-1', 'top-1', 'acc-headband', 'outfit-basic', 'outfit-jacket', 'shoes-3', 'top-3', 'skin-shoes-white', 'frame-cloud'].map(id => ({ id, got: iso(now - 80 * DAY), paid: false })),
  goals: { target: { type: 'days', n: 3 }, startedWeek: monday, settled: [], achieved: 12, pending: [], picks: [], swapWeek: null },
  runs, history: [],
};

await withBrowser(repo, 412, 915, new AbortController().signal, async (page, browser, url) => {
  await page.send('Page.enable');
  await page.send('Runtime.enable');
  const wait = (expression, what, timeout = 30000) => until(() => page.eval(expression).catch(() => false), what, timeout);
  const height = () => page.eval(`(() => { const s = document.scrollingElement; const el = [s, ...document.querySelectorAll('#screen, .rn-scroll')].filter(x => x.scrollHeight > x.clientHeight + 4 && (x === s || /auto|scroll/.test(getComputedStyle(x).overflowY))).sort((a, b) => b.clientHeight - a.clientHeight)[0] ?? s; return el.scrollHeight; })()`);
  const shot = async name => {
    if (!values.shots) return;
    await delay(600);
    const { data } = await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 70 });
    await writeFile(join(outDir, `${values.tag}-${name}.jpg`), Buffer.from(data, 'base64'));
  };
  const go = async route => {
    await page.eval(`location.hash = '#/${route}'`);
    await wait(`document.body?.dataset.route === ${JSON.stringify(route)} && Boolean(document.querySelector('#screen .rn-mount > *'))`, route + ' 화면');
    await delay(1200);
    await page.eval(`document.querySelectorAll('.rn-scrim').forEach(x => x.click())`);
    await delay(300);
  };
  const text = sel => page.eval(`[...document.querySelectorAll(${JSON.stringify(sel)})].map(e => e.innerText.replace(/\\s+/g, ' ').trim()).join(' / ')`);

  await page.send('Page.navigate', { url });
  await wait(`Boolean(window.runee?.store)`, '앱 열기', 60000);
  await page.eval(`(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('runee.')) localStorage.removeItem(k);
    const s = ${JSON.stringify(state)}; for (const [k, v] of Object.entries(s)) localStorage.setItem('runee.v1.' + k, JSON.stringify(v)); })()`);
  const before = await page.eval('performance.timeOrigin');
  await page.send('Page.reload');
  await wait(`performance.timeOrigin !== ${before} && Boolean(window.runee?.ctx?.engine)`, '다시 읽기', 60000);
  await delay(2500);
  await page.eval(`document.querySelectorAll('.rn-scrim').forEach(x => x.click())`);

  const out = {};
  await go('shop');
  out.shopFirst = await height();
  await shot('상점-처음');
  // 두 번째로 열면 "새로 들어온 것"이 없으니 살 수 있는 칸만 펼친다
  await go('home');
  await go('shop');
  out.shop = await height();
  out.shopOpenFolds = await page.eval(`[...document.querySelectorAll('#screen details[open]')].map(d => d.dataset.fold ?? d.querySelector('summary')?.innerText).join(',')`);
  out.shopSummaries = await text('#screen details > summary');
  await shot('상점');
  await page.eval(`document.querySelector('#screen details[data-fold="shoes"]')?.scrollIntoView({ block: 'start' })`);
  await shot('상점-접힌칸');
  await page.eval(`document.querySelectorAll('#screen details').forEach(d => { d.open = true; })`);
  await delay(400);
  out.shopAllOpen = await height();

  await go('goals');
  out.goals = await text('#screen .rn-goals__reward, #screen .rn-card .rn-sub');
  await page.eval(`document.querySelector('.rn-goals__reward')?.scrollIntoView({ block: 'center' })`);
  await shot('주간목표-사다리칸');
  const hasLadder = await page.eval(`Boolean(document.querySelector('.rn-goals__reward'))`);
  if (hasLadder) {
    await page.eval(`document.querySelector('.rn-goals__reward').click()`);
    await delay(800);
    out.ladderSheet = await text('.rn-sheet');
    await shot('주간목표-사다리고르기');
    await page.eval(`document.querySelectorAll('.rn-scrim').forEach(x => x.click())`);
  }

  await go('wardrobe');
  await page.eval(`[...document.querySelectorAll('#screen button')].find(b => b.textContent.trim() === '장비')?.click()`);
  await delay(800);
  out.wardrobeShoeMark = await text('[data-shoe-mark]');
  await page.eval(`document.querySelector('[data-control="slot-shoes"]')?.scrollIntoView({ block: 'center' })`);
  await shot('꾸미기-신발칸');
  await page.eval(`document.querySelector('[data-control="slot-shoes"]')?.click()`);
  await delay(800);
  out.shoeSheet = await text('.rn-sheet .rn-item');
  await shot('꾸미기-신발목록');
  console.log(JSON.stringify(out, null, 1));
  await writeFile(join(outDir, `_${values.tag}.json`), JSON.stringify(out, null, 1));
});
