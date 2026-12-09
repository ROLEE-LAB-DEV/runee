// "내 인물 꾸러미" 받기 (개발 방, 2026-11-28, briefs/개발-인물꾸러미-내려받기.md, design/A13 4장 1단계).
//   기본 반팔(32명)은 늘 앱 안에 있고, 다른 옷 6벌·머리 소품은 고른 인물 몫(꾸러미)만 정적 저장소에서 받는다.
//   저장소 주소(pack-config.js PACK_BASE_URL)가 비어 있으면 아무것도 하지 않는다: 모든 꾸러미가 "앱 안에 있음"으로 답한다(지금과 같음).
//
// 흐름
//   init()                 앱을 열 때 한 번. 받은 꾸러미 목록을 기기에서 읽는다(통신 없음)
//   ready(id)              그 꾸러미를 지금 그릴 수 있는가(주소가 비었으면 늘 true)
//   urlOfFile(rel)         받은 꾸러미의 그림이면 기기 안 주소, 아니면 null(= 앱 안 그림, asset-url.js가 쓴다)
//   sizeOf(ids)            받기 전에 알릴 크기 { bytes, ids(받을 것), unknown(저장소 목록에 없는 것) } — 저장소 목록 packs.json을 받는다
//   install(ids, { onProgress }) 받기 → { ok: [...], failed: [{ id, reason: 'offline'|'space'|'broken'|'missing'|'other' }] }
//        · 꾸러미 하나씩: 파일 목록(files.json)을 packs.json의 검사값으로 확인 → 파일마다 받고 크기·SHA-256 확인(틀리면 지우고 두 번 더)
//        · 모두 맞으면 임시 폴더(packs/.part/<id>@<v>)를 제 이름(packs/<id>@<v>)으로 바꾸고 목록에 적는다 = 한꺼번에 바꾸기.
//          그 전까지 화면은 옛 꾸러미(있으면)나 지금 옷을 그대로 쓴다. 반쯤 받은 꾸러미는 보이지 않는다.
//        · 끊기면 임시 폴더는 남겨 둔다: 다음에 다시 받을 때 확인된 파일은 건너뛴다(이어 받기).
//        · 시작 전에 남은 공간을 본다(알 수 있을 때). 모자라면 받지 않고 'space'.
//   prune(keepPeople)      그 인물들 밖의 꾸러미를 지운다(헤어·체형을 바꾼 뒤 옛 인물 몫 정리)
//   onChange(fn)           꾸러미가 새로 들어오거나 빠지면 부른다(화면 다시 그리기)
// 받는 요청에는 이용자를 알아볼 값을 넣지 않는다: 주소는 <저장소>/<꾸러미 id>/<버전>/<파일 이름>뿐이다.
import { PACK_BASE_URL } from './pack-config.js';
import { packOfFile, parsePack, kitPackId, headPackId, safePackId } from './pack-files.js';

const PART = 'packs/.part';
const TRIES = 3;
const PARALLEL = 6;   // 한 꾸러미 안에서 함께 받는 그림 수

let storage = null;
let index = { format: 1, packs: {} };   // 받은 꾸러미: id → { v, dir, src, bytes, at }
let manifest = null;                    // 저장소의 packs.json (한 번 받으면 이번 실행 동안 쓴다)
let started = null;
let queue = Promise.resolve();
const listeners = new Set();

/** 저장소 주소(끝 '/' 없음). 점검 도구는 globalThis.RUNEE_PACK_BASE 로 덮어쓴다 */
export function baseUrl() {
  const v = globalThis.RUNEE_PACK_BASE ?? PACK_BASE_URL ?? '';
  return String(v).trim().replace(/\/+$/, '');
}
export const enabled = () => !!baseUrl();

async function defaultStorage() { return (await import('../core/native-packs.js')).packStorage(); }

/** 앱을 열 때 한 번(여러 번 불러도 한 번만 돈다). 통신하지 않는다 */
export function init(opts = {}) {
  if (!enabled()) return Promise.resolve();
  started ??= (async () => {
    try {
      storage = opts.storage ?? storage ?? await defaultStorage();
      const saved = await storage.loadIndex();
      index = saved && saved.packs ? saved : { format: 1, packs: {} };
      // 목록에는 있는데 파일 목록이 사라진 꾸러미는 뺀다(그 옷은 "받아야 보여요"로 돌아간다)
      let changed = false;
      for (const [id, e] of Object.entries(index.packs)) {
        if (!safePackId(id) || !e?.dir || !(await storage.has(`${e.dir}/files.json`))) { delete index.packs[id]; changed = true; }
      }
      if (changed) await storage.saveIndex(index).catch(() => {});
    } catch (error) {
      console.warn('[packs] index read failed', error);
      index = { format: 1, packs: {} };
    }
  })();
  return started;
}

