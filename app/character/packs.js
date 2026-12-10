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
//
// 몸 꾸러미(2026-12-10, briefs/개발-run2넣기-몸꾸러미.md): 인물 하나의 기본 반팔 L4~L9 그림(약 2.5MB, 144장)을 파일 하나(<인물>.body, 형식은 body-pack.js)로 묶어 올린 꾸러미.
//   기본 반팔 L1~L3은 늘 앱 안이고, 이 꾸러미를 쓰는 판(bodyPacked: APK에서 L4~L9를 뺀 판)에서만 아래가 일한다.
//   bodyPacked()           이 판이 몸 꾸러미를 쓰는가(저장소 주소가 있고 pack-config.js BODY_PACKED가 true)
//   bodyReady(person)      그 인물의 L4~L9를 지금 그릴 수 있는가(몸 꾸러미를 안 쓰는 판은 늘 true)
//   bodyArtStage(person, stage, pose, preview)  그림으로 쓸 단계. 아직 못 받았으면 L4 이상은 가진 가장 가까운 아래 단계(L3)로 그린다(깨진 그림·빈칸 없이).
//        preview(처음 설정 "다 큰 모습" 예시처럼 미리보기에만)이면 앱 안에 남긴 L9 서기 그림을 그대로 쓴다(2026-12-10). 내 러너 본 그림(홈·결과·달리기)은 늘 위 규칙
//   ensureBody(person, { needNow, manual })  조용히 받는다(묻는 창 없음). 모바일 데이터이고 아직 급하지 않으면(L3 이하) 와이파이를 기다린다. 크기는 한 인물 2.2~2.8MB
//        자동 받기(설정 > 받은 그림 자료 "새 모습 그림 자동으로 받기", 기본 켜짐, 2026-12-10 사용자 결정 A안)가 꺼져 있으면 받지 않는다(reason 'off').
//        manual: true = 이용자가 직접 누른 "다시 받기"/"받기". 꺼져 있어도 그 한 번은 받는다(설정은 그대로 꺼진 채)
//   setBodyAutoSource(fn)  자동 받기 설정을 읽는 함수(app.js가 설정 자료에서 읽게 건다. 안 걸면 켜짐). bodyAuto() · bodyAutoChanged() (설정을 바꿨을 때 알림)
//   bodyStatus(person)     { state: 'ready'|'idle'|'loading'|'waiting'|'off'|'failed', reason? } (화면 안내·설정의 받은 자료 목록이 읽는다)
//   받는 순서: 파일 하나 받기 → 전체 SHA-256(packs.json의 list) 맞추기 → 그림마다 SHA-256 맞추며 풀기(임시 폴더) → 한꺼번에 바꾸기. 옷 꾸러미와 같은 저장 방식(packs/<id>@<v>/…)이다.
// 받는 요청에는 이용자를 알아볼 값을 넣지 않는다: 주소는 <저장소>/<꾸러미 id>/<버전>/<파일 이름>뿐이다.
import { PACK_BASE_URL, BODY_PACKED } from './pack-config.js';
import { packOfFile, parsePack, kitPackId, headPackId, bodyPackId, safePackId, BODY_FIRST_STAGE, BODY_PREVIEW_STAGE } from './pack-files.js';
import { decodeBody, BODY_FILE } from './body-pack.js';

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

