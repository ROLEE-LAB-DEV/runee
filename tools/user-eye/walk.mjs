// 사용자 눈 점검(2026-12-01): 한 사람의 여정을 단계 목록대로 눌러 가며 캡처하고, 화면 글·단추·누른 횟수를 남긴다.
// 바깥 패키지 없이 node 내장 WebSocket으로 크롬을 조종한다(CDP). 확장 끄기 + 임시 프로필, 끝나면 지운다.
// 서버: 프로젝트 맨 위에서 python -m http.server 8803 --bind 127.0.0.1 (launch.json runee-screens)
// 실행: node tools/user-eye/walk.mjs <단계파일.mjs> <캡처폴더>
//   단계파일은 export default [ {...}, ... ]. 쓸 수 있는 칸:
//   click: 단추 글자(포함), nth, exact | hash: '#/' 뒤 | js: 실행할 코드 | file: [선택자, 파일경로] | scroll: px
//   wait: ms | shot: 캡처 이름 | full: true면 화면 전체 길이로 캡처 | clear: true면 저장소 비우고 새로 연다 | optional
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9300 + Math.floor(Math.random() * 90);
const BASE = 'http://127.0.0.1:8803/app/';
const W = 375, H = 812;
const FLAGS = ['--disable-extensions', '--disable-component-update', '--disable-background-networking',
  '--disable-default-apps', '--disable-sync', '--no-first-run', '--no-default-browser-check',
  '--headless=new', '--hide-scrollbars', `--remote-debugging-port=${PORT}`];
const sleep = ms => new Promise(r => setTimeout(r, ms));

const HELPERS = `
(() => { const shift = Number(sessionStorage.getItem('__shift') || 0); if (!shift) return; const R = Date;
  class D extends R { constructor(...a) { if (a.length) super(...a); else super(R.now() + shift); } static now() { return R.now() + shift; } }
  globalThis.Date = D; })();
window.__vis = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
window.__cands = () => [...document.querySelectorAll('button, a, [role=button], [role=tab], [role=radio], label, summary, input[type=checkbox], input[type=radio]')].filter(__vis);
window.__txt = e => (e.innerText || e.getAttribute('aria-label') || e.value || '').replace(/\\s+/g, ' ').trim();
window.__buttons = () => __cands().map(__txt).filter(Boolean).slice(0, 60).join(' / ');
window.__clickText = (text, nth, exact) => {
  const els = __cands().filter(e => exact ? __txt(e) === text : __txt(e).includes(text));
  const el = nth < 0 ? els[els.length + nth] : els[nth || 0];
  if (!el) return 'NOTFOUND ' + text;
  el.scrollIntoView({ block: 'center' }); el.click(); return 'ok';
};
window.__scroller = () => [...document.querySelectorAll('*')].filter(e => e.scrollHeight > e.clientHeight + 20 && /(auto|scroll)/.test(getComputedStyle(e).overflowY)).sort((a, b) => b.clientHeight - a.clientHeight)[0] || document.scrollingElement;
window.__text = () => { const s = document.querySelector('dialog[open], .sheet.open, [role=dialog]:not([hidden])') ; const root = document.querySelector('main') || document.body; const strip = el => { const c = el.cloneNode(true); c.querySelectorAll('option, script, style, svg').forEach(o => o.remove()); return c.innerText || c.textContent; }; return ((s && __vis(s) ? '[창] ' + strip(s) + ' || ' : '') + strip(root)).replace(/\\s+/g, ' ').trim(); };
window.__errs = []; addEventListener('error', e => __errs.push(String(e.message))); addEventListener('unhandledrejection', e => __errs.push(String(e.reason)));
`;

const [stepsFile, outArg] = process.argv.slice(2);
const STEPS = (await import(pathToFileURL(path.resolve(stepsFile)).href)).default;
const OUT = path.resolve(outArg);
fs.mkdirSync(OUT, { recursive: true });
for (const f of fs.readdirSync(OUT)) if (f.endsWith('.png')) fs.rmSync(path.join(OUT, f));
const log = [];
let clicks = 0, scrolled = 0;

