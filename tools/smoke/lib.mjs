import { setTimeout as delay } from 'node:timers/promises';

export const firstLine = value => String(value ?? '').split(/\r?\n/, 1)[0];
export const md = value => String(value).replace(/[<>|]/g, character => ({ '<': '&lt;', '>': '&gt;', '|': '&#124;' })[character]);

// 지도 공급 점검(flow-region.mjs)용: 앱 주소(localhost) 밖으로 나간 요청을 모두 적고, 일부러 막은 주소(비행기 모드 흉내)의 실패는 오류로 세지 않는다.
export const external = { urls: [], blocked: [] };

// build-release.mjs가 복사본에 쓰는 두 모듈만 바꿔 돌려준다. monitor 설치 뒤에 부른다.
export async function publicEdition(page) {
  const modules = {
    'tester-edition.js': "export const TESTER_EDITION = false;\nexport const TESTER_UNTIL = '2027-03-01';\n",
    'release-flag.js': 'export const RELEASE = true;\n',
  };
  const previous = page.onEvent;
  page.onEvent = (method, params) => {
    if (method !== 'Fetch.requestPaused') return previous(method, params);
    const name = new URL(params.request.url).pathname.split('/').at(-1);
    page.send('Fetch.fulfillRequest', {
      requestId: params.requestId, responseCode: 200,
      responseHeaders: [{ name: 'Content-Type', value: 'text/javascript' }, { name: 'Cache-Control', value: 'no-store' }],
      body: Buffer.from(modules[name]).toString('base64'),
    }).catch(() => {});
  };
  await page.send('Fetch.enable', { patterns: Object.keys(modules).map(name => ({ urlPattern: '*core/' + name + '*' })) });
}

const isExpectedBlock = url => Boolean(url) && external.blocked.some(prefix => String(url).startsWith(prefix));

