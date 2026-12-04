import { onboard } from './onboard.mjs';
const quiet = onboard(-2 * 3600e3).map(s => { const { shot, ...rest } = s; return rest; });
export default [
  ...quiet,
  { click: '홈으로', exact: true, wait: 1000 },
  { js: "sessionStorage.removeItem('__shift')", reload: true },
  { hash: 'run', wait: 1000 }, { click: '더 보기', wait: 300 },
  { file: ['input[type=file][accept=".gpx,.csv"]', 'tools/user-eye/_tmp/today-3km.gpx'], wait: 2500 },
  { js: '__scroller().scrollTop = 0' }, { click: '성장에 반영하기', wait: 2000 }, { click: '닫기', optional: true, wait: 600 },
  { hash: 'home', wait: 1800, shot: '01-홈-인증전' },
  { js: "(() => { const r = JSON.parse(localStorage.getItem('runee.v1.runs')||'[]'); const c = localStorage.getItem('runee.v1.certs'); return JSON.stringify(r.map(x => [x.startedAt, x.applied, x.source])) + ' certs=' + c + ' keys=' + Object.keys(localStorage).join(','); })()", log: true },
];
