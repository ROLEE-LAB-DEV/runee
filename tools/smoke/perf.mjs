// 느린 폰 흉내 성능 점검: CPU를 N배 느리게(기본 4배) + 412×915 폰 화면으로 다음을 잰다.
//   · 첫 화면까지 시간(처음 켠 폰의 처음 설정 / 기록이 쌓인 홈)
//   · 대결 관전(경주) 화면의 프레임 간격: 평균 fps, 느린 5%(p95) 프레임 시간
//   · 인증 그림·영상·GIF 만들기 시간
//   · 자바스크립트 메모리 사용(홈·경주·인증 뒤)
// 쓰는 법: node tools/smoke/perf.mjs [--slow 4] [--save-baseline] [--skip-video]
// 결과는 tools/smoke/결과/성능-최근.md. 기준 숫자는 tools/smoke/성능기준.json(--save-baseline으로 갱신)이고,
// 기준이 있으면 같은 항목의 비교(배수)를 함께 적는다. 기준보다 30% 넘게 나빠지면 종료 코드 1.
// 크롬은 한 번에 하나만 띄우므로 메모리 여유가 적을 때(1.5GB 아래) 돌리지 않는다.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { freemem } from 'node:os';
import { withBrowser, until } from './browser.mjs';
import { findControl } from './flow.mjs';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const outDir = fileURLToPath(new URL('./결과/', import.meta.url));
const baselineFile = fileURLToPath(new URL('./성능기준.json', import.meta.url));

const { values } = parseArgs({ options: {
  slow: { type: 'string', default: '4' },
  'save-baseline': { type: 'boolean' },
  'skip-video': { type: 'boolean' },
  'profile': { type: 'boolean' },   // GIF 만드는 동안 자바스크립트 프로파일을 떠서 무거운 함수 상위를 메모에 적는다
  'save-gif': { type: 'string' },   // 만든 GIF를 결과 폴더에 이 이름으로 저장(전후 화질 비교용)
  'gif-only': { type: 'boolean' },   // 인증 GIF 시간만 빠르게 잰다(기준 파일에는 쓰지 않음)
  seconds: { type: 'string', default: '5' },
} });
const slow = Number(values.slow);
const gifOnly = values['gif-only'];
const seconds = Number(values.seconds);

const freeGb = freemem() / 1024 ** 3;
if (freeGb < 1.5) {
  console.log(`메모리 여유가 ${freeGb.toFixed(2)}GB라 성능 점검을 미뤄요(크롬을 띄우려면 1.5GB 이상 필요).`);
  process.exit(2);
}

const result = { when: new Date().toISOString(), slow, viewport: '412x915', metrics: {}, notes: [] };
const put = (key, value, unit, lowerIsBetter = true) => { result.metrics[key] = { value: Math.round(value * 10) / 10, unit, lowerIsBetter }; };

const abort = new AbortController();
process.on('SIGINT', () => abort.abort(new Error('실행이 중단됐어요.')));

function percentile(sorted, p) { return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))]; }

