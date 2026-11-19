// 실제 앱(app/)을 처음 설정부터 끝까지 눌러 가며 화면마다 캡처한다 → design/ui/실제앱/캡처/<폭>/
// 바깥 패키지 없이 node 내장 WebSocket 으로 크롬을 조종한다(CDP). 크롬은 확장 끄기 + 임시 프로필, 끝나면 지운다.
// 서버: 프로젝트 맨 위에서 python app/core/serve.py 8801
// 실행: node design/ui/_tools/app-tour.mjs [폭x높이 ...]   예: 390x844 360x780
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const OUT = path.join(ROOT, 'design', 'ui', '실제앱', '캡처');
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9342;
const BASE = 'http://localhost:8801/app/';
const FLAGS = ['--disable-extensions', '--disable-component-update', '--disable-background-networking',
  '--disable-default-apps', '--disable-sync', '--no-first-run', '--no-default-browser-check',
  '--headless=new', '--hide-scrollbars', `--remote-debugging-port=${PORT}`];
const sleep = ms => new Promise(r => setTimeout(r, ms));

// 화면 안에서 쓰는 도우미 (글자로 단추 찾기 등)
const HELPERS = `
window.__vis = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
window.__click = (text, nth = 0) => {
  const els = [...document.querySelectorAll('button, a, [role=button], [role=tab], [role=radio], label, summary')]
    .filter(e => __vis(e) && (e.innerText || e.getAttribute('aria-label') || '').replace(/\\s+/g, ' ').trim().includes(text));
  const el = els[nth]; if (!el) return 'NOTFOUND ' + text + ' | ' + __buttons();
  el.scrollIntoView({ block: 'center' }); el.click(); return 'ok';
};
window.__buttons = () => [...document.querySelectorAll('button, a, [role=tab], [role=radio]')].filter(__vis)
  .map(e => (e.innerText || e.getAttribute('aria-label') || '').replace(/\\s+/g, ' ').trim()).filter(Boolean).slice(0, 40).join(' / ');
window.__scrollTop = () => { const s = document.querySelector('#screen'); if (s) s.scrollTop = 0; document.querySelectorAll('*').forEach(e => { if (e.scrollTop) e.scrollTop = 0; }); };
`;

// 순서대로 실행한다. shot: 캡처 이름, click: 단추 글자, hash: 주소 #/ 뒤, js: 실행할 코드, wait: 기다릴 ms, scroll: 화면 아래로 몇 px
const STEPS = [
  { js: 'localStorage.clear()', hash: '' , reload: true, wait: 1200 },
  { shot: '01-처음설정-소개' },
  { click: '건너뛰기', wait: 600, shot: '02-처음설정-헤어' },
  { click: '다음', wait: 500, shot: '03-처음설정-얼굴' },
  { click: '다음', wait: 500, shot: '04-처음설정-안경수염' },
  { click: '다음', wait: 500, shot: '05-처음설정-체형' },
  { click: '다음', wait: 500, shot: '06-처음설정-이름' },
  { js: "(() => { const i = document.querySelector('input'); if (i) { i.value = '새벽바람'; i.dispatchEvent(new Event('input', { bubbles: true })); } })()", wait: 300 },
  { click: '완료', wait: 800, shot: '07-처음설정-끝' },
  { click: '홈으로', wait: 900, shot: '10-홈-처음' },
  { hash: 'run', wait: 1500, shot: '20-달리기-처음' },
  { click: '강변 왕복', wait: 2500, shot: '22-달리기-지도' },
  { scroll: 500, wait: 600, shot: '23-달리기-지도-아래' },
  { click: '성장에 반영하기', wait: 2500, shot: '24-달리기-성장반영' },
  { click: '인증', wait: 2500, shot: '25-인증-만들기' },
  { scroll: 600, wait: 600, shot: '26-인증-아래' },
  { click: '성장 화면으로', optional: true, wait: 0 },
  { hash: 'growth', wait: 1500, shot: '30-캐릭터-성장' },
  { scroll: 600, wait: 500, shot: '31-캐릭터-성장-아래' },
  { hash: 'wardrobe', wait: 1500, shot: '32-캐릭터-꾸미기' },
  { scroll: 500, wait: 500, shot: '33-캐릭터-꾸미기-아래' },
  { hash: 'shop', wait: 1200, shot: '34-캐릭터-상점' },
  { hash: 'contests', wait: 1200, shot: '40-대회-목록' },
  { click: '기록 대회', wait: 900, shot: '41-대회-기록대회' },
  { hash: 'battle', wait: 1500, shot: '42-대결-출전' },
  { scroll: 500, wait: 500, shot: '42b-대결-출전-아래' },
  { click: '작전 고르기', wait: 1000, shot: '43-대결-작전' },
  { scroll: 500, wait: 500, shot: '43b-대결-작전-아래' },
  { click: '출발', wait: 2200, shot: '44-대결-관전' },
  { wait: 3000, shot: '44b-대결-관전-중간' },
  { click: '결과 바로 보기', wait: 1500, shot: '45-대결-결과' },
  { scroll: 500, wait: 500, shot: '46-대결-결과-아래' },
  { hash: 'records', wait: 1200, shot: '50-내기록-처음' },
  { hash: 'settings', wait: 1000, shot: '51-설정' },
  { scroll: 700, wait: 400, shot: '52-설정-아래' },
  // 몇 주 달린 사람 견본으로 바꾸기
  { click: '몇 주 달린 사람', wait: 600 }, { click: '바꾸기', nth: -1, wait: 1500 },
  { hash: 'home', wait: 1500, shot: '60-홈-몇주' },
  { scroll: 600, wait: 500, shot: '61-홈-몇주-아래' },
  { hash: 'growth', wait: 1500, shot: '62-성장-몇주' },
  { hash: 'wardrobe', wait: 1500, shot: '63-꾸미기-몇주' },
  { hash: 'records', wait: 1200, shot: '64-내기록-몇주' },
  { hash: 'run', wait: 1500, shot: '65-달리기-몇주' },
];

