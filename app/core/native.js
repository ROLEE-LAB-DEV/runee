// 폰 기능 다리 (2026-11-21, 안드로이드 감싸기 1차).
// 감싸기(Capacitor) 앱 안에서 열렸으면 폰 기능을, 브라우저에서 열렸으면 지금의 웹 방식을 쓴다.
// 빌드 단계가 없으므로 플러그인은 가져오지(import) 않고 감싸기가 넣어 주는 window.Capacitor로 이름만 불러 쓴다.
// 이 모듈은 브라우저·node 양쪽에서 불러지고, 시험에서는 env.Capacitor에 가짜를 넣는다.
//
// 쓰는 법
//   import * as native from './native.js';
//   native.isNative()                    // 감싸기 안인가
//   await native.shareFiles(files, {title, text})   // → { ok, method:'native-share' } | null(웹 방식으로 하라는 뜻)
//   await native.location.status() / request()      // 'granted' | 'denied' | 'prompt' | 'unknown'
//   native.platform() / native.videoFormats() / native.saveFile()   (플랫폼 이름으로 갈라지는 코드는 이 파일에만 둔다)
// 건강 기록 읽기는 core/health.js, 이 파일의 getPlugin을 써서 같은 방식으로 붙는다

import { SAVE_HINT } from '../copy/share.js';

const cache = new Map();

function cap(env) { return env?.Capacitor ?? globalThis.Capacitor ?? null; }

export function isNative(env) {
  try { return Boolean(cap(env)?.isNativePlatform?.()); } catch { return false; }
}

export function platform(env) {
  try { return cap(env)?.getPlatform?.() ?? 'web'; } catch { return 'web'; }
}

let coreLoading = null;

/**
 * 이 앱은 빌드 단계가 없어서 @capacitor/core 를 묶어 넣지 않는다. 안드로이드·아이폰의 기본 다리(native-bridge.js)는
 * window.Capacitor 에 toNative 만 넣어 주므로, registerPlugin 이 없으면 감싸기가 app/vendor/capacitor.js(@capacitor/core 의
 * 단독 실행판, 약 9KB. mobile/scripts/sync-web.mjs 가 복사)를 한 번 불러 온다. 브라우저(웹)에서는 부르지 않는다.
 */
function ensureCore(env) {
  const c = cap(env);
  if (!c || !isNative(env)) return Promise.resolve(null);
  if (typeof c.registerPlugin === 'function') return Promise.resolve(c);
  if (env?.loadCore) return Promise.resolve(env.loadCore(c));
  coreLoading ??= new Promise(resolve => {
    try {
      const script = document.createElement('script');
      script.src = new URL('../vendor/capacitor.js', import.meta.url).href;
      script.onload = () => resolve(globalThis.Capacitor ?? null);
      script.onerror = () => resolve(null);
      document.head.append(script);
    } catch { resolve(null); }
  });
  return coreLoading;
}

/** 감싸기에 들어 있는 플러그인 하나(없으면 null). 같은 이름은 한 번만 등록한다 */
export async function getPlugin(name, env) {
  // 플러그인 프록시를 promise로 바로 돌려주면 `then` 조회가 끼어들 수 있어, { api } 로 감싸서 돌려준다
  const c = await ensureCore(env);
  if (!c || typeof c.registerPlugin !== 'function') return { api: null };
  const owner = env?.Capacitor ?? 'global';
  const store = cache.get(owner) ?? cache.set(owner, new Map()).get(owner);
  if (!store.has(name)) {
    try { store.set(name, c.registerPlugin(name)); } catch { store.set(name, null); }
  }
  return { api: store.get(name) };
}

// iOS: 나중에 AVAudioSession으로 다른 앱 오디오 상태와 혼합 정책을 연결한다.
function iosOtherMusicActive() {}

export async function otherMusicActive(env) {
  if (platform(env) === 'ios') return iosOtherMusicActive();
  if (platform(env) !== 'android') return;
  try {
    const { api } = await getPlugin('RuneeMusic', env);
    return (await api?.otherMusicActive())?.active;
  } catch { return undefined; }
}

export function androidMusic(env) {
  if (platform(env) !== 'android') return null;
  const call = (method, options) => {
    getPlugin('RuneeMusic', env).then(({ api }) => api?.[method](options)).catch(() => {});
  };
  return {
    startsWithoutInput: true,
    sync: options => call('sync', options),
    duck: () => call('duck', {}),
    playEffect: (kind, duckMusic) => call('playEffect', { kind, duckMusic }),
  };
}

// ───────────────────────── 공유 ─────────────────────────

function toBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error('파일을 읽지 못했어요'));
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.readAsDataURL(blob);
  });
}

