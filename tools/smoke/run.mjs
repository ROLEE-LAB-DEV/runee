import { mkdir, readdir, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { withBrowser } from './browser.mjs';
import { flow } from './flow.mjs';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const output = fileURLToPath(new URL('./결과/', import.meta.url));
const screens = 'onboarding home growth wardrobe goals shop contests battle run share records settings'.split(' ');
const sizes = { 360: 780, 412: 915 };
const firstLine = value => String(value ?? '').split(/\r?\n/, 1)[0];
const md = value => String(value).replace(/[<>|]/g, character => ({ '<': '&lt;', '>': '&gt;', '|': '&#124;' })[character]);

function monitor(page) {
  const requests = new Map();
  let active;
  let lastChange = 0;
  page.onEvent = (event, data) => {
    if (event === 'Network.requestWillBeSent') {
      requests.set(data.requestId, { url: data.request.url, row: active });
      lastChange = Date.now();
    }
    if (event === 'Network.responseReceived' && data.response.status >= 400) {
      const row = requests.get(data.requestId)?.row ?? active;
      row?.requests.add(`HTTP ${data.response.status} ${data.response.url}`);
    }
    if (event === 'Network.loadingFinished' || event === 'Network.loadingFailed') {
      const request = requests.get(data.requestId);
      requests.delete(data.requestId);
      lastChange = Date.now();
      if (event === 'Network.loadingFailed') {
        // Chrome denies the app's save download. The blob preview is verified separately.
        if (data.canceled && request?.url.startsWith('blob:')) return;
        (request?.row ?? active)?.requests.add(`${data.errorText} ${request?.url ?? data.requestId}`);
      }
    }
    if (event === 'Runtime.exceptionThrown') {
      const info = data.exceptionDetails;
      active?.errors.push(firstLine(info.exception?.description ?? info.text));
    }
    if (event === 'Runtime.consoleAPICalled' && data.type === 'error') {
      active?.errors.push(data.args.map(arg => firstLine(arg.value ?? arg.description ?? arg.type)).join(' '));
    }
    if (event === 'Log.entryAdded' && data.entry.level === 'error') {
      const { text, url } = data.entry;
      active?.errors.push(firstLine(text) + (url ? ` (${url})` : ''));
    }
  };
  return {
    begin(row) { active = row; lastChange = Date.now(); },
    async settle() {
      const until = Date.now() + 1800;
      while (Date.now() < until && (requests.size || Date.now() - lastChange < 250)) await delay(80);
    },
  };
}

function measure() {
  const width = window.innerWidth;
  const scrollWidth = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth);
  const controls = document.querySelectorAll(
    'button, a[href], input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="tab"], [role="radio"], [role="switch"], [role="checkbox"]',
  );
  const modal = document.querySelector('dialog[open]');
  const small = [...controls].filter(el => {
    if (modal && !modal.contains(el)) return false;
    if (el.closest('[inert], [aria-hidden="true"]') || el.matches(':disabled, [aria-disabled="true"]')) return false;
    const { width, height } = el.getBoundingClientRect();
    return width > 1 && height > 1 && (width < 44 || height < 44) && getComputedStyle(el).visibility === 'visible';
  }).length;
  const title = document.querySelector('#screen h1')?.textContent.trim();
  const appError = document.querySelector('#screen .rn-err')?.textContent.trim();
  return { width, scrollWidth, small, title, appError };
}

