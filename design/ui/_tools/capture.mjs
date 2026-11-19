// 시안 HTML을 정확히 390x844(2배 해상도)로 캡처한다 → design/ui/시안/캡처/
// 바깥 패키지 없이 node 내장 WebSocket 으로 크롬 개발자 도구 연결(CDP)을 쓴다.
// 크롬은 임시 프로필 + 확장 끄기 옵션으로 띄우고, 끝나면(실패해도) 끄고 프로필 폴더를 지운다.
// 확인용 서버(포트 8801)가 프로젝트 폴더 맨 위에서 떠 있어야 한다.
// 실행: node design/ui/_tools/capture.mjs [캡처이름 ...]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const OUT = path.join(ROOT, 'design', 'ui', '시안', '캡처');
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9341;
const FLAGS = ['--disable-extensions', '--disable-component-update', '--disable-background-networking',
  '--disable-default-apps', '--disable-sync', '--no-first-run', '--no-default-browser-check',
  '--headless=new', '--hide-scrollbars', `--remote-debugging-port=${PORT}`];

// [캡처 이름, 시안 파일, 주소 뒤 #, 폭, 높이, 배율]
const SHOTS = [
  ['01a-캐릭터만들기-외관', '01a-캐릭터만들기-외관.html', ''],
  ['01b-캐릭터만들기-체형', '01b-캐릭터만들기-체형.html', ''],
  ['02-홈', '02-홈.html', ''],
  ['03-오늘의훈련', '03-오늘의훈련.html', ''],
  ['04-성장순간', '04-성장순간.html', ''],
  ['05-미니맵인증', '05-미니맵인증.html', ''],
  ['06a-대결-출전', '06a-대결-출전.html', ''],
  ['06b-대결-관전', '06b-대결-관전.html', ''],
  ['06c-대결-결과', '06c-대결-결과.html', ''],
  ['07a-꾸미기', '07-꾸미기.html', ''],
  ['07b-아이템상세', '07-꾸미기.html', '#detail'],
  ['08a-대회', '08a-대회.html', ''],
  ['08b-기록대회', '08b-기록대회.html', ''],
  ['공유그림-9x16', '공유그림.html', '', 270, 480, 4],
  ['공유그림-4x5', '공유그림.html', '?r=feed', 288, 360, 3.75],
  ['공유그림-1x1', '공유그림.html', '?r=square', 270, 270, 4],
  ['부품-견본', '부품-견본.html', '', 1240, 1420, 1],
];

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
  // 선택: --size=360x780 (폭 시험), --font=check (굵기 두 가지뿐인 글꼴로 시험), --out=폴더이름
  const args = process.argv.slice(2);
  const opt = Object.fromEntries(args.filter(a => a.startsWith('--')).map(a => a.slice(2).split('=')));
  const want = new Set(args.filter(a => !a.startsWith('--')));
  const OUTDIR = opt.out ? path.join(ROOT, 'design', 'ui', '시안', opt.out) : OUT;
  const [SW, SH] = opt.size ? opt.size.split('x').map(Number) : [];
  fs.mkdirSync(OUTDIR, { recursive: true });
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'rn-cap-'));
  const tmp = path.join(prof, 'tmp'); fs.mkdirSync(tmp);
  const chrome = spawn(CHROME, [...FLAGS, `--user-data-dir=${prof}`, 'about:blank'],
    { env: { ...process.env, TEMP: tmp, TMP: tmp }, stdio: 'ignore' });
  try {
    let target;
    for (let i = 0; i < 50 && !target; i++) {
      await sleep(200);
      try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find(t => t.type === 'page'); } catch {}
    }
    if (!target) throw new Error('크롬 연결 실패');
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const wait = new Map();
    ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id); } };
    const send = (method, params = {}) => new Promise(r => { const i = ++id; wait.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
    await send('Page.enable');
    for (let [name, file, frag, w = 390, h = 844, dpr = 2] of SHOTS) {
      if (want.size && !want.has(name)) continue;
      if (SW && w === 390) { w = SW; h = SH; } else if (SW) continue;  // 폭 시험 때는 폰 화면만
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr, mobile: false });
      const url = `http://localhost:8801/design/ui/${encodeURIComponent('시안')}/${encodeURIComponent(file)}${frag}`;
      await send('Page.navigate', { url: 'about:blank' });
      await sleep(100);
      await send('Page.navigate', { url });
      await sleep(1800); // 그림·글꼴·등장 움직임이 끝날 때까지
      // 시안이 window.__ready 를 쓰면(캐릭터 모듈로 그리는 화면) 그것이 true 가 될 때까지 최대 10초 더 기다린다
      for (let i = 0; i < 50; i++) { const r = await send('Runtime.evaluate', { expression: 'window.__ready !== false', returnByValue: true }); if (r.result?.result?.value) break; await sleep(200); }
      await sleep(300);
      if (opt.font === 'check') {  // 400·700 두 굵기만 있는 글꼴(맑은 고딕)으로 바꿔 깨짐을 본다
        await send('Runtime.evaluate', { expression: "document.head.insertAdjacentHTML('beforeend','<style>:root{--font-sans:\"Malgun Gothic\",sans-serif !important;--font-num:\"Malgun Gothic\",sans-serif !important}</style>')" });
        await sleep(500);
      }
      const r = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: w, height: h, scale: 1 } });
      fs.writeFileSync(path.join(OUTDIR, name + '.png'), Buffer.from(r.result.data, 'base64'));
      console.log('ok', name);
    }
    send('Browser.close');
    await sleep(300);
    ws.close();
  } finally {
    // 크롬과 그 하위 프로세스를 모두 끈 뒤 프로필을 지운다
    const exited = new Promise(r => chrome.once('exit', r));
    spawn('taskkill', ['/F', '/T', '/PID', String(chrome.pid)], { stdio: 'ignore' });
    await Promise.race([exited, sleep(5000)]);
    for (let i = 0; i < 10; i++) {
      try { fs.rmSync(prof, { recursive: true, force: true }); break; } catch { await sleep(700); }
    }
    if (fs.existsSync(prof)) console.error('임시 프로필을 지우지 못함:', prof);
  }
}

main().catch(e => { console.error(e); process.exit(1); });
