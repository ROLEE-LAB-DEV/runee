// 저장소: 이 브라우저 안(localStorage)에만 저장한다. 서버·계정은 없다.
// 사용: store.get(key), store.set(key, value), store.subscribe(key, fn) → 해제 함수
// 키 목록: app, character, body, runs, inventory, wallet, battles, certs, entries, settings
const PREFIX = 'runee.v1.';
const listeners = new Map(); // key → Set<fn>
const memory = new Map();    // localStorage를 못 쓰는 환경(사생활 보호 창 등)에서의 대체

function readRaw(key) {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw === null ? undefined : JSON.parse(raw);
  } catch (e) {
    return memory.get(key);
  }
}

function writeRaw(key, value) {
  try {
    if (value === undefined) localStorage.removeItem(PREFIX + key);
    else localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch (e) {
    if (value === undefined) memory.delete(key);
    else memory.set(key, value);
  }
}

function notify(key) {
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
    writeRaw(key, clone(value));
    notify(key);
    return value;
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
    const out = new Set(memory.keys());
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(PREFIX)) out.add(k.slice(PREFIX.length));
      }
    } catch (e) { /* 무시 */ }
    return [...out];
  },
  /** 모든 자료를 지운다(설정 > 자료 지우기). */
  clearAll() {
    const keys = this.keys();
    for (const k of keys) writeRaw(k, undefined);
    memory.clear();
    try { for (const k of Object.keys(localStorage)) if (k.startsWith('runee')) localStorage.removeItem(k); } catch (e) { /* 무시 */ }
    for (const k of keys) notify(k);
  },
};

export default store;
