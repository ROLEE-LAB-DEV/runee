import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { isAbsolute, join, relative, sep } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

export async function until(read, description, timeout = 12_000) {
  const deadline = Date.now() + timeout;
  do {
    const value = await read();
    if (value) return value;
    await delay(100);
  } while (Date.now() < deadline);
  throw new Error(`${description} 대기 시간 초과`);
}

function launch(command, args, options = {}) {
  const process = spawn(command, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], ...options });
  const child = { process, output: '', closed: false };
  for (const stream of [process.stdout, process.stderr]) {
    stream.setEncoding('utf8').on('data', part => { child.output = (child.output + part).slice(-32_768); });
  }
  process.once('error', error => { child.output += error.message; });
  child.done = new Promise(resolve => process.once('close', () => { child.closed = true; resolve(true); }));
  return child;
}

async function stop(child, tree = false) {
  if (!child || child.closed) return;
  if (tree && child.process.pid) {
    const killer = launch('taskkill.exe', ['/PID', String(child.process.pid), '/T', '/F']);
    await Promise.race([killer.done, delay(8_000, undefined, { ref: false })]);   // 느린 PC에서는 3초가 모자랐다(2026-12-10)
    // 관리 환경에서 taskkill이 늦거나 거부되면 띄운 프로세스의 핸들로 종료한다.
    if (!killer.closed) killer.process.kill();
  }
  if (!child.closed && child.process.exitCode == null) child.process.kill();
  if (!await Promise.race([child.done, delay(15_000, false, { ref: false })])) {
    throw new Error(`프로세스 종료 실패 (PID ${child.process.pid})`);
  }
}

function childCheck(child, name) {
  if (child.closed) throw new Error(`${name} 시작 실패: ${child.output.trim()}`);
}

async function freePort() {
  const socket = createServer();
  await new Promise((resolve, reject) => socket.once('error', reject).listen(0, '127.0.0.1', resolve));
  const { port } = socket.address();
  await new Promise((resolve, reject) => socket.close(error => error ? reject(error) : resolve()));
  return port;
}

export class Cdp {
  constructor(url, signal) {
    this.socket = new WebSocket(url);
    this.signal = signal;
    this.pending = new Map();
    this.nextId = 0;
    this.onEvent = () => {};
    this.socket.addEventListener('message', ({ data }) => {
      const message = JSON.parse(data);
      if (!message.id) return this.onEvent(message.method, message.params);
      this.pending.get(message.id)?.(message);
    });
    this.socket.addEventListener('close', () => {
      for (const finish of this.pending.values()) finish({ error: { message: 'CDP 연결이 닫혔어요.' } });
    });
  }

  async connect() {
    await until(() => {
      this.signal?.throwIfAborted();
      if (this.socket.readyState > WebSocket.OPEN) throw new Error('CDP 연결 실패');
      return this.socket.readyState === WebSocket.OPEN;
    }, 'CDP 연결', 5_000);
  }

  send(method, params = {}) {
    this.signal?.throwIfAborted();
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      const finish = ({ error, result }) => {
        clearTimeout(timer);
        this.pending.delete(id);
        this.signal?.removeEventListener('abort', cancel);
        if (error) reject(new Error(`${method}: ${error.message}`));
        else resolve(result);
      };
      const cancel = () => finish({ error: this.signal.reason });
      const timer = setTimeout(() => finish({ error: { message: 'CDP 응답 시간 초과' } }), 15_000);
      this.pending.set(id, finish);
      this.signal?.addEventListener('abort', cancel, { once: true });
      try { this.socket.send(JSON.stringify({ id, method, params })); }
      catch (error) { finish({ error }); }
    });
  }

  async eval(expression) {
    const { result, exceptionDetails } = await this.send('Runtime.evaluate', {
      expression, awaitPromise: true, returnByValue: true, userGesture: true,
    });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  }
}

