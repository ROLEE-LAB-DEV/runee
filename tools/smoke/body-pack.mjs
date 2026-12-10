// 몸 꾸러미 폰 흉내 확인 (개발 방, 2026-12-10, briefs/개발-run2넣기-몸꾸러미.md 시험 3가지)
//   가짜 폰(Capacitor 흉내) + 이 PC의 가짜 저장소(pack-server.py가 mobile/out/packs를 준다)로, "기본 반팔 L4~L9를 앱 밖에서 받는 판"처럼 돌린다.
//   ① 새로 깔고 처음 설정을 마친 뒤: 내 인물의 몸 꾸러미를 묻지 않고 받는다(파일 하나, 낱장 요청 없음). 설정 > 받은 그림 자료에 보인다
//   ② 인터넷 없이 L5 인물을 연다: 그림은 L3으로 보이고(L4~L9 그림 요청 없음), 성장 화면에 새 모습 그림 안내 한 줄 + 다시 받기
//   ③ 연결이 돌아와 다시 받으면: 안내가 사라지고 그림이 받은 몸 꾸러미의 L5로 바뀐다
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
const { values } = parseArgs({ options: { out: { type: 'string' } } });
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
      await shot('3-성장-L5그림-받은뒤.png');
    });
    await writeFile(join(outDir, '기록.txt'), notes.join('\n') + '\n');   // 크롬 정리가 늦어 끝에서 실패해도 기록은 남긴다
  });
});

await writeFile(join(outDir, '기록.txt'), notes.join('\n') + '\n');
if (failed.length) { console.error('문제 ' + failed.length + '개:\n' + failed.join('\n')); process.exitCode = 1; } else console.log('문제 0개');
