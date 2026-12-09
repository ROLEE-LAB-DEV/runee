// "내 인물 꾸러미" 폰 흉내 흐름 (개발 방, 2026-11-28, briefs/개발-인물꾸러미-내려받기.md 5번).
// flow-native.mjs 다음에 이어서 돈다(처음 설정·달린 기록이 이미 있다). 저장소는 이 PC의 pack-server.py(mobile/out/packs)뿐이다.
//   1) 받기 → 입기 → 인증 저장   2) 받다 끊김 → 다시(여러 번)   3) 비행기 모드(저장소 막음)에서 받은 옷으로 인증 저장
//   4) 다른 폰에 백업을 되살린 것처럼(받은 꾸러미 지움) → 앱을 열면 묻고, "나중에"면 입은 옷 이름은 그대로·그림은 기본 반팔
import { setTimeout as sleep } from 'node:timers/promises';
import { until } from './browser.mjs';
import { findControl } from './flow.mjs';
import { clearCalls, readCalls } from './fake-phone.mjs';

export async function flowPacks(page, url, step, { packBase, fsBase, notes = [], cuts = 4 } = {}) {
  const note = text => notes.push(text);
  const wait = (expression, description, timeout = 15_000) => until(async () => {
    try { return await page.eval(expression); }
    catch (error) { if (!/context was destroyed|Cannot find context/i.test(error.message)) throw error; return false; }
  }, description, timeout);
  const control = (label, scope = 'body', timeout) => wait(`(${findControl})(${JSON.stringify(label)}, ${JSON.stringify(scope)}, true)`, `‘${label}’ 버튼`, timeout);
  const packsSheet = state => wait(`(() => { const el = document.querySelector('#device .rn-sheet [data-packs]'); return el && (${JSON.stringify(state)} === '*' || el.dataset.packs.startsWith(${JSON.stringify(state)})) ? el.dataset.packs : false; })()`, `받기 창(${state})`, 20_000);
  // 받기 창 안의 단추(다른 안내 창이 함께 떠 있을 수 있어 [data-packs]가 든 창에서 찾는다)
  const packsButton = label => wait(`(() => {
    const box = document.querySelector('[data-packs]')?.closest('.rn-sheet');
    const b = box && [...box.querySelectorAll('button')].find(x => x.textContent.trim() === ${JSON.stringify(label)} && x.getClientRects().length);
    if (b) b.click();
    return Boolean(b);
  })()`, `받기 창 ‘${label}’`);
  const outfit = "window.runee.store.get('character')?.outfit";
  const P = 'window.runee.ctx.character.packs';
  const person = () => page.eval('window.runee.ctx.character.personOf(window.runee.store.get("character"))');
  const reload = async () => {
    await page.send('Page.reload', { ignoreCache: true });
    await wait(`Boolean(window.runee?.ctx && document.querySelector('#screen .rn-mount > *'))`, '앱 다시 열기', 20_000);
    await page.eval('performance.setResourceTimingBufferSize(4000)');   // 앱이 파일 150여 개를 불러와 기본 칸(250)이 꽉 차면 받은 옷 그림 읽기가 기록에서 빠진다(2026-12-09)
  };
  const calls = async (plugin, method) => (await readCalls(page)).filter(c => c.plugin === plugin && (!method || c.method === method));
  // 내 가방에서 그 옷 줄을 눌러 입는다(입을 때 그림이 없으면 받기 창이 뜬다)
  const wearFromBag = async name => {
    await page.eval("window.runee.navigate('wardrobe', { section: 'bag' })");
    await wait(`document.body.dataset.route === 'wardrobe' && Boolean(document.querySelector('#screen .rn-wardrobe__bag'))`, '내 가방');
    await wait(`(() => { const b = [...document.querySelectorAll('#screen .rn-wardrobe__bag button')].find(x => x.textContent.includes(${JSON.stringify(name)})); if (b) b.click(); return Boolean(b); })()`, `가방의 ${name}`);
  };
  const shareSave = async label => {
    await page.eval(`(() => { const runs = window.runee.store.get('runs') ?? []; const last = runs.at(-1); window.runee.navigate('share', { runId: last?.id }); })()`);
    await wait(`(() => { const box = document.querySelector('.j4-confirm input'); if (!box) return false; if (!box.checked) box.click(); return box.checked; })()`, '인증 화면', 25_000);
    await clearCalls(page);
    await control('저장', 'body', 30_000);
    await wait(`JSON.parse(sessionStorage.getItem('__phoneCalls') || '[]').some(c => c.plugin === 'Share')`, `${label} 저장 호출`, 30_000);
    const share = (await calls('Share', 'share')).at(-1);
    if (!share?.info.files) throw new Error(`${label}: 저장할 파일이 없어요.`);
    // 인증 그림이 받은 옷 그림(가짜 자료 폴더)으로 그려졌는가: 앱을 연 뒤 읽은 그림 가운데 가짜 자료 폴더의 것(메모리에 든 그림은 다시 읽지 않는다)
    return page.eval(`performance.getEntriesByType('resource').map(e => e.name).filter(n => n.includes('/__fakefs/DATA/packs/') && n.endsWith('.webp')).map(n => n.split('/').pop())`);
  };

  let me = null;
  await step('꾸러미 켜기(저장소 주소 · 앱 다시 열기)', true, async () => {
    await page.eval(`(async () => {
      sessionStorage.setItem('__packBase', ${JSON.stringify(packBase)});
      sessionStorage.removeItem('__packFailAfter');
      await fetch(${JSON.stringify(fsBase + '/__fakefs/DATA/packs')}, { method: 'DELETE' });
      const s = window.runee.store, ch = s.get('character');
      s.set('character', { ...ch, outfit: 'basic' });
      const inv = s.get('inventory') ?? [];
      if (!inv.some(i => i?.id === 'outfit-race')) s.set('inventory', [...inv, { id: 'outfit-race', got: new Date().toISOString(), source: 'milestone' }]);
    })()`);
    await reload();
    if (!await page.eval(`${P}.enabled()`)) throw new Error('저장소 주소가 켜지지 않았어요.');
    me = await person();
    const installed = await page.eval(`${P}.installedIds()`);
    if (installed.length) throw new Error(`처음에 받은 꾸러미가 있어요: ${installed}`);
    note(`꾸러미: 저장소 ${packBase} · 러너 ${me}`);
  });

  await step('꾸러미 받기 → 입기(레이스 킷)', true, async () => {
    await clearCalls(page);
    await wearFromBag('레이스 킷');
    await packsSheet('ask');
    const ask = await page.eval("[...document.querySelectorAll('#device .rn-sheet [data-packs] p')].map(p => p.textContent).join(' / ')");
    const bytes = await page.eval("Number(document.querySelector('#device .rn-sheet [data-bytes]')?.dataset.bytes || 0)");
    if (!(bytes > 0) || !/MB/.test(ask)) throw new Error(`받기 전에 크기를 알리지 않았어요: ${ask}`);
    if (await page.eval(outfit) === 'race') throw new Error('묻기 전에 옷이 바뀌었어요.');
    note(`받기 전 안내: ${ask}`);
    await packsButton('받기');
    await wait(`${outfit} === 'race'`, '받은 뒤 레이스 킷 입기', 40_000);
    if (!await page.eval(`${P}.ready(${JSON.stringify(me + '.race')})`)) throw new Error('꾸러미가 받은 목록에 없어요.');
    const src = await page.eval("window.runee.ctx.character.resolve(window.runee.ctx.shownCharacter(window.runee.store.get('character')), 'stand').src");
    if (!src.includes('/__fakefs/DATA/packs/')) throw new Error(`입은 옷 그림이 받은 꾸러미에서 오지 않아요: ${src}`);
    note(`받기: 파일 ${(await calls('Filesystem', 'downloadFile')).length}개(목록 포함) · 그림 주소 ${src.replace(/^.*\/packs\//, 'packs/')}`);
  });

  await step('받은 옷으로 인증 저장', true, async () => {
    const used = await shareSave('받은 옷 인증');
    if (!used.some(n => n.includes('-race'))) throw new Error(`인증 그림에 받은 옷 그림을 쓰지 않았어요(${used.length}개).`);
    note(`인증 저장: 받은 옷 그림 ${used.length}장을 기기 안에서 읽음`);
  });

  await step(`받다 끊김 → 다시 시도(${cuts}번 끊김)`, true, async () => {
    await page.eval("window.runee.navigate('home')");
    await clearCalls(page);
    await page.eval("sessionStorage.setItem('__packFailAfter', '5')");
    await wearFromBag('높은 깃 러닝 재킷');
    await packsSheet('ask');
    await packsButton('받기');
    for (let i = 1; i <= cuts; i++) {
      const state = await packsSheet('fail-');
      if (state !== 'fail-offline') throw new Error(`${i}번째 끊김을 연결 문제로 알리지 않았어요(${state}).`);
      if (await page.eval(outfit) !== 'race') throw new Error(`${i}번째 끊김 뒤 입은 옷이 바뀌었어요.`);
      if (await page.eval(`${P}.ready(${JSON.stringify(me + '.jacket')})`)) throw new Error('끊긴 꾸러미가 받은 목록에 있어요.');
      const kit = await page.eval("window.runee.ctx.character.resolve(window.runee.ctx.shownCharacter(window.runee.store.get('character')), 'run').kit");
      if (kit !== 'race') throw new Error(`끊긴 동안 그림이 레이스 킷이 아니에요(${kit}).`);
      if (i < cuts) await page.eval("sessionStorage.setItem('__packFailAfter', '5')");
      else await page.eval("sessionStorage.removeItem('__packFailAfter')");
      await packsButton('다시 시도');   // 이미 받기로 고른 크기라 다시 묻지 않고 바로 받는다
    }
    await wait(`${outfit} === 'jacket'`, '다시 시도 뒤 재킷 입기', 40_000);
    const got = (await calls('Filesystem', 'downloadFile')).filter(c => c.info.url.endsWith('.webp'));
    const names = got.map(c => c.info.url);
    const dup = names.length - new Set(names).size;
    const count = await page.eval(`fetch(${JSON.stringify(packBase)} + '/packs.json').then(r => r.json()).then(m => m.packs[${JSON.stringify(me + '.jacket')}].count)`);
    if (names.length !== count) throw new Error(`이어 받기가 아니에요: 그림 ${count}개인데 ${names.length}번 받았어요(겹침 ${dup}).`);
    note(`끊김 ${cuts}번 → 다시 시도: 그림 ${count}개를 겹침 없이 받음(끊긴 때 ${(await calls('Filesystem', 'downloadFile-cut')).length}번)`);
  });

  await step('비행기 모드에서 받은 옷으로 인증 저장', true, async () => {
    await page.send('Network.setBlockedURLs', { urls: [`${packBase}/*`] });
    try {
      await reload();   // 메모리에 든 그림을 비우고, 저장소가 막힌 채로 앱을 새로 연다
      await clearCalls(page);
      await wearFromBag('레이스 킷');
      await wait(`${outfit} === 'race'`, '받아 둔 레이스 킷 입기(묻지 않음)', 10_000);
      if (await page.eval("Boolean(document.querySelector('#device .rn-sheet [data-packs]'))")) throw new Error('이미 받은 옷인데 받기 창이 떴어요.');
      const used = await shareSave('비행기 모드 인증');
      if (!used.some(n => n.includes('-race'))) throw new Error('비행기 모드 인증에 받은 옷 그림을 쓰지 않았어요.');
      if ((await calls('Filesystem', 'downloadFile')).length) throw new Error('비행기 모드인데 저장소에 받기를 시도했어요.');
      note(`비행기 모드: 저장소를 막은 채 받은 옷 그림 ${used.length}장으로 인증 저장`);
    } finally {
      await page.send('Network.setBlockedURLs', { urls: [] });
    }
  });

  await step('다른 폰에 백업을 되살린 것처럼 → 열 때 묻기 → 나중에', true, async () => {
    await page.eval(`fetch(${JSON.stringify(fsBase + '/__fakefs/DATA/packs')}, { method: 'DELETE' })`);
    await reload();
    await packsSheet('ask');
    const title = await page.eval("document.querySelector('[data-packs]')?.closest('.rn-sheet')?.querySelector('h2')?.textContent ?? ''");
    await packsButton('나중에');
    await sleep(300);
    const r = await page.eval("(() => { const c = window.runee.ctx.character, ch = window.runee.ctx.shownCharacter(window.runee.store.get('character')); const r = c.resolve(ch, 'stand'); return { kit: r.kit, missing: r.missing }; })()");
    if (await page.eval(outfit) !== 'race') throw new Error('입은 옷 이름이 바뀌었어요(산 옷이 사라진 것처럼 보인다).');
    if (r.kit !== null || !r.missing.includes(me + '.race')) throw new Error(`받기 전 그림 상태가 이상해요: ${JSON.stringify(r)}`);
    await page.eval("window.runee.navigate('wardrobe', { section: 'bag' })");
    note(`되살린 폰: "${title}" 창 → 나중에 → 입은 옷 이름은 race 그대로, 그림은 기본 반팔(빠진 꾸러미 ${r.missing.join(', ')})`);
  });

  await page.eval("sessionStorage.removeItem('__packBase'); sessionStorage.removeItem('__packFailAfter')").catch(() => {});
}

