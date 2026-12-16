// 건강 기록 읽기 한 겹 (2026-11-21). 화면·가져오기 코드는 이 모듈만 부른다.
// 안드로이드는 헬스 커넥트, 아이폰은 HealthKit이고, 같은 플러그인(@capgo/capacitor-health)이 한 가지 API로 둘 다 읽는다.
// 두 저장소가 다른 점만 여기서 나눈다:
//   · 과거 접근(30일 넘는 기록)은 헬스 커넥트에만 있는 권한이다(HealthKit은 제한 없음 → 요청하지 않는다).
//   · HealthKit은 "읽기를 거부했는지"를 앱에 알려 주지 않는다(개인정보 보호). 그래서 아이폰에서는 허락 창을 띄운 뒤
//     허용 여부를 알 수 없고(required: null), 가져오기가 빈 결과로 돌아오면 "기록이 없거나 건강 앱에서 허용하지 않았어요"로 안내한다.
//   · 기록 방식(직접·자동·손 입력)은 안드로이드는 mobile/patches의 고침이 recordingMethod로, 아이폰은 플러그인이 싣는 metadata.HKWasUserEntered로 읽는다(recordingMethod 함수). 경로를 알려 주지 않는 한계는 두 플랫폼이 같다.
import { getPlugin, platform } from './native.js';

// ───────────────────────── 헬스 커넥트(안드로이드) · 건강(아이폰) ─────────────────────────
// 플러그인: @capgo/capacitor-health (한 가지 API로 헬스 커넥트와 HealthKit을 모두 읽음)
// 필수(달린 기록): workouts, distance. 선택: heartRate. 쓰기 권한은 요청하지 않는다.

const REQUIRED = ['workouts', 'distance'];
const OPTIONAL = ['heartRate'];
const DAY_MS = 86_400_000;

export const health = {
  REQUIRED, OPTIONAL,

  /** { available, reason? } — 헬스 커넥트가 깔려 있고 쓸 수 있는가 */
  async available(env) {
    const { api: Health } = await getPlugin('Health', env);
    if (!Health) return { available: false, reason: 'not-native' };
    try { return await Health.isAvailable(); } catch (error) { return { available: false, reason: String(error?.message ?? error) }; }
  },

  /** 묻지 않고 지금 상태만: { required: bool, heartRate: bool, history: bool|undefined } */
  async status(env) {
    const { api: Health } = await getPlugin('Health', env);
    if (!Health) return { required: false, heartRate: false, history: undefined };
    try {
      const s = await Health.checkAuthorization({ read: [...REQUIRED, ...OPTIONAL], write: [], ...(platform(env) === 'ios' ? {} : { requestHistoryAccess: true }) });
      if (platform(env) === 'ios') return { required: null, heartRate: null, history: undefined };
      const ok = new Set(s.readAuthorized ?? []);
      return { required: REQUIRED.every(t => ok.has(t)), heartRate: ok.has('heartRate'), history: s.historyAccessAuthorized };
    } catch { return { required: false, heartRate: false, history: undefined }; }
  },

  /**
   * 헬스 커넥트 허락 창을 띄운다. 필수(달린 기록)만 or 선택(심박)까지.
   * history: 30일 넘게 지난 기록(지난 8주)을 읽기 위한 권한도 같이 묻는다.
   */
  async request(env, { heartRate = false, history = true } = {}) {
    const { api: Health } = await getPlugin('Health', env);
    if (!Health) return { required: false, heartRate: false, history: undefined };
    const read = heartRate ? [...REQUIRED, ...OPTIONAL] : [...REQUIRED];
    try {
      const ios = platform(env) === 'ios';
      const s = await Health.requestAuthorization({ read, write: [], ...(!ios && history ? { requestHistoryAccess: true } : {}) });
      if (ios) return { required: null, heartRate: null, history: undefined };   // 허용 여부를 알 수 없다
      const ok = new Set(s.readAuthorized ?? []);
      return { required: REQUIRED.every(t => ok.has(t)), heartRate: ok.has('heartRate'), history: s.historyAccessAuthorized, historyAvailable: s.historyAccessAvailable };
    } catch { return { required: false, heartRate: false, history: undefined }; }
  },

  /**
   * 지난 N주의 달리기 운동 기록을 읽어 앱이 쓰는 모양으로 돌려준다(저장은 하지 않는다).
   * 반환: [{ platformId, workoutType, startedAt, endedAt, durationSec, distanceM, avgHeartRate?, sourceName, sourceId, device }]
   * 오류는 던진다(호출하는 화면이 세 마디 오류로 알린다).
   */
  async readRuns(env, { weeks = 8, now = Date.now(), pageSize = 100, maxPages = 20 } = {}) {
    const { api: Health } = await getPlugin('Health', env);
    if (!Health) return [];
    const startDate = new Date(now - weeks * 7 * DAY_MS).toISOString();
    const endDate = new Date(now).toISOString();
    const out = [];
    let anchor;
    for (let page = 0; page < maxPages; page++) {
      const res = await Health.queryWorkouts({ startDate, endDate, limit: pageSize, anchor, ascending: true });
      for (const w of res.workouts ?? []) out.push(w);
      anchor = res.anchor;
      if (!anchor) break;
    }
    const wanted = out.filter(w => RUN_TYPES.has(w.workoutType));
    const runs = [];
    for (const w of wanted) {
      let distanceM = Number.isFinite(w.totalDistance) && w.totalDistance > 0 ? w.totalDistance : null;
      if (distanceM == null) distanceM = await sumSamples(Health, 'distance', w.startDate, w.endDate, w.sourceId);
      let avgHeartRate;
      if (env?.readHeartRate !== false) avgHeartRate = await averageSamples(Health, 'heartRate', w.startDate, w.endDate);
      runs.push({
        platformId: w.platformId ?? null,
        workoutType: w.workoutType,
        startedAt: w.startDate, endedAt: w.endDate,
        durationSec: Number.isFinite(w.duration) ? w.duration : (Date.parse(w.endDate) - Date.parse(w.startDate)) / 1000,
        distanceM,
        ...(avgHeartRate != null && { avgHeartRate }),
        sourceName: w.sourceName ?? null,
        // 출처: sourceName = 기록한 앱의 이름(못 찾으면 패키지 이름), sourceId = 그 앱의 패키지 이름, device = 기기 이름(고친 플러그인이 따로 싣는다. 없으면 null)
        sourceId: w.sourceId ?? null,
        device: w.device ?? null,
        recordingMethod: recordingMethod(w),
        ...(routeOf(w) && { routePoints: routeOf(w) }),
      });
    }
    return runs;
  },

  async openSettings(env) { return (await getPlugin('Health', env)).api?.openHealthConnectSettings?.(); },
};