export function ready(id) { return !enabled() || !!index.packs[id]; }
export const kitReadyFor = (person, kit) => !kit || ready(kitPackId(person, kit));
export const headReadyFor = (person, head) => !head || ready(headPackId(person, head));
export const installedIds = () => Object.keys(index.packs);

/** 받은 꾸러미의 그림이면 기기 안 주소. 꾸러미가 아닌 그림이거나 아직 안 받았으면 null */
export function urlOfFile(rel) {
  if (!enabled() || !storage) return null;
  const id = packOfFile(rel);
  const e = id && index.packs[id];
  return e ? storage.urlOf(e, rel) : null;
}

export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
const emit = () => { for (const fn of listeners) { try { fn(); } catch (e) { console.warn('[packs]', e); } } };

async function loadManifest(force = false) {
  if (manifest && !force) return manifest;
  await init();
  const tmp = `${PART}/packs.json`;
  await storage.remove(tmp);
  await storage.download(`${baseUrl()}/packs.json`, tmp);
  const m = JSON.parse(await storage.readText(tmp));
  await storage.remove(tmp);
  if (!m || m.format !== 1 || !m.packs) throw new Error('bad packs.json');
  manifest = m;
  return m;
}

/** 받기 전에 알릴 크기. 이미 같은 판을 받은 것은 뺀다 */
export async function sizeOf(ids) {
  const want = [...new Set(ids)].filter(id => id && !ready(id));
  if (!want.length) return { bytes: 0, ids: [], unknown: [] };
  const m = await loadManifest();
  const unknown = want.filter(id => !m.packs[id]);
  const list = want.filter(id => m.packs[id]);
  return { bytes: list.reduce((s, id) => s + (m.packs[id].bytes || 0), 0), ids: list, unknown };
}

function reasonOf(error) {
  if (error?.reason) return error.reason;
  const s = String(error?.message ?? error ?? '');
  if (/ENOSPC|No space|disk full|quota|저장 공간/i.test(s) || error?.name === 'QuotaExceededError') return 'space';
  if (/HTTP 404/.test(s)) return 'missing';
  if (/HTTP [45]\d\d|network|offline|Failed to fetch|fetch failed|resolve host|timeout|timed out|connect|Unable to|ERR_|abort|Load failed/i.test(s)) return 'offline';
  return 'other';
}
const fail = (reason, message) => Object.assign(new Error(message || reason), { reason });

async function installOne(id, m, progress) {
  const meta = m.packs[id];
  if (!meta || !safePackId(id) || !/^[a-f0-9]{6,40}$/.test(meta.v)) throw fail('missing', 'not in packs.json: ' + id);
  if (index.packs[id]?.v === meta.v) { progress(meta.bytes); return; }
  const base = baseUrl(), src = `${base}/${id}/${meta.v}/`;
  const part = `${PART}/${id}@${meta.v}`, final = `packs/${id}@${meta.v}`;
  // 1) 파일 목록: packs.json에 적힌 검사값과 맞아야 쓴다
  let list = null;
  for (let t = 0; t < TRIES && !list; t++) {
    const p = `${part}/files.json`;
    if (!(await storage.has(p))) await storage.download(`${src}files.json`, p);
    const text = await storage.readText(p);
    if (await hashText(text) === meta.list) list = JSON.parse(text);
    else await storage.remove(p);
  }
  if (!list || list.id !== id || list.v !== meta.v || !Array.isArray(list.files)) throw fail('broken', 'files.json hash mismatch: ' + id);
  // 2) 파일마다: 이미 받아 둔 것은 확인만, 없거나 틀리면 받기(두 번 더). 한 번에 PARALLEL장씩 함께 받는다
  //    (2026-11-29 실기기: 한 장씩 차례로는 40장 0.7MB에 39초. 폰과 주고받는 왕복이 느려서다)
  //    함께 받아도 약속은 같다: 모두 맞은 뒤에만 3)으로 가고, 하나라도 틀리면 멈추고 임시 폴더는 남긴다(이어 받기).
  for (const f of list.files) {   // 그림 이름의 단계 토막 L1~L9는 대문자(9단계 그림, 2026-12-09)
    if (!/^(whole|headwear)\/[a-zA-Z0-9.-]+\.webp$/.test(f.n) || packOfFile(f.n) !== id) throw fail('broken', 'file not in pack: ' + f.n);
  }
  const check = async (p, f) => (await storage.has(p, f.b)) && (await storage.hashOf(p)) === f.h;
  const fetchOne = async f => {
    const p = `${part}/${f.n}`;
    let had = await storage.has(p);
    let ok = had && await check(p, f);
    for (let t = 0; t < TRIES && !ok; t++) {
      if (had) await storage.remove(p);
      await storage.download(src + f.n, p);
      had = true;
      ok = await check(p, f);
    }
    if (!ok) { await storage.remove(p); throw fail('broken', 'file hash mismatch: ' + f.n); }
    progress(f.b);
  };
  let next = 0, firstError = null;
  const worker = async () => {
    while (!firstError && next < list.files.length) {
      const f = list.files[next++];
      try { await fetchOne(f); } catch (error) { firstError ??= error; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL, list.files.length) }, worker));
  if (firstError) throw firstError;
  // 3) 한꺼번에 바꾸기: 임시 폴더를 제 이름으로 → 목록에 적기 → 옛 판 지우기
  const old = index.packs[id];
  await storage.remove(final);
  await storage.move(part, final);
  index.packs[id] = { v: meta.v, dir: final, src, bytes: meta.bytes, at: Date.now() };
  await storage.saveIndex(index);
  if (old && old.dir !== final) await storage.remove(old.dir);
}

