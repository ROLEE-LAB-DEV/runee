// 행사·소식 받기 캡처 (2026-12-08, 선물함 ② 방). 웹 앱(헤드리스 크롬, 360×780)으로 처음 설정의 묻기·설정 스위치·공지 시트·소식 칸·
// 행사 칸에서 묻기를 찍는다. 원격 목록은 로컬 서버의 mobile/pages-src/v1/events.json을 쓰고, 공지 시트는 브라우저 안 가짜 받기로 보인다.
// 앱 파일·자료는 고치지 않는다(임시 크롬 프로필만, 끝나면 지움).
//   node tools/events/capture-feed.mjs [--out briefs/개발-선물함-2-그림]
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { withBrowser } from '../smoke/browser.mjs';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const { values } = parseArgs({ options: { out: { type: 'string', default: join(repo, 'briefs', '개발-선물함-2-그림') } } });
const out = resolve(values.out);
await mkdir(out, { recursive: true });
const abort = new AbortController();
const notes = [];

await withBrowser(repo, 360, 780, abort.signal, async (page, browser, url) => {
  await Promise.all(['Page', 'Runtime'].map(d => page.send(`${d}.enable`)));
  const ev = e => page.eval(e);
  const wait = ms => delay(ms);
  const shot = async name => {
    await wait(700);
    const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
    await writeFile(join(out, name + '.png'), Buffer.from(data, 'base64'));
    console.log('찍음', name);
  };
  const clickText = (label, scope = 'body') => ev(`(() => { const b=[...document.querySelectorAll(${JSON.stringify(scope + ' button')})].find(x => x.textContent.trim() === ${JSON.stringify(label)} && x.getClientRects().length); b?.click(); return Boolean(b); })()`);
  const closeSheets = async () => { await ev(`document.querySelectorAll('#device .rn-sheet, #device .rn-scrim').forEach(n => n.remove()); document.querySelectorAll('dialog[open]').forEach(d => d.close())`); await wait(300); };

  // ── 1. 처음 설정 끝(헬스 커넥트 화면)의 묻기 ──
  await page.send('Page.navigate', { url }); await wait(2500);
  for (let step = 1; step <= 24; step++) {
    const title = await ev(`document.querySelector('.rn-onboarding h1, .rn-onboarding h2')?.textContent.trim() ?? ''`);
    if (/헬스/.test(title)) break;
    await ev(`(() => {
      const page = document.querySelector('.rn-onboarding'); if (!page) return null;
      const name = page.querySelector('#rn-onboarding-name');
      if (name) { name.value = '새벽바람'; name.dispatchEvent(new Event('input', { bubbles: true })); }
      const birth = [...page.querySelectorAll('.rn-friends__birth-row select')];
      if (birth.length === 3) [[birth[0], String(new Date().getFullYear() - 31)], [birth[1], '5'], [birth[2], '5']].forEach(([s, v]) => { s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); });
      page.querySelector('[role="group"] button.rn-choice:not(.rn-onboarding__picture-choice)')?.click();
      if (!page.querySelector('.rn-onboarding__picture-choice[aria-checked="true"], .rn-onboarding__picture-choice[aria-pressed="true"]')) page.querySelector('.rn-onboarding__picture-choice')?.click();
      page.querySelector('footer button')?.click();
    })()`);
    await wait(700);
  }
  const before = await ev(`({ eventFeed: window.runee.store.get('settings')?.eventFeed ?? null, checked: [...document.querySelectorAll('[data-feed]')].map(b => b.getAttribute('aria-checked')) })`);
  notes.push(`처음 설정 묻기: 고르기 전 settings.eventFeed=${before.eventFeed}, 단추 aria-checked=${before.checked.join(',')}`);
  await ev(`document.querySelector('.rn-onboarding__feed')?.scrollIntoView({ block: 'center' })`);
  await shot('1-처음설정-행사소식-묻기');
  await ev(`document.querySelector('[data-feed="true"]')?.click()`);
  notes.push(`[받기] 누른 뒤 settings.eventFeed=${await ev(`window.runee.store.get('settings')?.eventFeed`)}`);
  await ev(`document.querySelector('.rn-onboarding footer button')?.click()`); await wait(1500);
  await clickText('홈으로'); await wait(1500);

  // ── 원격 목록: 로컬 서버의 원본 파일(mobile/pages-src/v1/events.json) ──
  const real = await ev(`(async () => {
    window.RUNEE_EVENTS_BASE = location.origin + '/mobile/pages-src/v1';
    const m = await import('/app/core/event-feed.js');
    const seen = [];
    const orig = window.fetch;
    window.fetch = (u, o) => { if (String(u).includes('events.json')) seen.push({ url: String(u), headers: o?.headers ?? null, credentials: o?.credentials, cache: o?.cache }); return orig(u, o); };
    const r = await m.sharedEventFeed().refresh({ force: true });
    window.fetch = orig;
    const box = window.runee.store.get('inbox');
    return { r, seen, highWater: box.highWater, notices: box.feed?.data?.notices?.map(n => n.id) };
  })()`);
  notes.push('로컬 원본 받기: ' + JSON.stringify(real));

  // ── 2. 선물함의 소식 칸 ──
  await ev(`location.hash = '#/inbox'`); await wait(1600);
  await ev(`document.querySelector('.rn-inbox__news')?.scrollIntoView({ block: 'center' })`);
  await shot('2-선물함-소식칸');

  // ── 3. 설정의 켬/끔 스위치 ──
  await ev(`location.hash = '#/settings'`); await wait(1600);
  await ev(`document.getElementById('rn-setting-eventFeed')?.closest('section')?.scrollIntoView({ block: 'center' })`);
  notes.push(`설정 스위치 켜짐=${await ev(`document.getElementById('rn-setting-eventFeed')?.checked`)}`);
  await shot('3-설정-행사소식-스위치');

  // ── 4. 공지 시트(브라우저 안 가짜 받기: sheet 공지 하나를 더한 목록) ──
  await ev(`location.hash = '#/home'`); await wait(1600);
  await closeSheets();
  const sheet = await ev(`(async () => {
    const m = await import('/app/core/event-feed.js');
    const orig = window.fetch;
    const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
    const body = JSON.stringify({ format: 1, updated: '2026-12-09T00:00:00+09:00', events: [], notices: [
      { id: 'thanks-closed-test-2026', from: '2026-12-08', to: '2027-01-10', level: 'list', title: '비공개 시험에 함께해 주셔서 고마워요', body: '지금 판은 비공개 시험 판이에요.', minApp: 'v1' },
      { id: 'demo-maint', from: today, to: today, level: 'sheet', title: '12월 10일 새벽 점검', body: '새벽 2시~4시에 옷 그림과 지도 받기가 잠시 안 돼요. 달리기 기록과 인증은 그대로 돼요.', go: 'inbox', minApp: 'v1' }] });
    window.fetch = async (u, o) => String(u).includes('events.json') ? new Response(body, { headers: { 'content-type': 'application/json' } }) : orig(u, o);
    const r = await m.sharedEventFeed().refresh({ force: true });
    window.fetch = orig;
    document.dispatchEvent(new Event('visibilitychange'));   // 앱을 앞으로 가져온 것처럼(받기는 6시간 간격이라 건너뛰고, 공지만 고른다)
    await new Promise(r => setTimeout(r, 900));
    return { r, sheet: document.querySelector('.rn-sheet[role="dialog"]')?.textContent?.slice(0, 80) ?? null, seen: window.runee.store.get('inbox').seenNotices };
  })()`);
  notes.push('공지 시트: ' + JSON.stringify(sheet));
  await shot('4-공지시트');
  await closeSheets();
  const again = await ev(`(async () => { document.dispatchEvent(new Event('visibilitychange')); await new Promise(r => setTimeout(r, 900)); return Boolean(document.querySelector('.rn-sheet[role="dialog"]')); })()`);
  notes.push(`같은 날 다시 앞으로 가져와도 시트가 또 뜨나: ${again}`);

  // ── 5. 이미 쓰는 사람: 행사 칸을 처음 열 때 묻기 ──
  await ev(`(() => { const s = { ...window.runee.store.get('settings') }; delete s.eventFeed; delete s.eventFeedAskedAt; window.runee.store.set('settings', s); })()`);
  await ev(`location.hash = '#/contests?tab=record'`); await wait(1800);
  notes.push(`행사 칸 묻기 시트: ${await ev(`document.querySelector('.rn-sheet[role="dialog"]')?.textContent?.slice(0, 60) ?? null`)}`);
  await shot('5-대회탭-행사칸-처음-묻기');
});

await writeFile(join(out, '캡처-메모.txt'), notes.join('\n') + '\n');
console.log(notes.join('\n'));
