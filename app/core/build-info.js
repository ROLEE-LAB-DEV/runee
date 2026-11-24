// 폰 앱 빌드 번호. mobile/scripts/build-debug.mjs 가 빌드마다 앱 파일 안의 app/build-info.js 를 빌드 번호가 든 모듈로 바꾼다.
// 웹(브라우저)의 app/build-info.js 는 null 을 내보내서 → 화면에는 "웹 판"으로 보인다(없는 파일을 요청하지 않아 콘솔에 404가 안 남는다).
// fetcher 를 직접 주면(시험용) 예전처럼 build-info.json 을 그 함수로 읽는다.
let cached;
export async function readBuildInfo(fetcher = null) {
  if (cached !== undefined) return cached;
  try {
    let info;
    if (fetcher) {
      const res = await fetcher(new URL('../build-info.json', import.meta.url).href, { cache: 'no-store' });
      info = res.ok ? await res.json() : null;
    } else {
      info = (await import('../build-info.js')).default;
    }
    cached = info && Number.isFinite(info.versionCode) ? info : null;
  } catch { cached = null; }
  return cached;
}
export function buildLabel(info) {
  return info ? `빌드 ${info.versionCode} · ${info.versionName} · ${info.builtAt}` : '웹 판';
}
export const _resetBuildInfoCache = () => { cached = undefined; };