try {
  await withBrowser(repo, 412, 915, abort.signal, async (page, browser, url) => {
    await Promise.all(['Page', 'Runtime', 'Performance'].map(domain => page.send(`${domain}.enable`)));
    await browser.send('Browser.setDownloadBehavior', { behavior: 'deny' });
    await page.send('Emulation.setCPUThrottlingRate', { rate: slow });

    const wait = (expression, description, timeout) => until(async () => {
      try { return await page.eval(expression); }
      catch (error) {
        if (!/context was destroyed|Cannot find context/i.test(error.message)) throw error;
        return false;
      }
    }, description, timeout);
    const control = (label, scope = 'body', click = true, timeout) =>
      wait(`(${findControl})(${JSON.stringify(label)}, ${JSON.stringify(scope)}, ${click})`, `‘${label}’ 버튼`, timeout);
    const routeReady = id => `document.body?.dataset.route === ${JSON.stringify(id)} && Boolean(document.querySelector('#screen .rn-mount > *'))`;
    const heapMb = async () => {
      const { metrics } = await page.send('Performance.getMetrics');
      return metrics.find(m => m.name === 'JSHeapUsedSize').value / 1048576;
    };

    // 1) 처음 켠 폰: 빈 저장소에서 처음 설정 첫 화면까지
    async function firstScreen(label, hash, route, runs = 1) {
      const times = [];
      for (let i = 0; i < runs; i++) {
        const t0 = Date.now();
        await page.send('Page.navigate', { url: url + hash });
        await wait(routeReady(route), `${route} 화면`, 60_000);
        times.push(Date.now() - t0);
      }
      const paint = await page.eval(`(() => { const p = performance.getEntriesByType('paint').find(e => e.name === 'first-contentful-paint'); return p ? p.startTime : null; })()`);
      times.sort((a, b) => a - b);
      put(`${label} · 화면이 뜰 때까지(ms)`, times[Math.floor(times.length / 2)], 'ms');
      if (paint) put(`${label} · 첫 그림(FCP, ms)`, paint, 'ms');
    }
    await page.send('Page.navigate', { url: gifOnly ? url : 'about:blank' });
    if (gifOnly) await wait(routeReady('onboarding'), '처음 설정', 60_000);
    else await firstScreen('처음 켠 폰(처음 설정)', '', 'onboarding', 3);

    // 2) 기록이 쌓인 폰: active 견본을 넣고 다시 열어 홈까지
    await page.eval(`(async () => {
      const { loadSample } = await import(new URL('./core/sample.js', location.href));
      loadSample(window.runee.store, 'active', window.runee.ctx.engine);
    })()`);
    if (gifOnly) { await page.send('Page.navigate', { url: url + '#/home' }); await wait(routeReady('home'), '홈', 60_000); }
    else {
      await firstScreen('기록이 쌓인 폰(홈)', '#/home', 'home', 3);
      put('JS 메모리 · 홈(MB)', await heapMb(), 'MB');
    }

    // 3) 대결 관전 프레임
    if (!gifOnly) {
    await control('대회', '#tabs'); await wait(routeReady('contests'), '대회 화면');
    await control('대결 보기', '#screen');
    await wait("document.querySelector('.rg-entry')?.textContent.includes('오늘 공식 대결')", '공식 대결 출전', 30_000);
    await control('작전 고르기');
    await page.eval(`document.querySelector('[aria-label="작전"] button')?.click()`);
    await page.eval(`window.__frames = []; window.__stop = false; (() => { let last = performance.now();
      const tick = t => { window.__frames.push(t - last); last = t; if (!window.__stop) requestAnimationFrame(tick); };
      requestAnimationFrame(tick); })()`);
    await control('출발');
    await wait(`Array.from(document.querySelectorAll('#screen h1, #screen h2, #screen h3')).some(el => el.textContent.trim() === '대결 관전')`, '대결 관전', 30_000);
    await page.eval('window.__frames.length = 0');
    await delay(seconds * 1000);
    const frames = await page.eval('window.__stop = true, window.__frames.slice()');
    if (frames.length > 5) {
      const sorted = [...frames].sort((a, b) => a - b);
      const mean = frames.reduce((a, b) => a + b, 0) / frames.length;
      put('대결 관전 · 평균 프레임(fps)', 1000 / mean, 'fps', false);
      put('대결 관전 · 느린 5% 프레임 시간(ms)', percentile(sorted, 0.95), 'ms');
      put('대결 관전 · 가장 느린 프레임(ms)', sorted.at(-1), 'ms');
      put('대결 관전 · 33ms 넘는 프레임 비율(%)', (frames.filter(f => f > 33.4).length / frames.length) * 100, '%');
    } else result.notes.push(`대결 관전 프레임을 못 쟀어요(${frames.length}개).`);
    put('JS 메모리 · 경주 뒤(MB)', await heapMb(), 'MB');
    }

    // 4) 인증 그림·영상·GIF
    await page.send('Page.navigate', { url: url + '#/home' });
    await wait(routeReady('home'), '홈');
    await control('달리기', '#tabs'); await wait(routeReady('run'), '오늘의 훈련');
    await control('인증 만들기', '#screen'); await wait(routeReady('share'), '인증 만들기', 30_000);
    await wait(`(() => { const box = document.querySelector('.j4-confirm input'); if (!box) return false; if (!box.checked) box.click(); return box.checked; })()`, '가려진 결과 확인', 30_000);
    const made = async (chipLabel, key, timeout) => {
      if (chipLabel) {
        // 2026-12-10: "영상을 GIF로"는 "더 고치기"(접힌 칸) 안에 있다. 열고 누른다.
        if (chipLabel === '영상을 GIF로') await page.eval(`document.querySelector('.j4-share-more')?.setAttribute('open', '')`);
        await control(chipLabel, chipLabel === '영상을 GIF로' ? '.j4-share-controls' : '.rn-chips');
      }
      await page.eval('window.__runeeProfile = true; window.__runeeGifTimings = null');
      const t0 = Date.now();
      await control('저장', 'body', true, 30_000);
      // 허락 안내 창이 뜨면 계속
      const state = await wait(`(() => {
        const done = document.querySelector('.j4-result h3')?.textContent;
        if (done && /만들었어요|만들기 완료/.test(done)) return 'done';   // 2026-12-10: 완료 글이 "만들기 완료"에서 "그림을 만들었어요"(copy/share.js made)로 바뀌어 있었다
        const go = [...document.querySelectorAll('#device .rn-sheet button')].find(x => x.textContent.trim() === '계속' && x.getClientRects().length);
        if (go) { go.click(); return false; }
        const msg = [...document.querySelectorAll('.j4-caption[role=status], .j4-share-footer [role=status]')].filter(e => !e.hidden).map(e => e.textContent.trim()).filter(Boolean).join(' / ');   // 숨은 "러너 그림을 불러오는 중"은 빼고
        window.__lastMsg = msg;
        if (/못했어요|저장할 수 없어요/.test(msg)) return 'fail:' + msg;
        return false;
      })()`, `${key} 만들기`, timeout).catch(error => `fail:${error.message}`);
      const ms = Date.now() - t0;
      if (state === 'done') {
        const text = await page.eval("document.querySelector('.j4-result h3')?.textContent + ' ' + (document.querySelector('.j4-result .j4-caption')?.textContent ?? '')");
        put(`인증 ${key} 만들기(ms)`, ms, 'ms');
        const parts = await page.eval('window.__runeeGifTimings');
        if (parts) result.notes.push(`${key} 단계별(ms, 합계): ${Object.entries(parts).map(([k, v]) => `${k}=${typeof v === 'number' ? Math.round(v) : Array.isArray(v) ? v.join(',') : v}`).join(' ')}`);
        result.notes.push(`${key}: ${text}`);
      } else result.notes.push(`${key} 만들기 실패 또는 시간 초과(${ms}ms): ${state} · 화면 글: ${await page.eval('window.__lastMsg ?? ""')}`);
    };
    if (!gifOnly) await made(null, '그림', 60_000);
    if (!values['skip-video'] && !gifOnly) await made('영상', '영상', 240_000);
    if (values.profile) { await page.send('Profiler.enable'); await page.send('Profiler.setSamplingInterval', { interval: 500 }); await page.send('Profiler.start'); }
    await made('영상을 GIF로', 'GIF', 240_000);   // 2026-12-10: 칩 이름이 "GIF"에서 "영상을 GIF로"(copy/share.js gifFormat)로 바뀌어 있었다
    if (values['save-gif']) {
      await page.send('Emulation.setCPUThrottlingRate', { rate: 1 });
      const total = await page.eval(`(async () => { const img = document.querySelector('img[alt="만든 GIF"]'); if (!img) return 0; const blob = await (await fetch(img.src)).blob(); window.__b64 = await new Promise(res => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.readAsDataURL(blob); }); return window.__b64.length; })()`);
      let b64 = '';
      for (let at = 0; at < total; at += 400_000) b64 += await page.eval(`window.__b64.slice(${at}, ${at + 400_000})`);
      if (b64) { await mkdir(outDir, { recursive: true }); await writeFile(join(outDir, `gif-${values['save-gif']}.gif`), Buffer.from(b64, 'base64')); result.notes.push(`GIF 저장: 결과/gif-${values['save-gif']}.gif`); }
    }
    if (values.profile) {
      const { profile } = await page.send('Profiler.stop');
      const self = new Map(); const byId = new Map(profile.nodes.map(n => [n.id, n]));
      profile.samples.forEach((id, i) => { const n = byId.get(id); const f = n.callFrame; const key = `${f.functionName || '(익명)'} ${f.url.split('/').slice(-2).join('/')}:${f.lineNumber + 1}`; self.set(key, (self.get(key) ?? 0) + (profile.timeDeltas[i] ?? 0)); });
      const top = [...self].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => `${k} ${Math.round(v / 1000)}ms`);
      result.notes.push('프로파일 상위(주 줄기): ' + top.join(' | '));
    }
    put('JS 메모리 · 인증 만든 뒤(MB)', await heapMb(), 'MB');
  });
} catch (error) {
  result.notes.push(`실행 중 오류: ${error.message}`);
  result.failed = true;
}