const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'rn-eye-'));
const tmp = path.join(prof, 'tmp'); fs.mkdirSync(tmp);
const chrome = spawn(CHROME, [...FLAGS, `--user-data-dir=${prof}`, 'about:blank'], { env: { ...process.env, TEMP: tmp, TMP: tmp }, stdio: 'ignore' });
try {
  let target;
  for (let i = 0; i < 60 && !target; i++) { await sleep(200); try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find(t => t.type === 'page'); } catch {} }
  if (!target) throw new Error('크롬 연결 실패');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const wait = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id); } };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; wait.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); return r.result?.result?.value ?? r.result?.exceptionDetails?.exception?.description; };
  await send('Page.enable'); await send('DOM.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 2, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: HELPERS });
  await send('Page.navigate', { url: BASE }); await sleep(1800);
  for (const s of STEPS) {
    if (s.clear) { await ev('localStorage.clear(); (async () => { for (const d of (await indexedDB.databases?.() || [])) indexedDB.deleteDatabase(d.name); })()'); await sleep(300); await send('Page.navigate', { url: BASE }); await sleep(2000); }
    if (s.hash !== undefined) { await ev(`location.hash = '#/${s.hash}'`); await sleep(500); }
    if (s.js) { const r = await ev(s.js); if (s.log) log.push(`  js→ ${String(r).slice(0, 400)}`); }
    if (s.reload) { await send('Page.reload'); await sleep(2200); }
    if (s.file) {
      const doc = await send('DOM.getDocument', { depth: -1, pierce: true });
      const q = await send('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: s.file[0] });
      const r = await send('DOM.setFileInputFiles', { nodeId: q.result?.nodeId, files: [path.resolve(ROOT, s.file[1])] });
      if (r.error) log.push(`  파일 넣기 실패: ${JSON.stringify(r.error)}`); else clicks++;
    }
    if (s.go) {
      // 앞으로 가는 단추를 차례로 찾아 누른다. 다음이 막혀 있으면 첫 선택지를 고르고 다시 누른다
      const r = await ev(`(() => { const words = ${JSON.stringify(s.go === true ? ['다음', '캐릭터 만들기', '완료', '시작하기', '홈으로', '계속'] : s.go)};
        const pick = () => __cands().filter(e => !e.disabled && !/뒤로|건너뛰기|불러오기/.test(__txt(e)));
        for (const w of words) { const el = pick().reverse().find(e => __txt(e).includes(w)); if (el) { if (el.disabled) break; el.scrollIntoView({block:'center'}); el.click(); return 'ok ' + w; } }
        return 'NOTFOUND'; })()`);
      if (String(r).startsWith('ok')) clicks++; else log.push(`  ✗ 앞으로 단추 없음 | ${await ev('__buttons()')}`);
    }
    if (s.click) {
      const r = await ev(`__clickText(${JSON.stringify(s.click)}, ${s.nth || 0}, ${!!s.exact})`);
      if (r === 'ok') clicks++;
      else if (!s.optional) log.push(`  ✗ 클릭 실패 "${s.click}" | 보이는 단추: ${await ev('__buttons()')}`);
    }
    if (s.scroll) { await ev(`(() => { const c = __scroller(); c.scrollTop += ${s.scroll}; })()`); scrolled += s.scroll; }
    await sleep(s.wait ?? 700);
    if (s.shot) {
      let clip = { x: 0, y: 0, width: W, height: H, scale: 1 };
      const r = await send('Page.captureScreenshot', { format: 'png', clip });
      fs.writeFileSync(path.join(OUT, s.shot + '.png'), Buffer.from(r.result.data, 'base64'));
      const info = await ev(`location.hash + ' | 높이 ' + (__scroller().scrollHeight) + ' | ' + __text().slice(0, ${s.textLen || 700}) + ' || 단추: ' + __buttons().slice(0, 400)`);
      log.push(`## ${s.shot} (누름 누적 ${clicks}, 스크롤 누적 ${scrolled}px)\n${info}`);
    }
  }
  log.push('오류: ' + await ev('JSON.stringify(__errs)'));
  send('Browser.close'); await sleep(300); ws.close();
} finally {
  const exited = new Promise(r => chrome.once('exit', r));
  spawn('taskkill', ['/F', '/T', '/PID', String(chrome.pid)], { stdio: 'ignore' });
  await Promise.race([exited, sleep(5000)]);
  for (let i = 0; i < 10; i++) { try { fs.rmSync(prof, { recursive: true, force: true }); break; } catch { await sleep(700); } }
}
fs.writeFileSync(path.join(OUT, '_기록.txt'), log.join('\n\n'), 'utf8');
console.log(log.join('\n\n'));
