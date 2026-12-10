// 인물 꾸러미를 기기에 두는 곳 (개발 방, 2026-11-28, briefs/개발-인물꾸러미-내려받기.md).
// 플랫폼마다 갈라지는 저장 코드는 이 파일에만 둔다(native.js와 같은 원칙). 꾸러미의 흐름(목록·검사·한꺼번에 바꾸기)은 app/character/packs.js.
//
//   폰(감싸기 안): Capacitor Filesystem의 앱 자료 폴더(Directory.Data, 앱을 지울 때만 없어진다)에 저장하고
//                 Capacitor.convertFileSrc 로 웹뷰에 보인다(같은 출처라 인증 그림을 만들 때 캔버스가 더럽혀지지 않는다).
//                 받기는 Filesystem.downloadFile(폰이 직접 받아 파일로 쓴다, 웹뷰 CORS 필요 없음). 웹뷰 캐시·IndexedDB·서비스 워커는 쓰지 않는다.
//   브라우저(개발): 같은 꼴의 가벼운 대체. 받은 파일은 검사만 하고 메모리에 잠깐 두며, 그림은 저장소 주소에서 바로 읽는다(목록은 localStorage).
//
// 꼴(모든 함수는 path = 자료 폴더 안 상대 경로, 예: 'packs/<id>@<v>/whole/a.webp')
//   kind                       'native' | 'web' | 'memory'
//   loadIndex() / saveIndex(o) 받은 꾸러미 목록(JSON)
//   urlOf(entry, name)         받은 꾸러미 entry({ dir, src })의 파일 name을 그림 주소로 (동기)
//   has(path, bytes)           그 파일이 그 크기로 있는가
//   download(url, path)        받아서 path에 쓴다(실패하면 throw)
//   readText(path)             글로 읽기
//   readBytes(path)            바이트로 읽기(Uint8Array). 몸 꾸러미(파일 하나로 묶은 것)를 풀 때 쓴다
//   writeBytes(path, bytes)    바이트를 파일로 쓰기(폴더는 알아서 만든다). 몸 꾸러미의 그림 한 장씩
//   hashOf(path)               SHA-256(16진수)
//   remove(path)               파일 또는 폴더(안까지) 지우기. 없으면 조용히
//   move(from, to)             폴더 이름 바꾸기(받은 꾸러미를 한꺼번에 바꿀 때)
//   freeBytes()                남은 저장 공간(바이트) 또는 null(알 수 없음)
import { getPlugin, isNative } from './native.js';

const INDEX = 'packs/index.json', INDEX_NEW = 'packs/index.new.json', WEB_KEY = 'runee.packs.v1';

function cap(env) { return env?.Capacitor ?? globalThis.Capacitor ?? null; }

/** 오류를 세 갈래로: 'space'(저장 공간) | 'offline'(연결) | 'other' */
export function errorKind(error) {
  const s = String(error?.message ?? error ?? '');
  if (/ENOSPC|No space|disk full|QuotaExceeded|quota|저장 공간/i.test(s) || error?.name === 'QuotaExceededError') return 'space';
  if (/network|offline|Failed to fetch|fetch failed|resolve host|timeout|timed out|connect|Unable to|ERR_|abort|Load failed/i.test(s)) return 'offline';
  return 'other';
}

