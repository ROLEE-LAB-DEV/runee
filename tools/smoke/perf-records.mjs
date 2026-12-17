// node tools/smoke/perf-records.mjs [--slow 4] [--profile]
import { mkdir, writeFile } from 'node:fs/promises';
import { freemem } from 'node:os';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { withBrowser, until } from './browser.mjs';
import { findControl } from './flow.mjs';
import { publicEdition } from './lib.mjs';
import { setupPerf, startProfile, stopProfile } from './perf-common.mjs';

const { values } = parseArgs({ options: {
  slow: { type: 'string', default: '4' }, profile: { type: 'boolean' },
} });
const slow = Number(values.slow);
if (!Number.isFinite(slow) || slow < 1) throw new Error('--slow는 1 이상이에요.');
if (freemem() < 1.5 * 1024 ** 3) throw new Error('메모리 여유가 1.5GB 아래예요.');
const repo = fileURLToPath(new URL('../../', import.meta.url));
const out = new URL('./결과/', import.meta.url);
const abort = new AbortController();
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => abort.abort());

// 앱이 실행되지 않는 같은 주소의 준비 페이지에서 실제 저장소에 쓴다.
async function seed(count) {
  const { store } = await import('/app/core/store.js');
  const { activeState } = await import('/app/core/sample.js');
  const { rebuildFromRuns } = await import('/app/core/growth-profile.js');
  const engine = await import('/engine/index.js');
  const state = activeState();
  const runs = [];
  const sunday = new Date();
  sunday.setDate(sunday.getDate() - (sunday.getDay() || 7));
  for (let week = 0; runs.length < count; week++) {
    for (const back of [[0, 2, 4], [1, 5], [0, 2, 4, 6]][week % 3]) {
      const i = runs.length;
      if (i === count) break;
      const start = new Date(sunday);
      start.setDate(start.getDate() - week * 7 - back);
      start.setHours(back < 2 ? 9 : 19, i * 17 % 60, 0, 0);
      const distanceM = 3000 + i * 3571 % 7001;
      const durationSec = Math.round(distanceM * (330 + i * 73 % 111) / 1000);
      const steps = Math.ceil(distanceM / 100);
      const radius = distanceM / (2 * Math.PI);
      const route = Array.from({ length: steps + 1 }, (_, k) => {
        const angle = 2 * Math.PI * k / steps;
        return {
          lat: +(37.51 + radius * Math.sin(angle) / 111200).toFixed(6),
          lon: +(127.02 + radius * Math.cos(angle) / 88200).toFixed(6),
          t: Math.round(durationSec * (k / steps + 0.012 * Math.sin(angle))),
          ele: 20 + Math.round(5 * Math.sin(angle * 2)),
        };
      });
      runs.push({
        id: 'run-s' + String(i + 1).padStart(2, '0'), source: 'health', sourceName: 'Samsung Health',
        activity: 'run', recordingMethod: 'active', utcOffsetMinutes: 540, startedAt: start.toISOString(),
        distanceM, durationSec, route, zones: [8, 30, 44, 16, 2].map(p => +(durationSec * p / 6000).toFixed(2)),
        applied: true, appliedAt: new Date(+start + durationSec * 1000).toISOString(),
      });
    }
  }
  const joinedAt = runs.at(-1).startedAt;
  state.runs = runs;
  state.history = runs.map(r => ({ at: r.startedAt, runId: r.id, km: r.distanceM / 1000 })).reverse();
  Object.assign(state.profile, { joinedAt, birthDate: '1995-02-13' });
  state.profile.starterGrant.at = joinedAt;
  state.app.onboardedAt = joinedAt;
  delete state.app.sample;
  state.body = rebuildFromRuns(engine, runs, state.profile, new Date());
  state.character.stage = engine.stageOf(state.body);
  store.clearAll();
  store.transaction(s => { for (const [k, value] of Object.entries(state)) s.set(k, value); });
  return store.usage().chars;
}

// 탭은 누르기 직전부터, 새 문서는 navigationStart부터. 자동 점검의 대기 간격을 섞지 않는다.
function measure(route, label, click) {
  const selector = { home: '.home-avatar canvas', records: '.records-row-action', contests: '.rn-contests__daily' }[route];
  if (label && document.querySelector('.rn-sheet, dialog[open]')) throw new Error('탭 위에 열린 창이 있어요.');
  const start = label ? performance.now() : 0;
  if (label && !click(label, '#tabs', true)) throw new Error(label + ' 탭 없음');
  const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
  return (async () => {
    while (document.body?.dataset.route !== route || !document.querySelector('#screen ' + selector)) {
      if (document.querySelector('.rn-err') || performance.now() - start > 60000) throw new Error(route + ' 화면 실패');
      await frame();
    }
    const mounted = performance.now() - start;
    await Promise.all([...document.querySelectorAll('#screen img')].filter(img => img.loading !== 'lazy').map(img => img.decode()));
    await document.fonts.ready;
    await frame();
    await frame();
    return { ms: Math.round(performance.now() - start), mounted: Math.round(mounted),
      ...(label ? {} : { modules: Math.round(performance.getEntriesByType('navigation')[0].domContentLoadedEventEnd) }) };
  })();
}

