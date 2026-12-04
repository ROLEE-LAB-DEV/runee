import { onboard } from './onboard.mjs';
const quiet = onboard(-1 * 86400e3).map(s => { const { shot, ...rest } = s; return rest; });
const imp = f => [{ hash: 'run', wait: 1000 }, { click: '더 보기', wait: 300 }, { file: ['input[type=file][accept=".gpx,.csv"]', f], wait: 2500 },
  { js: '__scroller().scrollTop = 0' }, { click: '성장에 반영하기', wait: 2000 }, { click: '닫기', optional: true, wait: 600 }];
const stats = { js: "(() => { const t = document.querySelector('main').innerText.replace(/\s+/g,' '); const a = t.indexOf('다음 모습'); const b = t.indexOf('능력치 요약'); return t.slice(a, a+20) + ' | ' + t.slice(b, b+70); })()", log: true };
export default [
  ...quiet, { click: '홈으로', exact: true, wait: 1000 }, { js: "sessionStorage.removeItem('__shift')", reload: true },
  ...imp('tools/user-eye/_tmp/a.gpx'), ...imp('tools/user-eye/_tmp/b.gpx'),
  { hash: 'home', wait: 1500 }, stats,
  { hash: 'records', wait: 1500, shot: '01-내기록-지우기전' },
  { js: "(() => { const b = [...document.querySelectorAll('main button, main a, main [role=button]')].filter(e => /km/.test(e.innerText) && e.offsetParent).at(-1); b.scrollIntoView({block:'center'}); b.click(); return b.innerText.slice(0,40); })()", log: true, wait: 1200, shot: '02-기록창' },
  { click: '이 기록 지우기', wait: 1000, shot: '03-확인창' },
  { click: '지우기', exact: true, nth: -1, wait: 1500, shot: '04-지운뒤-내기록' },
  { hash: 'home', reload: true, wait: 2500 }, stats, { shot: '05-다시연-홈' },
  { hash: 'settings', wait: 1500, shot: '06-설정-권한' },
];
