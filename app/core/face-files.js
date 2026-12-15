// 닮은 러너 그림을 기기에 두는 곳 (2026-12-16, design/A18 4장). 플랫폼마다 갈라지는 저장 코드는 이 파일에만 둔다(native-packs.js와 같은 원칙).
//   폰(감싸기 안): 앱 자료 폴더 face/<그림 id>@<판>/whole/*.webp (Capacitor Filesystem, 앱을 지울 때만 없어진다). 주소는 convertFileSrc(같은 출처).
//   브라우저(개발): IndexedDB 'runee-face'에 그림 바이트를 두고 blob: 주소로 보인다(같은 출처라 인증 그림 캔버스가 더럽혀지지 않는다).
//   node 시험: 메모리.
// 꼴: { kind, save(dir, files[{ n, bytes }]), urls(dir, names) → Promise<Map<n, 주소>|null>(하나라도 없으면 null), remove(dir) }
// 사진 원본은 여기에 두지 않는다(보낸 뒤 바로 버린다).
import { isNative } from './native.js';
import { nativeStorage } from './native-packs.js';

const ROOT = 'face';

export function memoryFaceFiles() {
  const files = new Map();
  return {
    kind: 'memory', files,
    async save(dir, list) { for (const f of list) files.set(`${dir}/${f.n}`, f.bytes); },
    async urls(dir, names) {
      const out = new Map();
      for (const n of names) { if (!files.has(`${dir}/${n}`)) return null; out.set(n, `mem://face/${dir}/${n}`); }
      return out;
    },
    async remove(dir) { for (const k of [...files.keys()]) if (k.startsWith(dir + '/')) files.delete(k); },
  };
}

function idb() {
  return new Promise((res, rej) => {
    const req = globalThis.indexedDB.open('runee-face', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('files');
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });
}
const tx = (db, mode, fn) => new Promise((res, rej) => {
  const t = db.transaction('files', mode), os = t.objectStore('files');
  const out = fn(os);
  t.oncomplete = () => res(out?.result ?? out);
  t.onerror = () => rej(t.error);
  t.onabort = () => rej(t.error);
});

export function webFaceFiles() {
  const made = new Map();   // 열쇠 → blob 주소(지울 때 놓아 준다)
  return {
    kind: 'web',
    async save(dir, list) {
      const db = await idb();
      await tx(db, 'readwrite', os => { for (const f of list) os.put(new Blob([f.bytes], { type: 'image/webp' }), `${dir}/${f.n}`); });
      db.close();
    },
    async urls(dir, names) {
      const db = await idb();
      const out = new Map();
      try {
        for (const n of names) {
          const k = `${dir}/${n}`;
          const blob = await tx(db, 'readonly', os => os.get(k));
          if (!blob) return null;
          if (!made.has(k)) made.set(k, URL.createObjectURL(blob));
          out.set(n, made.get(k));
        }
      } finally { db.close(); }
      return out;
    },
    async remove(dir) {
      const db = await idb();
      await tx(db, 'readwrite', os => os.delete(IDBKeyRange.bound(dir + '/', dir + '/￿')));
      db.close();
      for (const [k, u] of [...made]) if (k.startsWith(dir + '/')) { try { URL.revokeObjectURL(u); } catch { /* 없음 */ } made.delete(k); }
    },
  };
}

export async function nativeFaceFiles(env) {
  const s = await nativeStorage(env);
  if (!s) return null;
  return {
    kind: 'native',
    async save(dir, list) { for (const f of list) await s.writeBytes(`${ROOT}/${dir}/${f.n}`, f.bytes); },
    async urls(dir, names) {
      const out = new Map();
      for (const n of names) { if (!(await s.has(`${ROOT}/${dir}/${n}`))) return null; out.set(n, s.urlOf({ dir: `${ROOT}/${dir}` }, n)); }
      return out;
    },
    async remove(dir) { await s.remove(`${ROOT}/${dir}`); },
  };
}

/** 지금 기기에 맞는 저장 꼴 */
export async function faceFiles(env) {
  if (isNative(env)) { const s = await nativeFaceFiles(env); if (s) return s; }
  if (globalThis.indexedDB && typeof URL?.createObjectURL === 'function') return webFaceFiles();
  return memoryFaceFiles();
}
