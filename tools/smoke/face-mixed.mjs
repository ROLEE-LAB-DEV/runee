// 닮은 러너 "섞은 안" 앱 스모크 (2026-12-18, briefs/개발-닮은러너-섞은안-앱연결.md)
//   개발 화면(?face=1, 문지기 없음 = 시범 "그림 파일 가져오기" 길)에서 한 바퀴:
//   사진 머리 묶음(미리보기 6장 포함) 넣기 → 입음 → 꾸미기에서 머리색 4색·"내 머리색"·안경 → 머리 고르기 7칸 → 안 그린 머리 신청
//   → 그 머리 묶음 넣기(신청 거둠·그 머리로 입음) → 사진 머리로 되돌리기 → 다시 열기(저장 유지) → 백업으로 새 폰(그림 없음 → 다시 넣기)
//   → 머리 하나 지우기 → 전체 지우기(처음 러너).
//   node tools/smoke/face-mixed.mjs                 앱 안 기본 러너 그림으로 만든 시험 묶음(사람 얼굴 없음). 캡처: briefs/개발-닮은러너-섞은안-앱연결-그림/
//   node tools/smoke/face-mixed.mjs --real friend1  3차 시험 묶음(tools/face/work/<폴더>, git 밖). 캡처: tools/face/work/_앱스모크/<폴더>/ (git 밖)
//   캡처는 캐릭터 그림·머리 고르기 칸만 담는다(사진은 앱 어디에도 없다). 크롬은 browser.mjs가 확장 끄기·임시 프로필로 띄우고 지운다.
import { mkdir, writeFile, readFile, readdir, mkdtemp, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { until, withBrowser } from './browser.mjs';
import { findControl } from './flow.mjs';
import { FACE as T } from '../../app/copy/face.js';
import { makeFacePack, readFacePack } from '../../app/character/face-pack.js';
import { statsOf, glassesBox } from '../../app/character/whole.js';
import { PEOPLE } from '../../app/character/whole-data.js';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const { values } = parseArgs({ options: { real: { type: 'string' }, out: { type: 'string' } } });
const REAL = values.real ?? null;
if (REAL && !/^[a-z0-9-]+$/.test(REAL)) throw new Error('--real 은 tools/face/work 아래 폴더 이름');
const outDir = values.out ? resolve(values.out) : REAL ? join(repo, 'tools/face/work/_앱스모크', REAL) : join(repo, 'briefs/개발-닮은러너-섞은안-앱연결-그림');
await mkdir(outDir, { recursive: true });
const tmp = await mkdtemp(join(tmpdir(), 'runee-face-mixed-'));
const sha = async b => createHash('sha256').update(b).digest('hex');
const WHOLE = join(repo, 'app/assets/character/whole');
const PREVIEW_HAIRS = ['two-block', 'dandy', 'side-part', 'short-curly', 'as-perm', 'half-bun'];

const rows = [];
const step = async (name, fn) => {
  try { const r = await fn(); rows.push({ name, ok: true, info: r ?? '' }); console.log(`통과 · ${name}${r ? ' · ' + r : ''}`); }
  catch (e) { rows.push({ name, ok: false, info: e.message }); console.log(`실패 · ${name} · ${e.message}`); }
};
const expect = (cond, msg) => { if (!cond) throw new Error(msg); };

// ── 시험 묶음 ─────────────────────────────
/** 앱 안 러너(src) 그림을 받는 몸(person) 이름으로 바꿔 묶는다: 9단계 서기·달리기 + 작은 그림·지도·안경 층, 머리 기준값·안경 자리 */
async function synthPack(src, person, faceId, hair, previews = []) {
  const files = [], stats = {}, glasses = {};
  for (let s = 1; s <= 9; s++) for (const pose of ['stand', 'run']) {
    const from = `${src}-L${s}-${pose}`, to = `${person}-L${s}-${pose}`;
    for (const tail of ['', '-s', '-mask', '-glasses']) {
      const b = await readFile(join(WHOLE, `${from}${tail}.webp`)).catch(() => null);
      if (b) files.push({ n: `whole/${to}${tail}.webp`, bytes: new Uint8Array(b) });
    }
    if (statsOf(from)) stats[to] = statsOf(from);
    if (glassesBox(from)) glasses[to] = glassesBox(from);
  }
  return makeFacePack(faceId, 'v' + faceId.slice(-4), { person, bodyType: PEOPLE[person].bodyType, made: '2026-12-18', hair, stats, glasses }, [...files, ...previews], sha);
}
/** 머리 미리보기 흉내: 그 머리 러너의 서기 그림에서 머리·어깨를 384px JPEG로 */
function synthPreviews(build = 'slim') {
  const dir = join(tmp, 'preview');
  const jobs = PREVIEW_HAIRS.map(h => [h, join(WHOLE, `${build}-${h}-L1-stand.webp`), glassesBox(`${build}-${h}-L1-stand`)]);
  const code = `import sys,json,os
from PIL import Image
d=sys.argv[1]; os.makedirs(d,exist_ok=True)
for h,p,b in json.loads(sys.argv[2]):
    im=Image.open(p).convert('RGBA'); s=im.height/1080; x,y,w,hh=[v*s for v in b]
    cx,cy=x+w/2,y+hh/2-0.2*w; r=1.6*w
    c=im.crop((int(cx-r),int(cy-r),int(cx+r),int(cy+r))); bg=Image.new('RGB',c.size,(241,237,229)); bg.paste(c,(0,0),c)
    bg.resize((384,384),Image.LANCZOS).save(os.path.join(d,h+'.jpg'),quality=85)`;
  const r = spawnSync('python', ['-I', '-c', code, dir, JSON.stringify(jobs)], { encoding: 'utf8' });
  if (r.status) throw new Error('미리보기 흉내 만들기 실패: ' + r.stderr);
  return Promise.all(PREVIEW_HAIRS.map(async h => ({ n: `preview/${h}.jpg`, bytes: new Uint8Array(await readFile(join(dir, h + '.jpg'))) })));
}
let PERSON, photoFile, hairFile, HAIR;
if (REAL) {
  const op = await import('../face/face.mjs');
  const base = join(repo, 'tools/face/work', REAL);
  const face = (await readdir(base)).find(n => n.endsWith('.face'));
  const raw = new Uint8Array(await readFile(join(base, face)));
  const withPv = (await op.addPreviews(raw, base, PEOPLE)) ?? raw;   // 3차 묶음에는 미리보기가 없다 → preview/ 를 실은 사본(원본은 그대로)
  photoFile = join(tmp, 'photo.face'); await writeFile(photoFile, withPv);
  const sib = (await readdir(join(repo, 'tools/face/work'))).find(n => n.startsWith(REAL + '-h-') && n !== REAL + '-h-short-up' && n !== REAL + '-h-ponytail');
  const hd = join(repo, 'tools/face/work', sib);
  hairFile = join(hd, (await readdir(hd)).find(n => n.endsWith('.face')));
  const r = readFacePack(withPv, PEOPLE), r2 = readFacePack(new Uint8Array(await readFile(hairFile)), PEOPLE);
  PERSON = r.meta.person; HAIR = r2.meta.hair;
} else {
  PERSON = 'slim-buzz'; HAIR = 'side-part';
  photoFile = join(tmp, 'photo.face'); hairFile = join(tmp, 'side-part.face');
  await writeFile(photoFile, await synthPack('slim-dandy', PERSON, 'fsmoke0001', 'photo', await synthPreviews()));
  await writeFile(hairFile, await synthPack('slim-side-part', PERSON, 'fsmoke0002', 'side-part'));
}
const pk = readFacePack(new Uint8Array(await readFile(photoFile)), PEOPLE);
console.log(`묶음: 인물 ${PERSON}, 사진 머리 ${pk.files.length}장 + 미리보기 ${pk.previews.length}장, 고른 머리 ${HAIR}`);

// ── 브라우저 ─────────────────────────────
const iso = t => new Date(t).toISOString();
const now0 = Date.now(), DAY = 86_400_000;
const seedState = {
  app: { onboarded: true, storeVersion: 3, introSeen: true },
  profile: { joinedAt: iso(now0 - 20 * DAY), birthDate: '1994-05-02', growth: { start: { cardio: 1, tempo: 1, endurance: 1, sprint: 1, legs: 1 } } },
  character: { id: 'me', name: '민준', bodyType: PEOPLE[PERSON].bodyType, stage: 3, outfit: 'basic', look: { person: PERSON, hairColor: 'black', eyewear: null }, equipped: {} },
  settings: { sound: false, vibration: false }, wallet: { sweat: 0, materials: {} }, inventory: [], history: [],
  runs: [0, 2, 4].map(d => ({ id: 'r' + d, startedAt: iso(now0 - d * DAY - 3600_000), durationSec: 1980, distanceM: 5200, source: 'health', applied: true })),
};

await withBrowser(repo, 412, 915, new AbortController().signal, async (page, _b, url) => {
  await Promise.all([page.send('Page.enable'), page.send('Runtime.enable'), page.send('DOM.enable')]);
  const errors = [];
  page.onEvent = (m, p) => {
    if (m === 'Runtime.exceptionThrown') errors.push(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text);
    if (m === 'Runtime.consoleAPICalled' && p.type === 'error') errors.push(p.args.map(a => a.value ?? a.description).join(' '));
  };
  const ev = e => page.eval(e);
  const wait = (e, d, t = 15_000) => until(async () => { try { return await ev(e); } catch (x) { if (!/context was destroyed|Cannot find context/i.test(x.message)) throw x; return false; } }, d, t);
  const click = (label, scope = 'body') => wait(`(${findControl})(${JSON.stringify(label)}, ${JSON.stringify(scope)}, true)`, `‘${label}’ 버튼`);
  const clickSel = sel => wait(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return false; b.click(); return true; })()`, sel);
  const ready = () => wait('Boolean(window.runee?.ctx?.engine)', '앱 초기화', 25_000);
  const route = id => wait(`document.body?.dataset.route === ${JSON.stringify(id)} && Boolean(document.querySelector('#screen .rn-mount > *'))`, id + ' 화면', 20_000);
  const nav = async id => { await ev(`window.runee.navigate(${JSON.stringify(id)})`); await route(id); await new Promise(r => setTimeout(r, 700)); };
  const reload = async () => { const b = await ev('performance.timeOrigin'); await page.send('Page.reload'); await wait(`performance.timeOrigin !== ${b} && Boolean(window.runee?.ctx?.engine)`, '다시 읽기', 25_000); };
  const faceState = () => ev(`window.runee.store.get('face') ?? null`);
  const look = () => ev(`window.runee.store.get('character').look`);
  const resolved = (pose = 'stand') => ev(`(() => { const r = window.runee.ctx.character.resolve(window.runee.store.get('character'), ${JSON.stringify(pose)});
    return { face: !!r.face, src: r.src, hairColor: r.hairColor, glasses: r.glasses, box: r.faceGlasses?.box ?? null, stats: r.tintStats ?? null }; })()`);
  const setFile = async (sel, path) => {
    const { result } = await page.send('Runtime.evaluate', { expression: `document.querySelector(${JSON.stringify(sel)})` });
    if (!result.objectId) throw new Error(sel + ' 입력칸 없음');
    await page.send('DOM.setFileInputFiles', { files: [path], objectId: result.objectId });
  };
  /** 요소만 찍는다(캐릭터·머리 칸). 사진은 앱 어디에도 없다 */
  const shotEl = async (sel, name) => {
    await new Promise(r => setTimeout(r, 900));
    const box = await ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()`);
    if (!box) throw new Error(sel + ' 없음');
    await new Promise(r => setTimeout(r, 300));
    const b2 = await ev(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: r.x, y: r.y + scrollY, width: r.width, height: r.height }; })()`);
    const { data } = await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 82, captureBeyondViewport: true, clip: { ...b2, scale: 1 } });
    await writeFile(join(outDir, name + '.jpg'), Buffer.from(data, 'base64'));
  };
  const toastSeen = t => wait(`document.body.innerText.includes(${JSON.stringify(t)})`, `알림 ‘${t}’`);
  const importPack = async file => { await nav('face'); await setFile('[data-control="face-import"]', file); await toastSeen(T.importDone); await new Promise(r => setTimeout(r, 500)); };

  await page.send('Page.navigate', { url: url + '?face=1' });
  await ready();
  await ev(`(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('runee.')) localStorage.removeItem(k);
    const s = ${JSON.stringify(seedState)}; for (const [k, v] of Object.entries(s)) localStorage.setItem('runee.v1.' + k, JSON.stringify(v));
    localStorage.setItem('runee.v1.dev', JSON.stringify({ face: true })); })()`);
  await reload();

  await step('1. 사진 머리 묶음(미리보기 포함) 가져오기 → 입음', async () => {
    await importPack(photoFile);
    const f = await faceState();
    expect(f.wear && f.hair === 'photo', '입음·사진 머리 ' + JSON.stringify({ wear: f.wear, hair: f.hair }));
    expect(f.previews?.hairs?.length === 6, '미리보기 6장 ' + f.previews?.hairs?.length);
    const r = await resolved();
    expect(r.face && r.src.startsWith('blob:'), '내 러너가 묶음 그림');
    return `미리보기 ${f.previews.hairs.join(',')}`;
  });
  await step('2. 꾸미기 모습: "검정" 칸이 "내 머리색"으로, 머리색 4색이 칠해짐(기준값은 묶음 것)', async () => {
    await nav('wardrobe');
    await clickSel('[data-choice="look"]');
    await wait(`Boolean(document.querySelector('[data-control="hairColor-black"]'))`, '머리색 칸');
    const label = await ev(`document.querySelector('[data-control="hairColor-black"]').textContent.trim()`);
    expect(label.includes(T.myHairColor), '"내 머리색" 글: ' + label);
    await shotEl('.rn-wardrobe__stage', '1-입음-내머리색');
    const out = [];
    for (const c of ['brown', 'ash', 'gray']) {
      await clickSel(`[data-control="hairColor-${c}"]`);
      await wait(`window.runee.store.get('character').look.hairColor === ${JSON.stringify(c)}`, c);
      const r = await resolved();
      expect(r.hairColor === c && r.stats, `${c} 칠하기·기준값 ${JSON.stringify(r)}`);
      await shotEl('.rn-wardrobe__stage', '2-머리색-' + c);
      out.push(`${c} L${r.stats[0]}`);
    }
    return out.join(' · ');
  });
  await step('3. 안경 끼기: 묶음 안경 층·자리로(서기·달리기)', async () => {
    const choices = await ev(`[...document.querySelectorAll('[data-control^="eyewear-"]')].map(b => b.dataset.control)`);
    const on = choices.find(c => /glasses/.test(c));
    expect(on, '안경 칸 ' + choices.join(','));
    await clickSel(`[data-control="${on}"]`);
    await wait(`window.runee.store.get('character').look.eyewear === 'glasses'`, '안경');
    const st = await resolved('stand'), rn = await resolved('run');
    expect(st.glasses && st.box, '서기 안경 ' + JSON.stringify(st));
    await shotEl('.rn-wardrobe__stage', '3-안경-서기');
    await clickSel('.rn-wardrobe__poses [data-choice="run"]');
    await shotEl('.rn-wardrobe__stage', '3-안경-달리기');
    await clickSel('.rn-wardrobe__poses [data-choice="stand"]');
    return `서기 자리 ${st.box.join(',')} · 달리기 ${rn.glasses ? rn.box.join(',') : '층 없음 → 안경 없이'}`;
  });
  await step('4. 머리 고르기: 사진 머리 + 미리보기 6칸, 설명 한 줄', async () => {
    await nav('face');
    await click(T.hairOpen);
    await wait(`document.querySelectorAll('.rn-face__hair').length === 7`, '머리 칸 7개');
    const lines = await ev(`[...document.querySelectorAll('.rn-face__hairs p.rn-sub')].length`);
    expect(lines === 1, '설명 ' + lines + '줄');
    // 사진 머리 칸: 얼굴 둘레를 잘라 그린 칸(안경 자리가 있을 때) 또는 그림 배경 칸. 빈 칸이면 안 된다
    await wait(`(() => { const t = document.querySelector('[data-control="face-hair-photo"] .rn-face__hair-pic'); if (!t) return false;
      if (t.tagName !== 'CANVAS') return t.style.backgroundImage.includes('url');
      const d = t.getContext('2d').getImageData(0, 0, t.width, t.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++; return n > d.length / 4 * 0.1; })()`, '사진 머리 칸 그림');
    const kind = await ev(`document.querySelector('[data-control="face-hair-photo"] .rn-face__hair-pic').tagName`);
    await shotEl('.rn-face__hairs', '4-머리고르기');
    return '7칸 · 사진 머리 칸 ' + (kind === 'CANVAS' ? '얼굴 둘레 잘라 그림' : '그림 배경');
  });
  await step(`5. 안 그린 머리(${HAIR}) 누르기 → 미리보기 크게·신청 → "그리는 중"`, async () => {
    await clickSel(`[data-control="face-hair-${HAIR}"]`);
    await wait(`Boolean(document.querySelector('.rn-face__hair-big'))`, '미리보기 크게');
    await shotEl('.rn-sheet[role="dialog"]', '5-신청-확인');
    await click(T.askYes);
    await toastSeen(T.askedNoGate);
    const f = await faceState();
    expect(f.ask?.hair === HAIR, '신청 ' + JSON.stringify(f.ask));
    await wait(`document.querySelector('[data-control="face-hair-${HAIR}"]')?.dataset.asked === '1'`, '그리는 중 표시');
    return `base ${f.ask.base}`;
  });
  await step(`6. ${HAIR} 묶음이 오면 신청을 거두고 그 머리로 입는다(사진 머리 묶음은 남음)`, async () => {
    await importPack(hairFile);
    const f = await faceState();
    expect(!f.ask && f.hair === HAIR && Object.keys(f.arts).length === 2, JSON.stringify({ ask: f.ask, hair: f.hair, arts: Object.keys(f.arts) }));
    expect((await look()).myFace === f.arts[HAIR].faceId, '입은 묶음');
    expect((await look()).hairColor === 'gray' && (await look()).eyewear === 'glasses', '머리색·안경은 그대로');
    await nav('wardrobe');
    await shotEl('.rn-wardrobe__stage', '6-고른머리-입음');
    return Object.keys(f.arts).join('+');
  });
  await step('7. 사진 머리로 바로 바꾸기(다시 그리지 않음)', async () => {
    await nav('face'); await click(T.hairOpen);
    await clickSel('[data-control="face-hair-photo"]');
    await toastSeen(T.hairChanged);
    const f = await faceState();
    expect(f.hair === 'photo' && (await look()).myFace === f.arts.photo.faceId, '사진 머리');
    return 'ok';
  });
  await step('8. 다시 열어도 두 묶음·고른 머리·미리보기 그대로(기기 저장소에서 다시 읽기)', async () => {
    await reload();
    await new Promise(r => setTimeout(r, 1500));
    const f = await faceState(), r = await resolved();
    expect(f.hair === 'photo' && !Object.values(f.arts).some(a => a.missing) && !f.previews.missing, JSON.stringify(f).slice(0, 200));
    expect(r.face && r.glasses, '다시 열어도 입음·안경 ' + JSON.stringify(r));
    return 'ok';
  });
  await step('9. 새 폰(백업 되살리기): 목록·고른 머리·기준값은 오고 그림은 없음 → 기본 인물 → 묶음 다시 넣으면 입음', async () => {
    const backup = await ev(`import('./core/backup.js').then(m => JSON.stringify(m.makeBackup(window.runee.store)))`);
    expect(backup.includes('faceMeta') && backup.length < 400_000, '백업 크기 ' + backup.length);   // 기준값 표는 가고 그림 바이트는 안 간다
    await ev(`new Promise(r => { const q = indexedDB.deleteDatabase('runee-face'); q.onsuccess = q.onerror = q.onblocked = () => r(true); })`);
    await ev(`(async () => { const m = await import('./core/backup.js'); const e = window.runee.ctx.engine;
      for (const k of Object.keys(localStorage)) if (k.startsWith('runee.')) localStorage.removeItem(k);
      m.restoreBackup(window.runee.store, e, m.readBackup(${JSON.stringify(backup)})); return true; })()`);
    await reload();
    await new Promise(r => setTimeout(r, 1500));
    let f = await faceState();
    expect(Object.values(f.arts).every(a => a.missing), '그림 없음으로 표시');
    expect(!(await resolved()).face, '그림이 올 때까지 기본 인물');
    await importPack(photoFile);
    f = await faceState();
    expect(f.wear && !f.arts.photo.missing && f.arts[HAIR].missing, '사진 머리만 다시 들어옴');
    await click(T.hairOpen);
    const drawn = await ev(`[...document.querySelectorAll('.rn-face__hair[data-drawn]')].map(b => b.dataset.control)`);
    expect(drawn.length === 1, '그린 칸 ' + drawn.join(','));
    return `백업 ${(backup.length / 1024).toFixed(0)}KB`;
  });
  await step('10. 머리 하나 지우기 → 남은 머리로, 마지막은 전체 지우기(처음 러너·저장소 비움)', async () => {
    await importPack(hairFile);
    await click(T.hairOpen);
    await click(T.removeHair);
    await click(T.removeYes);
    await toastSeen(T.removedHair);
    let f = await faceState();
    expect(Object.keys(f.arts).join() === 'photo' && f.hair === 'photo' && f.wear, JSON.stringify({ arts: Object.keys(f.arts), hair: f.hair }));
    await nav('face');
    await click(T.remove);
    await click(T.removeYes);
    await toastSeen(T.removed);
    f = await faceState();
    expect(!Object.keys(f.arts ?? {}).length && !f.previews && !(await look()).myFace, '다 지움');
    const left = await ev(`new Promise(r => { const q = indexedDB.open('runee-face', 1); q.onsuccess = () => { const t = q.result.transaction('files').objectStore('files').count(); t.onsuccess = () => { r(t.result); q.result.close(); }; }; q.onerror = () => r(-1); })`);
    expect(left === 0, '기기 저장소에 남은 그림 ' + left);
    expect(JSON.stringify(await ev(`window.runee.store.get('faceMeta')`)) === '{}', '기준값 표 비움');
    return '기기 저장소 0';
  });
  const errs = errors.filter(e => !/Failed to fetch|net::ERR/i.test(String(e)));
  rows.push({ name: '콘솔 오류 없음', ok: !errs.length, info: errs.slice(0, 3).join(' / ') });
});
await rm(tmp, { recursive: true, force: true });

const failed = rows.filter(r => !r.ok);
const md = [`# 닮은 러너 섞은 안 앱 스모크 (${new Date().toISOString().slice(0, 16)})`, '', `묶음: ${REAL ? `3차 시험 묶음 ${REAL}` : '앱 안 기본 러너 그림으로 만든 시험 묶음'} · 412×915 · ?face=1(문지기 없음)`, '',
  '| 단계 | 결과 | 내용 |', '|---|---|---|', ...rows.map(r => `| ${r.name} | ${r.ok ? '통과' : '**실패**'} | ${String(r.info).replace(/\|/g, '/')} |`), '', `통과 ${rows.length - failed.length} / ${rows.length}`];
await writeFile(join(outDir, '최근.md'), md.join('\n'));
console.log(`\n통과 ${rows.length - failed.length} / ${rows.length} → ${outDir}`);
process.exitCode = failed.length ? 1 : 0;
