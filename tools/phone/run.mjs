// 폰을 USB로 꽂고 한 명령으로 돌리는 점검 도구. 쓰는 법은 tools/phone/README.md.
//   node tools/phone/run.mjs            전부(= all)
//   node tools/phone/run.mjs info       폰 연결과 기기 정보만
//   node tools/phone/run.mjs install    APK 설치만
//   node tools/phone/run.mjs smoke      화면 흐름 점검만(처음 설정 → 가져오기 → 위치 → 인증 → 백업)
//   node tools/phone/run.mjs buttons    뒤로 가기·화면 끄기/켜기·다른 앱 갔다 오기 시험만
//   node tools/phone/run.mjs shot|ui|logcat|gfx
// 결과: tools/phone/결과/날짜/ (git 제외). 한눈에 보는 요약은 요약.md.
import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { PKG, Phone } from './adb.mjs';
import { ActionLog, allowOnce, parseNodes, foregroundPackage, label } from './ui.mjs';
import { openWebview } from './webview.mjs';
import { findControl } from '../smoke/flow.mjs';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const here = dirname(fileURLToPath(import.meta.url));
const { values, positionals } = parseArgs({ allowPositionals: true, options: {
  apk: { type: 'string', default: join(repo, 'mobile', 'out', 'runee-debug.apk') },
  fresh: { type: 'boolean' },           // 앱 자료를 지우고 처음 켠 폰 상태에서 시작한다(기본은 자료 유지)
  km: { type: 'string', default: '1' }, // 가짜 달리기 길이(km). 3 이면 강변 3km
  'step-m': { type: 'string', default: '6' },
  'interval-ms': { type: 'string', default: '600' },
  seconds: { type: 'string', default: '10' },
  serial: { type: 'string' },
  'no-install': { type: 'boolean' },
  help: { type: 'boolean', short: 'h' },
} });
const command = positionals[0] ?? 'all';
if (values.help || command === 'help') {
  console.log('node tools/phone/run.mjs [all|info|install|smoke|buttons|shot|ui|logcat|gfx] [--fresh] [--km 3] [--no-install] [--apk 경로]');
  process.exit(0);
}

const stamp = new Date().toLocaleDateString('sv-SE');
const out = join(here, '결과', stamp);
await mkdir(out, { recursive: true });
const results = [];   // { name, ok, detail }
const record = (name, ok, detail = '') => { results.push({ name, ok, detail }); console.log(`${ok ? '✅' : '❌'} ${name}${detail ? ' · ' + detail : ''}`); };
const abort = new AbortController();
process.on('SIGINT', () => abort.abort(new Error('실행이 중단됐어요.')));

let phone;
try { phone = await Phone.find({ serial: values.serial }); }
catch (error) { console.error(`❌ ${error.message}`); process.exit(2); }

let infoText = '';
async function info() {
  const data = await phone.info();
  infoText = Object.entries(data).map(([k, v]) => `- ${k}: ${v}`).join('\n');
  await writeFile(join(out, '기기정보.md'), `# 기기 정보\n\n${infoText}\n`, 'utf8');
  record('폰 연결·기기 정보', true, `${data.기종} · 안드로이드 ${data.안드로이드} · 웹뷰 ${data.웹뷰}`);
  if (data.헬스커넥트 === '없음') record('헬스 커넥트 설치', false, '폰에 헬스 커넥트가 없어요(안드로이드 13 이하는 플레이 스토어에서 설치)');
  return data;
}

async function install() {
  try { await phone.install(values.apk); record('APK 설치(install -r)', true); }
  catch (error) { record('APK 설치(install -r)', false, error.message); return false; }
  const grants = await phone.grant('android.permission.ACCESS_FINE_LOCATION', 'android.permission.ACCESS_COARSE_LOCATION');
  record('위치 권한 미리 허용', grants.every(g => g.ok), '시험이 시스템 위치 창에서 멈추지 않게');
  return true;
}