// ── 몸 꾸러미 ───────────────────────────────────────────────
/** 이 판이 몸 꾸러미를 쓰는가: 저장소 주소가 있고, 기본 반팔 L4~L9를 APK에서 뺀 판일 때만(점검 도구는 globalThis.RUNEE_BODY_PACKED) */
export const bodyPacked = () => enabled() && !!(globalThis.RUNEE_BODY_PACKED ?? BODY_PACKED);
export const bodyReady = person => !bodyPacked() || !!index.packs[bodyPackId(person)];
/** 그림으로 쓸 단계: 몸 꾸러미가 아직 없으면 L4 이상은 가진 가장 가까운 아래 단계(L3). 능력치·대결 계산과 상관없는 그림 선택이다 */
export function bodyArtStage(person, stage, pose = 'stand', preview = false) {
  const s = Number(stage) || 1;
  if (preview && pose === 'stand' && s === BODY_PREVIEW_STAGE) return s;   // 미리보기만: 앱 안에 남긴 L9 서기 그림(pack-files.js PREVIEW_RE)
  return s >= BODY_FIRST_STAGE && !bodyReady(person) ? BODY_FIRST_STAGE - 1 : s;
}
// 자동 받기 설정(settings.bodyPackAuto, 기본 켜짐). 끄면 이용자가 누른 "다시 받기"만 받는다
let autoSource = () => true;
export function setBodyAutoSource(fn) { autoSource = typeof fn === 'function' ? fn : () => true; }
export const bodyAuto = () => { try { return autoSource() !== false; } catch { return true; } };
/** 자동 받기 설정이 바뀌었다: 기다리던 표시를 거두고 화면에 알린다 */
export function bodyAutoChanged() {
  for (const [person, st] of [...bodyStates]) if (st.state === 'waiting') bodyStates.delete(person);
  emit();
}
const bodyStates = new Map();   // 인물 → { state: 'loading'|'waiting'|'failed', reason? }
const bodyJobs = new Map();
const bodyJobManual = new Map();   // 인물 → 그 일이 이용자가 누른 받기인가
export function bodyStatus(person) {
  if (!bodyPacked() || bodyReady(person)) return { state: 'ready' };
  const st = bodyStates.get(person);
  if (st?.state === 'loading') return st;
  if (!bodyAuto()) return st?.state === 'failed' ? st : { state: 'off' };   // 자동 받기를 끈 동안은 "꺼짐"(직접 눌러 받다 못 받았으면 그 실패)
  return st ?? { state: 'idle' };
}
async function cellularNow() { try { return (await import('../core/native-packs.js')).onCellular(); } catch { return null; } }
/**
 * 그 인물의 몸 꾸러미를 묻지 않고 받는다(작아서, 받은 자료는 설정에서 볼 수 있다). 겹쳐 부르면 하나만 돈다.
 * needNow: 이 인물이 지금 L4 이상이라 바로 필요하다. 아니면(미리 받기) 모바일 데이터일 때 와이파이를 기다린다(cellular로 덮어쓸 수 있다).
 * manual: 이용자가 직접 누른 받기("다시 받기"). 자동 받기가 꺼져 있어도 받고, 와이파이를 기다리지 않는다.
 * 자동 받기가 꺼져 있고 manual이 아니면 받지 않는다(처리방침의 "끌 수 있다"). 받는 중인 것은 끝까지 받는다.
 * → { ok: true } | { ok: false, reason: 'off'|'waiting'|'offline'|'space'|'broken'|'missing'|'other' }
 */
export function ensureBody(person, { needNow = false, cellular, manual = false } = {}) {
  if (!bodyPacked() || !person) return Promise.resolve({ ok: true });
  if (bodyJobs.has(person)) {
    // 자동으로 시작한 일(받지 않고 끝날 수 있음)이 도는 중에 이용자가 받기를 눌렀으면, 그 일이 끝난 뒤 눌린 받기를 다시 한다(눌렀는데 아무 일도 없는 일을 막는다)
    if (manual && !bodyJobManual.get(person)) return bodyJobs.get(person).then(() => ensureBody(person, { needNow, cellular, manual }));
    return bodyJobs.get(person);
  }
  const id = bodyPackId(person);
  const job = (async () => {
    await init();
    if (ready(id)) { bodyStates.delete(person); return { ok: true }; }
    if (!manual && !bodyAuto()) return { ok: false, reason: 'off' };   // 자동 받기 꺼짐: 아무것도 보내지 않는다
    if (!manual && !needNow && (cellular === undefined ? await cellularNow() : cellular) === true) {
      bodyStates.set(person, { state: 'waiting' }); emit();
      return { ok: false, reason: 'waiting' };
    }
    bodyStates.set(person, { state: 'loading' }); emit();
    const result = await install([id]);
    if (result.ok.includes(id)) { bodyStates.delete(person); return { ok: true }; }   // install이 emit한다
    const reason = result.failed[0]?.reason || 'other';
    bodyStates.set(person, { state: 'failed', reason }); emit();
    return { ok: false, reason };
  })().finally(() => { bodyJobs.delete(person); bodyJobManual.delete(person); });
  bodyJobs.set(person, job);
  bodyJobManual.set(person, !!manual);
  return job;
}
export const kitReadyFor = (person, kit) => !kit || ready(kitPackId(person, kit));
export const headReadyFor = (person, head) => !head || ready(headPackId(person, head));
export const installedIds = () => Object.keys(index.packs);
/** 받은 꾸러미의 크기(바이트) 또는 null(설정의 받은 자료 목록용) */
export const installedBytes = id => index.packs[id]?.bytes ?? null;

