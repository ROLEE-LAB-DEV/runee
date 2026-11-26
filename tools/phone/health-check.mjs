// 진짜 헬스 커넥트 점검: 달리기 > 기록 추가의 "달린 기록 가져오기"를 눌러 허락 창(폰 자체 화면은 "허용" 계열만 누른다)과 가져오기 결과 글을 본다.
// 앱 자료는 지우지 않는다(가져온 기록은 이용자의 실제 헬스 기록이라 그대로 남는다).
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { openWebview } from './webview.mjs';
import { Phone, PKG } from './adb.mjs';
import { ActionLog, allowOnce } from './ui.mjs';
const out = join(dirname(fileURLToPath(import.meta.url)), '결과', new Date().toLocaleDateString('sv-SE'));
const phone = await Phone.find();
let view = await openWebview(undefined, { phone });
const ev = e => view.page.eval(e);
const log = new ActionLog(phone, out);
const state = async () => ev(`(() => ({ runs: (window.runee?.store.get('runs') ?? []).length, health: (window.runee?.store.get('runs') ?? []).filter(r => r.source === 'health').length, perm: window.runee?.store.get('settings')?.permissionsAsked?.health ?? null, birth: Boolean(window.runee?.store.get('profile')?.birthDate) }))()`);
console.log('before', JSON.stringify(await state()));
await ev("location.hash = '#/run'"); await delay(1500);
const has = () => ev(`Boolean([...document.querySelectorAll('#screen button')].find(b => b.textContent.trim() === '달린 기록 가져오기'))`);
if (!await has()) { await ev(`[...document.querySelectorAll('#screen button')].find(b => b.textContent.trim() === '기록 추가')?.click()`); await delay(1000); }
console.log('가져오기 단추', await has());
await ev(`[...document.querySelectorAll('#screen button')].find(b => b.textContent.trim() === '달린 기록 가져오기').click()`);
for (let i = 0; i < 20; i++) {
  await delay(1500);
  // 우리 안내 창의 '계속'
  await ev(`[...document.querySelectorAll('#device .rn-sheet button')].find(b => b.textContent.trim() === '계속' && b.getClientRects().length)?.click()`).catch(() => {});
  const front = await phone.focus();
  if (front !== PKG && !/launcher|systemui/.test(front)) { const pressed = await allowOnce(phone, log, PKG); if (pressed) console.log('허용 누름:', pressed, '·', front); }
  else {
    const text = await ev(`(() => { const b=[...document.querySelectorAll('#screen button')].find(b => b.textContent.trim() === '달린 기록 가져오기'); return b?.parentElement.querySelector('[role=status]')?.textContent.trim() ?? ''; })()`).catch(() => '');
    if (text && !text.includes('읽는 중')) { console.log('결과 글:', text); break; }
  }
}
console.log('after', JSON.stringify(await state()));
await ev("location.hash = '#/home'");
await view.close();