async function startFresh() {
  await phone.forceStop();
  if (values.fresh) await phone.clearData();
  await phone.logcatClear();
  await phone.wakeScreen();
  await phone.shell('wm dismiss-keyguard');
  await phone.launch();
  const pid = await phone.pid();
  await delay(2500);
  record(`앱 실행${!values.fresh ? '' : '(자료 지움)'}`, Boolean(pid || await phone.pid()), `프로세스 ${pid ?? await phone.pid() ?? '없음'}`);
}

/** 앱 밖 화면(헬스 커넥트 허락 창 등)이 앞에 오면 허용을 누르고, 공유 창은 닫는다. 멈추라는 신호(stop.done)까지 돈다 */
async function watcher(stop) {
  const log = new ActionLog(phone, out);
  let chooserSeen = 0;
  while (!stop.done) {
    try {
      const focus = await phone.focus();
      if (focus && focus !== PKG) {
        if (/intentresolver|chooser|sharesheet|^android$/i.test(focus)) {
          await log.write(`- ${new Date().toLocaleTimeString('sv-SE')} · 공유 창이 떴어요(${focus}) → 캡처 후 뒤로 가기로 닫음`);
          await phone.screenshot(join(out, `공유창-${String(++chooserSeen).padStart(2, '0')}.png`));
          await phone.back();
        } else if (!/launcher|systemui/.test(focus)) {
          await allowOnce(phone, log, PKG);
        }
      }
    } catch (error) { await log.write(`- 조작 도우미 오류: ${error.message}`); }
    await delay(1500);
  }
  return chooserSeen;
}