// ───── 기준과 비교해 글로 ─────
let baseline = null;
try { baseline = JSON.parse(await readFile(baselineFile, 'utf8')); } catch { /* 기준 없음 */ }
let regressions = 0;
const rows = Object.entries(result.metrics).map(([key, m]) => {
  const base = baseline?.metrics?.[key];
  let compare = '—';
  if (base && baseline.slow === slow) {
    const ratio = m.lowerIsBetter ? m.value / base.value : base.value / m.value;   // 1보다 크면 나빠짐
    compare = `${base.value}${m.unit} → ${m.value}${m.unit} (${ratio.toFixed(2)}배${ratio > 1.3 ? ' · 나빠짐' : ''})`;
    if (ratio > 1.3) regressions++;
  }
  return `| ${key} | ${m.value} ${m.unit} | ${compare} |`;
});
const lines = [
  '# 느린 폰 흉내 성능 점검', '',
  `- 실행 시각 ${new Date().toLocaleString('sv-SE')}`,
  `- CPU ${slow}배 느리게 · 화면 412×915 · 크롬 헤드리스(그래픽 가속이 폰과 달라 프레임 숫자는 "상대 비교용"이에요)`,
  `- 기준 파일 ${baseline ? `있음(${baseline.when}, CPU ${baseline.slow}배)` : '없음 → --save-baseline 으로 저장해요'}`, '',
  '| 항목 | 이번 | 기준과 비교 |', '| --- | ---: | --- |', ...rows, '',
  ...(result.notes.length ? ['## 메모', '', ...result.notes.map(n => `- ${n}`), ''] : []),
  regressions ? `기준보다 30% 넘게 나빠진 항목 ${regressions}개.` : '',
];
await mkdir(outDir, { recursive: true });
await writeFile(join(outDir, '성능-최근.md'), lines.join('\n'), 'utf8');
await writeFile(join(outDir, '성능-최근.json'), JSON.stringify(result, null, 2), 'utf8');
if (values['save-baseline'] && !result.failed) {
  await writeFile(baselineFile, JSON.stringify(result, null, 2) + '\n', 'utf8');
  console.log('기준 숫자를 tools/smoke/성능기준.json 에 저장했어요.');
}
console.log(lines.join('\n'));
process.exitCode = result.failed || regressions ? 1 : 0;