/** 받은 꾸러미의 그림이면 기기 안 주소. 꾸러미가 아닌 그림이거나 아직 안 받았으면 null */
export function urlOfFile(rel) {
  if (!enabled() || !storage) return null;
  const id = packOfFile(rel);
  if (id?.endsWith('.body') && !bodyPacked()) return null;   // 그림이 앱 안에 다 있는 판(개발·시험)은 늘 앱 안 그림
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

/** 몸 꾸러미 하나: 파일 하나를 받아 전체 SHA-256을 맞추고, 그림마다 SHA-256을 맞추며 풀어 임시 폴더에 쓴 뒤 한꺼번에 바꾼다 */
async function installBodyOne(id, m, progress) {
  const meta = m.packs[id];
  if (!meta || !safePackId(id) || !/^[a-f0-9]{6,40}$/.test(meta.v) || !/^[a-f0-9]{64}$/.test(String(meta.list)) || !(meta.bytes > 0)) throw fail('missing', 'not in packs.json: ' + id);
  if (index.packs[id]?.v === meta.v) { progress(meta.bytes); return; }
  const base = baseUrl(), src = `${base}/${id}/${meta.v}/`;
  const file = `${PART}/${id}@${meta.v}.body`, part = `${PART}/${id}@${meta.v}`, final = `packs/${id}@${meta.v}`;
  // 1) 파일 하나 받기: 이미 받아 둔 것(끊긴 뒤 다시)은 크기·검사값이 맞으면 건너뛴다
  let bytes = null;
  for (let t = 0; t < TRIES && !bytes; t++) {
    if (!(await storage.has(file, meta.bytes))) await storage.download(`${src}${BODY_FILE}`, file);
    const buf = await storage.readBytes(file);
    if (buf.length === Number(meta.bytes) && await hashBytes(buf) === meta.list) bytes = buf;
    else await storage.remove(file);
  }
  if (!bytes) throw fail('broken', 'body file hash mismatch: ' + id);
  // 2) 머리 글 확인 → 그림마다 확인하며 풀기(처음부터. 반쯤 푼 임시 폴더는 버린다)
  let body;
  try { body = decodeBody(bytes); } catch (error) { await storage.remove(file); throw fail('broken', String(error?.message)); }
  if (body.id !== id || body.v !== meta.v) { await storage.remove(file); throw fail('broken', 'body header mismatch: ' + id); }
  for (const f of body.files) {
    if (!/^whole\/[a-zA-Z0-9.-]+\.webp$/.test(f.n) || packOfFile(f.n) !== id) throw fail('broken', 'file not in pack: ' + f.n);
  }
  await storage.remove(part);
  let next = 0, firstError = null;
  const worker = async () => {
    while (!firstError && next < body.files.length) {
      const f = body.files[next++];
      try {
        const slice = bytes.subarray(f.start, f.start + f.b);
        if (await hashBytes(slice) !== f.h) throw fail('broken', 'file hash mismatch: ' + f.n);
        await storage.writeBytes(`${part}/${f.n}`, slice);
      } catch (error) { firstError ??= error; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL, body.files.length) }, worker));
  if (firstError) { await storage.remove(part).catch(() => {}); throw firstError; }
  await storage.writeBytes(`${part}/files.json`, new TextEncoder().encode(JSON.stringify({ id, v: meta.v, files: body.files.map(({ n, b, h }) => ({ n, b, h })) })));
  // 3) 한꺼번에 바꾸기(옷 꾸러미와 같다). 받은 파일 하나는 푼 뒤 지운다
  const old = index.packs[id];
  await storage.remove(final);
  await storage.move(part, final);
  index.packs[id] = { v: meta.v, dir: final, src, bytes: meta.bytes, at: Date.now(), kind: 'body' };   // kind: 저장소에 낱장이 없다(메모리 저장 꼴이 푼 바이트로 주소를 만든다)
  await storage.saveIndex(index);
  await storage.remove(file).catch(() => {});
  if (old && old.dir !== final) await storage.remove(old.dir);
  progress(meta.bytes);
}

async function installOne(id, m, progress) {
  if (parsePack(id)?.kind === 'body') return installBodyOne(id, m, progress);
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

async function hashBytes(bytes) {
  const d = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}
const hashText = text => hashBytes(new TextEncoder().encode(text));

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
  bodyStates.clear(); bodyJobs.clear();
  autoSource = () => true;
  if (base !== undefined) globalThis.RUNEE_PACK_BASE = base;
}
export const _state = () => ({ index, manifest, storage });
