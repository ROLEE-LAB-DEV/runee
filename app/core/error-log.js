// 오류 모음: 전역 오류와 처리 안 된 약속 거부를 이 기기 안에 최근 200개까지만 둔다(설정 > 문제 보내기가 읽는다).
// 앱 자료 저장소(store)와 따로 localStorage 한 칸에 두어 백업·성장 계산에 섞이지 않는다. 문구·건강 기록은 넣지 않고 오류 이름·메시지·위치만 짧게 남긴다.
export const ERROR_KEY = 'runee.errors';
export const MAX_ERRORS = 200;
const MAX_BYTES = 120_000; // 이 크기를 넘으면 오래된 것부터 버린다(저장 한도를 아끼려고)
const clip = (value, n) => String(value ?? '').replace(/\s+/g, ' ').slice(0, n);

function backend(env) {
  try { return env?.localStorage ?? globalThis.localStorage ?? null; } catch { return null; }
}

export function readErrors(env) {
  try {
    const list = JSON.parse(backend(env)?.getItem(ERROR_KEY) ?? '[]');
    return Array.isArray(list) ? list : [];
  } catch { return []; }
}

/** 오류 하나를 남긴다. 저장이 안 돼도 앱은 계속 돈다. */
export function logError(error, kind = 'error', { env, now = new Date(), where } = {}) {
  const store = backend(env);
  if (!store) return false;
  try {
    const entry = {
      at: now.toISOString(), kind: clip(kind, 30),
      name: clip(error?.name ?? typeof error, 60),
      message: clip(error?.message ?? error, 300),
      ...(error?.stack && { stack: String(error.stack).split('\n').slice(0, 6).map(line => clip(line, 160)).join('\n') }),
      ...(where && { where: clip(where, 120) }),
    };
    let list = [...readErrors(env), entry].slice(-MAX_ERRORS);
    let raw = JSON.stringify(list);
    while (raw.length > MAX_BYTES && list.length > 1) { list = list.slice(Math.ceil(list.length / 4)); raw = JSON.stringify(list); }
    store.setItem(ERROR_KEY, raw);
    return true;
  } catch { return false; }
}

export function clearErrors(env) { try { backend(env)?.removeItem(ERROR_KEY); } catch { /* 무시 */ } }

/** 전역 오류와 약속 거부를 모은다. 한 번만 단다. */
export function installErrorLog(target = globalThis) {
  if (!target || target.__runeeErrorLog) return;
  target.__runeeErrorLog = true;
  target.addEventListener?.('error', event => {
    logError(event.error ?? { name: 'Error', message: event.message }, 'window-error', { where: event.filename ? `${String(event.filename).split('/').slice(-2).join('/')}:${event.lineno}` : undefined });
  });
  target.addEventListener?.('unhandledrejection', event => logError(event.reason ?? { name: 'Rejection', message: 'unknown' }, 'promise-rejection'));
}