async function removeProfile(root, profile) {
  const resolvedRoot = await realpath(root);
  const resolvedProfile = await realpath(profile);
  const subpath = relative(resolvedRoot, resolvedProfile);
  if (!subpath.startsWith('runee-smoke-') || subpath.includes(sep) || isAbsolute(subpath)) {
    throw new Error(`임시 프로필 경로 확인 실패: ${resolvedProfile}`);
  }
  await rm(resolvedProfile, { recursive: true, force: true, maxRetries: 12, retryDelay: 200 });
}

export async function withBrowser(repo, width, height, signal, run) {
  const tempRoot = tmpdir();
  let profile;
  let server;
  let chrome;
  let browser;
  let page;
  let failure;
  const cleanupErrors = [];
  const cleanup = async action => {
    try { await action(); } catch (error) { cleanupErrors.push(error.message); }
  };
  try {
    server = launch('python', ['app/core/serve.py', '8780'], {
      cwd: repo, env: { ...process.env, PYTHONIOENCODING: 'utf-8', RUNEE_NO_BROWSER: '1' },
    });
    const url = await until(() => {
      signal.throwIfAborted();
      childCheck(server, '앱 서버');
      return server.output.match(/주소:\s*(http:\/\/localhost:\d+\/app\/)/)?.[1];
    }, '서버 주소');

    const port = await freePort();
    profile = await mkdtemp(join(tempRoot, 'runee-smoke-'));
    const temp = join(profile, 'tmp');
    await mkdir(temp);
    chrome = launch('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', [
      '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
      '--disable-extensions', '--disable-component-update', '--disable-background-networking',
      '--disable-default-apps', '--disable-sync', '--no-first-run', '--no-default-browser-check',
      ...(process.env.RUNEE_SMOKE_CHROME_DIAGNOSTIC === '1'
        ? ['--disable-gpu', '--in-process-gpu', '--no-sandbox'] : []),
      'about:blank',
    ], { env: { ...process.env, TEMP: temp, TMP: temp } });
    const inspect = async endpoint => {
      const response = await fetch(`http://127.0.0.1:${port}/json/${endpoint}`, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(1_000)]),
      }).catch(() => null);
      if (response?.ok) return response.json();
    };
    const info = await until(() => {
      signal.throwIfAborted();
      childCheck(chrome, '크롬');
      return chrome.output.includes(`DevTools listening on ws://127.0.0.1:${port}/`) && inspect('version');
    }, '크롬 시작', 30_000);
    browser = new Cdp(info.webSocketDebuggerUrl);
    await browser.connect();
    const tabs = await until(async () => (await inspect('list'))?.find(tab => tab.type === 'page'), '앱 탭');
    page = new Cdp(tabs.webSocketDebuggerUrl, signal);
    await page.connect();
    await browser.send('Browser.setDownloadBehavior', { behavior: 'deny', eventsEnabled: true });
    await page.send('Emulation.setDeviceMetricsOverride', {
      width, height, deviceScaleFactor: 1, mobile: true, screenWidth: width, screenHeight: height,
    });
    await run(page, browser, url);
  } catch (error) {
    failure = error;
  } finally {
    page?.socket.close();
    if (browser?.socket.readyState === WebSocket.OPEN) {
      // Browser.close may close the socket before acknowledging.
      await Promise.race([browser.send('Browser.close').catch(() => {}), delay(2_000, undefined, { ref: false })]);
      await Promise.race([chrome.done, delay(3_000, undefined, { ref: false })]);
    }
    browser?.socket.close();
    await cleanup(() => stop(chrome, true));
    await cleanup(() => stop(server));
    if (profile) await cleanup(() => removeProfile(tempRoot, profile));
  }
  if (cleanupErrors.length) {
    throw new Error([failure?.message, ...cleanupErrors].filter(Boolean).join('\n'));
  }
  if (failure && chrome?.output.trim()) throw new Error(`${failure.message}\n${chrome.output.trim()}`);
  if (failure) throw failure;
}
