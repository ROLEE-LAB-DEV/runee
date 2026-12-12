// 다른 방의 모듈을 불러오는 곳. 파일이 없으면 "준비 중"으로 두고, 생기면 다음 화면 이동 때 자동으로 끼운다.
import * as characterLite from './character-lite.js';
import * as engineLite from './engine-lite.js';
import { memoEngine } from './engine-memo.js';

const url = rel => new URL(rel, import.meta.url).href;

// route → 기능 모듈 파일
export const SLOT_FILES = {
  run: '../run/index.js',
  share: '../run/index.js',
  battle: '../game/index.js',
};
const CHARACTER = '../character/index.js';
const ENGINE = '../../engine/index.js';

const cache = new Map();   // 파일 → 모듈(성공한 것만)
const missing = new Map(); // 파일 → 마지막으로 없다고 확인한 시각

async function exists(href) {
  try { const r = await fetch(href, { method: 'HEAD', cache: 'no-store' }); return r.ok; } catch (e) { return false; }
}

/** 파일이 있으면 불러오고, 없으면 null. 한 번 불러온 모듈은 다시 불러오지 않는다. */
export async function load(rel) {
  if (cache.has(rel)) return cache.get(rel);
  if (missing.has(rel) && Date.now() - missing.get(rel) < 8000) return null; // 방금 없다고 확인한 파일은 잠시 다시 묻지 않는다
  const href = url(rel);
  try {
    const mod = await Promise.race([import(href), new Promise((_, rej) => setTimeout(() => rej(new Error('시간 초과(20초)')), 20000))]);
    cache.set(rel, mod);
    missing.delete(rel);
    return mod;
  } catch (e) {
    console.warn('[modules] 불러오지 못했어요:', rel, e);
    missing.set(rel, Date.now());
    return null;
  }
}

/** 캐릭터·계산 모듈. 진짜가 있으면 진짜, 없으면 임시판(없는 함수는 임시판으로 채운다). */
export async function loadShared() {
  const [ch, en] = await Promise.all([load(CHARACTER), load(ENGINE)]);
  const character = { ...characterLite, ...(ch || {}), options: ch?.options || characterLite.options };
  // 진짜 엔진이면 같은 기록·같은 날의 계산을 다시 쓰는 기억 층을 씌운다(2026-12-12, core/engine-memo.js)
  const engine = en ? memoEngine({ ...engineLite, ...en }) : { ...engineLite };
  return {
    character, engine,
    status: {
      character: ch ? 'real' : 'lite',
      engine: en ? 'real' : 'lite',
      run: cache.has(SLOT_FILES.run) ? 'real' : 'none',
      game: cache.has(SLOT_FILES.battle) ? 'real' : 'none',
    },
  };
}

const retried = new Map();
export async function slotModule(route) {
  const f = SLOT_FILES[route];
  if (!f) return null;
  let m = await load(f);
  // 파일은 있는데 아직 화면(mount)이 없으면, 방이 파일을 채웠을 수 있으니 잠시 뒤 새로 불러 본다.
  if (m && typeof m.mount !== 'function' && Date.now() - (retried.get(f) || 0) > 8000) {
    retried.set(f, Date.now());
    try { m = await import(url(f) + '?r=' + Date.now()); cache.set(f, m); } catch (e) { console.warn('[modules] 다시 불러오지 못했어요', f, e); }
  }
  return m;
}

export function status() {
  const mod = rel => cache.get(rel);
  const slot = rel => (typeof mod(rel)?.mount === 'function' ? '연결됨' : mod(rel) ? '파일은 있지만 화면(mount)은 아직이에요' : '준비 중');
  return {
    '캐릭터 (app/character)': mod(CHARACTER)?.render ? '연결됨' : '임시 그림 사용 중',
    '계산 (engine)': mod(ENGINE)?.applyRun ? '연결됨' : '임시 계산 사용 중',
    '오늘의 훈련 (app/run)': slot(SLOT_FILES.run),
    '캐릭터 대결 (app/game)': slot(SLOT_FILES.battle),
  };
}

/** 모든 슬롯을 한 번씩 확인해 상태 표시를 최신으로 만든다(설정 화면용). */
export async function refreshStatus() {
  await Promise.all([CHARACTER, ENGINE, SLOT_FILES.run, SLOT_FILES.battle].map(load));
  return status();
}
