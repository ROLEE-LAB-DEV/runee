// "문제 보내기" 진단 파일. 넣는 것: 빌드 번호, 폰 기종·안드로이드 버전·웹뷰 버전, 화면 크기, 최근 오류, 헬스 가져오기 요약(개수·기록 방식별·출처별).
// 2026-11-26: 비공개 시험 숫자(core/trial-stats.js summary)는 settings.js가 diag.trial로 덧붙인다(옷·상품 id와 횟수·날짜만).
// 넣지 않는 것: 건강 기록 내용(날짜·거리·시간·심박), 달린 길, 캐릭터·펫 이름, 어떤 자료의 값도 아니다. 보내기 전에 화면에 그대로 보여 준다.
import { readBuildInfo } from './build-info.js';
import { readErrors } from './error-log.js';

export function parseUserAgent(ua = '') {
  const android = /Android (\d+(?:\.\d+)*)/.exec(ua)?.[1] ?? null;
  const model = /;\s*([^;)]+?)\s+Build\//.exec(ua)?.[1] ?? /Android [\d.]+;\s*([^;)]+)\)/.exec(ua)?.[1]?.trim() ?? null;
  const webview = /Chrome\/(\d+(?:\.\d+)*)/.exec(ua)?.[1] ?? null;
  return { android, model, webview, isWebView: /; wv\)/.test(ua) };
}

/** 가져온 건강 기록의 요약(개수만). runs 의 source 가 'health' 인 것. */
export function healthSummary(runs) {
  const list = (Array.isArray(runs) ? runs : []).filter(run => run?.source === 'health');
  const count = pick => list.reduce((out, run) => { const key = String(pick(run) ?? 'unknown').slice(0, 60); out[key] = (out[key] ?? 0) + 1; return out; }, {});
  const merged = (Array.isArray(runs) ? runs : []).reduce((n, run) => n + (run?.mergedFrom?.length ?? 0), 0);
  return { count: list.length, byRecordingMethod: count(run => run.recordingMethod), bySource: count(run => run.sourceName), mergedDuplicates: merged };
}

export async function buildDiagnostics({ runs, env = {}, now = new Date(), errorLimit = 50 } = {}) {
  const nav = env.navigator ?? globalThis.navigator ?? {};
  const win = env.window ?? globalThis.window ?? {};
  const ua = parseUserAgent(nav.userAgent ?? '');
  let high = null;
  try { high = await nav.userAgentData?.getHighEntropyValues?.(['model', 'platformVersion']); } catch { /* 지원 안 하는 웹뷰 */ }
  const info = await readBuildInfo(env.fetch);
  return {
    format: 'runee-diagnostics', createdAt: now.toISOString(),
    build: info ?? { versionCode: null, versionName: '웹 판' },
    device: {
      model: high?.model || ua.model, android: ua.android ?? high?.platformVersion ?? null,
      webview: ua.webview, isWebView: ua.isWebView,
      screen: { width: win.innerWidth ?? null, height: win.innerHeight ?? null, ratio: win.devicePixelRatio ?? null },
    },
    health: healthSummary(runs),
    errors: readErrors(env).slice(-errorLimit),
  };
}
