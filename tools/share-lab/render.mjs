import { SHARE } from '../../app/copy/share.js';
import { lookForPerson, runnersOf } from '../../app/character/whole.js';
import { shiftDay } from '../../app/core/kst.js';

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
export const PASSING_MOMENTS = {
  낮: '2026-11-27T12:30:00+09:00', 밤: '2026-11-27T20:30:00+09:00', 아침: '2026-11-27T07:30:00+09:00',
};

export const HISTORY_SAMPLES = {
  '여-마른': { seed: 31, build: 'b', bodyType: 'slim', personId: 'w', lastDays: [0, 2, 5], lastHour: 12 },
  '여-살찐': { seed: 31, build: 'b', bodyType: 'round', personId: 'f-round-ponytail', lastDays: [0, 1, 3, 4, 6], lastHour: 19 },
  '남-마른': { seed: 31, build: 'a', bodyType: 'slim', lastDays: [0, 1, 2, 3, 5], lastHour: 7 },
  '남-살찐': { seed: 31, build: 'a', bodyType: 'round', lastDays: [1, 3, 5], lastHour: 21 },
};

export const STACK_SAMPLES = {
  '2주-3번': { weeks: 2, regularDays: [0, 3], lastDays: [6] },
  '30주-100번넘음': { weeks: 30, seed: 268 },
  '66주': { weeks: 66, seed: 30 },
};
const stackPrefix = SHARE.templates.find(({ id }) => id === 'then-now').filePrefix;

const monthDays = [3, 6, 9, 12, 12, 16, 21, 26, 29];
const beforeJoining = [2, 4, 7, 10, 12, 14, 17, 19];
export const MONTH_SAMPLES = {
  보통: { first: '2025-11-01', days: monthDays, km: [3.1, 6.5, 4.8, 2.4, 3.7, 21.1, 4.6, 2.5, 3.7], noRoute: [6] },
  많이: { first: '2026-11-01', days: Array.from({ length: 30 }, (_, i) => i + 1).filter(day => day % 5 !== 1),
    km: [5.4, 8.1, 3.2, 6.8, 4.2, 5.2, 7.6, 10.4], longDay: 8 },
  적게: { first: '2025-11-01', days: [9, 28], km: [5.4, 7.3] },
  '1번': { first: '2025-11-01', days: [9], km: [5.4] },
  가입전포함: { first: '2026-11-01', days: [...beforeJoining, 23, 27, 30],
    km: [3.8, 7.6, 4.9, 5.4, 6.7, 4.8, 8.1, 6.2, 5.5, 7.6, 4.4], past: beforeJoining },
  '6줄': { first: '2026-08-01', days: [1, 5, 8, 11, 16, 19, 22, 25, 28, 31],
    km: [4.2, 5.9, 3.8, 7.2, 8.1, 21.1, 3.3, 5.1, 8.3, 5.6] },
};

const monthPaths = [
  [[0, 0], [4, 1], [6, 3], [10, 3], [13, 1], [17, 2]],
  [[0, 0], [6, 1], [8, 5], [5, 8], [1, 7], [-2, 3], [0, 1]],
  [[0, 0], [2, 4], [6, 7], [3, 10], [4, 15], [8, 17]],
  [[0, 0], [0, 5], [5, 5], [5, 9], [11, 10], [13, 6], [17, 6]],
  [[0, 0], [-6, 2], [-9, -1], [-7, -6], [-3, -9], [3, -6], [6, -9]],
  [[0, 0], [4, 2], [6, 7], [13, 8], [15, 5], [12, 2], [8, 2]],
  [[0, 0], [4, 0], [5, -5], [9, -5], [12, -2], [17, -2]],
];

