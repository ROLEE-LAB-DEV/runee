import { SHARE } from '../../app/copy/share.js';

const output = new URL('../../briefs/개발-인증공유-시안-그림/', import.meta.url);
export const SAMPLE_PHOTOS = {
  'riverside-5km': 'photo-1.jpg',
  'park-loop-3km': 'photo-2.jpg',
  'downtown-10km': 'photo-3.jpg',
};
export const LOCKUP_PHOTOS = {
  'riverside-5km': { name: '노을', distanceM: 5010, durationSec: 1812 },
  'downtown-10km': { name: '밤길', distanceM: 10090, durationSec: 3571 },
  'park-loop-3km': { name: '신발사진', distanceM: 3010, durationSec: 1204 },
};
export const POSTER_SKY_SAMPLES = {
  slate: { sky: 'slate', sampleStartedAt: '2026-11-27T21:40:00+09:00' },
  mist: { sky: 'mist', sampleStartedAt: '2026-11-28T07:10:00+09:00' },
};
const routes = Object.keys(SAMPLE_PHOTOS);
const river = routes[0];

export function jobs() {
  const list = [];
  const png = (file, ...args) => list.push({ file, method: 'png', args });
  for (const route of routes) {
    png(`지금/지금-${route}-그림.png`, route, 'now', 'story');
  }
  SHARE.templates.forEach(({ id, filePrefix }) => {
    const prefix = `시안/${filePrefix}`;
    for (const route of routes) {
      png(`${prefix}-${route}-9x16.png`, route, id, 'story');
    }
    png(`${prefix}-${river}-1x1.png`, river, id, 'square');
    png(`${prefix}-${river}-4x5.png`, river, id, 'feed');
    png(`${prefix}-short-9x16.png`, 'short', id, 'story');
    png(`${prefix}-${river}-pace.png`, river, id, 'story', { pace: true });
  });
  for (const { id, filePrefix } of SHARE.templates.filter(({ id }) => id !== 'split')) {
    for (const [label, t] of [['시작', 0], ['달리기', .5], ['정지', 1]]) {
      png(`시안/${filePrefix}-${river}-영상-${label}.png`, river, id, 'story', { t });
    }
  }
  for (const [sky, options] of Object.entries(POSTER_SKY_SAMPLES)) {
    png(`시안/2-poster-${river}-${sky}.png`, river, 'poster', 'story', options);
  }
  png(`시안/2-poster-${river}-다른러너.png`, river, 'poster', 'story', { otherRunner: true });
  png(`시안/4-photo-${river}-route.png`, river, 'photo', 'story', { showRoute: true });
  png(`시안/6-split-${river}-dark.png`, river, 'split', 'story', { dark: true });
  png(`시안/6-split-${river}-지도.png`, river, 'split', 'story', { noPhoto: true });
  for (const [label, which] of [['9x16', 'story'], ['비율', 'ratios'], ['짧은길', 'short'], ['원본-riverside', 'original']]) {
    list.push({ file: `견줌판-${label}.png`, method: 'board', args: [which] });
  }
  for (const [route, { name }] of Object.entries(LOCKUP_PHOTOS)) {
    png(`3단계/1-lockup-${route}-9x16.png`, route, 'photo', 'story', { lockupOnly: true, stageThree: true });
    png(`3단계/2-photo-${name}-${route}-9x16.png`, route, 'photo', 'story', { stageThree: true });
  }
  png('3단계/2-photo-short-680m-9x16.png', 'short', 'photo', 'story', { stageThree: true });
  png(`3단계/2-photo-long-${river}-9x16.png`, river, 'photo', 'story', { stageThree: true, durationSec: 4081 });
  png(`3단계/2-photo-no-gps-${river}-9x16.png`, river, 'photo', 'story', { stageThree: true, noGps: true });
  png(`3단계/2-photo-safe-${river}-9x16.png`, river, 'photo', 'story', { stageThree: true, guides: true });
  list.push({ file: '3단계/견줌판-사진락업.png', method: 'board', args: ['photo-lockup'] });
  for (const [sticker, label, photo] of [['white', '흰', 'downtown-10km'], ['ink', '먹', river]]) {
    const opts = { stageThree: true, sticker };
    for (const route of routes) png(`3단계/3-sticker-${label}-${route}.png`, route, 'photo', 'story', opts);
    png(`3단계/3-sticker-${label}-norunner-${river}.png`, river, 'photo', 'story', { ...opts, edit: { runnerSize: 'none' } });
    png(`3단계/3-sticker-on-photo-${label}.png`, photo, 'photo', 'story', { ...opts, onPhoto: true });
  }
  list.push({ file: '3단계/견줌판-스티커.png', method: 'board', args: ['sticker'] });
  return list;
}

