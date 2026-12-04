const name = { js: "(() => { const i = document.querySelector('main input[type=text], main input:not([type])'); if (i) { i.focus(); i.value = '퇴근러너'; i.dispatchEvent(new Event('input', { bubbles: true })); return 'set'; } return 'noinput'; })()", log: true };
const pick = { js: "(() => { const b = [...document.querySelectorAll('main [role=radio], main .rn-stack button, main [aria-pressed]')].find(e => e.offsetParent); if (b) { b.click(); return 'picked ' + b.innerText.slice(0,30); } return 'none'; })()", log: true };
export const onboard = (shiftMs, prefix = '') => [
  { clear: true },
  { js: `sessionStorage.setItem('__shift', String(${shiftMs}))`, reload: true, wait: 3500, shot: prefix + '01-처음-소개' },
  { go: true, wait: 400 }, { go: true, shot: prefix + '02-소개3' },
  { go: true, wait: 1200, shot: prefix + '03-설정-1' }, name, { wait: 300 },
  { js: "(() => { const ss = [...document.querySelectorAll('main select')]; const v = ['1997','5','14']; ss.forEach((x, i) => { const o = [...x.options].find(o => o.value === v[i] || o.text.startsWith(v[i])); if (o) x.value = o.value; x.dispatchEvent(new Event('change', { bubbles: true })); }); return ss.length; })()", log: true },
  { go: true, shot: prefix + '04-설정-2' }, pick,
  { go: true, shot: prefix + '05-설정-3' }, pick,
  { go: true, shot: prefix + '06-설정-4' }, pick,
  { go: true, shot: prefix + '07-설정-5' }, pick,
  { go: true, shot: prefix + '08-설정-6' }, pick,
  { go: true, shot: prefix + '09-설정-7' },
  { go: true, shot: prefix + '10-설정-8' },
  { go: true, shot: prefix + '11-설정-9' },
  { go: true, shot: prefix + '12-설정-10' },
  { go: true, shot: prefix + '13-설정-11' },
];