function report(rows, width, height, only) {
  const issues = rows.filter(row => row.errors.length || row.requests.size || row.failure || row.scrollWidth > row.width);
  const shown = rows.filter(row => row.capture || issues.includes(row));
  const lines = [
    '# 앱 자동 흐름 점검', '',
    `- 실행 시각 ${new Date().toLocaleString('sv-SE')}`,
    `- 화면 크기 ${width} × ${height} CSS px`,
    `- 범위 ${only ? [...only].join(', ') : '전체'}`,
    `- 점검 ${shown.length}개 · 오류 화면 또는 단계 ${issues.length}개`, '',
    '| 화면 | 오류 | 실패한 요청 | 넘침 | 작은 단추 | 캡처 파일 |',
    '| --- | ---: | ---: | --- | ---: | --- |',
    ...shown.map(row => {
      const overflow = row.width ? row.scrollWidth > row.width ? `있음 (${row.scrollWidth} / ${row.width}px)` : '없음' : '—';
      const label = row.title && row.name.startsWith('처음 설정 ') ? `${row.name} · ${row.title}` : row.name;
      const errors = row.failure ? `${row.errors.length} + 흐름 실패` : row.errors.length;
      return `| ${md(label)} | ${errors} | ${row.requests.size} | ${overflow} | ${row.small ?? '—'} | ${row.capture ? `[${row.capture}](${row.capture})` : '—'} |`;
    }), '',
  ];
  for (const row of issues) {
    lines.push(`### ${md(row.name)}`, '');
    if (row.failure) {
      const [message, ...detail] = row.failure.split(/\r?\n/).filter(Boolean);
      lines.push(`- 흐름 실패 · ${md(message)}`);
      for (const line of detail) lines.push(`  - ${md(line)}`);
    }
    if (row.scrollWidth > row.width) lines.push(`- 가로 넘침 · ${row.scrollWidth}px > ${row.width}px`);
    for (const error of row.errors) lines.push(`- 콘솔 · ${md(error)}`);
    for (const request of row.requests) lines.push(`- 요청 · ${md(request)}`);
    lines.push('');
  }
  if (!issues.length) lines.push('콘솔 오류, 요청 실패, 가로 넘침, 흐름 실패가 없었습니다.', '');
  return { markdown: lines.join('\n'), issueCount: issues.length };
}

async function main() {
  const { values } = parseArgs({ options: {
    width: { type: 'string', default: '360' },
    only: { type: 'string' },
    help: { type: 'boolean', short: 'h' },
  } });
  if (values.help) {
    console.log(`node tools/smoke/run.mjs [--width 360|412] [--only ${screens.join(',')}]`);
    return;
  }
  const width = Number(values.width);
  const height = sizes[width];
  if (!height) throw new Error('--width는 360 또는 412를 지정해 주세요.');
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
    await withBrowser(repo, width, height, abort.signal, async (page, browser, url) => {
      const events = monitor(page);
      const startup = newRow('브라우저 초기화');
      events.begin(startup);
      await Promise.all(['Page', 'Runtime', 'Log', 'Network'].map(domain => page.send(`${domain}.enable`)));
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
            const name = `화면-${String(images.size + 1).padStart(2, '0')}.png`;
            const { data } = await page.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
            images.set(name, Buffer.from(data, 'base64'));
            row.capture = name;
          } catch (error) { row.failure ??= firstLine(error.message); }
        }
        if (capture || row.failure) console.log(`${row.failure ? '실패' : '확인'} · ${name}${row.failure ? ' · ' + row.failure : ''}`);
        if (row.failure) throw Object.assign(new Error(row.failure), { name: 'SmokeStepError' });
      };
      await flow(page, url, only, step);
      await events.settle();
    });
  } catch (error) {
    newRow('실행·정리').failure = error.message;
  } finally {
    process.off('SIGINT', interrupt);
    process.off('SIGTERM', interrupt);
  }

  const { markdown, issueCount } = report(rows, width, height, only);
  await mkdir(output, { recursive: true });
  for (const [name, data] of images) await writeFile(join(output, name), data);
  for (const name of await readdir(output)) {
    if (/^화면-\d+\.png$/.test(name) && !images.has(name)) await unlink(join(output, name));
  }
  await writeFile(join(output, '최근.md'), markdown, 'utf8');
  console.log(`결과 · tools/smoke/결과/최근.md · 문제 ${issueCount}개 화면 또는 단계`);
  process.exitCode = issueCount ? 1 : 0;
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
