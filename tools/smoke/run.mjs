import { mkdir, readdir, unlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { withBrowser } from './browser.mjs';
import { firstLine, measure, monitor, report } from './lib.mjs';
import { flow } from './flow.mjs';
import { flowNative } from './flow-native.mjs';
import { flowRegion } from './flow-region.mjs';
import { installFakePhone } from './fake-phone.mjs';
import { flowPacks, withPackServer } from './flow-packs.mjs';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const output = fileURLToPath(new URL('./결과/', import.meta.url));
const screens = 'onboarding home growth wardrobe goals shop contests battle run share records settings'.split(' ');
const sizes = { 360: 780, 412: 915 };
async function main() {
  const { values } = parseArgs({ options: {
    width: { type: 'string', default: '360' },
    only: { type: 'string' },
    edition: { type: 'string', default: 'tester' },   // tester(비공개 시험 판) | public(정식 판). mobile/scripts/build-release.mjs의 --edition과 같은 값(2026-12-10)
    native: { type: 'boolean' },          // 폰 앱(Capacitor) 흉내 모드
    'no-region': { type: 'boolean' },     // 폰 흉내의 지도 공급 흐름(부산 받기·비행기 모드)을 건너뜀
    'no-packs': { type: 'boolean' },      // 폰 흉내에서 내 인물 꾸러미 흐름을 건너뛴다
    phone: { type: 'boolean' },           // 실제 폰의 웹뷰에 연결(tools/phone)
    km: { type: 'string', default: '0.5' },
    'step-m': { type: 'string', default: '3.5' },   // 3.5m/0.7초 = 5m/s: 앱의 위치 규칙(run/lib/track.js MAX_SPEED_MS 8)보다 느린 달리기 속도
    'interval-ms': { type: 'string', default: '700' },
    out: { type: 'string' },              // 결과를 둘 폴더(기본 tools/smoke/결과)
    style: { type: 'string' },
    scale: { type: 'string' },            // 기기 배율(폰은 3). 그림 점검의 "흐림"을 폰처럼 재려면 --scale 3 (2026-11-22)            // 화면 스타일 sport|cozy(설정 값을 매번 그 값으로 둔다, 2026-11-22)
    help: { type: 'boolean', short: 'h' },
  } });
  if (values.help) {
    console.log(`node tools/smoke/run.mjs [--width 360|412] [--only ${screens.join(',')}]
node tools/smoke/run.mjs --native [--width 412] [--km 0.5] [--edition tester|public]   (폰 앱 흉내. 정식 판 리허설은 --edition public)
[--style sport|cozy]   (화면 스타일을 정해 두고 점검)
[--scale 3]   (기기 배율. 그림 점검의 흐림을 폰처럼)
node tools/smoke/run.mjs --phone   (USB로 꽂은 폰의 runee 웹뷰, tools/phone/README.md)`);
    return;
  }
  if (!['tester', 'public'].includes(values.edition)) throw new Error('--edition은 tester 또는 public이에요.');
  const mode = values.phone ? 'phone' : values.native ? 'native' : 'web';
  if (values.style && !['sport', 'cozy'].includes(values.style)) throw new Error('--style은 sport 또는 cozy예요.');
  let width = Number(values.width);
  let height = sizes[width];
  if (mode !== 'phone' && !height) throw new Error('--width는 360 또는 412를 지정해 주세요.');
  const outDir = values.out ? resolve(values.out) : output;
  const prefix = mode === 'web' ? '화면' : mode === 'native' ? (values.edition === 'public' ? '정식흉내' : '폰흉내') : '폰';
  const notes = [];
  const only = values.only === undefined ? null : new Set(values.only.split(',').map(id => id.trim()));
  if (only && [...only].some(id => !screens.includes(id))) throw new Error(`--only 화면 이름: ${screens.join(', ')}`);

  const abort = new AbortController();
  const interrupt = () => abort.abort(new Error('실행이 중단됐어요.'));
  process.on('SIGINT', interrupt);
  process.on('SIGTERM', interrupt);
  const rows = [];
  const newRow = name => {
    const row = { name, errors: [], requests: new Set() };
    rows.push(row);
    return row;
  };
  const images = new Map();
  try {
    const withTarget = mode === 'phone'
      ? (await import('../phone/webview.mjs')).withPhoneWebview.bind(null, abort.signal)
      : run => withBrowser(repo, width, height, abort.signal, run);
    // 폰 흉내는 "내 인물 꾸러미" 흐름을 끝에 더 돈다(2026-11-28). 저장소는 이 PC의 pack-server.py(mobile/out/packs)뿐이다
    const withPacks = mode === 'native' && !values['no-packs'] ? run => withPackServer(repo, run) : run => run(null);
    await withPacks(packServer => withTarget(async (page, browser, url) => {
      const events = monitor(page);
      if (values.edition === 'public' && mode !== 'phone') {
        // 정식 판 모양: 앱이 읽는 판 스위치 둘(core/tester-edition.js의 TESTER_EDITION=false, core/release-flag.js의 RELEASE=true)만 바꿔 돌려준다(build-release.mjs가 복사본에 하는 일과 같다. 원본 파일은 건드리지 않는다)
        const monitorEvent = page.onEvent;
        const body = { 'tester-edition.js': "export const TESTER_EDITION = false;\nexport const TESTER_UNTIL = '2027-03-01';\n", 'release-flag.js': 'export const RELEASE = true;\n' };   // build-release.mjs가 복사본에 쓰는 값과 같다
        page.onEvent = (method, params) => {
          if (method !== 'Fetch.requestPaused') return monitorEvent(method, params);
          const text = body[Object.keys(body).find(name => params.request.url.includes('core/' + name))];
          page.send('Fetch.fulfillRequest', { requestId: params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'text/javascript' }, { name: 'Cache-Control', value: 'no-store' }],
            body: Buffer.from(text ?? '').toString('base64') }).catch(() => {});
        };
        await page.send('Fetch.enable', { patterns: [{ urlPattern: '*core/tester-edition.js*' }, { urlPattern: '*core/release-flag.js*' }] });
      }
      const startup = newRow('브라우저 초기화');
      events.begin(startup);
      await Promise.all(['Page', 'Runtime', 'Log', 'Network'].map(domain => page.send(`${domain}.enable`)));
      if (values.style && mode !== 'phone') {
        // 문서를 열 때마다(견본을 넣고 다시 읽을 때도) 저장된 설정의 화면 스타일을 고른 값으로 둔다
        await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `try { const v = ${JSON.stringify(values.style)}; const k = 'runee.v1.settings', t = 'runee.v1.__transaction';
          const v1 = !localStorage.getItem('runee.v2.head');
          if (v1) { const s = JSON.parse(localStorage.getItem(k) || '{}') || {}; s.uiStyle = v; localStorage.setItem(k, JSON.stringify(s)); }
          const snap = v1 ? JSON.parse(localStorage.getItem(t) || 'null') : null;
          if (snap && snap.settings) { snap.settings = [{ ...(snap.settings[0] || {}), uiStyle: v }]; localStorage.setItem(t, JSON.stringify(snap)); }
          const head = JSON.parse(localStorage.getItem('runee.v2.head') || 'null');   // 칸을 나눈 형식(2026-12-13): 목차가 가리키는 settings 칸을 고친다
          if (head && head.keys) { const tag = head.keys.settings || 'style'; const slot = 'runee.v2.k.settings~' + tag; const cur = JSON.parse(localStorage.getItem(slot) || '{}') || {};
            cur.uiStyle = v; localStorage.setItem(slot, JSON.stringify(cur)); if (!head.keys.settings) { head.keys.settings = tag; localStorage.setItem('runee.v2.head', JSON.stringify(head)); } } } catch {}` });
      }
      if (values.scale && mode !== 'phone') {
        await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: Number(values.scale), mobile: true, screenWidth: width, screenHeight: height });
      }
      if (mode === 'phone') {
        // 폰은 화면 크기를 바꾸지 않는다: 지금 폭을 기준으로 삼는다
        width = await page.eval('window.innerWidth');
        height = await page.eval('window.innerHeight');
      }
      if (mode === 'native') {
        await installFakePhone(page, 'android', { fsBase: packServer?.fsBase });
        // 위치 읽기(navigator.geolocation)는 크롬이 허락한 것으로 둔다(폰에서는 안드로이드 권한이 같은 일을 한다)
        await browser.send('Browser.grantPermissions', { origin: new URL(url).origin, permissions: ['geolocation'] });
      }
      const step = async (name, capture, action) => {
        abort.signal.throwIfAborted();
        const row = newRow(name);
        events.begin(row);
        try { await action(); } catch (error) { row.failure = firstLine(error.message); }
        abort.signal.throwIfAborted();
        await events.settle();
        if (capture || row.failure) {
          try {
            Object.assign(row, await page.eval(`(${measure})()`));
            if (row.appError && !row.failure) row.failure = firstLine(row.appError);
            if (row.width !== width && !row.failure) row.failure = `뷰포트가 ${width}px 대신 ${row.width}px로 열렸어요.`;
            const name = `${prefix}-${String(images.size + 1).padStart(2, '0')}.png`;
            const { data } = await page.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
            images.set(name, Buffer.from(data, 'base64'));
            row.capture = name;
          } catch (error) { row.failure ??= firstLine(error.message); }
        }
        if (capture || row.failure) console.log(`${row.failure ? '실패' : '확인'} · ${name}${row.failure ? ' · ' + row.failure : ''}`);
        if (row.failure) throw Object.assign(new Error(row.failure), { name: 'SmokeStepError' });
      };
      if (mode === 'native') {
        await flowNative(page, url, step, { fakePhone: true, routeKm: Number(values.km), routeStepM: Number(values['step-m']), routeIntervalMs: Number(values['interval-ms']), notes });
        if (!values['no-region']) {
          try { await flowRegion(page, browser, url, step, { routeKm: Number(values.km), routeStepM: Number(values['step-m']), routeIntervalMs: Number(values['interval-ms']), notes }); } catch (error) { if (error.name !== 'SmokeStepError') throw error; }
        }
        if (packServer) {
          try { await flowPacks(page, url, step, { ...packServer, notes }); } catch (error) { if (error.name !== 'SmokeStepError') throw error; }
        } else notes.push('꾸러미 흐름은 건너뜀: mobile/out/packs/packs.json 이 없어요(node mobile/scripts/make-packs.mjs).');
      } else if (mode === 'phone') {
        await flowNative(page, url, step, { fakePhone: false, routeKm: Number(values.km), routeStepM: Number(values['step-m']), routeIntervalMs: Number(values['interval-ms']), notes });
      } else await flow(page, url, only, step);
      await events.settle();
    }));
  } catch (error) {
    newRow('실행·정리').failure = error.message;
  } finally {
    process.off('SIGINT', interrupt);
    process.off('SIGTERM', interrupt);
  }

  if (notes.length) rows.push({ name: '관찰 기록', errors: [], requests: new Set(), notes });
  if (values.edition === 'public' && mode !== 'phone') notes.push('정식 판 모양으로 돌림(TESTER_EDITION=false, RELEASE=true).');
  const title = { web: '앱 자동 흐름 점검', native: '앱 자동 흐름 점검 · 폰 앱 흉내(가짜 Capacitor)', phone: '앱 자동 흐름 점검 · 실제 폰 웹뷰' }[mode];
  const { markdown, issueCount } = report(rows, width, height, only, { title });
  const reportName = { web: '최근.md', native: values.edition === 'public' ? '최근-폰흉내-정식판.md' : '최근-폰흉내.md', phone: '흐름점검.md' }[mode];
  await mkdir(outDir, { recursive: true });
  for (const [name, data] of images) await writeFile(join(outDir, name), data);
  for (const name of await readdir(outDir)) {
    if (name.startsWith(`${prefix}-`) && /^.+-\d+\.png$/.test(name) && !images.has(name)) await unlink(join(outDir, name));
  }
  await writeFile(join(outDir, reportName), markdown, 'utf8');
  console.log(`결과 · ${join(outDir, reportName)} · 문제 ${issueCount}개 화면 또는 단계`);
  process.exitCode = issueCount ? 1 : 0;
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