const safeName = name => String(name || 'runee').replace(/[\\/:*?"<>|]+/g, '_');

/**
 * 파일을 시스템 공유 창으로 보낸다. 감싸기 안이 아니면 null(= 웹 방식으로 하라).
 * 반환: { ok: true, method: 'native-share' } 보냈음 / { ok: false, method: 'native-share' } 사용자가 닫음 / null
 */
export async function shareFiles(files, { title, text, env, toBase64: encode = toBase64 } = {}) {
  const { api: Share } = await getPlugin('Share', env);
  const { api: Filesystem } = await getPlugin('Filesystem', env);
  if (!Share || !Filesystem) return null;
  const list = Array.from(files ?? []);
  if (!list.length) return null;
  const uris = [];
  try {
    const stamp = Date.now();
    for (const [index, file] of list.entries()) {
      const written = await Filesystem.writeFile({
        path: `share/${stamp}-${index}-${safeName(file.name)}`,
        data: await encode(file),
        directory: 'CACHE',
        recursive: true,
      });
      uris.push(written.uri);
    }
    await Share.share({ title, text, files: uris, dialogTitle: title });
    return { ok: true, method: 'native-share' };
  } catch (error) {
    // 공유 창을 그냥 닫으면 오류로 오는 기기가 있다
    if (/cancel/i.test(String(error?.message ?? error)) || error?.name === 'AbortError') return { ok: false, method: 'native-share' };
    return null; // 못 보냈으면 웹 방식(내려받기)으로 물러선다
  }
}

// ───────────────────────── 위치 ─────────────────────────
// 위치를 읽는 것은 지금처럼 브라우저의 navigator.geolocation(웹뷰)이 한다. 감싸기는 안드로이드 위치 권한만 묻는다.
// 화면을 켜 둔 동안만 기록한다. 화면 끔·백그라운드 기록은 foreground service가 필요해 1차에서 뺐다(결과 문서 참고).

export const location = {
  async status(env) {
    const { api: Geolocation } = await getPlugin('Geolocation', env);
    if (!Geolocation) return 'unknown';
    try {
      const { location: state } = await Geolocation.checkPermissions();
      return state === 'granted' || state === 'denied' || state === 'prompt' ? state : 'prompt';
    } catch { return 'unknown'; }
  },
  async request(env) {
    const { api: Geolocation } = await getPlugin('Geolocation', env);
    if (!Geolocation) return 'unknown';
    try {
      const { location: state } = await Geolocation.requestPermissions({ permissions: ['location'] });
      return state === 'granted' ? 'granted' : state === 'denied' ? 'denied' : 'prompt';
    } catch { return 'denied'; }
  },
};

// ───────────────────────── 플랫폼마다 달라지는 것 (이름으로 갈라지는 곳은 여기뿐) ─────────────────────────

/** 인증 영상으로 고를 수 있는 형식 순서. 아이폰 웹뷰·사진 보관함은 MP4만 받으므로 MP4만, 그 밖에는 MP4 다음 WebM */
export function videoFormats(env) {
  return platform(env) === 'ios' ? ['mp4'] : ['mp4', 'webm'];
}

/** 아이폰(HealthKit)은 읽기 허용 여부를 앱에 알려 주지 않는다 → 빈 결과의 뜻이 "기록 없음 또는 허용 안 함" */
export function healthReadsHidden(env) { return platform(env) === 'ios'; }

/** 건강 기록 저장소의 이름(화면 문구용): 안드로이드 헬스 커넥트, 아이폰 건강 앱 */
export function healthStoreName(env) {
  return platform(env) === 'ios' ? '건강 앱' : '헬스 커넥트';
}

const galleryTypes = new Set(['image/png', 'image/gif', 'video/mp4', 'video/webm']);

function galleryFileName(name) {
  const stamp = new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-');
  return safeName(name).replace(/(\.[^.]+)$|$/, `-${stamp}$1`);
}

/** 폰에서 파일을 저장한다. 반환: { ok, method: 'gallery' | 'share', hint } | null(웹 내려받기 안내) */
export async function saveFile(file, { title, text, env, toBase64: encode = toBase64 } = {}) {
  const os = platform(env);
  const mimeType = file.type?.split(';')[0];
  let data;
  if (os === 'android' && galleryTypes.has(mimeType)) {
    try {
      const { api } = await getPlugin('RuneeGallery', env);
      if (api && cap(env)?.isPluginAvailable?.('RuneeGallery') !== false) {
        data = await encode(file);
        const saved = await api.saveToGallery({ data, fileName: galleryFileName(file.name), mimeType });
        if (saved?.ok === true && saved.supported !== false) return { ok: true, method: 'gallery', hint: SAVE_HINT.gallery };
      }
    } catch { /* 저장을 마치지 못하면 공유 창을 연다. */ }
  }
  // 아이폰은 나중에 사진 보관함 저장을 연결할 자리다. 지금은 공유 창을 연다.
  const out = await shareFiles([file], { title, text, env, toBase64: value => data ?? encode(value) });
  if (!out) return null;
  return { ok: out.ok, method: 'share', hint: os === 'ios' ? SAVE_HINT.iosShare : SAVE_HINT.share };
}

/**
 * 글 한 줄을 시스템 공유 창으로 보낸다(러너 코드 등). 감싸기 안이 아니면 null(= 웹 방식으로 하라).
 * 반환: { ok: true } 보냈음 / { ok: false } 사용자가 닫음 / null 못 보냄
 */
export async function shareText(text, { title, env } = {}) {
  const { api: Share } = await getPlugin('Share', env);
  if (!Share) return null;
  try {
    await Share.share({ title, text, dialogTitle: title });
    return { ok: true };
  } catch (error) {
    if (/cancel/i.test(String(error?.message ?? error)) || error?.name === 'AbortError') return { ok: false };
    return null;
  }
}
