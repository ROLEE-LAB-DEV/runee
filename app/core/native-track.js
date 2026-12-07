// 폰 앱의 백그라운드 위치 기록 (2026-11-24, 기록 방 필수 1·2): 화면이 꺼지거나 다른 앱으로 가도 달린 길이 이어서 기록되고,
// 앱이 죽어도 기기 안 파일에 남아 다시 열면 "이어 달리기 / 저장 / 버리기"를 고를 수 있다.
// 안드로이드 앞 단계 서비스(RuneeTrackService, 위치 종류)가 점을 모아 파일에 이어 쓰고, 이 어댑터가 1초마다(화면이 돌아오면 바로)
// 가져와 기록기(run/lib/recorder.js)에 브라우저 위치 읽기(watchPosition)와 같은 모양으로 넘긴다. 폰 앱이 아니면 null(= 브라우저 위치 읽기를 그대로 쓴다).
// 서버로 보내는 것은 없다. 점은 이 기기 안에서만 쓴다.
import * as native from './native.js';
import { deletedRunMatcher, mergedIds } from './run-merge.js';

export function vibrateWebKm(navigator = globalThis.navigator) {
  try { return navigator?.vibrate?.([150, 120, 150]) === true; } catch { return false; }
}

export async function testKmVibrate(env) {
  if (!native.isNative(env) || native.platform(env) !== 'android') return vibrateWebKm(env?.navigator);
  try {
    const { api } = await native.getPlugin('RuneeTrack', env);
    return (await api?.testKmVibrate())?.requested === true;
  } catch { return false; }
}

/** 알림 허용 여부: true / false, 안드로이드 폰 앱이 아니거나 읽지 못하면 null (읽기만 하고 묻지 않는다) */
export async function notificationStatus(env) {
  if (!native.isNative(env) || native.platform(env) !== 'android') return null;
  try {
    const { api } = await native.getPlugin('RuneeTrack', env);
    const enabled = (await api?.notificationStatus())?.enabled;
    return typeof enabled === 'boolean' ? enabled : null;
  } catch { return null; }
}

// The service file and the saved GPS run use the same id. A same-session screen
// visit may see a run that WebView has yet to write to disk, so only hide it then.
export async function recoverUnstoredTrack(store, geo = nativeGeo(), { clearStored = false } = {}) {
  const found = await geo?.recover();
  if (!found?.id) return found;
  const { id } = found;
  const stored = (store.get('runs') ?? []).some(run => run.id === id) ||
    mergedIds(store).has(id) || deletedRunMatcher(store)({ id, source: 'gps' });
  if (!stored) return found;
  if (clearStored && !await geo.discard(id)) return { failed: true, cleanupFailed: true };
  return null;
}

