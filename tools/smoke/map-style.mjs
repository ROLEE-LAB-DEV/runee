// "우리 스타일 지도" 시안 견줌판·속도 재기 (2026-12-11, 지시문 briefs/지도-우리스타일-시안.md).
// 같은 견본 길로 지금 방식(flat)과 시안(board·paper·diorama)을 인증 그림(9:16)과 달리는 중 지도 크기로 나란히 그리고,
// CPU를 N배(기본 4배) 느리게 한 크롬에서 인증 그림 한 장·달리는 중 지도 한 장면 시간을 잰다.
// 쓰는 법: node tools/smoke/map-style.mjs [--slow 4] [--runs 5] [--themes]
//   결과: tools/smoke/결과/지도시안/ (견줌판 JPEG 긴 변 2400 이하, 속도.json, 속도.md)
//         briefs/지도-우리스타일-시안-그림/ (커밋할 작은 판, 긴 변 1600 이하)
//   --themes: 색 테마(야경·새벽·노을·눈길)와 함께 그린 판을 한 장 더 만든다.
//   --speed-only: 견줌판을 만들지 않고 flat과 diorama 속도만 잰다(2026-12-11 미니어처 마을 상점 테마). diorama는 실제 앱처럼
//                 상점 테마 'diorama'(theme.js)로 그린다. 결과는 tools/smoke/결과/지도미니어처/속도.md·속도.json, briefs 폴더는 건드리지 않는다.
// 크롬은 하나만, 포그라운드로 띄운다. 메모리 여유가 1.5GB 아래면 돌리지 않는다.
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { freemem } from 'node:os';
import { withBrowser, until } from './browser.mjs';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const outDir = fileURLToPath(new URL(process.argv.includes('--speed-only') ? './결과/지도미니어처/' : './결과/지도시안/', import.meta.url));
const briefDir = fileURLToPath(new URL('../../briefs/지도-우리스타일-시안-그림/', import.meta.url));
const { values } = parseArgs({ options: {
  slow: { type: 'string', default: '4' }, runs: { type: 'string', default: '5' }, themes: { type: 'boolean' }, 'speed-only': { type: 'boolean' },
} });
if (freemem() / 1024 ** 3 < 1.5) { console.log('메모리 여유가 1.5GB 아래라 미뤄요.'); process.exit(2); }