/**
 * 플러그인이 준 운동 기록 한 줄 → 엔진의 recordingMethod('active'|'auto'|'manual'|'unknown').
 * 안드로이드: 고친 플러그인의 w.recordingMethod(active·auto·manual·unknown). 아이폰: w.metadata.HKWasUserEntered('1'·'true'면 손 입력).
 * 값이 없거나 모르는 값이면 'unknown'(엔진이 성장에 쓰되 손 입력으로 보지 않는다).
 */
export function recordingMethod(w) {
  const raw = String(w?.recordingMethod ?? '').toLowerCase();
  if (raw === 'active' || raw === 'auto' || raw === 'manual') return raw;
  const entered = w?.metadata?.HKWasUserEntered;
  if (entered === true || entered === 1 || entered === '1' || String(entered).toLowerCase() === 'true') return 'manual';
  if (entered === false || entered === 0 || entered === '0' || String(entered).toLowerCase() === 'false') return 'active';
  return 'unknown';
}

/**
 * 헬스 커넥트 운동 기록에 실려 온 경로(고친 플러그인의 w.route: [{ lat, lon, t(ms), ele?, acc? }]) → 점 처리기가 읽는 모양.
 * 경로 권한을 안 줬거나 경로가 없는 기록이면 null. 점이 3개 미만이면 길로 보지 않는다.
 */
export function routeOf(w) {
  if (!Array.isArray(w?.route) || w.route.length < 3) return null;
  const pts = w.route.filter(p => Number.isFinite(p?.lat) && Number.isFinite(p?.lon) && Number.isFinite(p?.t))
    .map(p => ({ lat: p.lat, lon: p.lon, ts: p.t, acc: Number.isFinite(p.acc) ? p.acc : 10, ...(Number.isFinite(p.ele) && { ele: p.ele }) }));
  return pts.length >= 3 ? pts : null;
}

export const RUN_TYPES = new Set(['running', 'runningTreadmill', 'trackAndField']);

const SUM_LIMIT = 20000;   // 1초마다 거리를 남기는 워치는 30분에 1,800개다. 1,000개로 끊으면 뒤쪽 거리가 사라졌다(2026-12-17 버그 사냥 2-5)
async function sumSamples(Health, dataType, startDate, endDate, sourceId = null) {
  try {
    const { samples = [] } = await Health.readSamples({ dataType, startDate, endDate, limit: SUM_LIMIT });
    if (samples.length >= SUM_LIMIT) return null;   // 다 못 읽었으면 틀린 합보다 모름이 낫다
    // 같은 시간을 여러 앱이 함께 적으면 앱마다 따로 더한다: 운동을 적은 앱의 값, 없으면 가장 큰 한 앱의 값(두 앱 값을 더하면 5km가 10km가 됐다, 2-4)
    const bySource = new Map();
    for (const s of samples) {
      if (!Number.isFinite(s?.value)) continue;
      const key = s.sourceId ?? s.sourceName ?? '';
      bySource.set(key, (bySource.get(key) ?? 0) + s.value);
    }
    const total = sourceId && bySource.has(sourceId) ? bySource.get(sourceId) : Math.max(0, ...bySource.values());
    return total > 0 ? total : null;
  } catch { return null; }
}

async function averageSamples(Health, dataType, startDate, endDate) {
  try {
    const { samples = [] } = await Health.readSamples({ dataType, startDate, endDate, limit: 2000 });
    const v = samples.map(s => s.value).filter(Number.isFinite);
    return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null;
  } catch { return null; }
}