export function nativeGeo(env) {
  if (!native.isNative(env) || native.platform(env) !== 'android') return null;
  const doc = env?.document ?? globalThis.document;
  const timers = env?.timers ?? globalThis;
  const sessions = new Map();
  let counter = 0;
  let nextIndex = 0;   // 서비스 점 목록에서 이미 가져간 곳(이어 달릴 때 이어서 읽는다)
  let finishing;
  // 플러그인 프록시를 async 함수가 그대로 돌려주면 await 가 .then 을 조회해 영영 기다린다(실제 Capacitor 프록시). 그래서 항상 { api } 로 감싸 넘긴다.
  const plugin = async () => ({ api: (await native.getPlugin('RuneeTrack', env)).api });
  const toPosition = p => ({ coords: { latitude: p.lat, longitude: p.lon, accuracy: p.acc, ...(Number.isFinite(p.ele) && { altitude: p.ele }) }, timestamp: p.t });

  return {
    /** 기록기가 "화면이 꺼져도 계속 기록된다"는 것을 알게 하는 표시(경고 문구를 띄우지 않는다) */
    background: true,
    /** 위치 방식: 'auto'(퓨즈드가 되면 퓨즈드, 아니면 GPS) 또는 'gps'(GPS만). 설정 깊은 곳의 시험 스위치가 정한다 */
    provider: 'auto',
    /** 서비스가 지금 쓰는 위치 방식('fused'|'gps'). 점검표 비교용 */
    lastProvider: null,
    /**
     * opts: { runId, startedAt } 새 달리기 / { continueRun: true } 파일에 남은(또는 방금 멈춘) 달리기에 이어서 / { fromIndex } 이미 가진 점 개수
     * onPositions를 넘기면 한 번에 가져온 점을 묶어서 받는다.
     */
    watchPosition(success, error, opts = {}) {
      const self = this;
      const id = ++counter;
      const session = { from: opts.continueRun ? (Number.isFinite(opts.fromIndex) ? opts.fromIndex : nextIndex) : 0, stopped: false, timer: null, onVisible: null, browserId: undefined };
      sessions.set(id, session);
      const drain = async () => {
        if (session.stopped || !session.started) return;
        try {
          const { api } = await plugin();
          const result = await api.drain({ from: session.from, ...(session.flushing && { flush: true }) });
          if (result.provider) self.lastProvider = result.provider;
          if (session.stopped) return;
          session.from = result.next;
          nextIndex = result.next;
          const points = result.points ?? [];
          if (opts.onPositions) {
            if (points.length) opts.onPositions(points.map(toPosition));
          } else {
            for (const p of points) success(toPosition(p));
          }
          if (result.error === 'denied') error({ code: 1 });
          else if (result.error === 'start-failed') error({ code: 2, startFailed: true, reason: result.error });
          else if (result.error) error({ code: 2 });
        } catch { /* 한 번 못 읽어도 다음 차례에 다시 읽는다 */ }
      };
      session.drain = drain;
      (async () => {
        try {
          const { api } = await plugin();
          if (session.stopped) return;
          if (!api) {   // 서비스 플러그인이 없는 환경(점검용 가짜 폰 등)은 브라우저 위치 읽기로 그대로 기록한다
            const browser = env?.geolocation ?? globalThis.navigator?.geolocation;
            if (browser?.watchPosition) session.browserId = browser.watchPosition(success, error, { enableHighAccuracy: true, maximumAge: 0 });
            else error({ code: 2 });
            return;
          }
          const provider = opts.provider ?? self.provider ?? 'auto';
          const kmVibrate = opts.kmVibrate !== false;
          if (opts.continueRun) await api.continueRun({ provider, kmVibrate });
          else {
            await api.start({ id: opts.runId ?? '', startedAt: opts.startedAt ?? '', provider, kmVibrate });
            nextIndex = 0;
          }
        } catch (e) {
          const reason = String(e?.message ?? e);
          if (!session.stopped) error(/denied/.test(reason) ? { code: 1 } : { code: 2, startFailed: true, reason });
          return;
        }
        if (session.stopped) { (await plugin()).api?.stop().catch(() => {}); return; }
        session.started = true;
        session.timer = timers.setInterval(drain, 1000);
        session.onVisible = () => { if (!doc.hidden) void drain(); };   // 화면이 돌아오면 그동안 모인 점을 바로 가져온다
        doc?.addEventListener?.('visibilitychange', session.onVisible);
        void drain();
      })();
      return id;
    },
    /** 멈추거나 끝내기 직전: 서비스에 남은 마지막 점까지 가져와 넘긴다(정지·종료 때 마지막 점을 확정) */
    async flush(id) {
      const session = sessions.get(id);
      if (!session?.drain || session.browserId !== undefined) return;
      session.flushing = true;
      try { await session.drain(); } finally { session.flushing = false; }
    },
    clearWatch(id) {
      const session = sessions.get(id);
      if (!session) return;
      sessions.delete(id);
      session.stopped = true;
      if (session.browserId !== undefined) { (env?.geolocation ?? globalThis.navigator?.geolocation)?.clearWatch?.(session.browserId); return; }
      if (session.timer) timers.clearInterval(session.timer);
      if (session.onVisible) doc?.removeEventListener?.('visibilitychange', session.onVisible);
      // 시작 요청이 거절됐다면 서비스에 남아 있는 이전 달리기에 손대지 않는다.
      if (session.started) finishing = plugin().then(({ api }) => api?.stop()).catch(() => {});   // 서비스는 끝내고 점 파일은 남긴다
    },
    /** 앱을 다시 열었을 때 남아 있는 달리기. 없으면 null */
    async recover() {
      try {
        await finishing;
        const { api } = await plugin();
        const r = await api?.recover();
        if (!r?.exists) return null;
        nextIndex = (r.points ?? []).length;
        return r;
      } catch { return { failed: true }; }   // 읽지 못한 것과 남은 기록이 없는 것은 다르다(읽기 실패면 시작을 막고 다시 시도하게 한다)
    },
    /** 다시 읽은 저장 기록을 확인했거나 명시적으로 버릴 때 점 파일을 지운다 */
    async discard(id) {
      try {
        await finishing;
        await (await plugin()).api?.discard(id ? { id } : {});
        nextIndex = 0;
        return true;
      } catch { return false; }
    },
    toPosition,
    /** 배터리 최적화 예외 여부와 제조사: { ignoring, manufacturer } */
    async battery() {
      try { return await (await plugin()).api?.batteryStatus(); } catch { return null; }
    },
    async openBatterySettings() {
      try { await (await plugin()).api?.openBatterySettings(); } catch { /* 열지 못해도 기록은 된다 */ }
    },
  };
}
