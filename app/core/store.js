// 저장소: 이 브라우저 안(localStorage)에만 저장한다. 서버·계정은 없다.
// 사용: store.get(key), store.set(key, value), store.subscribe(key, fn) → 해제 함수
// 키 목록: app(storeVersion 포함), character, body, runs, inventory, wallet, battles, certs, entries, settings, profile, gifts 등(app/README.md)
const PREFIX = 'runee.v1.';
const SNAPSHOT = PREFIX + '__transaction';
const listeners = new Map(); // key → Set<fn>
const memory = new Map();    // localStorage 접근이 차단된 환경에서의 대체
let cachedRaw, cachedSnapshot;

function storage() {
  try { return globalThis.localStorage; } catch { return undefined; }
}

function snapshot(backend) {
  const raw = backend?.getItem(SNAPSHOT) ?? null;
  if (raw !== cachedRaw) {
    cachedSnapshot = raw === null ? {} : JSON.parse(raw);
    cachedRaw = raw;
  }
  return cachedSnapshot;
}

function readRaw(key, backend = storage(), saved = snapshot(backend)) {
  if (Object.hasOwn(saved, key)) return saved[key][0];
  if (!backend) return memory.get(key);
  const raw = backend.getItem(PREFIX + key);
  if (raw === null) return undefined;
  try { return JSON.parse(raw); } catch { return undefined; }
}

function commit(backend, saved, changes) {
  if (!backend) {
    for (const [key, value] of changes) {
      if (value === undefined) memory.delete(key);
      else memory.set(key, value);
    }
    return;
  }
  const next = { ...saved };
  for (const [key, value] of changes) {
    Object.defineProperty(next, key, { enumerable: true, configurable: true, value: value === undefined ? [] : [value] });
  }
  const raw = JSON.stringify(next);
  backend.setItem(SNAPSHOT, raw); // 유일한 커밋 지점. 용량 오류는 호출자에게 전달한다.
  cachedRaw = raw;
  cachedSnapshot = next;
  for (const key of changes.keys()) {
    try { backend.removeItem(PREFIX + key); } catch { /* 새 사본이 우선한다. */ }
  }
}

function notify(key) {
  if (!listeners.get(key)?.size && !listeners.get('*')?.size) return;
  const value = clone(readRaw(key));
  for (const fn of [...(listeners.get(key) || [])]) {
    try { fn(value); } catch (e) { console.error('[store] 구독 함수 오류', key, e); }
  }
  for (const fn of [...(listeners.get('*') || [])]) {
    try { fn(value, key); } catch (e) { console.error('[store] 구독 함수 오류', key, e); }
  }
}

function clone(v) {
  return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
}

export const store = {
  /** 값을 읽는다. 복사본을 돌려주므로 고쳐도 저장되지 않는다. 없으면 fallback(기본 undefined→null). */
  get(key, fallback = null) {
    const v = readRaw(key);
    return v === undefined ? fallback : clone(v);
  },
  /** 값을 저장하고 구독자에게 알린다. undefined를 주면 지운다. */
  set(key, value) {
    const backend = storage();
    const saved = snapshot(backend);
    if (!backend || Object.hasOwn(saved, key)) commit(backend, saved, new Map([[key, clone(value)]]));
    else if (value === undefined) backend.removeItem(PREFIX + key);
    else backend.setItem(PREFIX + key, JSON.stringify(value));
    notify(key);
    return value;
  },
  /** 동기 콜백의 쓰기를 하나로 저장하고, 성공한 뒤에만 구독자에게 알린다. */
  transaction(change) {
    const backend = storage();
    const saved = snapshot(backend);
    const changes = new Map();
    const result = change({
      get(key, fallback = null) {
        const value = changes.has(key) ? changes.get(key) : readRaw(key, backend, saved);
        return value === undefined ? fallback : clone(value);
      },
      set(key, value) { changes.set(key, clone(value)); return value; },
    });
    if (changes.size) commit(backend, saved, changes);
    for (const key of changes.keys()) notify(key);
    return result;
  },
  /** 현재 값을 고쳐서 저장한다. store.update('wallet', w => { w.sweat += 5; return w; }) */
  update(key, fn, fallback = null) {
    const next = fn(this.get(key, fallback));
    this.set(key, next === undefined ? this.get(key, fallback) : next);
  },
  /** 값이 바뀌면 fn(value)을 부른다. 돌려받은 함수를 부르면 해제된다. '*' 키는 fn(value, key). */
  subscribe(key, fn) {
    if (!listeners.has(key)) listeners.set(key, new Set());
    listeners.get(key).add(fn);
    return () => listeners.get(key)?.delete(fn);
  },
  has(key) { return readRaw(key) !== undefined; },
  keys() {
    const backend = storage();
    const out = new Set(backend ? [] : memory.keys());
    if (backend) {
      for (let i = 0; i < backend.length; i++) {
        const k = backend.key(i);
        if (k && k !== SNAPSHOT && k.startsWith(PREFIX)) out.add(k.slice(PREFIX.length));
      }
      for (const [key, entry] of Object.entries(snapshot(backend))) {
        if (entry.length) out.add(key);
        else out.delete(key);
      }
    }
    return [...out];
  },
  /** 모든 자료를 지운다(설정 > 자료 지우기). */
  clearAll() {
    const keys = this.keys();
    const backend = storage();
    if (backend) {
      for (let i = backend.length - 1; i >= 0; i--) {
        const key = backend.key(i);
        if (key?.startsWith('runee') && key !== SNAPSHOT) backend.removeItem(key);
      }
      backend.removeItem(SNAPSHOT);
    }
    memory.clear();
    for (const k of keys) notify(k);
  },
};

export default store;