async function tour(W, H, log) {
  const dir = path.join(OUT, `${W}`);
  fs.mkdirSync(dir, { recursive: true });
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'rn-tour-'));
  const tmp = path.join(prof, 'tmp'); fs.mkdirSync(tmp);
  const chrome = spawn(CHROME, [...FLAGS, `--user-data-dir=${prof}`, 'about:blank'], { env: { ...process.env, TEMP: tmp, TMP: tmp }, stdio: 'ignore' });
  try {
    let target;
    for (let i = 0; i < 50 && !target; i++) { await sleep(200); try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find(t => t.type === 'page'); } catch {} }
    if (!target) throw new Error('크롬 연결 실패');
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const wait = new Map();
    ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id); } };
    const send = (method, params = {}) => new Promise(r => { const i = ++id; wait.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
    const ev = async expr => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result?.result?.value;
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 2, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: HELPERS });
    await send('Page.navigate', { url: BASE }); await sleep(1500);
    for (const s of STEPS) {
      if (s.hash !== undefined) {
        if (s.js) await ev(s.js);
        if (s.reload) { await send('Page.navigate', { url: BASE }); }
        else await ev(`location.hash = '#/${s.hash}'`);
        await sleep(400); await ev('__scrollTop()');
      } else if (s.js) await ev(s.js);
      // 화면이 그려질 때까지(단추가 생길 때까지) 최대 10초 기다린다
      for (let i = 0; i < 50; i++) { if (await ev("!!document.querySelector('#screen button, #screen a')")) break; await sleep(200); }
      if (s.click) {
        const r = await ev(`(() => { const all = [...document.querySelectorAll('button, a, [role=button], [role=tab], [role=radio], label')].filter(e => __vis(e) && (e.innerText || e.getAttribute('aria-label') || '').replace(/\\s+/g,' ').trim().includes(${JSON.stringify(s.click)})); return all.length ? __click(${JSON.stringify(s.click)}, ${s.nth === -1 ? 'all.length - 1' : (s.nth || 0)}) : 'NOTFOUND ${s.click} | ' + __buttons(); })()`);
        if (r !== 'ok' && !s.optional) log.push(`[${W}] ${s.shot || ''} 클릭 실패: ${r}`);
      }
      if (s.scroll) await ev(`(() => { const c = [...document.querySelectorAll('*')].filter(e => e.scrollHeight > e.clientHeight + 20 && /(auto|scroll)/.test(getComputedStyle(e).overflowY)); c.forEach(e => e.scrollTop += ${s.scroll}); })()`);
      await sleep(s.wait ?? 600);
      if (s.shot) {
        const r = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: W, height: H, scale: 1 } });
        fs.writeFileSync(path.join(dir, s.shot + '.png'), Buffer.from(r.result.data, 'base64'));
        const info = await ev(`location.hash + ' | ' + __buttons().slice(0, 300)`);
        log.push(`[${W}] ${s.shot}: ${info}`);
      }
    }
    const errs = await ev(`JSON.stringify(window.__errs || [])`);
    send('Browser.close'); await sleep(300); ws.close();
  } finally {
    const exited = new Promise(r => chrome.once('exit', r));
    spawn('taskkill', ['/F', '/T', '/PID', String(chrome.pid)], { stdio: 'ignore' });
    await Promise.race([exited, sleep(5000)]);
    for (let i = 0; i < 10; i++) { try { fs.rmSync(prof, { recursive: true, force: true }); break; } catch { await sleep(700); } }
  }
}

const sizes = (process.argv.slice(2).length ? process.argv.slice(2) : ['390x844']).map(s => s.split('x').map(Number));
const log = [];
for (const [w, h] of sizes) await tour(w, h, log);
fs.writeFileSync(path.join(OUT, '..', '둘러보기-기록.txt'), log.join('\n'), 'utf8');
console.log(log.filter(l => l.includes('실패')).join('\n') || '클릭 실패 없음');
