// 폰에서 인증 만들기·공유 창을 점검한다: 달린 길이 있는 기록으로 세 비율 × (이미지·스티커) + 영상·GIF 한 번씩 만들고, 공유하기를 눌러 폰 공유 창이 뜨는지 본다.
// 공유 창은 열리기만 확인하고 캡처하지 않으며(연락처·앱 목록이 보일 수 있다) 뒤로 가기로 닫는다. 아무 앱에도 보내지 않는다.
import { setTimeout as delay } from 'node:timers/promises';
import { openWebview } from './webview.mjs';
import { Phone, PKG } from './adb.mjs';
const phone = await Phone.find();
const view = await openWebview(undefined, { phone });
const ev = e => view.page.eval(e);
const runId = await ev(`(window.runee.store.get('runs') ?? []).filter(r => (r.route?.length ?? 0) > 5 && !r.past).at(-1)?.id ?? (window.runee.store.get('runs') ?? []).filter(r => !r.past).at(-1)?.id ?? null`);
console.log('길이 있는 기록', runId);
if (!runId) { console.log('길이 있는 기록이 없어 못 함'); await view.close(); process.exit(0); }
await ev(`location.hash = '#/share?runId=${runId}'`); await delay(3500);
const click = label => ev(`(() => { const b=[...document.querySelectorAll('button')].find(x => x.textContent.trim().startsWith(${JSON.stringify(label)}) && x.getClientRects().length); b?.click(); return Boolean(b); })()`);
const ready = () => ev(`![...document.querySelectorAll('button')].find(b => b.textContent.includes('공유하기'))?.disabled`);
const results = [];
async function attempt(name, wait = 6000) {
  const started = Date.now();
  await ev(`(() => { const c=document.querySelector('.j4-confirm input'); if (c && !c.checked) c.click(); })()`);
  for (let i = 0; i < 20 && !(await ready()); i++) await delay(500);
  await click('공유하기');
  for (let i = 0; i < 25; i++) {
    await delay(wait / 4);
    await ev(`[...document.querySelectorAll('#device .rn-sheet button, dialog[open] .rn-sheet button')].find(b => b.textContent.trim() === '계속' && b.getClientRects().length)?.click()`).catch(() => {});
    const focus = await phone.focus();
    if (focus !== PKG && !/launcher|systemui/.test(focus)) {
      await phone.back(); await delay(1200);
      results.push(`✅ ${name} · 공유 창 열림(${Math.round((Date.now() - started) / 1000)}초)`);
      return;
    }
  }
  const msg = await ev(`[...document.querySelectorAll('[role=status]')].map(e => e.textContent.trim()).filter(Boolean).join(' / ')`);
  results.push(`❌ ${name} · 공유 창이 안 뜸 · ${msg}`);
}
for (const [dest, label] of [['story', '스토리'], ['feed', '피드'], ['square', '정사각']]) {
  await click(label); await delay(800);
  for (const [fmt, fl] of [['png', '이미지'], ['sticker', '스티커']]) {
    await click(fl); await delay(800);
    await attempt(`${label} × ${fl}`);
  }
}
await click('스토리'); await delay(500);
for (const fl of ['영상', 'GIF']) { await click(fl); await delay(800); await attempt(`스토리 × ${fl}`, 40000); }
console.log(results.join('\n'));
await ev("location.hash = '#/home'");
await view.close();