async function hashText(text) {
  const d = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}

/** 꾸러미를 받는다. 한 번에 하나의 받기만 돈다(겹쳐 부르면 차례를 기다린다) */
export function install(ids, { onProgress } = {}) {
  const job = queue.then(() => run(ids, onProgress));
  queue = job.catch(() => {});
  return job;
}

async function run(ids, onProgress) {
  const out = { ok: [], failed: [] };
  if (!enabled()) return { ok: [...ids], failed: [] };
  await init();
  let m;
  try { m = await loadManifest(true); }   // 받을 때는 늘 새 목록(그림을 고친 판이 올라왔을 수 있다)
  catch (error) { return { ok: [], failed: [...new Set(ids)].map(id => ({ id, reason: reasonOf(error) })) }; }
  const want = [...new Set(ids)].filter(Boolean);
  const total = want.reduce((s, id) => s + (index.packs[id]?.v === m.packs[id]?.v ? 0 : m.packs[id]?.bytes || 0), 0);
  let done = 0;
  const progress = b => { done += b; try { onProgress?.({ done: Math.min(done, total), total }); } catch { /* 화면 오류는 받기를 멈추지 않는다 */ } };
  // 남은 공간: 받을 크기 + 여유 10%·2MB보다 적으면 시작하지 않는다
  try {
    const free = await storage.freeBytes();
    if (free != null && free < total * 1.1 + 2 * 1048576) return { ok: [], failed: want.map(id => ({ id, reason: 'space' })) };
  } catch { /* 모르면 받으면서 본다 */ }
  for (const id of want) {
    try { await installOne(id, m, progress); out.ok.push(id); }
    catch (error) { out.failed.push({ id, reason: reasonOf(error) }); if (reasonOf(error) === 'offline' || reasonOf(error) === 'space') { for (const rest of want.slice(want.indexOf(id) + 1)) out.failed.push({ id: rest, reason: reasonOf(error) }); break; } }
  }
  if (out.ok.length) emit();
  return out;
}

/** keepPeople(인물 id 목록) 밖의 꾸러미를 지운다 */
export async function prune(keepPeople) {
  if (!enabled()) return [];
  await init();
  const keep = new Set(keepPeople);
  const gone = [];
  for (const [id, e] of Object.entries(index.packs)) {
    if (keep.has(parsePack(id)?.person)) continue;
    delete index.packs[id];
    gone.push([id, e]);
  }
  if (!gone.length) return [];
  await storage.saveIndex(index);
  for (const [, e] of gone) await storage.remove(e.dir).catch(() => {});
  emit();
  return gone.map(([id]) => id);
}

/** 이 인물이 이 옷·소품을 그리려면 받아야 할 꾸러미 id (이미 받은 것 포함) */
export function packsFor(person, { kits = [], heads = [] } = {}) {
  return [...new Set([...kits.filter(Boolean).map(k => kitPackId(person, k)), ...heads.filter(Boolean).map(h => headPackId(person, h))])];
}

/** 시험용: 상태를 처음으로 */
export function _reset({ storage: s = null, base } = {}) {
  storage = s; index = { format: 1, packs: {} }; manifest = null; started = null; queue = Promise.resolve();
  if (base !== undefined) globalThis.RUNEE_PACK_BASE = base;
}
export const _state = () => ({ index, manifest, storage });