// 실제 위치 대신 만든 길이다. 매번 같은 곡선과 굴곡을 그린다.
function monthPoints(index, distanceM, startedAt) {
  const path = monthPaths[index % monthPaths.length];
  const direction = index % 2 ? -1 : 1;
  const scale = distanceM / 41000;
  let seed = 20261101 + index;
  const points = path.slice(1).flatMap(([x, y], leg) => Array.from({ length: 8 }, (_, step) => {
    const [fromX, fromY] = path[leg];
    const progress = step / 8;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const bend = Math.sin(progress * Math.PI) * (.1 + seed % 10 * .025);
    return { lon: (fromX + (x - fromX) * progress + bend) * scale * direction / 111.32,
      lat: (fromY + (y - fromY) * progress + bend) * scale / 111.32,
      t: Date.parse(startedAt) / 1000 + (leg * 8 + step) * 30 };
  }));
  const [x, y] = path.at(-1);
  points.push({ lon: x * scale * direction / 111.32, lat: y * scale / 111.32, t: points.at(-1).t + 30 });
  return points;
}

export function monthSample(name) {
  const sample = MONTH_SAMPLES[name === '가입전제외' ? '가입전포함' : name];
  const { first, days, km, noRoute = [], past = [], longDay } = sample;
  return days.map((day, index) => {
    const date = shiftDay(first, day - 1);
    const hour = day === days[index + 1] ? 7 : 19;
    const startedAt = date + 'T' + String(hour).padStart(2, '0') + ':00:00+09:00';
    const distanceM = day === longDay ? 42200 : Math.round(km[index % km.length] * 1000);
    const isPast = past.includes(day);
    return { id: `한달-${date}-${hour}`, startedAt, distanceM, durationSec: Math.round(distanceM * .36),
      utcOffsetMinutes: 540, source: isPast ? 'health' : 'gps', past: isPast,
      route: isPast || noRoute.includes(index) ? null : monthPoints(index, distanceM, startedAt) };
  });
}

function sampleWeekdays(seed, weeks) {
  const counts = [0, 1, 2, 2, 3, 3, 3, 4, 4, 4, 5];
  const randomIndex = length => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor(seed / 2 ** 32 * length);
  };
  return Array.from({ length: weeks - 1 }, (_, week) => {
    if (weeks === 8 && week === 3) return [];
    const remaining = [0, 1, 2, 3, 4, 5, 6];
    const count = counts[randomIndex(counts.length)];
    return Array.from({ length: count }, () => remaining.splice(randomIndex(remaining.length), 1)[0])
      .sort((a, b) => a - b);
  });
}

/** 실험실에서만 쓰는 달리기 기록. */
export function historySample({ build = 'b', bodyType = 'round', personId, weeks = 8, seed,
  regularDays = [0, 2, 5], lastDays = [0, 2, 5], lastHour = 19 } = {}) {
  const choices = runnersOf(bodyType, build);
  const person = choices.find(({ id }) => id === personId) ?? choices[0];
  const character = { bodyType, stage: weeks > 5 ? 3 : 1, outfit: 'basic', look: lookForPerson(person.id) };
  const profile = { joinedAt: '2026-10-04T12:00:00+09:00' };
  const runs = [], history = [], runLooks = {};
  const sampleDays = seed == null ? null : sampleWeekdays(seed, weeks);
  let stage = 1;
  let stageSince = '2026-10-04';
  for (let week = 0; week < weeks; week++) {
    const weekdays = week === weeks - 1 ? lastDays : sampleDays?.[week] ?? regularDays;
    for (const [i, weekday] of weekdays.entries()) {
      const distanceM = 4000 + (i % 3) * 1000;
      const day = shiftDay('2026-10-05', week * 7 + weekday);
      const hour = String(week === weeks - 1 ? lastHour : 19).padStart(2, '0');
      const startedAt = day + `T${hour}:00:00+09:00`;
      const id = `견본-${build}-${bodyType}-${day}`;
      runs.push({ id, startedAt, distanceM, durationSec: distanceM * .36, source: 'gps', applied: true, utcOffsetMinutes: 540 });
      const promotion = sampleDays ? i === 0 && (week === 2 || week === 5)
        : (week === 2 && weekday === 0) || (week === 5 && weekday === 2);
      if (promotion) {
        history.push({ at: startedAt, runId: id, stageUp: { from: stage, to: stage + 1 } });
        stage += 1;
        stageSince = day;
      }
      runLooks[id] = { look: { ...character, stage }, stage, stageSince, stageLocked: false, petWear: null };
    }
  }
  return { runs, history, runLooks, character, profile };
}