export function monitor(page) {
  const requests = new Map();
  let active;
  let lastChange = 0;
  page.onEvent = (event, data) => {
    if (event === 'Network.requestWillBeSent') {
      requests.set(data.requestId, { url: data.request.url, row: active });
      if (!/^(https?:\/\/(localhost|127\.0\.0\.1)[:/]|data:|blob:)/.test(data.request.url)) external.urls.push(data.request.url);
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
        if (isExpectedBlock(request?.url)) return;   // 비행기 모드 흉내로 일부러 막은 주소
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
      if (isExpectedBlock(url) && /ERR_BLOCKED_BY_CLIENT/.test(text)) return;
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
  // 그림 점검(2026-11-22, 아트 디렉터 방): 자리표시·깨진 그림·흰 네모 배경·흐린 그림.
  //   art = 실패(자리표시·깨진 그림·흰 네모, 캐릭터·아이템·배지·펫 그림의 흐림), artNote = 관찰(배경·지도·화면 견본 같은 다른 그림의 흐림)
  const art = [], artNote = [];
  const dpr = window.devicePixelRatio || 1;
  const visible = el => { const r = el.getBoundingClientRect(); return r.width > 1 && r.height > 1 && getComputedStyle(el).visibility === 'visible' && !el.closest('[hidden], [aria-hidden="true"] [aria-hidden="true"]'); };
  const label = el => (el.getAttribute('src') || el.className || el.tagName).toString().split('/').pop().slice(0, 60);
  const scope = modal || document.getElementById('screen') || document.body;
  // 1) 자리표시: 그림 칸(클래스 이름에 thumb·art·icon·pic·img·figure·swatch·media)인데 그림 없이 글자 한두 자만 있는 것
  for (const el of scope.querySelectorAll('[class*="thumb"], [class*="art"], [class*="icon"], [class*="pic"], [class*="img"], [class*="figure"], [class*="media"]')) {
    if (!visible(el) || el.querySelector('img, canvas, svg, video')) continue;
    if (getComputedStyle(el).backgroundImage !== 'none') continue;
    const t = el.textContent.trim();
    if (t.length >= 1 && t.length <= 2 && /[가-힣A-Za-z]/.test(t) && el.children.length === 0) art.push(`자리표시 "${t}" (${label(el)})`);
  }
  const probe = document.createElement('canvas'); probe.width = probe.height = 8;
  const pg = probe.getContext('2d', { willReadFrequently: true });
  const whiteBox = src => {
    try {
      pg.clearRect(0, 0, 8, 8); pg.drawImage(src, 0, 0, 8, 8);
      const d = pg.getImageData(0, 0, 8, 8).data;
      return [0, 7, 56, 63].every(i => d[i * 4 + 3] > 245 && d[i * 4] > 238 && d[i * 4 + 1] > 238 && d[i * 4 + 2] > 238);
    } catch { return false; }
  };
  for (const el of scope.querySelectorAll('img, canvas')) {
    if (!visible(el)) continue;
    const r = el.getBoundingClientRect();
    const isImg = el.tagName === 'IMG';
    // 2) 깨진 그림
    if (isImg && el.complete && el.getAttribute('src') && !el.naturalWidth) { art.push(`깨진 그림 (${label(el)})`); continue; }
    const nh = isImg ? el.naturalHeight : el.height;
    if (!nh) continue;
    // 3) 흰 네모 배경: 캐릭터·아이템·배지·펫 그림인데 네 귀퉁이가 불투명한 흰색
    const own = isImg ? /\/assets\/(items|character|badges)\//.test(el.src) : !!(el.closest('.rn-char') || el.dataset.pose);   // 캐릭터 캔버스는 dataset.pose가 있다
    if (own && whiteBox(el)) art.push(`흰 네모 배경 (${label(el)})`);
    // 4) 흐림: 그림 픽셀이 화면 픽셀(기기 배율 포함)의 75%보다 적다 (높이 24px 이상만)
    if (r.height >= 24 && nh < r.height * dpr * 0.75 && (isImg ? !/\.svg/.test(el.src) : true)) (own ? art : artNote).push(`흐림 ${nh}px < ${Math.round(r.height * dpr)}px (${label(el)})`);
  }
  return { width, scrollWidth, small, title, appError, art: [...new Set(art)].slice(0, 30), artNote: [...new Set(artNote)].slice(0, 30) };
}

export function report(rows, width, height, only, { title = '앱 자동 흐름 점검' } = {}) {
  const issues = rows.filter(row => row.errors.length || row.requests.size || row.failure || row.scrollWidth > row.width || row.art?.length);
  const shown = rows.filter(row => row.capture || issues.includes(row));
  const lines = [
    `# ${title}`, '',
    `- 실행 시각 ${new Date().toLocaleString('sv-SE')}`,
    `- 화면 크기 ${width} × ${height} CSS px`,
    `- 범위 ${only ? [...only].join(', ') : '전체'}`,
    `- 점검 ${shown.length}개 · 오류 화면 또는 단계 ${issues.length}개`, '',
    '| 화면 | 오류 | 실패한 요청 | 넘침 | 작은 단추 | 그림 점검 | 캡처 파일 |',
    '| --- | ---: | ---: | --- | ---: | ---: | --- |',
    ...shown.map(row => {
      const overflow = row.width ? row.scrollWidth > row.width ? `있음 (${row.scrollWidth} / ${row.width}px)` : '없음' : '—';
      const label = row.title && row.name.startsWith('처음 설정 ') ? `${row.name} · ${row.title}` : row.name;
      const errors = row.failure ? `${row.errors.length} + 흐름 실패` : row.errors.length;
      return `| ${md(label)} | ${errors} | ${row.requests.size} | ${overflow} | ${row.small ?? '—'} | ${row.art ? row.art.length + (row.artNote?.length ? ` (+관찰 ${row.artNote.length})` : '') : '—'} | ${row.capture ? `[${row.capture}](${row.capture})` : '—'} |`;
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
    for (const a of row.art ?? []) lines.push(`- 그림 · ${md(a)}`);
    lines.push('');
  }
  const arted = rows.filter(row => row.art?.length);
  if (arted.length) {
    lines.push('## 그림 점검 실패(자리표시·깨진 그림·흰 네모 배경·캐릭터·아이템·배지·펫 그림의 흐림)', '');
    for (const row of arted) for (const a of row.art) lines.push(`- ${md(row.name)} · ${md(a)}`);
    lines.push('');
  }
  const artNoted = rows.filter(row => row.artNote?.length);
  if (artNoted.length) {
    lines.push('## 그림 점검 관찰(배경·지도·화면 견본 그림의 흐림, 실패로 세지 않음)', '');
    for (const row of artNoted) for (const a of row.artNote) lines.push(`- ${md(row.name)} · ${md(a)}`);
    lines.push('');
  }
  const noted = rows.filter(row => row.notes?.length);
  if (noted.length) {
    lines.push('## 관찰(실패는 아니지만 확인할 것)', '');
    for (const row of noted) for (const note of row.notes) lines.push(`- ${md(row.name)} · ${md(note)}`);
    lines.push('');
  }
  if (!issues.length) lines.push('콘솔 오류, 요청 실패, 가로 넘침, 흐름 실패, 그림 점검 실패가 없었습니다.', '');
  return { markdown: lines.join('\n'), issueCount: issues.length };
}