async function sha256Hex(bytes) {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
}
const fromBase64 = b64 => { const s = atob(String(b64)); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
const parent = path => path.split('/').slice(0, -1).join('/');
function toBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** 폰(감싸기 안)의 저장 꼴. Filesystem 플러그인이 없으면 null */
export async function nativeStorage(env) {
  const { api: fs } = await getPlugin('Filesystem', env);
  if (!fs) return null;
  const C = cap(env);
  const DATA = 'DATA';
  let rootUri = '';
  try { rootUri = String((await fs.getUri({ path: '', directory: DATA })).uri || '').replace(/\/+$/, ''); } catch { rootUri = ''; }
  const made = new Set();   // 이번 실행에서 만든 폴더(그림마다 다시 묻지 않는다. 무엇이든 지우면 비운다)
  const mkdir = async path => { if (!path || made.has(path)) return; made.add(path); try { await fs.mkdir({ path, directory: DATA, recursive: true }); } catch { /* 이미 있음 */ } };
  const readText = async path => String((await fs.readFile({ path, directory: DATA, encoding: 'utf8' })).data ?? '');
  const writeText = async (path, text) => { await mkdir(parent(path)); await fs.writeFile({ path, directory: DATA, data: text, encoding: 'utf8', recursive: true }); };
  const remove = async path => {
    made.clear();
    try { await fs.rmdir({ path, directory: DATA, recursive: true }); return; } catch { /* 폴더가 아님 */ }
    try { await fs.deleteFile({ path, directory: DATA }); } catch { /* 없음 */ }
  };
  return {
    kind: 'native',
    async loadIndex() {
      for (const p of [INDEX, INDEX_NEW]) { try { return JSON.parse(await readText(p)); } catch { /* 다음 */ } }
      return null;
    },
    async saveIndex(obj) {   // 새 파일에 다 쓴 뒤 바꿔 끼운다(쓰다 끊겨도 옛 목록이나 새 목록 중 하나는 온전하다)
      await writeText(INDEX_NEW, JSON.stringify(obj));
      await remove(INDEX);
      await fs.rename({ from: INDEX_NEW, to: INDEX, directory: DATA, toDirectory: DATA });
    },
    urlOf(entry, name) {
      const uri = `${rootUri}/${entry.dir}/${name}`;
      return typeof C?.convertFileSrc === 'function' ? C.convertFileSrc(uri) : uri;
    },
    async has(path, bytes) {
      try { const s = await fs.stat({ path, directory: DATA }); return s.type !== 'directory' && (bytes == null || Number(s.size) === Number(bytes)); } catch { return false; }
    },
    async download(url, path) {
      await mkdir(parent(path));
      if (typeof fs.downloadFile === 'function') {
        await fs.downloadFile({ url, path, directory: DATA, recursive: true, connectTimeout: 15000, readTimeout: 20000 });
        return;
      }
      const res = await fetch(url, { cache: 'no-store' });   // 플러그인이 받기를 못 하는 옛 판: 웹뷰로 받는다(저장소 CORS 필요)
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = new Uint8Array(await res.arrayBuffer());
      let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      await fs.writeFile({ path, directory: DATA, data: btoa(s), recursive: true });
    },
    readText,
    async readBytes(path) { return fromBase64((await fs.readFile({ path, directory: DATA })).data); },
    async writeBytes(path, bytes) { await mkdir(parent(path)); await fs.writeFile({ path, directory: DATA, data: toBase64(bytes), recursive: true }); },
    async hashOf(path) { return sha256Hex(fromBase64((await fs.readFile({ path, directory: DATA })).data)); },
    remove,
    async move(from, to) { await mkdir(parent(to)); await fs.rename({ from, to, directory: DATA, toDirectory: DATA }); },
    async freeBytes() { return null; },   // Filesystem 플러그인에 남은 공간 묻기가 없다. 쓰다가 공간 오류가 나면 'space'로 알린다(errorKind)
  };
}

/** 브라우저(개발)·시험용 가벼운 꼴. 받은 파일은 메모리에만 잠깐 두고, 그림은 저장소 주소(entry.src)에서 바로 읽는다 */
export function memoryStorage({ fetchImpl = globalThis.fetch?.bind(globalThis), persist = null, freeBytes = null } = {}) {
  const files = new Map();   // path → Uint8Array
  const blobUrls = new Map();   // path → { f, href } (urlOf가 만든 주소)
  let saved = null;
  return {
    kind: persist ? 'web' : 'memory',
    files,
    async loadIndex() { try { return persist ? JSON.parse(persist.getItem(WEB_KEY) || 'null') : structuredClone(saved); } catch { return null; } },
    async saveIndex(obj) { if (persist) persist.setItem(WEB_KEY, JSON.stringify(obj)); else saved = structuredClone(obj); },
    urlOf(entry, name) {
      // 몸 꾸러미는 저장소에 낱장이 없다(파일 하나로 올린다): 푼 그림이 메모리에 있으면 그 바이트로 주소를 만든다(점검·시험용 대체)
      const path = `${entry.dir}/${name}`, f = files.get(path);
      if (entry.kind === 'body' && f && typeof URL?.createObjectURL === 'function' && typeof Blob === 'function') {
        let url = blobUrls.get(path);
        if (!url || url.f !== f) { url = { f, href: URL.createObjectURL(new Blob([f], { type: 'image/webp' })) }; blobUrls.set(path, url); }
        return url.href;
      }
      return `${entry.src}${name}`;
    },
    async has(path, bytes) { const f = files.get(path); return !!f && (bytes == null || f.length === Number(bytes)); },
    async download(url, path) {
      const res = await fetchImpl(url, { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      files.set(path, new Uint8Array(await res.arrayBuffer()));
    },
    async readText(path) { const f = files.get(path); if (!f) throw new Error('not found: ' + path); return new TextDecoder().decode(f); },
    async readBytes(path) { const f = files.get(path); if (!f) throw new Error('not found: ' + path); return f; },
    async writeBytes(path, bytes) { files.set(path, bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)); },
    async hashOf(path) { const f = files.get(path); if (!f) throw new Error('not found: ' + path); return sha256Hex(f); },
    async remove(path) { for (const k of [...files.keys()]) if (k === path || k.startsWith(path + '/')) files.delete(k); },
    async move(from, to) { for (const [k, v] of [...files.entries()]) if (k.startsWith(from + '/')) { files.delete(k); files.set(to + k.slice(from.length), v); } },
    async freeBytes() {
      if (typeof freeBytes === 'function') return freeBytes();
      if (freeBytes != null) return freeBytes;
      try { const e = await globalThis.navigator?.storage?.estimate?.(); return e && e.quota ? e.quota - (e.usage || 0) : null; } catch { return null; }
    },
  };
}

/** 지금 기기에 맞는 저장 꼴 */
export async function packStorage(env) {
  if (isNative(env)) { const s = await nativeStorage(env); if (s) return s; }
  let ls = null;
  try { ls = globalThis.localStorage ?? null; } catch { ls = null; }
  return memoryStorage({ persist: ls });
}

/** 지금 연결이 모바일 데이터인가: true | false | null(알 수 없음). 안드로이드 크롬·웹뷰는 navigator.connection.type 을 준다 */
export function onCellular() {
  const c = globalThis.navigator?.connection;
  if (!c || !c.type || c.type === 'unknown') return null;
  return c.type === 'cellular';
}
