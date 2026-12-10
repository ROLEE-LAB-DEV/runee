// 몸 꾸러미 폰 흉내 확인 (개발 방, 2026-12-10, briefs/개발-run2넣기-몸꾸러미.md 시험 3가지)
//   가짜 폰(Capacitor 흉내) + 이 PC의 가짜 저장소(pack-server.py가 mobile/out/packs를 준다)로, "기본 반팔 L4~L9를 앱 밖에서 받는 판"처럼 돌린다.
//   ① 새로 깔고 처음 설정을 마친 뒤: 내 인물의 몸 꾸러미를 묻지 않고 받는다(파일 하나, 낱장 요청 없음). 설정 > 받은 그림 자료에 보인다
//   ② 인터넷 없이 L5 인물을 연다: 그림은 L3으로 보이고(L4~L9 그림 요청 없음), 성장 화면에 새 모습 그림 안내 한 줄 + 다시 받기
//   ③ 연결이 돌아와 다시 받으면: 안내가 사라지고 그림이 받은 몸 꾸러미의 L5로 바뀐다
//   ④ 새로 깔고 인터넷 없이 처음 설정을 하면: "다 큰 모습" 예시가 9단계(앱 안에 남긴 L9 서기 그림)로 보인다
// 먼저 node mobile/scripts/make-packs.mjs 로 꾸러미(몸 꾸러미 포함)를 만들어 둔다.
// 쓰는 법: node tools/smoke/body-pack.mjs [--out 폴더]   (크롬은 browser.mjs가 확장 끄기·임시 프로필로 띄우고 끝나면 지운다)
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { until, withBrowser } from './browser.mjs';
import { findControl } from './flow.mjs';
import { installFakePhone, readCalls, clearCalls } from './fake-phone.mjs';
import { withPackServer } from './flow-packs.mjs';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const { values } = parseArgs({ options: { out: { type: 'string' }, edition: { type: 'string', default: 'tester' } } });   // --edition public: 정식 판 모양(TESTER_EDITION=false, RELEASE=true)으로 돈다(2026-12-10)
if (!['tester', 'public'].includes(values.edition)) throw new Error('--edition은 tester 또는 public이에요.');
const outDir = values.out ? resolve(values.out) : fileURLToPath(new URL('./결과/몸꾸러미/', import.meta.url));
const DAY = 86_400_000;
const PERSON = 'f-round-bob';
const notes = [];
const note = text => { notes.push(text); console.log(text); };

await mkdir(outDir, { recursive: true });

