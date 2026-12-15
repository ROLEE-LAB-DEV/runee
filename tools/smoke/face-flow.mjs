// 닮은 러너 끝까지 흐름 점검 (2026-12-16, briefs/개발-닮은러너-끝까지시험.md)
//   이 PC의 시험 문지기(tools/face/local-gate.mjs, 127.0.0.1:8790, 메모리 보관함)와 개발 화면(?face=local)으로
//   보내기 → 운영자 받기·올리기·사진 지우기 → 선물함 받기 → 홈·꾸미기·대결·인증 → 백업으로 폰 바꾸기 → 코드로 되찾기 → 지우기,
//   그리고 이상한 경우(연결 끊김, 하루 두 번, 깨진 묶음, 다른 코드, 아주 큰 사진)를 돈다.
//   node tools/smoke/face-flow.mjs --in <폴더> [--out 폴더]
//     <폴더>: photo.jpg(사진 대신 인물 그림), huge.jpg(아주 큰 그림), tiny.jpg, notimage.jpg, test-asperm.face, test-hippie.face
//   진짜 사진·외부 주소는 쓰지 않는다. 크롬은 browser.mjs가 확장 끄기·임시 프로필로 띄우고 끝나면 지운다(한 번에 하나씩).
import { mkdir, writeFile, readFile, mkdtemp, rm, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createServer } from 'node:net';
import { until, withBrowser } from './browser.mjs';
import { findControl } from './flow.mjs';
import { startLocalGate } from '../face/local-gate.mjs';
import { FACE as T } from '../../app/copy/face.js';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const { values } = parseArgs({ options: { in: { type: 'string' }, out: { type: 'string' } } });
if (!values.in) throw new Error('--in <시험 그림 폴더> 를 넣어 주세요.');
const IN = resolve(values.in);
const outDir = values.out ? resolve(values.out) : fileURLToPath(new URL('./결과/닮은러너/', import.meta.url));
await mkdir(outDir, { recursive: true });
const DAY = 86_400_000;
const PERSON = 'round-buzz';   // test-asperm.face 의 인물(묶음 face.json)
const GATE_PORT = 8790;

const rows = [], notes = [];
const note = t => { notes.push(t); console.log(t); };
const step = async (name, fn) => {
  try { const r = await fn(); rows.push({ name, ok: true, info: r ?? '' }); console.log(`통과 · ${name}${r ? ' · ' + r : ''}`); }
  catch (e) { rows.push({ name, ok: false, info: e.message }); console.log(`실패 · ${name} · ${e.message}`); }
};
const expect = (cond, msg) => { if (!cond) throw new Error(msg); };

// 8790이 비었는지
await new Promise((res, rej) => { const s = createServer(); s.once('error', () => rej(new Error(`포트 ${GATE_PORT}를 이미 쓰고 있어요(다른 시험 문지기?)`))); s.listen(GATE_PORT, '127.0.0.1', () => s.close(res)); });
const gate = await startLocalGate({ port: GATE_PORT, origins: '' });
const work = await mkdtemp(join(tmpdir(), 'runee-face-work-'));
process.env.RUNEE_FACE_WORK = work;
process.env.RUNEE_FACE_URL = gate.url;
process.env.RUNEE_FACE_ADMIN = gate.adminToken;
const op = await import('../face/face.mjs');
const { PEOPLE } = await import('../../app/character/whole-data.js');
const photos = () => [...gate.env.FACES.map.keys()].filter(k => k.startsWith('photo/'));
const results = () => [...gate.env.FACES.map.keys()].filter(k => k.startsWith('result/'));

let backupJson = null, myKey = null;

const iso = t => new Date(t).toISOString();
const now0 = Date.now();
const character = () => ({ id: 'me', name: '민지', bodyType: 'round', stage: 3, outfit: 'basic', look: { person: PERSON, hairColor: 'black', eyewear: null }, equipped: {} });
const base = () => ({
  app: { onboarded: true, storeVersion: 3, introSeen: true },
  profile: { joinedAt: iso(now0 - 20 * DAY), birthDate: '1994-05-02', growth: { start: { cardio: 1, tempo: 1, endurance: 1, sprint: 1, legs: 1 } } },
  character: character(), settings: { sound: false, vibration: false }, wallet: { sweat: 0, materials: {} }, inventory: [], history: [],
  runs: [0, 2, 4].map(d => ({ id: 'r' + d, startedAt: iso(now0 - d * DAY - 3600_000), durationSec: 1980, distanceM: 5200, source: 'health', applied: true })),
});

