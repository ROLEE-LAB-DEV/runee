import { setTimeout as delay } from 'node:timers/promises';

export const firstLine = value => String(value ?? '').split(/\r?\n/, 1)[0];
export const md = value => String(value).replace(/[<>|]/g, character => ({ '<': '&lt;', '>': '&gt;', '|': '&#124;' })[character]);

// 개발 서버에서만 나는 알려진 404: app/build-info.json 은 폰 앱 빌드(mobile/scripts/build-debug.mjs)가 만들어 넣는 파일이라
// 브라우저로 여는 개발 서버에는 없다. 앱은 없으면 건너뛰지만 크롬이 콘솔에 404를 남긴다. (앱 쪽 정리는 결과 문서에 적음)
const KNOWN_DEV_404 = /\/app\/build-info\.json(\?|$)/;
export function monitor(page) {
  const requests = new Map();
  let active;
  let lastChange = 0;
  page.onEvent = (event, data) => {
    if (event === 'Network.requestWillBeSent') {
      requests.set(data.requestId, { url: data.request.url, row: active });
      lastChange = Date.now();
    }
    if (event === 'Network.responseReceived' && data.response.status >= 400 && !KNOWN_DEV_404.test(data.response.url)) {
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
      if (url && KNOWN_DEV_404.test(url)) return;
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

export function measure() {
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

export function report(rows, width, height, only, { title = '앱 자동 흐름 점검' } = {}) {
  const issues = rows.filter(row => row.errors.length || row.requests.size || row.failure || row.scrollWidth > row.width);
  const shown = rows.filter(row => row.capture || issues.includes(row));
  const lines = [
    `# ${title}`, '',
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
  const noted = rows.filter(row => row.notes?.length);
  if (noted.length) {
    lines.push('## 관찰(실패는 아니지만 확인할 것)', '');
    for (const row of noted) for (const note of row.notes) lines.push(`- ${md(row.name)} · ${md(note)}`);
    lines.push('');
  }
  if (!issues.length) lines.push('콘솔 오류, 요청 실패, 가로 넘침, 흐름 실패가 없었습니다.', '');
  return { markdown: lines.join('\n'), issueCount: issues.length };
}