// ---- 페이지 안에서 도는 부분 ----
async function inPage({ routes, runs, slowLabel, themeBoard, speedOnly }) {
  const at = path => new URL(path, location.href).href;
  const [md, ms, geo, gpx, card, sc, live, runIndex] = await Promise.all([
    import(at('./run/lib/mapdraw.js')), import(at('./run/lib/mapstyle.js')), import(at('./run/lib/geo.js')),
    import(at('./run/lib/gpx.js')), import(at('./run/lib/card.js')), import(at('./run/lib/share-card.js')),
    import(at('./run/lib/live-map.js')), import(at('./run/index.js')),
  ]);
  await sc.loadShareFonts?.();
  const ctxApp = window.runee.ctx;
  const sprite = await runIndex.runnerSprite(ctxApp, { forShare: true, withPet: false });
  const STYLES = speedOnly ? ['flat', 'diorama'] : ms.MAP_STYLES;
  // --speed-only: 상점 테마로 산 미니어처 마을은 색 테마 'diorama'로 그려진다(인증·달리는 중 모두). flat은 지금 앱 기본(인증 light, 달리는 중 game)
  const shareThemeOf = style => (speedOnly && style === 'diorama' ? 'diorama' : undefined);
  const liveThemeOf = style => (speedOnly && style === 'diorama' ? 'diorama' : 'game');
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const tick = () => new Promise(res => setTimeout(res, 0));
  const step = text => { window.__mapStyleStep = `${Math.round(performance.now() / 1000)}s ${text}`; };
  const median = list => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
  const LIVE_W = 412, LIVE_H = 560, DPR = 2;

  async function load(r) {
    const text = await (await fetch(at(`./run/samples/${r.file}`))).text();
    const prepared = geo.prepareRoute(gpx.parseRouteFile(r.file, text).points);
    const route = card.shareRoute({ id: r.id }, prepared, { hideEndsM: 200 });
    const map = await (await fetch(at(`./run/mapdata/${r.mapId}.json`))).json();
    return { ...r, prepared, route, map };
  }
  const run = r => ({ id: r.id, startedAt: '2026-12-10T19:40:00+09:00', distanceM: r.route.totalM ?? r.distanceM, durationSec: Math.round((r.route.totalM ?? r.distanceM) * 0.36), title: r.title });
  // 인증 그림 한 장(지도 그림 캐시를 피하려고 지도 묶음을 얕게 베껴 넘긴다 = 처음 그리는 것과 같은 조건)
  function shareStill(r, style, theme) {
    ms.setMapStyle(style);
    const c = canvas(1080, 1920);
    const t = performance.now();
    sc.renderShareStill(c.getContext('2d'), { run: run(r), route: r.route, map: { ...r.map }, character: { img: sprite }, size: [1080, 1920], template: 'route', theme });
    c.getContext('2d').getImageData(0, 0, 1, 1);   // 그리기를 실제로 끝내게(그래픽 처리 대기열을 비운다)
    return { c, ms: performance.now() - t };
  }
  // 달리는 중 지도 한 장면(live-map.js paint와 같은 호출)
  function liveFrame(r, style, theme = 'game') {
    ms.setMapStyle(style);
    const c = canvas(LIVE_W * DPR, LIVE_H * DPR);
    const ctx = c.getContext('2d');
    const pts = r.prepared.pts;
    const last = pts[Math.floor(pts.length * 0.6)];
    const view = { lat: last.lat, lon: last.lon, mpp: 2.2 };
    const shown = pts.slice(0, Math.floor(pts.length * 0.6) + 1);
    const t = performance.now();
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    md.drawScene(ctx, { w: LIVE_W, h: LIVE_H, view, map: r.map, theme, options: { frame: false, compass: false, scaleBar: false, names: false } });
    live.drawLiveRoute(ctx, shown, view, LIVE_W, LIVE_H, theme === 'diorama');
    ctx.getImageData(0, 0, 1, 1);
    return { c, ms: performance.now() - t };
  }

  // 인증 영상에서 카메라가 러너를 따라 다가간 장면(card.js cameraView: 화면 너비에 약 520m)
  function closeFrame(r, style, theme = 'light') {
    ms.setMapStyle(style);
    const W = 540, H = 400;
    const c = canvas(W * DPR, H * DPR);
    const ctx = c.getContext('2d');
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    const at = r.route.totalM * 0.45;
    const p = md.pointAt(r.route, at);
    const view = { lat: p.lat, lon: p.lon, mpp: 560 / W };
    md.drawScene(ctx, { w: W, h: H, view, map: r.map, theme, route: r.route, progressM: at, runnerDistanceM: at,
      character: { img: sprite, heightPx: 120, phase: 0.3 }, options: { frame: false, compass: false, scaleBar: false, names: true, km: true } });
    return { c };
  }

  const loaded = [];
  for (const r of routes) loaded.push(await load(r));
  // 데우기(첫 호출의 모듈·글꼴·무늬 준비가 숫자에 섞이지 않게)
  for (const style of STYLES) { shareStill(loaded[0], style); await tick(); liveFrame(loaded[0], style); await tick(); }

  const speed = {};
  for (const r of loaded) {
    speed[r.id] = {};
    for (const style of STYLES) speed[r.id][style] = { share: [], live: [] };
    for (let i = 0; i < runs; i++) {
      step(`${r.id} 재기 ${i + 1}/${runs}`);
      for (const style of STYLES) {   // 차례를 섞어 한쪽만 데워지지 않게
        speed[r.id][style].share.push(shareStill(r, style, shareThemeOf(style)).ms); await tick();
        speed[r.id][style].live.push(liveFrame(r, style, liveThemeOf(style)).ms); await tick();
      }
    }
    for (const style of STYLES) {
      const s = speed[r.id][style];
      s.shareMs = Math.round(median(s.share)); s.liveMs = Math.round(median(s.live));
    }
  }

  // ---- 견줌판 ----
  const NAMES = ms.MAP_STYLE_NAMES;
  async function jpeg(c, longEdge) {
    let out = c;
    const k = Math.min(1, longEdge / Math.max(c.width, c.height));
    if (k < 1) { out = canvas(Math.round(c.width * k), Math.round(c.height * k)); const x = out.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, out.width, out.height); }
    const blob = await new Promise(res => out.toBlob(res, 'image/jpeg', 0.85));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return { b64: btoa(s), w: out.width, h: out.height };
  }
  async function board(r, cols, title) {
    step(`견줌판 ${title}`);
    const CW = 540, CH = 960, LW = 540, LH = Math.round(540 * LIVE_H / LIVE_W), ZH = 400, GAP = 24, HEAD = 128, LAB = 54;
    const W = GAP + cols.length * (CW + GAP), H = HEAD + LAB + CH + GAP + LAB + ZH + GAP + LAB + LH + GAP;
    const c = canvas(W, H); const x = c.getContext('2d');
    x.fillStyle = '#1d1b22'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#fff'; x.font = '800 40px Pretendard, "Malgun Gothic", sans-serif'; x.textBaseline = 'middle';
    x.fillText(title, GAP, 44);
    x.font = '600 24px Pretendard, "Malgun Gothic", sans-serif'; x.fillStyle = '#b9b3c6';
    x.fillText(`위부터: 인증 그림 9:16(길 판) · 인증 영상 가까이 · 달리는 중 지도 · 시간은 CPU ${slowLabel}배 느리게 한 크롬의 가운데 값`, GAP, 96);
    for (const [i, col] of cols.entries()) {
      await tick();
      const X = GAP + i * (CW + GAP);
      const s = shareStill(r, col.style, col.theme).c, l = liveFrame(r, col.style, col.liveTheme ?? 'game').c;
      x.font = '800 30px Pretendard, "Malgun Gothic", sans-serif'; x.fillStyle = '#fff';
      x.fillText(col.label, X, HEAD + LAB / 2);
      x.drawImage(s, X, HEAD + LAB, CW, CH);
      const sp = speed[r.id]?.[col.style];
      x.font = '600 24px Pretendard, "Malgun Gothic", sans-serif'; x.fillStyle = '#d8d2e4';
      const z = closeFrame(r, col.style, col.theme ?? 'light').c;
      const Y2 = HEAD + LAB + CH + GAP;
      x.fillStyle = '#b9b3c6'; x.fillText('인증 영상: 러너를 따라 다가간 장면', X, Y2 + LAB / 2);
      x.drawImage(z, X, Y2 + LAB, CW, ZH);
      const Y3 = Y2 + LAB + ZH + GAP;
      x.fillStyle = '#d8d2e4';
      x.fillText(sp && !col.theme ? `달리는 중 지도 · 인증 ${sp.shareMs}ms · 달리는 중 ${sp.liveMs}ms` : '달리는 중 지도', X, Y3 + LAB / 2);
      x.drawImage(l, X, Y3 + LAB, LW, LH);
    }
    return c;
  }
  const boards = {};
  if (speedOnly) { ms.setMapStyle('flat'); window.__mapStyleBoards = boards; return { speed: strip0(speed), boards: {} }; }
  for (const r of loaded) {
    const b = await board(r, STYLES.map(style => ({ style, label: `${NAMES[style]} (${style})` })), `지도 그림 방식 시안 — ${r.title}`);
    boards[r.id] = { big: await jpeg(b, 2400), small: await jpeg(b, 1600) };
  }
  if (themeBoard) {
    const r = loaded[0];
    const cols = [];
    for (const theme of ['night', 'sunset', 'snow']) for (const style of ['flat', 'board']) cols.push({ style, theme, liveTheme: theme, label: `${theme} · ${NAMES[style]}` });
    const b = await board(r, cols, `색 테마와 함께 — ${r.title} (야경·노을·눈길 × 지금 방식·동네 보드판)`);
    boards.themes = { big: await jpeg(b, 2400), small: await jpeg(b, 1600) };
  }
  ms.setMapStyle('flat');
  const strip = o => strip0(o);
  function strip0(o) { return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Object.fromEntries(Object.entries(v).map(([s, x]) => [s, { shareMs: x.shareMs, liveMs: x.liveMs, shareMin: Math.round(Math.min(...x.share)), liveMin: Math.round(Math.min(...x.live)), share: x.share.map(Math.round), live: x.live.map(Math.round) }]))])); }
  window.__mapStyleBoards = boards;
  return { speed: strip(speed), boards: Object.fromEntries(Object.entries(boards).map(([k, v]) => [k, { big: { w: v.big.w, h: v.big.h }, small: { w: v.small.w, h: v.small.h } }])) };
}