async function session(label, fn) {
  note(`── 브라우저: ${label}`);
  try { await runSession(label, fn); }
  catch (e) {
    if (/^프로세스 종료 실패/.test(e.message)) note(`정리 늦음(${label}): ${e.message} — 시험 결과와 상관없음, 남은 크롬은 다음 줄에서 확인`);
    else throw e;
  }
}
async function runSession(label, fn) {
  await withBrowser(repo, 412, 915, new AbortController().signal, async (page, _b, url) => {
    gate.env.ALLOWED_ORIGINS = new URL(url).origin;
    await Promise.all([page.send('Page.enable'), page.send('Runtime.enable')]);
    // 그림 주소 기록: 캐릭터는 캔버스에 그려 DOM에 주소가 남지 않는다 → Image.src 로 넣는 주소를 모두 적는다
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
      const d = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
      window.__imgs = [];
      Object.defineProperty(HTMLImageElement.prototype, 'src', { configurable: true, get() { return d.get.call(this); }, set(v) { try { window.__imgs.push(String(v)); } catch {} d.set.call(this, v); } });
      // 캔버스에 실제로 그린 그림(그림 불러오기는 캐시돼 화면마다 다시 불리지 않는다)
      window.__drawn = [];
      const di = CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage = function (im, ...a) { try { if (im instanceof HTMLImageElement) window.__drawn.push(im.src); } catch {} return di.call(this, im, ...a); };
    })()` });
    const consoleErrors = [];
    const handlers = new Set();
    page.onEvent = (m, p) => {
      if (m === 'Runtime.exceptionThrown') consoleErrors.push(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text);
      if (m === 'Runtime.consoleAPICalled' && p.type === 'error') consoleErrors.push(p.args.map(a => a.value ?? a.description).join(' '));
      for (const h of handlers) h(m, p);
    };
    const wait = (expression, description, timeout = 15_000) => until(async () => {
      try { return await page.eval(expression); } catch (error) { if (!/context was destroyed|Cannot find context/i.test(error.message)) throw error; return false; }
    }, description, timeout);
    const click = (label, scope = 'body', timeout) => wait(`(${findControl})(${JSON.stringify(label)}, ${JSON.stringify(scope)}, true)`, `‘${label}’ 버튼`, timeout);
    const has = (label, scope = 'body') => page.eval(`(${findControl})(${JSON.stringify(label)}, ${JSON.stringify(scope)}, false)`);
    const text = () => page.eval(`document.querySelector('#screen')?.innerText ?? ''`);
    const shot = async name => {
      const { data } = await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 80 });
      await writeFile(join(outDir, name + '.jpg'), Buffer.from(data, 'base64'));
    };
    const ready = () => wait('Boolean(window.runee?.ctx?.engine)', '앱 초기화', 25_000);
    const go = async (path) => {
      const r = await page.send('Page.navigate', { url: url + path });
      if (r.errorText) throw new Error(r.errorText);
      await ready();
    };
    const route = id => wait(`document.body?.dataset.route === ${JSON.stringify(id)} && Boolean(document.querySelector('#screen .rn-mount > *'))`, id + ' 화면', 20_000);
    const nav = async id => { await page.eval(`window.__imgs = []; window.__drawn = []; window.runee.navigate(${JSON.stringify(id)})`); await route(id); await new Promise(r => setTimeout(r, 900)); };
    const seed = async (state) => {
      await page.eval(`(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('runee.')) localStorage.removeItem(k);
        const s = ${JSON.stringify(state)}; for (const [k, v] of Object.entries(s)) localStorage.setItem('runee.v1.' + k, JSON.stringify(v)); })()`);
    };
    const reload = async () => {
      const before = await page.eval('performance.timeOrigin');
      await page.send('Page.reload');
      await wait(`performance.timeOrigin !== ${before} && Boolean(window.runee?.ctx?.engine)`, '다시 읽기', 25_000);
    };
    const faceState = () => page.eval(`(window.runee.store.get('face') ?? null)`);
    const charState = () => page.eval(`(window.runee.store.get('character') ?? null)`);
    /** 이 화면으로 온 뒤 불러온 그림 가운데 닮은 그림(blob:)과 내 기본 인물 그림 수 */
    const shown = () => page.eval(`(() => {
      const srcs = (window.__drawn || []).concat([...document.querySelectorAll('#screen img')].map(i => i.currentSrc || i.src));
      return { blob: srcs.filter(s => s.startsWith('blob:')).length, base: srcs.filter(s => /whole\\/${PERSON}-L/.test(s)).length, all: srcs.length };
    })()`);
    const setFile = async (selector, path) => {
      const { result } = await page.send('Runtime.evaluate', { expression: `document.querySelector(${JSON.stringify(selector)})` });
      if (!result.objectId) throw new Error(selector + ' 입력칸 없음');
      await page.send('DOM.setFileInputFiles', { files: [path], objectId: result.objectId });
    };
    let offline = false;
    const goOffline = async on => {
      if (on && !offline) {
        handlers.add(offHandler);
        await page.send('Fetch.enable', { patterns: [{ urlPattern: `http://127.0.0.1:${GATE_PORT}/*` }] });
      } else if (!on && offline) {
        await page.send('Fetch.disable'); handlers.delete(offHandler);
      }
      offline = on;
    };
    const offHandler = (m, p) => { if (m === 'Fetch.requestPaused') page.send('Fetch.failRequest', { requestId: p.requestId, errorReason: 'InternetDisconnected' }).catch(() => {}); };
    const ctx = { page, url, wait, click, has, text, shot, go, nav, route, seed, reload, faceState, charState, shown, setFile, goOffline, consoleErrors };
    await fn(ctx);
    const errs = consoleErrors.filter(e => !/Failed to fetch|ERR_INTERNET_DISCONNECTED|net::ERR/i.test(String(e)));
    if (errs.length) note(`콘솔 오류(${label}): ${errs.slice(0, 5).join(' / ')}`);
    rows.push({ name: `콘솔 오류 없음(${label})`, ok: errs.length === 0, info: errs.slice(0, 3).join(' / ') });
  });
}