/** pack-server.py 를 띄우고 run({ packBase, fsBase })을 부른 뒤 끈다. 꾸러미가 아직 없으면(make-packs.mjs 전) null을 넘긴다 */
export async function withPackServer(repo, run) {
  const { existsSync, mkdtempSync, rmSync } = await import('node:fs');
  const { join } = await import('node:path');
  const { tmpdir } = await import('node:os');
  const { spawn } = await import('node:child_process');
  const { createServer } = await import('node:net');
  const packsDir = join(repo, 'mobile', 'out', 'packs');
  if (!existsSync(join(packsDir, 'packs.json'))) return run(null);
  const port = await new Promise((resolve, reject) => { const s = createServer(); s.once('error', reject).listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); }); });
  const fake = mkdtempSync(join(tmpdir(), 'runee-fakefs-'));
  const child = spawn('python', [join(repo, 'tools', 'smoke', 'pack-server.py'), String(port), packsDir, fake], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
  let out = '';
  child.stdout.setEncoding('utf8').on('data', d => { out += d; });
  child.stderr.setEncoding('utf8').on('data', d => { out += d; });
  try {
    await until(() => { if (child.exitCode !== null) throw new Error('꾸러미 서버 시작 실패: ' + out); return out.includes('pack-server'); }, '꾸러미 서버', 10_000);
    const base = `http://127.0.0.1:${port}`;
    return await run({ packBase: `${base}/packs`, fsBase: base });
  } finally {
    child.kill();
    await new Promise(r => { if (child.exitCode !== null) r(); else child.once('close', r); setTimeout(r, 3000); });
    rmSync(fake, { recursive: true, force: true });   // 가짜 자료 폴더(받은 그림 사본)는 끝나면 지운다
  }
}
