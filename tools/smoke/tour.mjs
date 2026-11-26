// 화면 투어 캡처 (2026-11-24, 본기지 요청: 제미나이 검수용). PC 폰 흉내(360×780)로 처음 설정부터 돌고, 견본 자료(몇 주 달린 사람)와 펫을 넣은 뒤
// 화면마다 캡처해 art/점검/화면투어-2026-11-24/NN-이름.png 와 목록.md 를 만든다. 앱 코드·자료는 고치지 않는다(임시 크롬 프로필만 쓴다).
//   node tools/smoke/tour.mjs [--out 폴더]
import { mkdir, writeFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { withBrowser } from './browser.mjs';
import { installFakePhone } from './fake-phone.mjs';
import { driveRoute, makeRoute } from './route.mjs';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const { values } = parseArgs({ options: { out: { type: 'string', default: join(repo, 'art', '점검', '화면투어-2026-11-24') } } });
const out = resolve(values.out);
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

const rows = [];
let n = 0;
const abort = new AbortController();

await withBrowser(repo, 360, 780, abort.signal, async (page, browser, url) => {
  await Promise.all(['Page', 'Runtime'].map(domain => page.send(`${domain}.enable`)));
  await installFakePhone(page, 'android');
  await browser.send('Browser.grantPermissions', { origin: new URL(url).origin, permissions: ['geolocation'] });
  const ev = e => page.eval(e);
  const wait = ms => delay(ms);
  const shot = async (name, note) => {
    await wait(700);
    const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
    const id = String(++n).padStart(2, '0');
    await writeFile(join(out, `${id}-${name}.png`), Buffer.from(data, 'base64'));
    rows.push({ id, name, note });
    console.log(id, name);
  };
  const go = async hash => { await closeSheets(); await ev(`location.hash = ${JSON.stringify(hash)}`); await wait(1400); };
  const click = async (label, scope = 'body') => ev(`(() => { const b=[...document.querySelectorAll(${JSON.stringify(scope + ' button')})].find(x => x.textContent.trim() === ${JSON.stringify(label)} && x.getClientRects().length); b?.click(); return Boolean(b); })()`);
  const clickStarts = async (label, scope = 'body') => ev(`(() => { const b=[...document.querySelectorAll(${JSON.stringify(scope + ' button')})].find(x => x.textContent.trim().startsWith(${JSON.stringify(label)}) && x.getClientRects().length); b?.click(); return Boolean(b); })()`);
  const closeSheets = async () => { await ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); document.querySelectorAll('#device .rn-sheet, #device .rn-scrim').forEach(n => n.remove()); document.querySelectorAll('dialog[open]').forEach(d => d.close())`); await wait(300); };
  const attempt = async (title, fn) => { try { await fn(); } catch (error) { rows.push({ id: '--', name: title, note: `못 찍음: ${String(error.message).slice(0, 120)}` }); console.log('실패', title, error.message); } };
  const scrollTo = async y => { await ev(`document.getElementById('screen').scrollTop = ${y}`); await wait(500); };

  // ───── 처음 설정 ─────
  await ev('location.hash = ""'); await page.send('Page.navigate', { url }); await wait(2500);
  const advance = async () => {
    await wait(330);
    return ev(`(() => {
      const page = document.querySelector('.rn-onboarding'); if (!page) return null;
      const name = page.querySelector('#rn-onboarding-name');
      if (name) { name.value = '새벽바람'; name.dispatchEvent(new Event('input', { bubbles: true })); }
      const birth = [...page.querySelectorAll('.rn-friends__birth-row select')];
      if (birth.length === 3) [[birth[0], String(new Date().getFullYear() - 31)], [birth[1], '5'], [birth[2], '5']].forEach(([s, v]) => { s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); });
      page.querySelector('[role="group"] button.rn-choice:not(.rn-onboarding__picture-choice)')?.click();
      const b = page.querySelector('footer button'); const label = b?.textContent.trim(); b?.click(); return label;
    })()`);
  };
  const wanted = new Set([1, 4, 5, 6, 10, 13, 14, 16]);
  for (let step = 1; step <= 24; step++) {
    const on = await ev(`Boolean(document.querySelector('.rn-onboarding'))`);
    if (!on) break;
    const title = await ev(`document.querySelector('.rn-onboarding h1, .rn-onboarding h2')?.textContent.trim() ?? ''`);
    if (wanted.has(step) || /이름|헬스|체형|시작/.test(title)) await shot(`처음설정-${String(step).padStart(2, '0')}`, `처음 설정 ${step}단계 · ${title}`);
    const label = await advance();
    if (label === '시작하기' || label === null) { await wait(1200); break; }
    await wait(500);
  }
  await wait(1500);
  const afterOnboarding = await ev(`document.body.dataset.route`);
  if (afterOnboarding === 'onboarding') await shot('처음설정-선물', '처음 설정 끝 · 첫 선물(시작하기 누르기 전)');
  await click('시작하기', '.rn-onboarding'); await wait(1500);

  // ───── 자료 채우기: 견본(몇 주 달린 사람) + 펫 둘 ─────
  await ev(`(async () => {
    const ctx = window.runee.ctx;
    const sample = await import('/app/core/sample.js');
    sample.loadSample(ctx.store, 'active', ctx.engine);
  })()`);
  await wait(500);
  await page.send('Page.navigate', { url: url + '#/home' }); await wait(2500);
  await ev(`(async () => {
    const { store, engine } = window.runee.ctx;
    const pet = await import('/app/core/pet.js');
    const list = engine.PETS ?? [];
    const cat = list.find(p => p.kind === 'cat'), dog = list.find(p => p.kind === 'dog');
    if (dog) pet.meet(store, { id: dog.id, name: '콩이', role: 'pace', bring: true });
    if (cat) pet.meet(store, { id: cat.id, name: '모찌', role: 'hill', bring: false });
  })()`).catch(() => {});
  await page.send('Page.navigate', { url: url + '#/home' }); await wait(2500);

  // 성장에 반영하기(견본 기록 → 성장 연출 → 완주 선물이 생김)
  await attempt('성장 반영', async () => { await go('#/home'); await click('성장에 반영하기', '#screen'); await wait(3500); await shot('성장반영-연출', '견본 기록을 성장에 반영하는 연출'); await closeSheets(); await page.send('Page.navigate', { url: url + '#/home' }); await wait(2500); });

  // ───── 홈 ─────
  await attempt('홈', async () => { await go('#/home'); await shot('홈', '홈 맨 위(무대 배경, 캐릭터, 펫)'); await scrollTo(700); await shot('홈-아래', '홈 아래쪽(선물·리그·주간)'); await scrollTo(0); });

  // ───── 완주 선물 ─────
  await attempt('완주 선물', async () => {
    await go('#/home');
    await scrollTo(250); await shot('선물-받기전', '홈의 "오늘의 완주 선물" 카드(받기 전)');
    const ok = await clickStarts('선물 받기') || await clickStarts('선물 열기') || await clickStarts('열기') || await clickStarts('받기');
    if (!ok) throw new Error('선물 받기 단추를 못 찾음');
    await wait(1200); await shot('선물-상자', '선물 상자 열기 창');
    await ev(`[...document.querySelectorAll('#device .rn-sheet button')].find(b => b.textContent.includes('눌러서 열기'))?.click()`); await wait(1800); await shot('선물-받은결과', '상자를 눌러 열어 받은 결과');
    await ev(`document.getElementById('device').scrollTop = 0`);
    await clickStarts('확인') || await clickStarts('다음') || await clickStarts('닫기'); await wait(1000); await shot('선물-다음', '확인을 누른 뒤(다음 선물 또는 닫힘)');
    await closeSheets();
  });
  await attempt('받은 아이템 어디서', async () => {
    await go('#/wardrobe'); await shot('꾸미기-장비', '꾸미기 장비 탭(받은 장비는 여기서 보임)');
    await scrollTo(0);
  });

  // ───── 꾸미기 ─────
  await attempt('장비 칸 창', async () => {
    await go('#/wardrobe');
    for (const [label, id] of [['기본 러닝화', 'shoes'], ['기본 러닝 티', 'top'], ['헤어밴드', 'acc']]) {
      await click(label); await wait(900); await shot(`꾸미기-${id}-창`, `장비 칸 ${label} 창(가진 것·안 가진 것)`); await closeSheets();
    }
  });
  await attempt('스킨 고르기 창', async () => {
    await go('#/wardrobe');
    const looks = await ev(`[...document.querySelectorAll('#screen button')].filter(b => /기본 스킨|기본 러닝복/.test(b.textContent)).map(b => b.textContent.trim().slice(0, 14))`);
    const buttons = await ev(`[...document.querySelectorAll('#screen button')].filter(b => /기본 스킨|기본 러닝복/.test(b.textContent)).length`);
    for (let i = 0; i < Math.min(buttons, 3); i++) {
      await ev(`[...document.querySelectorAll('#screen button')].filter(b => /기본 스킨|기본 러닝복/.test(b.textContent))[${i}].click()`);
      await wait(900); await shot(`꾸미기-스킨창-${i + 1}`, `스킨 고르기 창 ${i + 1}번째 칸(${looks[i] ?? ''}): 가진 것·안 가진 것 표시`);
      await closeSheets();
    }
  });
  async function scrollSheet() { await ev(`(() => { const box = document.querySelector('#device .rn-sheet'); if (box) box.scrollTop = 600; })()`); await wait(400); await shot(`스킨창-아래`, '같은 창의 아래쪽'); }
  for (const [tab, name] of [['배지·메달', '배지메달'], ['펫', '펫'], ['모습', '모습']]) {
    await attempt(`꾸미기-${tab}`, async () => { await go('#/wardrobe'); await click(tab, '#screen'); await wait(900); await shot(`꾸미기-${name}`, `꾸미기 ${tab} 탭`); });
  }
  await attempt('펫 도감', async () => {
    await go('#/wardrobe'); await click('펫', '#screen'); await wait(900);
    const opened = await clickStarts('도감');
    await wait(900); await shot('펫-도감', '펫 도감(만난 펫·아직 못 만난 펫)');
    await closeSheets();
  });
  await attempt('펫 만남', async () => {
    await ev(`window.runee.ctx.pets.openMeet(window.runee.ctx.pets.queue()[0] ?? { id: 'basic', kind: 'basic' }, {})`).catch(() => {});
    await wait(1200); await shot('펫-만남', '펫 만남 장면'); await closeSheets();
  });
  await attempt('함께 달릴 펫 고르기', async () => {
    await go('#/wardrobe'); await click('펫', '#screen'); await wait(800);
    await clickStarts('함께 달릴') || await clickStarts('바꾸기') || await clickStarts('고르기');
    await wait(900); await shot('펫-함께달릴펫', '함께 달릴 펫 고르기'); await closeSheets();
  });
  await attempt('성장', async () => { await go('#/growth'); await shot('성장', '성장 화면 맨 위'); await scrollTo(700); await shot('성장-아래', '성장 화면 아래쪽'); });
  await attempt('목표', async () => { await go('#/goals'); await shot('목표', '주간 목표'); });

  // ───── 상점 ─────
  await attempt('상점', async () => {
    await go('#/shop'); await shot('상점', '상점 맨 위(한 상품 한 카드, 값 두 개)');
    await scrollTo(700); await shot('상점-가운데', '상점 가운데(가진 것·안 가진 것)');
    await scrollTo(1800); await shot('상점-아래', '상점 아래(인증 틀·스킨·패치·펫 꾸미기)');
    await scrollTo(0);
    await clickStarts('내 러너로 보기'); await wait(1200); await shot('상점-상세', '상품 상세: 내 러너로 입혀 보기'); await closeSheets();
  });

  // ───── 배경 아이템(무대 배경·인증 틀·지도 테마) 고르기 전/후 ─────
  await attempt('배경 아이템', async () => {
    const owned = await ev(`(async () => { const { store } = window.runee.ctx; const inv = store.get('inventory') ?? []; const add = ['frame-cloud', 'frame-night-s'].filter(id => !inv.some(i => i.id === id)).map(id => ({ id, got: new Date().toISOString(), paid: false })); store.set('inventory', [...inv, ...add]); return add.length; })()`);
    await go('#/run'); await wait(600);
    const rid = await ev(`(window.runee.ctx.store.get('runs') ?? []).filter(r => r.route && r.route.length > 5).at(-1)?.id ?? (window.runee.ctx.store.get('runs') ?? []).at(-1)?.id`);
    await go(`#/share?runId=${rid}`); await wait(2500);
    await ev(`(() => { const c = document.querySelector('.j4-confirm input'); if (c && !c.checked) c.click(); })()`);
    await shot('인증-비율-스토리', '인증 만들기(스토리 9:16), 틀·지도 테마 고르기 전');
    await clickStarts('구름 인증 틀') || await clickStarts('구름'); await wait(1200); await shot('인증-틀-고른뒤', '인증 틀(구름)을 고른 뒤');
    await clickStarts('야경 지도 테마') || await clickStarts('야경'); await wait(1200); await shot('인증-지도테마-고른뒤', '지도 테마(야경)를 고른 뒤');
    await ev(`document.getElementById('screen').scrollTop = 600`); await shot('인증-고르는칸', '인증 화면 아래: 숫자·틀·지도 테마 고르는 칸');
  });
  await attempt('인증 비율', async () => {
    for (const [label, id] of [['피드', '피드'], ['정사각', '정사각']]) { await ev(`document.getElementById('screen').scrollTop = 0`); await click(label.length ? `${label} 4:5`.replace('정사각 4:5', '정사각 1:1') : label); await clickStarts(label); await wait(1200); await shot(`인증-비율-${id}`, `인증 ${label} 비율`); }
    await clickStarts('스토리'); await clickStarts('스티커'); await wait(1200); await shot('인증-스티커', '내 러너 스티커(투명 바탕) 미리보기');
    await clickStarts('이미지');
  });

  // ───── 위치 기록 → 저장 뒤 결과 ─────
  await attempt('위치 기록', async () => {
    await go('#/run'); await wait(800);
    await click('기록 추가', '#screen').catch(() => {}); await wait(800);
    await shot('달리기-시작전', '달리기 탭: 기록 시작 전');
    await click('시작', '#screen'); await wait(500);
    await clickStarts('계속', '#device .rn-sheet'); await wait(1500);
    const points = makeRoute({ km: 0.6, stepM: 8 });
    const driving = driveRoute((method, params) => page.send(method, params), points, { intervalMs: 350 });
    await wait(9000); await shot('위치기록-중', '위치 기록 중(지도·시간·거리)');
    await driving;
    await click('종료', '#screen'); await wait(2500);
    await shot('위치기록-저장뒤', '종료 → 저장 뒤 결과(성장 반영·펫·선물)');
    await scrollTo(600); 
  });
  await attempt('인증(방금 기록)', async () => {
    await scrollTo(0);
    await clickStarts('인증 만들기'); await wait(2500);
    await ev(`(() => { const c = document.querySelector('.j4-confirm input'); if (c && !c.checked) c.click(); })()`);
    await shot('인증-방금기록', '방금 달린 기록으로 인증 만들기(스토리 이미지)');
  });

  // ───── 대결 ─────
  await attempt('대회', async () => { await go('#/contests'); await shot('대회', '대회 탭(대결 목록)'); await clickStarts('기록 대회').catch(() => {}); await wait(800); await shot('대회-기록대회', '대회 탭 · 기록 대회'); });
  await attempt('대결', async () => {
    await go('#/battle?contestId=daily&gear=1'); await wait(1500);
    await shot('대결-고르기', '캐릭터 대결 출전 화면'); await scrollTo(700); await scrollTo(0);
    await click('작전 고르기'); await wait(900); await shot('대결-작전', '작전 고르기');
    await click('출발'); await wait(1800);
    await ev(`(() => { const b = [...document.querySelectorAll('button')].find(x => /결과 바로 보기|건너뛰기/.test(x.textContent)); b?.click(); })()`); await wait(3500);
    await shot('대결-결과', '대결 결과(시상대)'); await scrollTo(600); await shot('대결-결과-아래', '대결 결과 아래쪽');
  });

  // ───── 기록·설정 ─────
  await attempt('기록', async () => { await go('#/records'); await shot('기록-달린기록', '내 기록 · 달린 기록'); await click('지난 인증', '#screen'); await wait(700); await shot('기록-지난인증', '내 기록 · 지난 인증'); await click('지난 대결', '#screen'); await wait(700); await shot('기록-지난대결', '내 기록 · 지난 대결'); });
  await attempt('설정', async () => { await go('#/settings'); await shot('설정', '설정 맨 위'); await scrollTo(1900); await shot('설정-아래', '설정 아래(약관과 문의·자료 지우기)'); });

  const lines = ['# 화면 투어 캡처 (PC 폰 흉내 360×780, 2026-11-24, 커밋 전 코드)', '', '처음 설정부터 돌고, 견본 자료(몇 주 달린 사람) + 펫 둘(강아지 "콩이"·고양이 "모찌")과 가짜 길로 위치 기록을 한 뒤 찍었다.', '', '| 번호 | 화면 | 무엇을 눌렀는지 / 설명 |', '| --- | --- | --- |', ...rows.map(r => `| ${r.id} | ${r.name} | ${r.note} |`)];
  await writeFile(join(out, '목록.md'), lines.join('\n') + '\n');
});
console.log('끝', n, '장 →', out);