// 사진 고르고 보내기(동의부터). → 보낸 뒤 화면 글
async function sendFlow(c, file) {
  await c.nav('face');
  await c.click(T.entry);
  await c.wait(`Boolean(document.querySelector('[data-control=face-agree]'))`, '동의 화면');
  for (const k of ['agree', 'adult', 'own']) await c.page.eval(`document.querySelector('[data-control=face-${k}]').click()`);
  await c.click(T.next);
  await c.wait(`Boolean(document.querySelector('[data-control=face-pick]'))`, '사진 고르기');
  await c.setFile('[data-control=face-pick]', file);
}

try {
  // ───────────────────── 폰 1: 보내기 → (운영자) → 받기 → 보이는 곳 → 백업
  await session('폰 1', async c => {
    await c.go('');
    await c.seed(base());
    await c.go('?face=local#home');

    await step('1. 개발 깃발 ?face=local 로 켜짐(꾸미기에 입구)', async () => {
      await c.nav('wardrobe');
      await c.wait(`Boolean(document.querySelector('[data-control=face-entry]'))`, '꾸미기 입구');
      await c.shot('01-꾸미기-입구');
    });

    await step('1. 이상한 경우: 그림이 아닌 파일·아주 작은 그림은 막고 알린다', async () => {
      await sendFlow(c, join(IN, 'notimage.jpg'));
      await c.wait(`document.querySelector('#screen').innerText.includes(${JSON.stringify(T.photoBad)})`, '열지 못함 안내');
      await c.setFile('[data-control=face-pick]', join(IN, 'tiny.jpg'));
      await c.wait(`document.querySelector('#screen').innerText.includes(${JSON.stringify(T.photoSmall)})`, '작음 안내');
      expect(photos().length === 0, '문지기에 사진이 들어가면 안 됨');
    });

    await step('1. 이상한 경우: 보내는 순간 연결 끊김 → 안내, 문지기에 없음, 다시 보내면 됨', async () => {
      await c.setFile('[data-control=face-pick]', join(IN, 'photo.jpg'));
      await c.wait(`(${findControl})(${JSON.stringify(T.send)}, 'body', false)`, '확인 화면');
      await c.goOffline(true);
      await c.click(T.send);
      await c.wait(`document.querySelector('#screen').innerText.includes(${JSON.stringify(T.sendFail.offline)})`, '연결 실패 안내');
      expect(photos().length === 0, '문지기에 사진이 있으면 안 됨');
      await c.shot('02-보내기-연결끊김');
      await c.goOffline(false);
    });

    await step('1. 사진 보내기 → 문지기에 한 장(코드 원문 아닌 이름, 인물·체형·동의 판)', async () => {
      await c.click(T.send);
      await c.wait(`document.querySelector('#screen').innerText.includes(${JSON.stringify(T.sentHead)})`, '보낸 화면');
      await c.shot('03-보냄');
      const f = await c.faceState();
      myKey = f.key;
      expect(myKey?.length === 32, '코드가 만들어져야 함');
      const list = await op.list();
      expect(list.length === 1, `사진 ${list.length}장`);
      expect(list[0].person === PERSON && list[0].body === 'round' && list[0].consent === '1', '메타: ' + JSON.stringify(list[0]));
      expect(!photos()[0].includes(myKey), '보관함 이름에 코드 원문');
      expect(f.request && !f.ready, '보낸 표시');
      return `${(list[0].bytes / 1024).toFixed(0)}KB`;
    });

    await step('6. 하루 두 번 보내기 → 막힘(문지기 429), 앱은 "오늘은 이미" 안내', async () => {
      // 화면에서는 기다리는 중에 보내기 단추가 없다. 같은 코드로 앱 함수를 바로 불러 본다(다른 창·두 번 누름 흉내)
      const r = await c.page.eval(`(async () => {
        const f = await import('./core/face.js');
        const b = new Uint8Array(4000); b.set([0xff,0xd8,0xff,0xe0]);
        return f.sendPhoto(window.runee.store, b, { consent: { agree: true, adult: true, own: true } });
      })()`);
      expect(!r.ok && r.reason === 'busy', JSON.stringify(r));
      expect(photos().length === 1, '사진은 그대로 한 장');
      await c.nav('face');
      expect((await c.text()).includes(T.entryWaiting), '기다림 글');
      expect(!(await c.has(T.entry)), '기다리는 동안 새로 보내기 단추 없음');
      return T.sendFail.busy;
    });

    await step('2. 운영자 pull → 사진·주문서, push(앞 방 묶음 복사본), drop, clean', async () => {
      const got = await op.pull();
      expect(got.length === 1, 'pull ' + got.length);
      const id = got[0].id;
      const order = JSON.parse(await readFile(join(work, id, 'order.json'), 'utf8'));
      expect(order.person === PERSON && order.bodyType === 'round', '주문서');
      const ph = await readFile(join(work, id, 'photo.jpg'));
      expect(ph[0] === 0xff && ph[1] === 0xd8, 'JPEG');
      expect((await op.pull()).length === 1, '그림 없는 사진은 다시 pull 대상');   // 같은 폴더에 다시 써도 괜찮다
      const pushed = await op.push(id, join(IN, 'test-asperm.face'));
      expect(pushed.ok && pushed.bytes > 3e6, JSON.stringify(pushed));
      expect((await op.pull()).length === 0, '그림이 있으면 pull 대상 아님');
      await op.drop(id);
      expect(photos().length === 0, '문지기 사진 지워짐');
      await stat(join(work, id, 'photo.jpg')).then(() => { throw new Error('PC 사진 남음'); }, () => {});
      await op.clean(id);
      await stat(join(work, id)).then(() => { throw new Error('처리 폴더 남음'); }, () => {});
      return `${(pushed.bytes / 1048576).toFixed(1)}MB`;
    });

    await step('3. 앱을 다시 열면 선물함에 한 줄(홈 선물 점)', async () => {
      await c.reload();
      await c.wait(`(window.runee.store.get('face') ?? null)?.ready?.sha?.length === 64`, '그림 있음 표시');
      await c.nav('inbox');
      await c.wait(`Boolean(document.querySelector('[data-entry=face]'))`, '선물함 한 줄');
      await c.shot('04-선물함');
    });

    await step('3. 받기 → 입힘(홈·꾸미기·성장에 닮은 그림)', async () => {
      await c.page.eval(`document.querySelector('[data-control=face-receive]').click()`);
      await c.wait(`(window.runee.store.get('face') ?? null)?.wear === true`, '입음', 30_000);
      await c.wait(`!document.querySelector('[data-entry=face]')`, '선물함 줄 사라짐');
      const out = [];
      for (const r of ['home', 'wardrobe', 'growth']) {
        await c.nav(r);
        const v = await c.shown();
        out.push(`${r} 닮은 ${v.blob}/기본 ${v.base}`);
        await c.shot('05-입음-' + r);
        expect(v.blob > 0, `${r}에 닮은 그림 없음 ${JSON.stringify(v)}`);
        expect(v.base === 0, `${r}에 기본 인물 그림이 섞임 ${JSON.stringify(v)}`);
      }
      return out.join(', ');
    });

    await step('3. 대결·인증: 내 러너는 닮은 그림, 친구 코드·대결 상대는 기본 인물', async () => {
      const r = await c.page.eval(`(async () => {
        const ctx = window.runee.ctx, ch = ctx.store.get('character');
        const rc = await import('./core/runner-code.js');
        const C = ctx.character;
        const mine = C.figureSrc(ch, 'run'), cuts = C.runCutsOf?.(ch) ?? null;
        const code = rc.makeCode({ kind: 'd', name: ch.name, look: ch.look, outfit: ch.outfit, bodyType: ch.bodyType, stage: ch.stage });
        const parsed = rc.parseCode(code);
        const d = parsed.data;
        // 친구 사본(core/friends.js add)과 같은 꼴
        const friend = { id: 'f1', name: d.name, look: { person: d.person, hairColor: d.hairColor, eyewear: d.eyewear }, outfit: d.outfit, bodyType: d.bodyType, stage: d.stage };
        const otherSrc = C.figureSrc(friend, 'run');
        return { mine, cuts, codeHasFace: code.includes(ch.look.myFace) || JSON.stringify(d).includes(ch.look.myFace), otherSrc };
      })()`);
      note('대결·인증 확인: ' + JSON.stringify(r));
      expect(String(r.mine).startsWith('blob:'), '내 러너 그림이 닮은 그림이 아님 ' + r.mine);
      expect(!r.codeHasFace, '러너 코드에 그림 id가 들어감');
      expect(r.otherSrc && !String(r.otherSrc).startsWith('blob:'), '친구 코드 러너가 닮은 그림 ' + r.otherSrc);
      return '내 그림 blob, 상대 ' + String(r.otherSrc).split('/').pop();
    });

    await step('3. 대결 화면(출전·관전): 내 러너가 닮은 그림으로 그려짐', async () => {
      await c.nav('contests');
      await c.page.eval(`window.__drawn = []`);
      await c.click('대결 보기', '#screen');
      await c.route('battle');
      await new Promise(r => setTimeout(r, 1500));
      const a = await c.shown();
      await c.shot('05-입음-대결출전');
      let b = null;
      if (await c.has('작전 고르기')) {
        await c.click('작전 고르기');
        await c.page.eval(`document.querySelector('[aria-label="작전"] button')?.click()`);
        await c.page.eval(`window.__drawn = []`);
        await c.click('출발');
        await new Promise(r => setTimeout(r, 2500));
        b = await c.shown();
        await c.shot('05-입음-대결관전');
        if (await c.has('결과 바로 보기')) await c.click('결과 바로 보기');
      }
      expect(a.blob > 0 || b?.blob > 0, '대결 화면에 닮은 그림 없음 ' + JSON.stringify({ a, b }));
      expect(!(a.base > 0) && !(b?.base > 0), '대결 화면에 내 기본 인물 그림이 섞임 ' + JSON.stringify({ a, b }));
      return `출전 닮은 ${a.blob}, 관전 닮은 ${b?.blob ?? '-'}`;
    });

    await step('3. 인증 카드: 닮은 그림으로 그려짐', async () => {
      await c.nav('run');
      await c.page.eval(`[...document.querySelectorAll('dialog[open] button, .rn-sheet button')].find(b => b.textContent.trim() === '닫기')?.click()`);
      await c.page.eval(`window.__drawn = []`);
      await c.click('인증 만들기', '#screen', 15_000);
      await c.route('share');
      await c.wait(`(() => { const later = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === '나중에' && b.getClientRects().length); if (later) { later.click(); return false; } return (window.__drawn || []).some(s => s.startsWith('blob:')) || false; })()`, '인증 카드에 닮은 그림', 25_000);
      await new Promise(r => setTimeout(r, 1500));
      const v = await c.shown();
      await c.shot('05-입음-인증');
      expect(v.base === 0, '인증 카드에 내 기본 인물 그림이 섞임 ' + JSON.stringify(v));
      return `닮은 ${v.blob}`;
    });

    await step('4. 설정 › 내 그림 코드 보기(보관함 이름 아닌 4자씩 코드)', async () => {
      await c.nav('settings');
      await c.click(T.codeShow);
      await c.wait(`Boolean(document.querySelector('[data-face-code]'))`, '코드 창');
      const shownCode = await c.page.eval(`document.querySelector('[data-face-code]').textContent`);
      expect(shownCode.replace(/-/g, '') === myKey, '보이는 코드가 저장된 코드와 다름');
      await c.shot('06-내그림코드');
      await c.click(T.close);
    });

    await step('4. 백업 파일 만들기(코드 포함, 그림 바이트는 없음)', async () => {
      backupJson = await c.page.eval(`(async () => JSON.stringify((await import('./core/backup.js')).makeBackup(window.runee.store, { includeRoute: false })))()`);
      const b = JSON.parse(backupJson);
      const fs = JSON.stringify(b).includes(myKey);
      expect(fs, '백업에 코드 없음');
      expect(backupJson.length < 200_000, '백업이 너무 큼(그림이 들어갔나) ' + backupJson.length);
      await writeFile(join(work, 'backup.json'), backupJson);
      return `${(backupJson.length / 1024).toFixed(0)}KB`;
    });
  });

  // ───────────────────── 폰 2: 빈 저장소 → 백업 되살리기 → 다시 받기
  await session('폰 2(백업으로 옮김)', async c => {
    await c.go('');
    await c.seed({ ...base(), character: { ...character(), look: { person: 'slim-as-perm', hairColor: 'black', eyewear: null }, bodyType: 'slim' } });
    await c.go('?face=local#settings');
    await step('4. 새 폰: 백업 불러오기 → 바꾸기', async () => {
      await c.nav('settings');
      const { result } = await c.page.send('Runtime.evaluate', { expression: `[...document.querySelectorAll('input[type=file]')].find(i => (i.accept || '').includes('json'))` });
      expect(result.objectId, '백업 입력칸 없음');
      await c.page.send('DOM.setFileInputFiles', { files: [join(work, 'backup.json')], objectId: result.objectId });
      await c.click('바꾸기', 'body', 15_000);
      await c.wait(`(window.runee.store.get('face') ?? null)?.key === ${JSON.stringify(myKey)}`, '코드 되살림', 20_000);
    });
    await step('4. 되살린 폰: 선물함 줄(이 폰에 그림 없어 다시 받아요) → 받기(한 번은 연결 끊김) → 입음', async () => {
      await c.wait(`(window.runee.store.get('face') ?? null)?.ready?.sha?.length === 64 && (window.runee.store.get('face') ?? null)?.art?.missing === true`, '다시 받을 표시', 20_000);
      await c.nav('inbox');
      await c.wait(`Boolean(document.querySelector('[data-entry=face]'))`, '선물함 한 줄');
      const t = await c.text();
      await c.shot('07-새폰-선물함');
      // 받기를 누르는 순간 연결이 끊김 → 안내, 그림 안 들어감, 줄은 남음
      await c.goOffline(true);
      await c.page.eval(`document.querySelector('[data-control=face-receive]').click()`);
      await c.wait(`document.body.innerText.includes(${JSON.stringify(T.receiveFail.offline)})`, '받기 연결 실패 안내', 15_000);
      expect((await c.faceState()).art?.missing === true, '연결 실패인데 그림 표시가 바뀜');
      await c.goOffline(false);
      await c.wait(`Boolean(document.querySelector('[data-control=face-receive]')) && !document.querySelector('[data-control=face-receive]').disabled`, '받기 단추 다시');
      await c.page.eval(`document.querySelector('[data-control=face-receive]').click()`);
      await c.wait(`(() => { const f = (window.runee.store.get('face') ?? null); return f?.wear === true && f?.art && !f.art.missing; })()`, '다시 받아 입음', 30_000);
      await c.nav('home');
      const v = await c.shown();
      expect(v.blob > 0, '홈에 닮은 그림 없음 ' + JSON.stringify(v));
      await c.shot('08-새폰-홈');
      return t.includes(T.inboxAgain) ? '"다시 받아요" 글 보임' : '"다시 받아요" 글 없음';
    });
    await step('4. 되살린 폰을 다시 열어도 그림이 남음(저장소에서 다시 읽기)', async () => {
      await c.reload();
      await c.nav('home');
      await c.wait(`(window.__drawn || []).some(s => s.startsWith('blob:'))`, '다시 열어도 닮은 그림', 15_000);
    });
  });

  // ───────────────────── 폰 3: 백업 없이 "코드로 되찾기" → 받기 → 지우기
  await session('폰 3(코드로 되찾기·지우기)', async c => {
    await c.go('');
    await c.seed(base());
    await c.go('?face=local#settings');
    await step('6. 다른 사람 코드(맞는 꼴이지만 남의 것)로 되찾기 → 받을 그림 없음', async () => {
      const other = await c.page.eval(`(async () => (await import('./core/face-key.js')).makeKey())()`);
      await c.nav('settings');
      await c.click(T.restore);
      await c.page.eval(`(() => { const i = document.querySelector('[data-control=face-code-input]'); i.value = ${JSON.stringify(other)}; })()`);
      await c.click(T.restoreDo);
      await c.wait(`(window.runee.store.get('face') ?? null)?.checkedAt != null`, '물어봄');
      const f = await c.faceState();
      expect(!f.ready, '남의 코드로 그림이 보이면 안 됨');
      return '받을 그림 없음';
    });
    await step('6. 틀린 코드(한 글자 오타) → "코드가 맞지 않아요"', async () => {
      const bad = myKey.slice(0, 7) + (myKey[7] === 'A' ? 'B' : 'A') + myKey.slice(8);
      await c.click(T.restore);
      await c.page.eval(`(() => { const i = document.querySelector('[data-control=face-code-input]'); i.value = ${JSON.stringify(bad)}; })()`);
      await c.click(T.restoreDo);
      await c.wait(`document.body.innerText.includes(${JSON.stringify(T.restoreBad)})`, '오타 안내');
      await c.click(T.close);
    });
    await step('4. 코드로 되찾기(4자씩·소문자로 적어도) → 선물함 → 받기', async () => {
      const typed = myKey.toLowerCase().match(/.{4}/g).join(' ');
      await c.click(T.restore);
      await c.page.eval(`(() => { const i = document.querySelector('[data-control=face-code-input]'); i.value = ${JSON.stringify(typed)}; })()`);
      await c.click(T.restoreDo);
      await c.wait(`(window.runee.store.get('face') ?? null)?.ready?.sha?.length === 64`, '그림 있음', 15_000);
      await c.nav('inbox');
      await c.wait(`Boolean(document.querySelector('[data-entry=face]'))`, '선물함 한 줄');
      await c.page.eval(`document.querySelector('[data-control=face-receive]').click()`);
      await c.wait(`(window.runee.store.get('face') ?? null)?.wear === true`, '입음', 30_000);
    });
    await step('5. 지우기(연결 끊김) → 폰에서는 바로 지움, 문지기는 다음에 열 때', async () => {
      await c.goOffline(true);
      await c.nav('face');
      await c.click(T.remove);
      await c.click(T.removeYes);
      await c.wait(`document.body.innerText.includes(${JSON.stringify(T.removedLater)})`, '나중에 지움 안내');
      const f = await c.faceState(), ch = await c.charState();
      expect(!f.art && f.pendingDelete === true, '폰 그림 지움·나중 표시 ' + JSON.stringify(f));
      expect(!ch.look.myFace && ch.look.person === PERSON, '처음 고른 러너로 ' + JSON.stringify(ch.look));
      expect(results().length === 1, '문지기에는 아직 있음');
      const idb = await c.page.eval(`new Promise(r => { const q = indexedDB.open('runee-face', 1); q.onsuccess = () => { const t = q.result.transaction('files').objectStore('files').count(); t.onsuccess = () => r(t.result); }; })`);
      expect(idb === 0, '폰 저장소에 그림 ' + idb + '개 남음');
      await c.shot('09-지우기-연결끊김');
      await c.goOffline(false);
    });
    await step('6. (지우기가 문지기에 아직 안 갔을 때) 아주 큰 사진(6000×9000, 38MB) 보내기 → 옛 코드 먼저 지우고 새 코드로, 1024px로 줄여 보냄', async () => {
      await sendFlow(c, join(IN, 'huge.jpg'));
      await c.wait(`(${findControl})(${JSON.stringify(T.send)}, 'body', false)`, '확인 화면', 30_000);
      await c.click(T.send);
      await c.wait(`document.querySelector('#screen').innerText.includes(${JSON.stringify(T.sentHead)})`, '보낸 화면', 20_000);
      const list = await op.list();
      expect(list.length === 1 && list[0].bytes < 1.5 * 1048576, JSON.stringify(list));
      expect(results().length === 0, '옛 그림이 남음');
      const f = await c.faceState();
      expect(f.key && f.key !== myKey && f.pendingDelete === false, '새 코드로 보내야 함 ' + JSON.stringify({ pending: f.pendingDelete, same: f.key === myKey }));
      const id = list[0].id;
      const ph = new Uint8Array(await (await fetch(`${gate.url}/v1/admin/photo/${id}`, { headers: { Authorization: `Bearer ${gate.adminToken}` } })).arrayBuffer());
      // JPEG 크기 읽기(SOF0/2)
      let w = 0, h = 0;
      for (let i = 2; i < ph.length - 9;) { if (ph[i] !== 0xff) { i++; continue; } const m = ph[i + 1], len = ph[i + 2] * 256 + ph[i + 3]; if (m >= 0xc0 && m <= 0xc2) { h = ph[i + 5] * 256 + ph[i + 6]; w = ph[i + 7] * 256 + ph[i + 8]; break; } i += 2 + len; }
      expect(Math.max(w, h) === 1024, `긴 변 ${w}×${h}`);
      const exif = [...ph.subarray(0, 64)].map(b => String.fromCharCode(b)).join('').includes('Exif');
      expect(!exif, 'EXIF가 남음');
      return `${w}×${h}, ${(list[0].bytes / 1024).toFixed(0)}KB, EXIF 없음`;
    });
    await step('5. 다시 열어도 새로 보낸 사진은 그대로(지우기가 새 사진을 지우지 않음)', async () => {
      await c.reload();
      await new Promise(r => setTimeout(r, 1500));
      expect(results().length === 0 && photos().length === 1, '문지기 ' + [...gate.env.FACES.map.keys()]);
      const f = await c.faceState();
      expect(f.key && f.request && f.pendingDelete === false, '보낸 상태여야 함 ' + JSON.stringify(f));
      await c.nav('home');
      const v = await c.shown();
      expect(v.blob === 0, '닮은 그림이 남음');
      await c.shot('10-지운뒤-홈');
    });
    await step('6. 깨진 묶음: 운영자가 잘린 파일을 올리려 하면 도구가 막는다', async () => {
      const id = (await op.list())[0].id;
      const good = await readFile(join(IN, 'test-asperm.face'));
      const cut = join(work, 'cut.face');
      await writeFile(cut, good.subarray(0, Math.floor(good.length * 0.6)));
      let blocked = null;
      try { await op.push(id, cut, undefined, { people: PEOPLE }); } catch (e) { blocked = e.message; }
      expect(blocked, '잘린 묶음이 올라감');
      expect(results().length === 0, '문지기에 올라가면 안 됨');
      return blocked;
    });
    await step('6. 깨진 묶음이 문지기에 있어도(도구를 거치지 않음) 앱은 넣지 않고 알린다', async () => {
      const id = (await op.list())[0].id;
      const good = await readFile(join(IN, 'test-asperm.face'));
      const bad = Uint8Array.from(good); bad[bad.length - 5000] ^= 0xff;   // 그림 바이트 하나를 바꿈(머리말은 멀쩡)
      const r = await fetch(`${gate.url}/v1/admin/result/${id}`, { method: 'PUT', body: bad, headers: { Authorization: `Bearer ${gate.adminToken}`, 'X-Runee-Version': 'bad01' } });
      expect(r.ok, '문지기 PUT');
      await c.page.eval(`window.runee.store.set('face', { ...window.runee.store.get('face'), checkedAt: null })`);   // 3시간에 한 번만 묻는 규칙을 건너뜀(시간이 지난 셈)
      await c.reload();
      await c.wait(`(window.runee.store.get('face') ?? null)?.ready != null`, '그림 있음 표시', 15_000);
      await c.nav('inbox');
      await c.wait(`Boolean(document.querySelector('[data-control=face-receive]'))`, '받기 단추');
      await c.page.eval(`document.querySelector('[data-control=face-receive]').click()`);
      await c.wait(`document.body.innerText.includes(${JSON.stringify(T.receiveFail.broken)})`, '깨짐 안내', 20_000);
      const f = await c.faceState();
      expect(!f.art && !f.wear, '깨진 그림이 들어감');
      await c.shot('11-깨진묶음');
    });
    await step('6. 다른 사람 그림 묶음(다른 인물 f-slim-pixie)을 받으면 그 인물로 입고, 벗으면 돌아옴', async () => {
      const id = (await op.list())[0].id;
      let blocked = null;
      try { await op.push(id, join(IN, 'test-hippie.face'), undefined, { people: PEOPLE }); } catch (e) { blocked = e.message; }
      expect(blocked && /달라요/.test(blocked), '이 사람이 고른 몸과 다른 묶음이 --force 없이 올라감');
      await op.push(id, join(IN, 'test-hippie.face'), undefined, { people: PEOPLE, force: true });
      await c.page.eval(`window.runee.store.set('face', { ...window.runee.store.get('face'), checkedAt: null })`);
      await c.reload();
      await c.nav('inbox');
      await c.wait(`Boolean(document.querySelector('[data-control=face-receive]'))`, '받기 단추', 15_000);
      await c.page.eval(`document.querySelector('[data-control=face-receive]').click()`);
      await c.wait(`(window.runee.store.get('face') ?? null)?.wear === true`, '입음', 30_000);
      const ch = await c.charState();
      expect(ch.look.person === 'f-slim-pixie', '인물 ' + ch.look.person);
      await c.nav('face');
      await c.click(T.unwear);
      await c.wait(`(window.runee.store.get('character') ?? null).look.person === ${JSON.stringify(PERSON)}`, '원래 인물');
      return '입으면 f-slim-pixie, 벗으면 ' + PERSON;
    });
    await step('6. 문지기 직접 두드리기: 코드 없이·운영자 길에 이용자 코드·틀린 비밀값·이상한 id', async () => {
      const key = (await c.faceState()).key;
      const s = async (path, init = {}) => (await fetch(gate.url + path, init)).status;
      const out = {
        noKey: await s('/v1/result/pack'),
        badKey: await s('/v1/result/pack', { headers: { Authorization: 'Runee-Face ' + 'A'.repeat(32) } }),
        userOnAdmin: await s('/v1/admin/photos', { headers: { Authorization: 'Runee-Face ' + key } }),
        bearerUserKey: await s('/v1/admin/photos', { headers: { Authorization: 'Bearer ' + key } }),
        wrongAdmin: await s('/v1/admin/photos', { headers: { Authorization: 'Bearer ' + 'x'.repeat(48) } }),
        traversal: await s('/v1/admin/photo/..%2Fresult%2Fabc', { headers: { Authorization: 'Bearer ' + gate.adminToken } }),
        otherKeyPack: await s('/v1/result/pack', { headers: { Authorization: 'Runee-Face ' + (await c.page.eval(`(async () => (await import('./core/face-key.js')).makeKey())()`)) } }),
      };
      expect(out.noKey === 401 && out.badKey === 401 && out.userOnAdmin === 401 && out.bearerUserKey === 401 && out.wrongAdmin === 401 && out.traversal === 400 && out.otherKeyPack === 404, JSON.stringify(out));
      return JSON.stringify(out);
    });
    await step('5. 사진 7일 자동 삭제: 시험 문지기도 7일 지난 사진을 지운다(그림은 남김)', async () => {
      const k = photos()[0];
      expect(k, '사진이 있어야 함');
      gate.env.FACES.map.get(k).uploaded = new Date(Date.now() - 8 * DAY);
      const n = await gate.sweep();
      expect(n === 1 && photos().length === 0 && results().length === 1, `지운 ${n}, 사진 ${photos().length}, 그림 ${results().length}`);
      await c.reload();
      const f = await c.faceState();
      expect(f.key && (f.ready || f.art), '그림은 그대로 받을 수 있음');
      return '8일 전 사진 1장 지움';
    });
    await step('5. 지우기(연결 됨) → 양쪽에서 없어짐, 처음 고른 러너', async () => {
      await c.nav('face');
      await c.click(T.remove);
      await c.click(T.removeYes);
      await c.wait(`document.body.innerText.includes(${JSON.stringify(T.removed)})`, '지움 안내');
      expect(gate.env.FACES.map.size === 0, '문지기에 남음 ' + [...gate.env.FACES.map.keys()]);
      const ch = await c.charState();
      expect(!ch.look.myFace && ch.look.person === PERSON, JSON.stringify(ch.look));
    });
  });
} finally {
  await gate.close();
  await rm(work, { recursive: true, force: true });
}

const fails = rows.filter(r => !r.ok);
const md = [
  '# 닮은 러너 끝까지 흐름 점검', '', `- 때: ${new Date().toISOString()}`, `- 통과 ${rows.length - fails.length} / 실패 ${fails.length}`, '',
  '| 단계 | 결과 | 메모 |', '|---|---|---|',
  ...rows.map(r => `| ${r.name} | ${r.ok ? '통과' : '**실패**'} | ${String(r.info).replace(/\|/g, '/').slice(0, 300)} |`),
  '', '## 관찰', ...notes.map(n => '- ' + n),
].join('\n');
await writeFile(join(outDir, '최근.md'), md);
console.log(`\n통과 ${rows.length - fails.length} / 실패 ${fails.length} → ${join(outDir, '최근.md')}`);
process.exitCode = fails.length ? 1 : 0;
