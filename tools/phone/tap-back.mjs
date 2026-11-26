// 진짜 손가락 누르기로 "탭 이동 → 뒤로 가기"를 시험한다(점검 도구의 주소 바꾸기는 사용자 입력으로 안 쳐져 기록에서 건너뛰어진다).
import { openWebview } from './webview.mjs';
import { Phone } from './adb.mjs';
import { setTimeout as delay } from 'node:timers/promises';
const phone = await Phone.find();
const view = await openWebview(undefined, { phone });
const { page } = view;
const ev = e => page.eval(e);
const info = await ev(`(() => { const t=[...document.querySelectorAll('#tabs button')].find(b=>b.textContent.includes('캐릭터')); const r=t.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2,dpr:devicePixelRatio,iw:innerWidth,ih:innerHeight,sy:window.screenY,hash:location.hash}; })()`);
console.log('before', JSON.stringify(info));
const size = (await phone.shell('wm size')).stdout.match(/(\d+)x(\d+)/);
const H = Number(size[2]);
const top = H - info.ih * info.dpr;   // 위쪽 상태 표시줄 높이로 보정(아래 막대는 없다고 가정)
await phone.shell(`input tap ${Math.round(info.x * info.dpr)} ${Math.round(info.y * info.dpr + top)}`);
await delay(1200);
console.log('after tap', await ev('location.hash'));
await phone.back();
await delay(1200);
let focus = await phone.focus();
let hash = null; try { hash = await ev('location.hash'); } catch { /* 앱 밖 */ }
console.log('after back', focus, hash);
await view.close();