const failed = [];
await withPackServer(repo, async server => {
  if (!server) throw new Error('mobile/out/packs 가 없어요. 먼저 node mobile/scripts/make-packs.mjs');
  const { packBase, fsBase } = server;
  await withBrowser(repo, 412, 915, new AbortController().signal, async (page, _browser, url) => {
    // Network 영역은 켜 두면 1MB가 넘는 PUT(몸 꾸러미를 푼 그림을 쓰는 것이 아니라 받은 파일을 가짜 폴더에 두는 것)에서 연결이 닫힌다 → ②에서만 켜고 ③ 전에 끈다
    await Promise.all([page.send('Page.enable'), page.send('Runtime.enable')]);
    if (values.edition === 'public') {
      const body = { 'tester-edition.js': "export const TESTER_EDITION = false;\nexport const TESTER_UNTIL = '2027-03-01';\n", 'release-flag.js': 'export const RELEASE = true;\n' };   // build-release.mjs가 복사본에 쓰는 값과 같다
      page.onEvent = (m, p) => { if (m === 'Fetch.requestPaused') page.send('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'text/javascript' }, { name: 'Cache-Control', value: 'no-store' }], body: Buffer.from(body[Object.keys(body).find(n => p.request.url.includes('core/' + n))] ?? '').toString('base64') }).catch(() => {}); };
      await page.send('Fetch.enable', { patterns: [{ urlPattern: '*core/tester-edition.js*' }, { urlPattern: '*core/release-flag.js*' }] });
      note('정식 판 모양으로 돌림(TESTER_EDITION=false, RELEASE=true)');
    }
    await installFakePhone(page, 'android', { fsBase });
    const wait = (expression, description, timeout) => until(async () => {
      try { return await page.eval(expression); } catch (error) { if (!/context was destroyed|Cannot find context/i.test(error.message)) throw error; return false; }
    }, description, timeout);
    const click = (label, scope = 'body', timeout) => wait(`(${findControl})(${JSON.stringify(label)}, ${JSON.stringify(scope)}, true)`, `‘${label}’ 버튼`, timeout);
    const shot = async name => {
      const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
      await writeFile(join(outDir, name), Buffer.from(data, 'base64'));
      note('화면 저장: ' + name);
    };
    const go = async hash => {
      const result = await page.send('Page.navigate', { url: url + hash });
      if (result.errorText) throw new Error(result.errorText);
      await wait('Boolean(window.runee?.ctx?.engine)', '앱 초기화', 20_000);
    };
    const route = id => wait(`document.body?.dataset.route === ${JSON.stringify(id)} && Boolean(document.querySelector('#screen .rn-mount > *'))`, id + ' 화면', 20_000);
    const seed = async state => {
      await page.eval(`(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('runee.')) localStorage.removeItem(k);
        const s = ${JSON.stringify(state)}; for (const [k, v] of Object.entries(s)) localStorage.setItem('runee.v1.' + k, JSON.stringify(v)); })()`);
      const before = await page.eval('performance.timeOrigin');
      await page.send('Page.reload');
      await wait(`performance.timeOrigin !== ${before} && Boolean(window.runee?.ctx?.engine)`, '다시 읽기', 20_000);
      await page.eval('performance.setResourceTimingBufferSize(4000)');
    };
    const wipeDevice = () => page.eval(`fetch(${JSON.stringify(fsBase + '/__fakefs/DATA/packs')}, { method: 'DELETE' })`);
    const P = 'window.runee.ctx.character.packs';
    const bodyFiles = () => page.eval(`performance.getEntriesByType('resource').map(e => e.name).filter(n => /\\/whole\\/${PERSON}-L[4-9]-/.test(n))`);
    const stat = async path => (await fetch(`${fsBase}/__fakefs-stat/DATA/${path}`)).status === 200;
    const step = async (name, fn) => {
      try { await fn(); note(`확인 · ${name}`); } catch (error) { failed.push(`${name}: ${error.message}`); note(`실패 · ${name} · ${error.message}`); }
    };

    // 첫 문서를 한 번 열어 sessionStorage 에 "몸 꾸러미를 쓰는 판 + 가짜 저장소" 표시를 한다(가짜 폰이 새 문서마다 읽는다)
    await go('');
    await page.eval(`sessionStorage.setItem('__packBase', ${JSON.stringify(packBase)}); sessionStorage.setItem('__bodyPacked', '1')`);
    const now = Date.now();
    const iso = t => new Date(t).toISOString();
    const start = { cardio: 1, tempo: 1, endurance: 1, sprint: 1, legs: 1 };
    const character = stage => ({ id: 'me', name: '민지', bodyType: 'round', stage, outfit: 'basic', look: { person: PERSON, hairColor: 'black', eyewear: null }, equipped: {} });
    const base = (extra = {}) => ({
      app: { onboarded: true, storeVersion: 3, introSeen: true },
      profile: { joinedAt: iso(now - 70 * DAY), growth: { start } },
      character: character(1), settings: { sound: false, vibration: false }, wallet: { sweat: 0, materials: {} }, inventory: [], history: [],
      ...extra,
    });
    const run = (t, minutes = 33) => ({ id: 'r' + t, startedAt: iso(t), durationSec: minutes * 60, distanceM: minutes * 160, source: 'health', applied: true });

    // ① 새로 깔고 처음 설정을 마친 뒤
    await step('① 처음 설정을 마친 뒤 몸 꾸러미를 묻지 않고 받는다', async () => {
      await wipeDevice();
      await seed({ app: { onboarded: false, storeVersion: 3, introSeen: true }, settings: { sound: false, vibration: false } });
      await page.eval('window.runee.navigate("onboarding")');
      await clearCalls(page);
      // 처음 설정 마침(screens/onboarding.js와 같은 순서: 캐릭터와 가입일을 쓰고 onboarded를 켠다)
      await page.eval(`window.runee.store.set('character', ${JSON.stringify(character(1))})`);
      await page.eval(`window.runee.store.set('profile', { joinedAt: ${JSON.stringify(iso(now))}, growth: { start: ${JSON.stringify(start)} } })`);
      await page.eval(`(() => { const s = window.runee.store; s.set('app', { ...s.get('app'), onboarded: true }); })()`);
      await wait(`${P}.bodyReady(${JSON.stringify(PERSON)}) === true`, '몸 꾸러미 받기', 60_000);
      const urls = (await readCalls(page)).filter(c => c.plugin === 'Filesystem' && c.method === 'downloadFile').map(c => c.info.url);
      note('받기 요청: ' + urls.join(' · '));
      if (urls.length !== 2 || !urls[0].endsWith('packs.json') || !urls[1].endsWith('/pack.body')) throw new Error('packs.json과 파일 하나만 받아야 해요: ' + urls.join(', '));
      if (urls.some(u => u.endsWith('.webp'))) throw new Error('낱장 그림을 요청했어요.');
      const dir = await page.eval(`${P}._state().index.packs[${JSON.stringify(PERSON + '.body')}].dir`);
      const ok = await Promise.all([`whole/${PERSON}-L4-stand.webp`, `whole/${PERSON}-L9-run2-glasses.webp`, 'files.json'].map(f => stat(`${dir}/${f}`)));
      if (ok.includes(false)) throw new Error('푼 그림이 기기 폴더에 없어요: ' + ok.join(','));
      const bytes = await page.eval(`${P}.installedBytes(${JSON.stringify(PERSON + '.body')})`);
      const sheet = await page.eval("Boolean(document.querySelector('#device .rn-sheet [data-packs]'))");
      if (sheet) throw new Error('묻는 창이 떴어요(묻지 않고 받아야 해요).');
      note(`몸 꾸러미 받음: ${(bytes / 1048576).toFixed(2)}MB, 푼 그림 폴더 ${dir}`);
      await go('#/settings');
      await route('settings');
      await wait("Boolean(document.querySelector('[data-body-pack]'))", '설정의 받은 그림 자료');
      await page.eval("document.querySelector('[data-body-pack]').scrollIntoView({ block: 'center' })");
      await delay(400);
      const text = await page.eval("document.querySelector('[data-body-pack]').textContent.replace(/\\s+/g, ' ').trim()");
      note('설정 > 받은 그림 자료: ' + text);
      if (!/받았어요/.test(text)) throw new Error('설정에 받은 사실이 안 보여요: ' + text);
      await shot('1-설정-받은그림자료.png');
    });

    // 8주(주 3회 33분)를 달려 5단계가 된 사람(기록과 저장된 보이는 단계가 같다)
    const history = [];
    for (let w = 0; w < 8; w++) for (const d of [0, 2, 4]) history.push(run(now - DAY - (7 - w) * 7 * DAY - (4 - d) * DAY));
    const five = () => base({ runs: history, character: character(5), profile: { joinedAt: iso(now - 70 * DAY), growth: { start } } });

    // ② 인터넷 없이 L5 인물 열기
    await step('② 인터넷 없이 5단계 인물을 열면 L3 그림 + 안내 한 줄', async () => {
      await wipeDevice();
      await page.send('Network.enable', { maxPostDataSize: 0 });
      await page.send('Network.setBlockedURLs', { urls: [`${packBase}/*`] });
      await seed(five());
      await go('#/growth');
      await route('growth');
      await wait("Boolean(document.querySelector('[data-body-notice=\"failed\"]'))", '새 모습 그림 안내(못 받음)', 30_000);
      const info = await page.eval(`(() => { const c = window.runee.ctx.character, ch = window.runee.ctx.shownCharacter(window.runee.store.get('character'));
        const r = c.resolve(ch, 'stand'); const n = document.querySelector('[data-body-notice]');
        return { stage: ch.stage, baseId: r.baseId, src: r.src, notice: n.textContent.replace(/\\s+/g, ' ').trim(), retry: Boolean(n.querySelector('[data-control="body-retry"]')), ready: ${P}.bodyReady(${JSON.stringify(PERSON)}) }; })()`);
      note('② ' + JSON.stringify(info));
      if (info.stage !== 5) throw new Error('5단계로 열리지 않았어요: ' + info.stage);
      if (!info.baseId.endsWith('-L3-stand')) throw new Error('L3 그림이 아니에요: ' + info.baseId);
      if (info.ready || !info.retry || !/새 모습 그림/.test(info.notice)) throw new Error('안내·다시 받기가 없어요: ' + JSON.stringify(info));
      const files = await bodyFiles();
      if (files.length) throw new Error('L4~L9 그림을 요청했어요: ' + files.join(', '));
      const broken = await page.eval("[...document.querySelectorAll('#screen img')].filter(i => i.complete && i.naturalWidth === 0).length");
      if (broken) throw new Error(`깨진 그림 ${broken}개`);
      // 다음 모습(6단계) 미리보기·내 모습 고정: 없는 단계 그림은 다른 단계 그림으로 대신하지 않고 흐린 자리 + 안내 + 받기(2026-12-10, 출시 다듬기 3)
      const gap = await page.eval(`(() => {
        const next = document.querySelector('[data-next-look]'), slot = next?.querySelector('[data-look-gap="1"]');
        const lock = [...document.querySelectorAll('.rn-growth__lookchoice')].map(b => ({ c: b.dataset.control, off: b.disabled, gap: b.dataset.lookGap === '1', drawn: Boolean(b.querySelector('canvas,img')) }));
        return { nextStage: next?.dataset.nextLook, slot: Boolean(slot), slotDrawn: Boolean(slot?.querySelector('canvas,img')), nextText: next?.querySelector('[data-look-missing]')?.textContent.replace(/\\s+/g, ' ').trim(), nextGet: Boolean(next?.querySelector('[data-control="look-get"]')), nextButtons: [...(next?.querySelectorAll('button') ?? [])].filter(b => b.textContent.trim()).length,
          lock, lockText: document.querySelector('.rn-growth__stages')?.parentElement.querySelector('[data-look-missing]')?.textContent.replace(/\\s+/g, ' ').trim() };
      })()`);
      note('② 미리보기 칸: ' + JSON.stringify(gap));
      if (gap.nextStage !== '6' || !gap.slot || gap.slotDrawn || gap.nextGet || gap.nextButtons !== 1 || !/새 모습 그림을 받으면 보여요/.test(gap.nextText ?? '')) throw new Error('다음 모습 미리보기가 흐린 자리 + 안내 + 받기가 아니에요: ' + JSON.stringify(gap));
      const lockGap = gap.lock.filter(x => x.gap);
      if (lockGap.length !== 2 || lockGap.some(x => !x.off || x.drawn)) throw new Error('내 모습 고정: 그림 없는 4·5단계는 막히고 그림을 그리지 않아야 해요: ' + JSON.stringify(gap.lock));
      if (gap.lock.find(x => x.c === 'look-auto')?.off || gap.lock.filter(x => !x.gap && x.c !== 'look-auto').some(x => x.off)) throw new Error('"성장에 맞춰"와 3단계 이하는 고를 수 있어야 해요.');
      if (!/새 모습 그림을 받으면 고를 수 있어요/.test(gap.lockText ?? '')) throw new Error('내 모습 고정 안내가 없어요: ' + gap.lockText);
      await page.eval("document.querySelector('[data-next-look]').scrollIntoView({ block: 'center' })");
      await delay(500);
      await shot('2-성장-다음모습-흐린자리.png');
      await page.eval("document.querySelector('.rn-growth__stages').scrollIntoView({ block: 'center' })");
      await delay(500);
      await shot('2-성장-내모습고정-막힌칸.png');
      await page.eval("document.querySelector('[data-body-notice]').scrollIntoView({ block: 'center' })");
      await delay(1200);
      await shot('2-성장-L3그림-안내한줄.png');
    });

    // ③ 연결이 돌아와 다시 받기 → L5
    await step('③ 다시 받으면 안내가 사라지고 L5 그림(받은 몸 꾸러미)', async () => {
      await page.send('Network.setBlockedURLs', { urls: [] });
      await page.send('Network.disable');
      await click('다시 받기', '[data-body-notice]', 15_000);
      await wait(`${P}.bodyReady(${JSON.stringify(PERSON)}) === true`, '몸 꾸러미 받기', 60_000);
      await wait("!document.querySelector('[data-body-notice]')", '안내가 사라짐', 20_000);
      await delay(1500);   // 화면이 다시 그려지고 그림이 들어온다
      const info = await page.eval(`(() => { const c = window.runee.ctx.character, ch = window.runee.ctx.shownCharacter(window.runee.store.get('character'));
        const r = c.resolve(ch, 'stand'); return { baseId: r.baseId, src: r.src, runCuts: c.runCutsOf(ch) }; })()`);
      note('③ ' + JSON.stringify(info));
      if (!info.baseId.endsWith('-L5-stand')) throw new Error('L5 그림이 아니에요: ' + info.baseId);
      if (!info.src.includes(`/__fakefs/DATA/packs/${PERSON}.body@`)) throw new Error('받은 몸 꾸러미의 그림이 아니에요: ' + info.src);
      const files = await bodyFiles();
      const own = files.filter(n => n.includes('/__fakefs/DATA/packs/'));
      if (!own.length || files.length !== own.length) throw new Error('받은 몸 꾸러미 밖(앱 안)에서 L4~L9 그림을 불렀어요: ' + files.join(', '));
      const broken = await page.eval("[...document.querySelectorAll('#screen img')].filter(i => i.complete && i.naturalWidth === 0).length");
      if (broken) throw new Error(`깨진 그림 ${broken}개`);
      note(`L5 그림 ${own.length}장을 받은 폴더에서 읽음`);
      const after = await page.eval(`(() => { const next = document.querySelector('[data-next-look]'); return { gap: document.querySelectorAll('[data-look-gap], [data-look-missing]').length, nextDrawn: Boolean(next?.querySelector('.rn-growth__nextpic canvas, .rn-growth__nextpic img')), off: [...document.querySelectorAll('.rn-growth__lookchoice')].filter(b => b.disabled).length }; })()`);
      note('③ 받은 뒤 미리보기: ' + JSON.stringify(after));
      if (after.gap || !after.nextDrawn || after.off) throw new Error('받은 뒤에도 흐린 자리·막힌 칸이 남았거나 6단계 그림이 안 그려졌어요: ' + JSON.stringify(after));
      await page.eval("document.querySelector('[data-next-look]').scrollIntoView({ block: 'center' })");
      await delay(500);
      await shot('3-성장-다음모습-받은뒤.png');
      await shot('3-성장-L5그림-받은뒤.png');
    });

    // ④ 새로 깔고 인터넷 없이 처음 설정: "다 큰 모습" 예시가 9단계로 보인다(앱 안에 남긴 L9 서기 그림, 2026-12-10 뒷정리)
    await step('④ 인터넷 없이 처음 설정을 하면 "다 큰 모습" 예시가 9단계로 보인다', async () => {
      await wipeDevice();
      await seed({ app: { onboarded: false, storeVersion: 3, introSeen: true }, settings: { sound: false, vibration: false } });
      await page.send('Network.enable', { maxPostDataSize: 0 });
      await page.send('Network.setBlockedURLs', { urls: [`${packBase}/*`] });
      await page.eval('window.runee.navigate("onboarding")');
      await route('onboarding');
      let shown = false;
      for (let i = 0; i < 16 && !shown; i++) {   // 체형을 고르는 화면까지 tools/smoke/flow.mjs의 처음 설정과 같은 입력으로 넘긴다
        await delay(450);
        const state = await page.eval(`(() => {
          const page = document.querySelector('.rn-onboarding');
          const examples = () => page.querySelector('.rn-onboarding__body-examples:not([hidden])');
          if (examples()) return { done: true };
          const name = page.querySelector('#rn-onboarding-name');
          const answer = page.querySelector('[role="group"] button.rn-choice:not(.rn-onboarding__picture-choice)');
          const birth = [...page.querySelectorAll('.rn-friends__birth-row select')];
          if (birth.length === 3) { const year = String(new Date().getFullYear() - 30); [[birth[0], year], [birth[1], '5'], [birth[2], '5']].forEach(([select, value]) => { select.value = value; select.dispatchEvent(new Event('change', { bubbles: true })); }); }
          if (name) { name.value = '점검러너'; name.dispatchEvent(new Event('input', { bubbles: true })); }
          answer?.click();
          page.querySelector('button[data-build="a"]')?.click();
          const bodyTab = page.querySelector('#rn-onboarding-tab-bodyType');
          if (bodyTab && !page.dataset.smokeBody) { bodyTab.click(); page.querySelector('.rn-onboarding__picture-choice')?.click(); page.dataset.smokeBody = '1'; }
          if (examples()) return { done: true };
          return { done: false, next: page.querySelector('footer button')?.textContent.trim() ?? '' };
        })()`);
        if (state.done) { shown = true; break; }
        if (state.next) await click(state.next, '.rn-onboarding', 15_000);
      }
      if (!shown) throw new Error('체형을 고르는 화면의 예시 칸까지 가지 못했어요.');
      await delay(1500);   // 예시 그림이 그려진다
      const info = await page.eval(`(() => {
        const minis = [...document.querySelectorAll('.rn-onboarding__body-examples .rn-onboarding__mini')];
        const res = performance.getEntriesByType('resource').map(e => e.name);
        return {
          labels: minis.map(m => m.textContent.replace(/\\s+/g, ' ').trim()),
          pictures: minis.map(m => { const slot = m.querySelector('.rn-onboarding__picture'); const c = slot?.querySelector('canvas,img'); return { text: slot?.textContent.trim() ?? '', w: c ? (c.width || c.naturalWidth || 0) : 0, loading: slot?.hasAttribute('data-loading') }; }),
          l9: res.filter(n => /-L9-stand(-s|-mask|-glasses|-cloth|-zone)?\\.webp/.test(n)),
          outside: res.filter(n => n.endsWith('.webp') && (n.includes('/__fakefs/') || n.startsWith(${JSON.stringify(packBase)}))),
          packed: window.runee.ctx.character.packs.bodyPacked(),
        };
      })()`);
      note('④ ' + JSON.stringify(info));
      if (!info.packed) throw new Error('몸 꾸러미를 쓰는 판으로 돌지 않았어요.');
      if (info.labels.length !== 2 || !/^1단계/.test(info.labels[0]) || !/^9단계/.test(info.labels[1])) throw new Error('예시가 1단계·9단계가 아니에요: ' + info.labels.join(' | '));
      if (info.pictures.some(x => x.loading || x.text === '—' || !x.w)) throw new Error('예시 그림이 안 그려졌어요: ' + JSON.stringify(info.pictures));
      if (!info.l9.length) throw new Error('앱 안의 L9 서기 그림을 부르지 않았어요.');
      if (info.outside.length) throw new Error('꾸러미 저장소·기기 폴더에서 그림을 불렀어요: ' + info.outside.join(', '));
      await page.send('Network.setBlockedURLs', { urls: [] });
      await page.send('Network.disable');
      await page.eval("document.querySelector('.rn-onboarding__body-examples').scrollIntoView({ block: 'center' })");
      await delay(500);
      await shot('4-처음설정-다큰모습-9단계.png');
    });

    // ⑤ 자동 받기를 끈 채(설정 bodyPackAuto: false): 받지 않고, 안내의 "다시 받기"를 누르면 그 한 번만 받는다. 설정은 꺼진 채 그대로(2026-12-10 사용자 결정 A안)
    const calls = async () => (await readCalls(page)).filter(c => c.plugin === 'Filesystem' && c.method === 'downloadFile').map(c => c.info.url);
    await step('⑤ 자동 받기를 끄면 받지 않고, 안내의 "다시 받기"는 한 번만 받는다', async () => {
      await wipeDevice();
      await seed({ ...five(), settings: { sound: false, vibration: false, bodyPackAuto: false } });
      await clearCalls(page);
      await go('#/growth');
      await route('growth');
      await wait("Boolean(document.querySelector('[data-body-notice=\"off\"]'))", '새 모습 그림 안내(받지 않음)', 30_000);
      await delay(4000);   // 자동으로 받으려는 시도가 있었다면 이 사이에 나온다
      const idle = await calls();
      const info = await page.eval(`(() => { const c = window.runee.ctx.character, ch = window.runee.ctx.shownCharacter(window.runee.store.get('character'));
        const r = c.resolve(ch, 'stand'); const n = document.querySelector('[data-body-notice]');
        return { baseId: r.baseId, notice: n.textContent.replace(/\\s+/g, ' ').trim(), retry: Boolean(n.querySelector('[data-control="body-retry"]')), status: ${P}.bodyStatus(${JSON.stringify(PERSON)}).state }; })()`);
      note('⑤ 끈 채 열기: ' + JSON.stringify({ ...info, downloads: idle.length }));
      if (idle.length) throw new Error('자동 받기를 껐는데 받으려 했어요: ' + idle.join(', '));
      if (!info.baseId.endsWith('-L3-stand') || info.status !== 'off' || !info.retry || !/받지 않았어요/.test(info.notice)) throw new Error('끈 상태의 안내가 아니에요: ' + JSON.stringify(info));
      await page.eval("document.querySelector('[data-body-notice]').scrollIntoView({ block: 'center' })");
      await delay(600);
      await shot('5-자동받기끔-안내한줄.png');
      // 직접 누른 "다시 받기": 그 한 번만 받는다(packs.json + 파일 하나), 설정은 꺼진 채
      await click('다시 받기', '[data-body-notice]', 15_000);
      await wait(`${P}.bodyReady(${JSON.stringify(PERSON)}) === true`, '몸 꾸러미 받기', 60_000);
      await wait("!document.querySelector('[data-body-notice]')", '안내가 사라짐', 20_000);
      const urls = await calls();
      note('⑤ 다시 받기 뒤 받기 요청: ' + urls.join(' · '));
      if (urls.length !== 2 || !urls[0].endsWith('packs.json') || !urls[1].endsWith('/pack.body')) throw new Error('한 번만(packs.json + 파일 하나) 받아야 해요: ' + urls.join(', '));
      const still = await page.eval("window.runee.store.get('settings')?.bodyPackAuto");
      if (still !== false) throw new Error('다시 받기가 설정을 바꿨어요: ' + still);
    });
    await step('⑥ 설정에서 스위치를 켜면 바로 받는다(꺼 둔 채 못 받은 5단계 인물)', async () => {
      await wipeDevice();
      await seed({ ...five(), settings: { sound: false, vibration: false, bodyPackAuto: false } });
      await clearCalls(page);
      await go('#/settings');
      await route('settings');
      await wait("Boolean(document.querySelector('#rn-setting-bodyPackAuto'))", '자동 받기 스위치');
      const before = await page.eval("({ checked: document.querySelector('#rn-setting-bodyPackAuto').checked, state: document.querySelector('[data-body-pack]').dataset.bodyPackState ?? document.querySelector('[data-body-pack-state]')?.dataset.bodyPackState })");
      note('⑥ 켜기 전: ' + JSON.stringify(before));
      if (before.checked !== false) throw new Error('꺼 둔 설정이 스위치에 안 보여요.');
      await page.eval("document.querySelector('[data-body-pack]').scrollIntoView({ block: 'center' })");
      await delay(500);
      await shot('6-설정-자동받기-꺼짐.png');
      await page.eval("document.querySelector('#rn-setting-bodyPackAuto').click()");
      await wait(`${P}.bodyReady(${JSON.stringify(PERSON)}) === true`, '켠 뒤 몸 꾸러미 받기', 60_000);
      const set = await page.eval("window.runee.store.get('settings')?.bodyPackAuto");
      if (set !== true) throw new Error('스위치를 켜도 설정이 안 바뀌었어요: ' + set);
      await delay(600);
      const text = await page.eval("document.querySelector('[data-body-pack]').textContent.replace(/\\s+/g, ' ').trim()");
      note('⑥ 켠 뒤: ' + text);
      if (!/받았어요/.test(text)) throw new Error('설정에 받은 사실이 안 보여요: ' + text);
      await shot('6-설정-자동받기-켠뒤.png');
    });
    // ⑦ 자동 받기를 끈 채: 성장 화면 다음 모습 칸의 "받기"는 누른 것이니 그 한 번은 받고(설정은 꺼진 채), 그 칸이 바로 바뀐다
    await step('⑦ 자동 받기를 끈 채 다음 모습 카드의 단추는 "다시 받기" 하나, 누르면 한 번 받고 흐린 자리가 그림으로 바뀐다', async () => {
      await wipeDevice();
      await seed({ ...five(), settings: { sound: false, vibration: false, bodyPackAuto: false } });
      await clearCalls(page);
      await go('#/growth');
      await route('growth');
      await wait("Boolean(document.querySelector('[data-next-look] [data-control=\"body-retry\"]'))", '다음 모습 카드의 다시 받기', 30_000);
      const btns = await page.eval("[...document.querySelectorAll('[data-next-look] button')].map(b => b.textContent.trim()).filter(Boolean)");
      if (btns.length !== 1 || btns[0] !== '다시 받기') throw new Error('카드 안 단추는 "다시 받기" 하나여야 해요: ' + btns.join(' | '));
      await page.eval("document.querySelector('[data-next-look]').scrollIntoView({ block: 'start' })");
      await delay(500);
      await shot('7-성장-다음모습카드-단추하나.png');
      await delay(3000);
      if ((await calls()).length) throw new Error('자동 받기를 껐는데 받으려 했어요.');
      await click('다시 받기', '[data-next-look]', 15_000);
      await wait(`${P}.bodyReady(${JSON.stringify(PERSON)}) === true`, '몸 꾸러미 받기', 60_000);
      await wait("!document.querySelector('[data-look-gap], [data-look-missing]')", '흐린 자리가 사라짐', 20_000);
      await delay(1200);
      const urls = await calls();
      if (urls.length !== 2 || !urls[0].endsWith('packs.json') || !urls[1].endsWith('/pack.body')) throw new Error('한 번만(packs.json + 파일 하나) 받아야 해요: ' + urls.join(', '));
      if ((await page.eval("window.runee.store.get('settings')?.bodyPackAuto")) !== false) throw new Error('받기가 설정을 바꿨어요.');
      if (!await page.eval("Boolean(document.querySelector('[data-next-look] .rn-growth__nextpic canvas, [data-next-look] .rn-growth__nextpic img'))")) throw new Error('받은 뒤 6단계 그림이 안 그려졌어요.');
      note('⑦ 받기 요청: ' + urls.join(' · '));
    });
    // ⑧ 본 그림 안내가 없는 경우(3단계 사람의 다음 모습 4단계): 다음 모습 칸의 "받기" 단추를 그대로 둔다
    await step('⑧ 3단계 인물(본 그림 안내 없음)은 다음 모습 칸에 "받기"가 있다', async () => {
      await wipeDevice();
      // 기록을 몇 주 쌓아 보이는 단계가 3이 되는 사람을 찾는다(앱이 기록으로 단계를 다시 계산하므로 저장값만 3으로는 안 된다)
      let stage3 = false;
      for (const weeks of [1, 2, 3, 4, 5]) {
        const some = [];
        for (let w = 0; w < weeks; w++) for (const d of [0, 2, 4]) some.push(run(now - DAY - (weeks - 1 - w) * 7 * DAY - (4 - d) * DAY));
        await seed({ ...base({ runs: some, character: character(3) }), settings: { sound: false, vibration: false, bodyPackAuto: false } });
        await go('#/growth');
        await route('growth');
        await delay(800);
        const shown = await page.eval("document.querySelector('[data-next-look]')?.dataset.nextLook");
        note(`⑧ 기록 ${weeks}주 → 다음 모습 ${shown}단계`);
        if (shown === '4') { stage3 = true; break; }
      }
      if (!stage3) throw new Error('보이는 단계가 3인 사람을 만들지 못했어요.');
      await wait("Boolean(document.querySelector('[data-next-look] [data-control=\"look-get\"]'))", '다음 모습 칸의 받기', 30_000).catch(async error => {
        note('⑧ 상태: ' + JSON.stringify(await page.eval("({ next: document.querySelector('[data-next-look]')?.dataset.nextLook, stage: window.runee.store.get('character')?.stage, packed: window.runee.ctx.character.packs.bodyPacked(), btns: [...document.querySelectorAll('[data-next-look] button')].map(b => b.textContent.trim()), html: document.querySelector('[data-next-look]')?.innerText.slice(0, 200) })")));
        throw error;
      });
      const info = await page.eval("({ notice: Boolean(document.querySelector('[data-body-notice]')), btns: [...document.querySelectorAll('[data-next-look] button')].map(b => b.textContent.trim()).filter(Boolean), stage: document.querySelector('[data-next-look]').dataset.nextLook })");
      note('⑧ ' + JSON.stringify(info));
      if (info.notice || info.stage !== '4' || info.btns.length !== 1 || info.btns[0] !== '받기') throw new Error('3단계 사람: 안내 없이 "받기" 하나여야 해요: ' + JSON.stringify(info));
    });
    await writeFile(join(outDir, '기록.txt'), notes.join('\n') + '\n');   // 크롬 정리가 늦어 끝에서 실패해도 기록은 남긴다
  });
});

await writeFile(join(outDir, '기록.txt'), notes.join('\n') + '\n');
if (failed.length) { console.error('문제 ' + failed.length + '개:\n' + failed.join('\n')); process.exitCode = 1; } else console.log('문제 0개');
