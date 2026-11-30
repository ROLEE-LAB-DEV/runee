import { localIsoTime, makeRunId, prepareRoute } from './geo.js';
import { GAP_MS, MAX_ACCURACY_M, MIN_GAP_MS, processTrack } from './track.js';
import { checkRunQuietly, selectNotices } from './notices.js';
import { track as trackCopy } from '../../copy/track.js';

const HIDDEN_WARNING = '화면을 끄거나 다른 앱으로 가면 위치 기록이 멈출 수 있어요.';
const CHECK_EVERY_MS = 60_000;

export function createRecorder({
  geo = globalThis.navigator?.geolocation,
  wakeLock = globalThis.navigator?.wakeLock,
  now = Date.now,
  visibility = globalThis.document,
  ctx,
  timers = globalThis,
} = {}) {
  const state = { status: 'idle', points: [], durationSec: 0, distanceM: 0, warning: null, error: null };
  const listeners = new Set();
  let elapsedMs = 0;
  let activeSince = 0;
  let watchId;
  let watchGeneration = 0;
  let lock;
  let pendingLock;
  const raw = [];             // 위치 원본 점(규칙을 거치기 전)
  const pauses = [];          // 일시 정지 구간 { from, to } (ms)
  let startMs = 0;
  let breakPending = false;
  let checkTimer;
  let nextCheckAt = CHECK_EVERY_MS;
  const seen = new Set();


  const hasPoints = () => Boolean(raw.length || state.points.length);
  const elapsed = () => (elapsedMs + (state.status === 'recording' ? Math.max(0, now() - activeSince) : 0)) / 1000;

  function publish() {
    state.durationSec = elapsed();
    for (const listener of listeners) listener(state);
  }

  function checkNotices() {
    const time = now();
    const run = {
      id: state.id, startedAt: state.startedAt, durationSec: elapsed(),
      distanceM: state.distanceM, route: state.points.slice(), source: 'gps',
    };
    const result = checkRunQuietly(ctx, run, ctx.store.get('runs') ?? [], { now: new Date(time).toISOString() });
    return selectNotices(result?.notices, ctx.store.get('settings')).filter(({ code }) => {
      if (seen.has(code)) return false;
      seen.add(code);
      return true;
    });
  }

  function scheduleCheck() {
    if (!ctx || typeof ctx.engine?.checkRun !== 'function' || state.status !== 'recording') return;
    checkTimer = timers.setTimeout(() => {
      const activeMs = elapsed() * 1000;
      nextCheckAt = activeMs + CHECK_EVERY_MS;
      const notices = checkNotices();
      if (notices.length) {
        state.notices = notices;
        publish();
      }
      scheduleCheck();
    }, Math.max(0, nextCheckAt - elapsed() * 1000));
  }

  function releaseLock() {
    pendingLock = undefined;
    if (lock && !lock.released) Promise.resolve(lock.release()).catch(() => {});
    lock = undefined;
  }

  async function requestLock() {
    if (!wakeLock?.request || visibility?.hidden || pendingLock || (lock && !lock.released)) return;
    const request = {};
    pendingLock = request;
    try {
      const next = await wakeLock.request('screen');
      if (pendingLock === request && state.status === 'recording' && !visibility?.hidden) lock = next;
      else await next?.release();
    } catch {
      // Recording can continue when this browser cannot keep the screen awake.
    } finally {
      if (pendingLock === request) pendingLock = undefined;
    }
  }

  function visibilityChanged() {
    if (state.status !== 'recording') return;
    if (visibility.hidden) {
      if (!geo?.background) state.warning = HIDDEN_WARNING;
      releaseLock();
      publish();
    } else {
      void requestLock();
    }
  }

  // 위치 원본 점 → 규칙(run/lib/track.js)을 지난 점. 화면 거리·저장 거리·인증 지도가 모두 이 점들과 prepareRoute 거리를 쓴다.
  function recompute() {
    const out = processTrack(raw, { pauses, startTs: startMs });
    state.points = out.points;
    state.estimatedM = out.estimatedM;
    state.rejected = out.rejected;
    const route = out.points.length >= 2 ? prepareRoute(out.points) : null;
    state.distanceM = route?.ok ? route.totalM : 0;
    state.signal = out.points.length ? 'tracking' : 'waiting';
  }

  function appendPosition({ lat, lon, acc, ts, ele }, warnOnGap) {
    if (!Number.isFinite(acc) || acc < 0 || acc > MAX_ACCURACY_M ||
        !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180 ||
        !Number.isFinite(ts)) return;
    const previous = raw.at(-1);
    if (previous && ts - previous.ts < MIN_GAP_MS) return;
    // 늦게 들어온 정지 전 점은 앞 구간에 붙이고, 경계는 정지 시각 뒤의 첫 점에 둔다.
    const gapBreak = breakPending && ts > (pauses.at(-1)?.from ?? -Infinity);
    if (warnOnGap && previous && ts - previous.ts > GAP_MS && !breakPending) {
      state.warning = trackCopy.weak;
    }
    raw.push({ lat, lon, acc, ts, ...(Number.isFinite(ele) && { ele }), ...(gapBreak && { gapBreak: true }) });
    if (gapBreak) breakPending = false;
  }

  function addPositions(positions) {
    const before = raw.length;
    for (const { coords, timestamp } of positions) {
      const { latitude: lat, longitude: lon, accuracy: acc, altitude: ele } = coords ?? {};
      const ts = Number.isFinite(timestamp) ? timestamp : now();
      appendPosition({ lat, lon, acc, ts, ele }, true);
    }
    if (raw.length === before) return;
    recompute();
    publish();
  }

  function stopWatching() {
    timers.clearTimeout(checkTimer);
    watchGeneration++;
    if (watchId !== undefined) geo?.clearWatch?.(watchId);
    watchId = undefined;
    releaseLock();
    visibility?.removeEventListener?.('visibilitychange', visibilityChanged);
  }

  function stopClock() {
    if (state.status === 'recording') elapsedMs += Math.max(0, now() - activeSince);
  }

  function positionFailed(error) {
    if (error?.code === 1 || error?.startFailed) {
      stopClock();
      stopWatching();
      state.status = 'error';
      if (hasPoints()) {
        state.error = '위치 기록을 이어가지 못했어요. 종료를 눌러 지금까지 기록을 저장할 수 있어요.';
      } else if (error.code === 1) {
        state.error = '위치 권한이 꺼져 있어요. 브라우저 설정에서 위치를 허용해 주세요.';
      } else if (error.reason === 'unresolved') {
        state.error = '지난 달리기 기록이 남아 있어요. 이 화면을 다시 열어 저장하거나 버린 뒤 시작해 주세요.';
      } else {
        state.error = '위치 기록을 시작하지 못했어요. 다시 시작해 주세요. 지금까지 저장된 기록은 그대로예요.';
      }
    } else {
      state.warning = trackCopy.waiting;
    }
    publish();
  }

  function watch(continueRun = false) {
    const generation = ++watchGeneration;
    const onPositions = (positions) => { if (generation === watchGeneration) addPositions(positions); };
    try {
      const id = geo.watchPosition(
        (position) => onPositions([position]),
        (error) => { if (generation === watchGeneration) positionFailed(error); },
        { enableHighAccuracy: true, maximumAge: 0, runId: state.id, startedAt: state.startedAt, continueRun, onPositions },
      );
      if (generation === watchGeneration) watchId = id;
      else geo.clearWatch?.(id);
    } catch {
      positionFailed({ code: 1 });
    }
    if (generation !== watchGeneration) return;
    visibility?.addEventListener?.('visibilitychange', visibilityChanged);
    if (visibility?.hidden) { if (!geo?.background) state.warning = HIDDEN_WARNING; }   // 폰 앱은 화면이 꺼져도 기록되므로 경고하지 않는다
    else void requestLock();
  }

  return {
    state,
    get hasPoints() { return hasPoints(); },
    start() {
      if (state.status === 'recording' || state.status === 'paused') return;
      if (state.status === 'error' && hasPoints()) return;
      elapsedMs = 0;
      nextCheckAt = CHECK_EVERY_MS;
      seen.clear();
      raw.length = 0; pauses.length = 0;
      startMs = now();
      breakPending = false;

      const startedAt = localIsoTime(now());
      Object.assign(state, { points: [], distanceM: 0, estimatedM: 0, rejected: 0, signal: 'waiting', warning: null, error: null, notices: [],
        startedAt, id: makeRunId('gps', startedAt) });
      if (!geo?.watchPosition) {
        state.status = 'error';
        state.error = '이 브라우저에서는 위치를 기록할 수 없어요.';
      } else {
        activeSince = now();
        state.status = 'recording';
        watch();
        scheduleCheck();
      }
      publish();
    },
    pause() {
      if (state.status !== 'recording') return;
      pauses.push({ from: now(), to: null });
      stopClock();
      stopWatching();
      state.status = 'paused';
      publish();
    },
    resume() {
      if (state.status !== 'paused') return;
      if (pauses.at(-1)) pauses.at(-1).to = now();
      breakPending = true;
      activeSince = now();
      state.status = 'recording';
      watch(true);
      scheduleCheck();
      publish();
    },
    /** 정지·종료 직전에 서비스에 남은 마지막 점까지 가져온다(위치 읽기가 끝난 뒤에 멈춘다) */
    async flush() {
      try { await geo?.flush?.(watchId); } catch { /* 못 가져와도 멈추는 데는 영향 없다 */ }
    },
    /**
     * 남은 달리기를 불러와 일시 정지 상태로 둔다(이어 달리기 = resume()). pointsRaw: [{ lat, lon, acc, t(ms), ele? }], events: [{ type, ts }]
     */
    restore({ id, startedAt, startTs, pointsRaw = [], events = [] }) {
      raw.length = 0; pauses.length = 0;
      startMs = Number.isFinite(startTs) && startTs > 0 ? startTs : (pointsRaw[0]?.t ?? now());
      // 서비스가 적은 정지·재개 시각(end/pause → resume 짝)이 정지 구간이다. 마지막이 짝 없는 정지면 거기서 활동이 멈춘 것으로 본다.
      const closed = [];
      let open = null;
      for (const e of events) {
        if (e.type === 'pause' || e.type === 'end') { if (open === null) open = e.ts; }
        else if (e.type === 'resume' && open !== null) { closed.push({ from: open, to: e.ts }); open = null; }
      }
      breakPending = false;
      let resumeIndex = 0;
      for (const { lat, lon, acc, t: ts, ele } of pointsRaw) {
        // 서비스는 쉬는 동안 점을 모으지 않는다. 재개 뒤 받은 점의 위치 시각은 재개 시각보다 앞설 수 있다.
        while (resumeIndex < closed.length && ts > closed[resumeIndex].from) {
          breakPending = true;
          resumeIndex++;
        }
        appendPosition({ lat, lon, acc, ts, ele }, false);
      }
      // 파일에 재개 뒤 점이 아직 없다면, 살아 있는 서비스에 붙었을 때 다음 점에서 길을 끊는다.
      breakPending ||= resumeIndex < closed.length;
      const lastTs = Math.max(pointsRaw.at(-1)?.t ?? startMs, ...events.map(e => e.ts));
      const endTs = open !== null ? Math.min(open, lastTs) : lastTs;
      pauses.push(...closed);
      elapsedMs = Math.max(0, endTs - startMs - closed.reduce((sum, p) => sum + Math.max(0, Math.min(p.to, endTs) - Math.min(p.from, endTs)), 0));
      pauses.push({ from: open ?? lastTs, to: now() });   // 앱이 다시 열려 이어 달리기를 누를 때까지가 정지 구간
      Object.assign(state, { id, startedAt, status: 'paused', warning: null, error: null, notices: [] });
      recompute();
      publish();
    },
    /**
     * 서비스가 살아 있는 채로 화면만 다시 만들어졌을 때: 복구 대신 "기록 중" 상태로 다시 붙는다(2026-11-25 코드 검수 3).
     * 서비스가 계속 기록한 시간은 모두 활동 시간이다. 서비스가 일시 정지 중이면 정지 상태로 붙는다(이어서 기록은 resume()).
     */
    attach(args) {
      this.restore(args);
      const paused = args.events?.length && ['pause', 'end'].includes(args.events.at(-1).type);
      if (paused) return;
      pauses.pop();   // restore 가 덧붙인 "앱이 닫혀 있던" 정지 구간을 뺀다: 서비스는 쉬지 않고 기록했다
      const closed = pauses.reduce((sum, p) => sum + Math.max(0, (p.to ?? now()) - p.from), 0);
      elapsedMs = Math.max(0, now() - startMs - closed);
      activeSince = now();
      state.status = 'recording';
      watch(true);
      scheduleCheck();
      publish();
    },
    stop({ check = true } = {}) {
      const canCheck = check && state.startedAt && state.status !== 'stopped' && typeof ctx?.engine?.checkRun === 'function';
      const notices = canCheck ? checkNotices() : [];
      stopClock();
      stopWatching();
      state.status = 'stopped';
      publish();
      return { points: state.points.slice(), durationSec: state.durationSec, ...(notices.length && { notices }) };
    },
    onUpdate(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}
