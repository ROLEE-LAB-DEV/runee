// 진짜 손가락 누르기로 "아래 창 열기 → 뒤로 가기"를 시험한다(창만 닫히고 앱은 남아야 한다).
import { openWebview } from './webview.mjs';
import { Phone } from './adb.mjs';
import { setTimeout as delay } from 'node:timers/promises';
const phone = await Phone.find();
const view = await openWebview(undefined, { phone });
const ev = e => view.page.eval(e);
const size = (await phone.shell('wm size')).stdout.match(/(\d+)x(\d+)/);
const tap = async selector => {
  const r = await ev(`(() => { const e=document.querySelector(${JSON.stringify(selector)}); e.scrollIntoView({block:'center'}); const b=e.getBoundingClientRect(); return {x:b.x+b.width/2,y:b.y+b.height/2,dpr:devicePixelRatio,ih:innerHeight}; })()`);
  await delay(300);
  const r2 = await ev(`(() => { const b=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return {x:b.x+b.width/2,y:b.y+b.height/2}; })()`);
  await phone.shell(`input tap ${Math.round(r2.x * r.dpr)} ${Math.round(r2.y * r.dpr + Number(size[2]) - r.ih * r.dpr)}`);
  await delay(900);
};
await ev("location.hash = '#/home'"); await delay(900);
await tap('#screen .rn-info');
console.log('창 열림', await ev("Boolean(document.querySelector('#device .rn-sheet'))"), 'history', await ev('history.length'));
await phone.back(); await delay(1000);
console.log('뒤로 가기 뒤: 앞 화면', await phone.focus(), '창 남음', await ev("Boolean(document.querySelector('#device .rn-sheet'))"), 'hash', await ev('location.hash'));
await view.close();