export async function savePng(file, data) {
  const { mkdir, writeFile } = await import('node:fs/promises');
  const prefix = 'data:image/png;base64,';
  if (!data?.startsWith(prefix)) throw new Error(`PNG를 꺼내지 못했어요. ${file}`);
  const target = new URL(file, output);
  await mkdir(new URL('.', target), { recursive: true });
  await writeFile(target, Buffer.from(data.slice(prefix.length), 'base64'));
}

export async function saveTimes(times, browser) {
  const { writeFile } = await import('node:fs/promises');
  await writeFile(new URL('시간.json', output), JSON.stringify({
    그림: '여의도 강변 5km · 1080×1920',
    방법: '처음 한 장을 제외하고 같은 그림 다섯 장을 그린 시간의 가운데 값. PNG 변환은 제외.',
    단위: '밀리초', 브라우저: browser,
    지금_그림: times.now,
    시안: Object.fromEntries(SHARE.templates.map(({ id, name }) => [name, times[id]])),
  }, null, 2) + '\n', 'utf8');
}

async function main() {
  const { fileURLToPath } = await import('node:url');
  const { until, withBrowser } = await import('../smoke/browser.mjs');
  const repo = fileURLToPath(new URL('../../', import.meta.url));
  const stickersOnly = process.argv.includes('--stickers');
  const abort = new AbortController();
  const stop = () => abort.abort(new Error('그림 저장을 멈췄어요.'));
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  try {
    await withBrowser(repo, 390, 844, abort.signal, async (page, _browser, base) => {
      const { errorText } = await page.send('Page.navigate', { url: new URL('run/tools/share-lab.html?export=1', base).href });
      if (errorText) throw new Error(errorText);
      await until(async () => {
        const [ready, error] = await page.eval('[document.body?.dataset.ready, document.body?.dataset.error]');
        if (error) throw new Error(error);
        return ready;
      }, '견본 준비', 30_000);
      const list = stickersOnly ? jobs().filter(({ file }) => /^3단계\/(3-sticker-|견줌판-스티커)/.test(file)) : jobs();
      const { existsSync } = await import('node:fs');
      for (const [i, { file, method, args }] of list.entries()) {
        // 다시 돌릴 때 이미 저장한 그림은 건너뛴다(RESUME=1). 브라우저가 중간에 멈춰도 이어서 만들 수 있게.
        if (process.env.RESUME && existsSync(new URL(file, output))) continue;
        const data = await page.eval(`window.shareLab[${JSON.stringify(method)}](...${JSON.stringify(args)})`);
        await savePng(file, data);
        if ((i + 1) % 10 === 0 || i + 1 === list.length) console.log(`그림 ${i + 1}/${list.length}장 저장`);
      }
      if (stickersOnly) {
        console.log(await page.eval('window.shareLab.stickerChecks()'));
        console.log(await page.eval('window.shareLab.photoChecks()'));
      } else {
        await saveTimes(await page.eval('window.shareLab.timing()'), await page.eval('navigator.userAgent'));
      }
    });
  } finally {
    process.off('SIGINT', stop);
    process.off('SIGTERM', stop);
  }
}

if (globalThis.process?.argv[1]) {
  const { resolve } = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  if (resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
}
