// 달리기 움직임 전·후 비교 (개발 방, 2026-11-26, briefs/개발-달리기움직임.md)
//   node tools/smoke/run-motion.mjs
// 헤드리스 크롬에서 앱 모듈을 불러, 같은 러너의 달리기를 "전(예전 한 장 튕김 8컷)"과 "후(run-motion.js 곡선 12컷)"로 나란히 그린 GIF를 만든다.
//   결과: tools/smoke/결과/달리기움직임/<인물>-<단계>.gif (위: 인증 영상 크기, 아래 왼쪽: 지도 위 크기)와 느린 판 -느리게.gif,
//         사용자 차림 컷 나란히 사용자차림-컷나란히.png, 점검.json(컷 순서·화면 미리 보기·컷 사이 머리·신발 평균 색)
//   2차(11-27): 진짜 3컷 그림(run·run-mid·run2)으로 점검한다. 사용자 폰 캐릭터 차림(USER)을 함께 그린다.
import { mkdir, writeFile, readdir, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { withBrowser, until } from './browser.mjs';

const repo = resolve(import.meta.dirname, '..', '..');
const out = join(repo, 'tools', 'smoke', '결과', '달리기움직임');
// 3컷 그림이 있는 시범 6인물·단계(그림 방 2차) + 컷이 없는 인물 하나(한 장 곡선으로 가는지)
//   3차(11-27): 컷 묶음에 반대 가운데(run-mid2)·바꿔 끼운 첫 컷(run1b)이 들어오면 저절로 4컷으로 그린다(점검.json의 order·cuts에 보인다)
const PEOPLE = [['round-short-curly', 1], ['round-short-curly', 3], ['round-side-part', 1], ['round-side-part', 3], ['round-side-part', 5], ['round-long-straight', 5], ['f-slim-short-up', 3], ['f-slim-long-straight', 1], ['m', 3]];
// 사용자 폰 캐릭터(11-27 본기지): 남 둥근 몸·옆 가르마(round-side-part)·검정 머리·수염·1단계·성능 신발·기본 반팔
const USER = { bodyType: 'round', stage: 1, outfit: 'basic', look: { person: 'round-side-part', hair: 'side-part', hairColor: 'black', beard: 'stubble', build: 'a' }, equipped: { shoes: 'shoes-2' } };

const pageScript = (people, USER) => `window.__rm = null; window.__rmErr = null; (async () => {
  const ch = await import('/app/character/index.js');
  const { createGifEncoder } = await import('/app/run/lib/gif.js');
  const { prepareFrames, frameAt } = await import('/app/run/lib/sprite.js');
  const motion = await import('/app/character/run-motion.js');
  const look = (person, stage) => ({ bodyType: person.includes('slim') ? 'slim' : 'round', stage, look: { person }, outfit: 'basic' });

  // 예전 runFrames(2026-11-25까지): 달리기 그림 한 장을 |sin|으로 튕기고 3% 찌그러뜨린 8컷
  async function before(c) {
    const base = await ch.image(c, 'run', { size: 240, outline: false });
    const px = base.height, pad = Math.round(px * 0.08), out = [];
    for (let i = 0; i < 8; i++) {
      const t = i / 8, bounce = Math.abs(Math.sin(t * Math.PI * 2)) * pad, squash = 1 - 0.03 * Math.cos(t * Math.PI * 4);
      const cv = document.createElement('canvas'); cv.width = base.width; cv.height = px + pad;
      const h = px * squash; cv.getContext('2d').drawImage(base, 0, pad - bounce + (px - h), base.width, h); out.push(cv);
    }
    return prepareFrames(out);   // 인증 영상과 같은 길(app/run/index.js runnerSprite)
  }
  const after = async c => { const raw = await ch.runFrames(c, { size: 240, count: 12, outline: false }); const sp = prepareFrames(raw); sp.cutNames = raw.map(f => f.dataset.cut); return sp; };

  // 한 GIF: 왼쪽 전, 오른쪽 후. 인증 영상의 박자(8초에 12.8주기 = 초당 1.6주기)로 phase를 돌린다.
  function gif(pairs, { fps = 25, seconds = 2.5, speed = 1, title = '' } = {}) {
    const W = 520, H = 360, g = document.createElement('canvas'); g.width = W; g.height = H;
    const x = g.getContext('2d'), enc = createGifEncoder({ width: W, height: H });
    const n = Math.round(fps * seconds);
    for (let f = 0; f < n; f++) {
      const phase = (f / fps) * 1.6 * speed;
      x.fillStyle = '#eef2ea'; x.fillRect(0, 0, W, H);
      x.fillStyle = '#d9e2d2'; x.fillRect(0, 300, W, 60);
      x.fillStyle = '#333'; x.font = 'bold 18px "Malgun Gothic", sans-serif'; x.textAlign = 'center';
      x.fillText('전 (한 장 튕김)', W * 0.25, 26); x.fillText('후 (곡선 + 3컷 4박)', W * 0.75, 26);
      x.font = '13px "Malgun Gothic", sans-serif'; x.fillStyle = '#666'; x.fillText(title, W / 2, H - 10);
      pairs.forEach((sp, i) => {
        const im = frameAt(sp, phase), h = 250, w = h * im.width / im.height, cx = W * (0.25 + 0.5 * i);
        x.drawImage(im, cx - w / 2, 300 - h, w, h);
        // 지도 위 크기(72px)
        const h2 = 72, w2 = h2 * im.width / im.height; x.drawImage(im, cx + 70 - w2 / 2, 300 + 52 - h2, w2, h2);
      });
      const px = x.getImageData(0, 0, W, H).data;
      enc.addFrame(px, 1000 / fps);
    }
    const bytes = enc.finish();
    let s = ''; const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768));
    return btoa(s);
  }

  const result = { gifs: {}, checks: {} };
  for (const [person, stage] of [...${JSON.stringify(people)}, ['사용자차림', 1]]) {
    const c = person === '사용자차림' ? ${JSON.stringify(USER)} : look(person, stage);
    const [b, a] = [await before(c), await after(c)];
    result.gifs[person + '-' + stage] = gif([b, a], { title: person + ' ' + stage + '단계 · 위: 인증 영상 크기, 아래 작은 그림: 지도 위 크기' });
    if (person === '사용자차림') result.gifs[person + '-' + stage + '-느리게'] = gif([b, a], { speed: 0.35, seconds: 4, title: '같은 움직임을 0.35배 느리게' });
    result.checks[person + '-' + stage] = { before: b.frames.map(f => f.width + 'x' + f.height)[0], after: a.frames.map(f => f.width + 'x' + f.height)[0], cuts: [...new Set(a.cutNames)].join(',') };
  }

  // 3컷 4박 점검(진짜 그림, 2026-11-27): 사용자 폰 캐릭터 차림(회색 머리·신발 색)으로 컷 순서·화면 미리 보기·세 컷 나란히
  const user = ${JSON.stringify(USER)};
  const frames = await ch.runFrames(user, { size: 240, count: 12, outline: false });
  const host = document.createElement('div'); document.body.appendChild(host);
  const view = ch.render(host, user, { pose: 'run', size: 240 }); await view.ready;
  const dom = { canvases: [...host.querySelectorAll('canvas')].map(cv => (cv.dataset.cut || 'run') + ':' + getComputedStyle(cv).animationName), shadow: !!host.querySelector('.rn-shadow'), cls: host.firstChild.className };
  view.destroy();
  const host2 = document.createElement('div'); document.body.appendChild(host2);
  const v2 = ch.render(host2, look('m', 3), { pose: 'run', size: 240 }); await v2.ready;
  const dom1 = { canvases: host2.querySelectorAll('canvas').length, anim: getComputedStyle(host2.querySelector('canvas')).animationName };
  v2.destroy();
  // 세 컷 나란히(칠한 그대로, 움직임 없이): 머리·신발 색이 같은지 눈으로 보는 판
  const hasU = ch.runCutsOf(user);
  const poses = ['run', hasU.first && 'run1b', hasU.mid && 'run-mid', hasU.run2 && 'run2', hasU.mid2 && 'run-mid2'].filter(Boolean);
  const cuts = await Promise.all(poses.map(p => ch.image(user, p, { size: 400, outline: false, shadow: false })));
  const sheet = document.createElement('canvas'); sheet.width = cuts.reduce((w, c) => w + c.width, 0); sheet.height = cuts[0].height;
  const sx = sheet.getContext('2d'); sx.fillStyle = '#eef2ea'; sx.fillRect(0, 0, sheet.width, sheet.height);
  let ox = 0; for (const c of cuts) { sx.drawImage(c, ox, 0); ox += c.width; }
  result.png = { '사용자차림-컷나란히': sheet.toDataURL('image/png').split(',')[1] };
  // 컷 사이 색 차이: 머리·신발 자리(마스크 R·옷 지도 B)의 평균 RGB
  async function regionMean(pose) {
    const r = ch.resolve(user, pose), c = await ch.image(user, pose, { size: 1080, outline: false, shadow: false });
    const load = src => new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = no; im.src = src; });
    const [mask, cloth] = await Promise.all([load(r.src.replace('.webp', '-mask.webp')), load(r.src.replace('.webp', '-cloth.webp'))]);
    const read = im => { const t = document.createElement('canvas'); t.width = c.width; t.height = c.height; const g = t.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, c.width, c.height); return g.getImageData(0, 0, c.width, c.height).data; };
    const px = read(c), mk = read(mask), cl = read(cloth);
    const mean = (sel) => { const s = [0, 0, 0]; let n = 0; for (let i = 0; i < px.length; i += 4) if (sel(i)) { s[0] += px[i]; s[1] += px[i + 1]; s[2] += px[i + 2]; n++; } return s.map(v => Math.round(v / Math.max(1, n))); };
    return { hair: mean(i => mk[i] > 200 && px[i + 3] > 250), shoe: mean(i => cl[i + 2] > 200 && px[i + 3] > 250) };
  }
  const colors = {}; for (const p of poses) colors[p] = await regionMean(p);
  // 단계 비교 보기(설정의 개발·시험용 창): 간단한 ui로 열어 세 칸·컷 설명을 본다
  const { openRunStages } = await import('/app/screens/run-stages.js');
  const mk = (tag, attrs = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (k === 'style') Object.assign(e.style, v); else e.setAttribute(k, v); } e.append(...kids.flat().filter(x => x != null)); return e; };
  const stageHost = document.createElement('div'); document.body.appendChild(stageHost);
  const store = { get: k => (k === 'character' ? user : null) };
  const closeStages = openRunStages({ store, character: ch, ui: { h: mk, sheet: ({ body }) => { stageHost.append(body); return () => body.remove(); } } });
  await new Promise(r => setTimeout(r, 1500));
  const stagesView = { figs: stageHost.querySelectorAll('.rn-run-stages__fig .rn-char').length, labels: [...stageHost.querySelectorAll('[data-cuts]')].map(e => e.textContent), userStage: user.stage };
  closeStages();
  result.checks.cuts = { stagesView, runCutsOf: ch.runCutsOf(user), order: frames.map(f => f.dataset.cut).join(','), render: dom, renderSingle: dom1, colors };
  return result;
})().then(r => { window.__rm = r; }, e => { window.__rmErr = String(e && e.stack || e); }); 1`;

const abort = new AbortController();
await mkdir(out, { recursive: true });
for (const f of await readdir(out)) if (/\.(gif|json|png)$/.test(f)) await rm(join(out, f));
await withBrowser(repo, 600, 800, abort.signal, async (page, _browser, url) => {
  await page.send('Page.enable');
  await page.send('Page.navigate', { url: url + 'character/dev.html' });
  await new Promise(r => setTimeout(r, 1500));
  await page.eval(pageScript(PEOPLE, USER));
  const result = await until(async () => { const e = await page.eval('window.__rmErr'); if (e) throw new Error(e); return page.eval('window.__rm && Object.keys(window.__rm.gifs)'); }, '비교 그림 만들기', 240_000);
  for (const name of result) {   // 한 번에 받으면 CDP 메시지가 너무 커서 끊긴다
    const b64 = await page.eval('window.__rm.gifs[' + JSON.stringify(name) + ']');
    await writeFile(join(out, name + '.gif'), Buffer.from(b64, 'base64'));
  }
  for (const name of await page.eval('Object.keys(window.__rm.png || {})')) {
    await writeFile(join(out, name + '.png'), Buffer.from(await page.eval('window.__rm.png[' + JSON.stringify(name) + ']'), 'base64'));
  }
  const checks = await page.eval('window.__rm.checks');
  await writeFile(join(out, '점검.json'), JSON.stringify(checks, null, 2));
  console.log(JSON.stringify(checks, null, 2));
});