const routes = [
  { id: 'riverside-5km', file: '강변왕복-5km.gpx', mapId: 'yeouido-riverside', title: '강변 왕복 5km(여의도, 물이 많은 곳)', distanceM: 5000 },
  { id: 'downtown-10km', file: '도심-10km.gpx', mapId: 'downtown-jongno', title: '도심 10km(청계천·종로, 빽빽한 도심)', distanceM: 10000 },
];

await mkdir(outDir, { recursive: true });
if (!values['speed-only']) await mkdir(briefDir, { recursive: true });
const slow = Number(values.slow);
await withBrowser(repo, 412, 915, new AbortController().signal, async (page, browser, url) => {
  await Promise.all(['Page', 'Runtime'].map(d => page.send(`${d}.enable`)));
  const wait = (expr, what, timeout = 60_000) => until(async () => { try { return await page.eval(expr); } catch { return false; } }, what, timeout);
  const routeReady = id => `document.body?.dataset.route === ${JSON.stringify(id)} && Boolean(document.querySelector('#screen .rn-mount > *'))`;
  await page.send('Page.navigate', { url });
  await wait(routeReady('onboarding'), '처음 설정');
  await page.eval(`(async () => { const { loadSample } = await import(new URL('./core/sample.js', location.href)); loadSample(window.runee.store, 'active', window.runee.ctx.engine); })()`);
  await page.send('Page.navigate', { url: url + '#/home' });
  await wait(routeReady('home'), '홈');
  await page.send('Emulation.setCPUThrottlingRate', { rate: slow });
  await page.eval(`window.__mapStyle = null; (${inPage})(${JSON.stringify({ routes, runs: Number(values.runs), slowLabel: slow, themeBoard: Boolean(values.themes), speedOnly: Boolean(values['speed-only']) })}).then(r => { window.__mapStyle = { ok: r }; }, e => { window.__mapStyle = { error: String(e?.stack ?? e) }; }); true`);
  let last = '';
  const done = await until(async () => {
    try {
      const [state, now] = await page.eval('[window.__mapStyle, window.__mapStyleStep]');
      if (now && now !== last) { last = now; console.log('  …' + now); }
      return state;
    } catch { return null; }
  }, '시안 그리기·재기', 1_500_000);
  if (done.error) throw new Error(done.error);
  const result = done.ok;
  const files = [];
  for (const [id, size] of Object.entries(result.boards)) {
    // 그림은 하나씩 받아 온다(한꺼번에 받으면 크롬 연결이 멈췄다)
    const big = { ...size.big, b64: await page.eval(`window.__mapStyleBoards[${JSON.stringify(id)}].big.b64`) };
    const small = { ...size.small, b64: await page.eval(`window.__mapStyleBoards[${JSON.stringify(id)}].small.b64`) };
    const name = `견줌판-${id}.jpg`;
    await writeFile(outDir + name, Buffer.from(big.b64, 'base64'));
    if (id !== 'themes') await writeFile(briefDir + name, Buffer.from(small.b64, 'base64'));   // 커밋할 작은 판은 길 두 장만
    files.push(`${name} ${big.w}×${big.h} / 작은 판 ${small.w}×${small.h}`);
  }
  await writeFile(outDir + '속도.json', JSON.stringify({ when: new Date().toISOString(), slow, runs: Number(values.runs), speed: result.speed }, null, 2));
  const lines = [`# 지도 그림 방식 속도 (CPU ${slow}배 느리게, ${values.runs}번의 가운데 값, ${new Date().toISOString()})`, '',
    '다른 일이 함께 도는 PC라 한 번 한 번이 흔들린다. 배수는 가운데 값과 가장 빠른 값 두 가지로 적는다(가운데 / 가장 빠른).', '',
    '| 길 | 방식 | 인증 그림 한 장(가운데 / 가장 빠른) | 배수(가운데 / 빠른) | 달리는 중 한 장면(가운데 / 가장 빠른) | 배수(가운데 / 빠른) |', '|---|---|---:|---:|---:|---:|'];
  for (const [id, styles] of Object.entries(result.speed)) {
    const base = styles.flat;
    for (const [style, s] of Object.entries(styles)) {
      lines.push(`| ${id} | ${style} | ${s.shareMs} / ${s.shareMin}ms | ${(s.shareMs / base.shareMs).toFixed(2)} / ${(s.shareMin / base.shareMin).toFixed(2)} | ${s.liveMs} / ${s.liveMin}ms | ${(s.liveMs / base.liveMs).toFixed(2)} / ${(s.liveMin / base.liveMin).toFixed(2)} |`);
    }
  }
  await writeFile(outDir + '속도.md', lines.join('\n') + '\n');
  console.log(lines.join('\n'));
  console.log('\n만든 그림: ' + files.join(' · '));
});