const rows = [];
const notes = [];
await withBrowser(repo, 412, 915, abort.signal, async (page, browser, url) => {
  await setupPerf(page, browser, slow);
  await publicEdition(page);
  await page.send('Emulation.setTimezoneOverride', { timezoneId: 'Asia/Seoul' });
  await page.send('Network.setCacheDisabled', { cacheDisabled: true });
  const goto = async target => {
    await page.send('Page.navigate', { url: target });
    await until(() => page.eval(`location.href === ${JSON.stringify(target)} && document.readyState !== 'loading'`)
      .catch(e => { if (!/context was destroyed|Cannot find context/i.test(e.message)) throw e; }), target, 60000);
  };
  const tab = (id, label) => page.eval(`(${measure})('${id}', '${label}', ${findControl})`);
  const home = async () => {
    await goto('about:blank');
    await page.send('Page.navigate', { url });
    return until(() => page.eval('window.__perfHome').catch(e => {
      if (!/context was destroyed|Cannot find context/i.test(e.message)) throw e;
    }), '홈 그리기', 60000)
      .catch(e => { throw new Error('홈 대기 실패 ' + e.message); });
  };
  await page.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `if (location.href === ${JSON.stringify(url)}) (${measure})('home').then(
      value => window.__perfHome = value, error => window.__perfHome = { error: String(error) });`,
  });
  for (const count of [600, 1000]) {
    await page.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    await goto(url + 'core/');
    const chars = await page.eval(`(${seed})(${count})`);
    // 오래 쓴 사람처럼 지난주 정산과 숨은 배지 안내는 이미 마친 상태로 맞춘다.
    const prepared = await home();
    if (prepared.error) throw new Error(prepared.error);
    await page.eval(`(async () => {
      const { markRevealed, pendingReveals } = await import('./core/badges.js');
      const { store } = window.runee;
      markRevealed(store, pendingReveals(store).map(b => b.id));
    })()`);
    console.log(count, chars);
    notes.push(`${count}개 저장 글자 수 ${chars}`);
    await page.send('Emulation.setCPUThrottlingRate', { rate: slow });
    const samples = [[], [], []];
    for (let i = 0; i < (values.profile && count === 1000 ? 4 : 3); i++) {
      const profile = i === 3;
      if (profile) await startProfile(page);
      const cold = await home();
      if (cold.error) throw new Error(cold.error);
      if (profile) {
        const top = await stopProfile(page);
        notes.push(`${count}개 홈 CPU 표본 · ${top.join(' / ')}`);
        console.log(top);
      }
      const valid = await page.eval(`(async () => {
        const runs = window.runee.store.get('runs');
        return runs?.length === ${count} && runs.every(r => r.route?.length && r.zones?.length && r.applied)
          && window.runee.ctx.engine.VERSION && (await import('./core/release-flag.js')).RELEASE
          && !(await import('./core/tester-edition.js')).TESTER_EDITION;
      })()`);
      if (!valid) throw new Error('저장 기록이나 정식 판 확인 실패');
      if (profile) await startProfile(page);
      const records = await tab('records', '내 기록');
      if (profile) {
        const top = await stopProfile(page);
        notes.push(`${count}개 내 기록 CPU 표본 · ${top.join(' / ')}`);
        console.log(top);
      }
      await tab('home', '홈');
      const contests = await tab('contests', '대회');
      console.log(count, i + 1, cold, records, contests);
      if (!profile) [cold, records, contests].forEach((r, j) => samples[j].push(r.ms));
    }
    samples.forEach((times, j) => {
      const name = ['처음 홈', '홈 → 내 기록', '홈 → 대회(대결)'][j];
      rows.push(`| ${count} | ${name} | ${times.join(' | ')} | ${[...times].sort((a, b) => a - b)[1]} |`);
    });
  }
});
const report = [
  '# 기록이 많은 폰의 화면 속도', '',
  `정식 판 웹 화면 · ${process.env.RUNEE_SMOKE_CHROME_DIAGNOSTIC === '1' ? '진단 모드 · ' : ''}412×915 · 크롬 CPU ${slow}배 느리게 · ${new Date().toISOString()}`,
  '주 2~4회, 3~10km의 가상 기록. 빠른 구간을 화면에서 확인하는 옛 헬스 커넥트 형식에 좌표·고도·시간·심박 구간을 저장했다.',
  '지난주 정산과 배지 안내를 마친 뒤, 홈은 매번 빈 문서에서 캐시를 끄고 새로 열었다. 캐릭터·목록·대결 카드와 그림이 준비된 뒤 두 번째 화면 갱신까지 쟀다.',
  '단위는 ms다. 로컬 서버와 PC 부하가 포함되며 실제 폰과 차이가 있다.', '',
  '| 기록 수 | 화면 | 1회 | 2회 | 3회 | 가운데 |', '| ---: | --- | ---: | ---: | ---: | ---: |', ...rows,
  '', ...notes.map(n => '- ' + n), '',
].join('\n');
await mkdir(out, { recursive: true });
await writeFile(new URL('성능-기록많음.md', out), report);
console.log(rows.join('\n'));