export function jobs() {
  const list = [];
  const png = (file, ...args) => list.push({ file, method: 'png', args });
  for (const route of routes) {
    png(`지금/지금-${route}-그림.png`, route, 'now', 'story');
  }
  const earlier = SHARE.templates.filter(({ id }) => ['poster', 'diary', 'photo', 'split'].includes(id));
  earlier.forEach(({ id, filePrefix }) => {
    const prefix = `시안/${filePrefix}`;
    for (const route of routes) {
      png(`${prefix}-${route}-9x16.png`, route, id, 'story');
    }
    png(`${prefix}-${river}-1x1.png`, river, id, 'square');
    png(`${prefix}-${river}-4x5.png`, river, id, 'feed');
    png(`${prefix}-short-9x16.png`, 'short', id, 'story');
    png(`${prefix}-${river}-pace.png`, river, id, 'story', { pace: true });
  });
  for (const { id, filePrefix } of earlier.filter(({ id }) => id !== 'split')) {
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
  const passing = (name, route = river, ratio = 'story', options = {}) =>
    png(`3단계/4-passing-${name}.png`, route, 'passing', ratio, { stageThree: true, ...options });
  for (const route of routes) passing(`${route}-9x16`, route);
  for (const [name, sampleStartedAt] of Object.entries(PASSING_MOMENTS)) passing(`${name}-${river}`, river, 'story', { sampleStartedAt });
  passing('short-680m', 'short');
  passing('short-remembered-small', 'short', 'story', { style: { runnerSize: 'small' } });
  passing('loop-scribble', 'loop-scribble');
  for (const [name, runnerSize] of [['보통', 'medium'], ['작게', 'small'], ['없음', 'none']]) {
    passing(`${name}-${river}`, river, 'story', { edit: { runnerSize } });
  }
  passing(`실루엣-${river}`, river, 'story', { edit: { silhouette: true } });
  passing('남성-downtown-10km', 'downtown-10km', 'story', { otherRunner: true, pace: true, edit: { petHidden: true } });
  passing(`${river}-4x5`, river, 'feed');
  passing(`${river}-1x1`, river, 'square');
  list.push({ file: '3단계/견줌판-지나감.png', method: 'board', args: ['passing'] });
  const proof = (name, id = river, ratio = 'feed', opts = {}) =>
    png(`3단계/5-proof-${name}.png`, id, 'proof', ratio,
      { stageThree: true, sampleStartedAt: '2026-11-27T19:42:00+09:00', ...opts });
  const fullMap = (name, id = river, ratio = 'story', theme = 'light') =>
    png(`3단계/6-route-${name}.png`, id, 'route', ratio, { stageThree: true, theme, runNth: 12 });
  for (const id of routes) {
    proof(`${id}-4x5`, id);
    fullMap(`${id}-9x16`, id, 'story', id === 'downtown-10km' ? 'night' : 'light');
  }
  proof('short', 'short', 'feed', { durationSec: 240 });
  proof('nogps', river, 'feed', { noGps: true });
  proof('riverside-1x1', river, 'square');
  proof('riverside-9x16', river, 'story');
  fullMap('riverside-4x5', river, 'feed');
  fullMap('riverside-1x1', river, 'square');
  list.push({ file: '3단계/견줌판-기록크게-길.png', method: 'board', args: ['proof-route'] });
  for (const [label, durationSec] of [['20분', 1204], ['1시간8분', 4081]]) {
    for (const [board, template, variant] of [
      ['지나감', 'passing', {}], ['기록크게', 'proof', {}], ['사진', 'photo', {}],
      ['스티커', 'photo', { sticker: 'ink' }], ['영상', 'passing', { t: .5 }],
    ]) {
      png(`3단계/9-time-${board}-${label}.png`, 'park-loop-3km', template, 'story',
        { stageThree: true, durationSec, avgPaceSecPerKm: 362, pace: true, ...variant });
    }
  }
  for (const history of Object.keys(HISTORY_SAMPLES)) {
    png(`3단계/7-week-${history}.png`, river, 'week', 'story', { history });
    png(`3단계/${stackPrefix}-${history}.png`, river, 'then-now', 'story', { history });
  }
  for (const history of Object.keys(STACK_SAMPLES)) {
    png(`3단계/${stackPrefix}-${history}.png`, river, 'then-now', 'story', { history });
  }
  png('3단계/7-week-첫주.png', river, 'week', 'story', { firstWeek: true });
  png('3단계/7-week-4x5.png', river, 'week', 'feed', { history: '여-살찐' });
  png('3단계/7-week-1x1.png', river, 'week', 'square', { history: '남-마른' });
  png(`3단계/${stackPrefix}-4x5.png`, river, 'then-now', 'feed', { history: '남-살찐' });
  png(`3단계/${stackPrefix}-1x1.png`, river, 'then-now', 'square', { history: '여-마른' });
  png(`3단계/${stackPrefix}-반려동물.png`, river, 'then-now', 'story', { history: '여-살찐', withPet: true });
  list.push({ file: '3단계/견줌판-한주-쌓인기록.png', method: 'board', args: ['history'] });
  for (const { id, letter, tone: defaultTone } of SHARE.monthTemplates) {
    const monthPng = (suffix, opts, ratio = 'story') => png(`한달/${letter}-${suffix}.png`, river, id, ratio, opts);
    for (const tone of ['밝은', '어두운']) monthPng(tone + '-보통', { month: '보통', tone });
    for (const [sticker, color] of [['white', '흰'], ['ink', '먹']]) monthPng('스티커-' + color, { month: '보통', sticker });
    for (const month of ['많이', '적게', '6줄']) monthPng(defaultTone + '-' + month, { month, tone: defaultTone });
    if (['month-ink', 'month-route', 'month-route-calendar'].includes(id)) {
      for (const month of ['가입전포함', '가입전제외']) monthPng(defaultTone + '-' + month, { month, tone: defaultTone });
    }
    if (id === 'month-ink') {
      monthPng('밝은-1번', { month: '1번', tone: '밝은' });
      monthPng('밝은-4x5', { month: '보통', tone: '밝은' }, 'feed');
      monthPng('밝은-1x1', { month: '보통', tone: '밝은' }, 'square');
      monthPng('밝은-보통-둘레글', { month: '보통', tone: '밝은', monthStampRim: true });
    }
    if (id === 'month-route-calendar') {
      monthPng('어두운-보통-거리글', { month: '보통', tone: '어두운', monthDistanceLabels: true });
    }
  }
  list.push({ file: '한달/견줌판-한달.png', method: 'board', args: ['month'] });
  list.push({ file: '한달/견줌판-잉크도장.png', method: 'board', args: ['month-ink'] });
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
  const historyOnly = process.argv.includes('--history');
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
      if (process.argv.includes('--photo-checks')) {
        console.log(await page.eval('window.shareLab.photoChecks()'));
        return;
      }
      if (process.argv.includes('--route-checks')) {
        console.log(await page.eval('window.shareLab.routeChecks()'));
        return;
      }
      const list = stickersOnly ? jobs().filter(({ file }) => /^3단계\/(3-sticker-|견줌판-스티커)/.test(file))
        : historyOnly ? jobs().filter(({ file }) => /^3단계\/(7-week-|8-stack-|견줌판-한주-쌓인기록)/.test(file)) : jobs();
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
      } else if (!historyOnly) {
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