async function smoke() {
  const stop = { done: false };
  const watching = watcher(stop);
  const args = [join(repo, 'tools', 'smoke', 'run.mjs'), '--phone', '--out', out, '--km', values.km, '--step-m', values['step-m'], '--interval-ms', values['interval-ms']];
  const child = spawn(process.execPath, args, { cwd: repo, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  for (const stream of [child.stdout, child.stderr]) stream.setEncoding('utf8').on('data', part => { log += part; process.stdout.write(part); });
  const code = await new Promise(resolve => child.once('close', resolve));
  stop.done = true;
  const chooser = await watching;
  await writeFile(join(out, '흐름점검-로그.txt'), log, 'utf8');
  const failures = log.split('\n').filter(line => line.startsWith('실패')).length;
  record('화면 흐름 점검(처음 설정 → 헬스 커넥트 → 위치 → 인증 → 백업)', code === 0, `${failures ? `실패 ${failures}단계 · ` : ''}흐름점검.md · 공유 창 ${chooser}번 뜸`);
}

// ───── 폰 버튼·화면 켜고 끄기·다른 앱 시험 ─────
const eval0 = (page, expression) => page.eval(expression);
async function snapshot(page) {
  return eval0(page, `({ route: document.body?.dataset.route ?? null, origin: performance.timeOrigin, sheet: Boolean(document.querySelector('#device .rn-sheet')), hash: location.hash })`);
}

async function buttons() {
  let view = await openWebview(abort.signal, { phone });
  try {
    const { page } = view;
    await page.send('Runtime.enable');
    const go = async hash => { await eval0(page, `location.hash = ${JSON.stringify(hash)}`); await delay(900); };
    const click = (label, scope) => eval0(page, `(${findControl})(${JSON.stringify(label)}, ${JSON.stringify(scope)}, true)`);

    await go('#/home');
    const home = await snapshot(page);
    record('뒤로 가기 시험 준비', home.route === 'home', `route=${home.route}`);

    // 1) 팝업: 설정에서 ‘자료 지우기’ 확인 창을 열고 뒤로 가기
    await go('#/settings');
    const opened = await click('자료 지우기', '#screen');
    await delay(700);
    const before = await snapshot(page);
    if (opened && before.sheet) {
      await phone.back();
      await delay(1200);
      const focus = await phone.focus();
      let after;
      try { after = await snapshot(page); } catch { after = null; }
      if (focus !== PKG) record('뒤로 가기가 팝업을 닫는다', false, `앱이 닫혔어요(앞 화면: ${focus}). 팝업이 열려 있어도 뒤로 가기가 앱을 끝내요`);
      else record('뒤로 가기가 팝업을 닫는다', Boolean(after && !after.sheet), after ? `팝업 ${after.sheet ? '그대로 열려 있음' : '닫힘'} · route=${after.route}` : '화면 읽기 실패');
    } else record('뒤로 가기가 팝업을 닫는다', false, '시험용 팝업(자료 지우기 확인 창)을 열지 못했어요');

    // 2) 화면 이동: 홈 → 캐릭터 → 뒤로 가기
    if (!(await phone.focus() === PKG)) { await phone.launch(); await delay(2500); view.close(); view = await openWebview(abort.signal, { phone }); }
    const p = view.page;
    await go('#/home');
    await eval0(p, `(${findControl})('캐릭터', '#tabs', true)`);
    await delay(1000);
    const grown = await snapshot(p);
    await phone.back();
    await delay(1200);
    const focus2 = await phone.focus();
    let back2 = null;
    try { back2 = await snapshot(p); } catch { /* 앱이 닫힘 */ }
    record('뒤로 가기: 캐릭터 → 앞 화면', focus2 === PKG && back2?.route !== grown.route,
      `${grown.route} → ${focus2 === PKG ? back2?.route : `앱 밖(${focus2})`} (기대: 앞 화면으로 돌아가기)`);
  } catch (error) {
    record('뒤로 가기 시험', false, error.message);
  } finally {
    await view.close();
  }

  // 3) 화면 끄기·켜기
  let probe;
  try {
    if (await phone.focus() !== PKG) { await phone.launch(); await delay(2500); }
    probe = await openWebview(abort.signal, { phone });
    const before = await snapshot(probe.page);
    const pidBefore = await phone.pid();
    await probe.close();
    await phone.sleepScreen();
    await delay(6000);
    const asleep = !(await phone.screenOn());
    await phone.wakeScreen();
    await phone.shell('wm dismiss-keyguard');
    await delay(2500);
    probe = await openWebview(abort.signal, { phone, launch: false });
    const after = await snapshot(probe.page);
    const same = before.origin === after.origin && pidBefore === await phone.pid();
    record('화면 껐다 켜도 앱이 그대로', same, `${asleep ? '' : '(화면이 꺼지지 않았어요) '}route ${before.route} → ${after.route}${same ? '' : ' · 앱이 다시 시작됐어요(메모리 정리 또는 충돌)'}`);
  } catch (error) {
    record('화면 껐다 켜도 앱이 그대로', false, `${error.message}(화면 잠금에 PIN이 걸려 있으면 잠금 화면에서 멈춰요)`);
  } finally { await probe?.close(); }

  // 4) 다른 앱 갔다 오기
  try {
    probe = await openWebview(abort.signal, { phone, launch: false });
    const before = await snapshot(probe.page);
    const pidBefore = await phone.pid();
    await probe.close();
    await phone.shell('am start -a android.settings.SETTINGS');
    await delay(5000);
    const away = await phone.focus();
    await phone.launch();
    await delay(3000);
    probe = await openWebview(abort.signal, { phone, launch: false });
    const after = await snapshot(probe.page);
    const same = before.origin === after.origin && pidBefore === await phone.pid();
    record('다른 앱(설정) 갔다 와도 앱이 그대로', same, `가 있던 앱 ${away} · route ${before.route} → ${after.route}${same ? '' : ' · 앱이 다시 시작됐어요'}`);
  } catch (error) {
    record('다른 앱(설정) 갔다 와도 앱이 그대로', false, error.message);
  } finally { await probe?.close(); }
}

async function logcat() {
  const text = await phone.logcat();
  const pid = await phone.pid();
  const lines = text.split('\n').filter(line => line.includes(PKG) || (pid && new RegExp(`\\(\\s*${pid}\\)`).test(line)) || /AndroidRuntime|FATAL|chromium.*(Console|ERROR)|Capacitor|HealthConnect/i.test(line));
  await writeFile(join(out, '앱로그.txt'), lines.join('\n'), 'utf8');
  const crashes = lines.filter(l => /FATAL EXCEPTION|ANR in/.test(l)).length;
  const jsErrors = lines.filter(l => /Console.*(Error|Uncaught)|chromium.*ERROR/i.test(l)).length;
  record('logcat(앱 것만) 저장', true, `${lines.length}줄 · 충돌 ${crashes} · 웹뷰 콘솔 오류 ${jsErrors} → 앱로그.txt`);
  if (crashes) record('앱 충돌·응답 없음 없음', false, `앱로그.txt 의 FATAL EXCEPTION/ANR ${crashes}건`);
}

async function summary() {
  const lines = ['# 폰 점검 요약', '', `- 실행 ${new Date().toLocaleString('sv-SE')} · 명령 ${command}${!values.fresh ? ' · 앱 자료 유지' : ''}`, '', '## 기기', '', infoText || '(info 를 돌리지 않았어요)', '',
    '## 결과', '', ...results.map(r => `- ${r.ok ? '✅' : '❌'} ${r.name}${r.detail ? ` — ${r.detail}` : ''}`), ''];
  const flow = await readFile(join(out, '흐름점검.md'), 'utf8').catch(() => null);
  if (flow) lines.push('## 화면 흐름 점검', '', '[흐름점검.md](흐름점검.md) 참고. 실패한 단계:', '', ...flow.split('\n').filter(l => l.startsWith('- 흐름 실패')), '');
  lines.push('## 파일', '', '- 흐름점검.md · 폰-NN.png(단계별 캡처) · 조작기록.md · 조작-NN-누르기전.png · 공유창-NN.png · 앱로그.txt · 기기정보.md', '');
  await writeFile(join(out, '요약.md'), lines.join('\n'), 'utf8');
  const bad = results.filter(r => !r.ok).length;
  console.log(`\n요약 · ${join(out, '요약.md')} · 실패 ${bad}개`);
  process.exitCode = bad ? 1 : 0;
}

try {
  if (command === 'info') { await info(); }
  else if (command === 'install') { await info(); await install(); }
  else if (command === 'shot') { const f = await phone.screenshot(join(out, `캡처-${Date.now()}.png`)); console.log(f ?? '캡처 실패'); }
  else if (command === 'ui') {
    const nodes = parseNodes(await phone.uiDump());
    console.log(`앞 화면: ${foregroundPackage(nodes)}\n${nodes.filter(n => label(n)).map(n => `- ${label(n)} [${n.cls.split('.').pop()}${n.clickable ? ', 누를 수 있음' : ''}] ${n.bounds.join(',')}`).join('\n')}`);
  }
  else if (command === 'logcat') { await logcat(); }
  else if (command === 'gfx') {
    // 앱 그리기 성능(밀린 프레임)을 폰에서 직접 잰다: 시작 → 폰에서 경주 화면 등을 쓰는 동안 → 결과
    await phone.shell(`dumpsys gfxinfo ${PKG} reset`);
    console.log(`${values.seconds}초 동안 잴게요. 지금 폰에서 대결 관전 화면 등을 써 보세요…`);
    await delay(Number(values.seconds) * 1000);
    const text = (await phone.shell(`dumpsys gfxinfo ${PKG}`)).stdout;
    const pick = text.split('\n').filter(l => /Total frames rendered|Janky frames|50th|90th|95th|99th/.test(l)).join('\n');
    await writeFile(join(out, '그리기성능.txt'), pick, 'utf8');
    console.log(pick);
  }
  else if (command === 'buttons') {
    await info();
    if (!await phone.pid()) { await phone.launch(); await delay(3000); }
    await buttons();
    await logcat();
  }
  else if (command === 'smoke') {
    await info();
    await startFresh();
    await smoke();
    await logcat();
  }
  else if (command === 'all') {
    await info();
    if (!values['no-install']) { if (!await install()) { await summary(); process.exit(1); } }
    await startFresh();
    if (values.fresh) await smoke();
    else record('화면 흐름 점검', true, '자료를 지키려고 건너뜀(처음 설정부터 도는 흐름은 --fresh 로 자료를 지울 때만 돌아요)');
    await buttons();
    await logcat();
  }
  else throw new Error(`모르는 명령: ${command} (node tools/phone/run.mjs --help)`);
} catch (error) {
  record('실행', false, error.message);
}
if (!['shot', 'ui', 'gfx'].includes(command)) await summary();
