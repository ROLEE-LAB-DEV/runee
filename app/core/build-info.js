// 폰 앱 빌드 번호. mobile/scripts/build-debug.mjs 가 빌드마다 app/build-info.json 을 만들어 앱 파일에 넣는다.
// 웹(브라우저)에는 이 파일이 없어서 null → 화면에는 "웹 판"으로 보인다.
let cached;
export async function readBuildInfo(fetcher = globalThis.fetch) {
  if (cached !== undefined) return cached;
  try {
    const res = await fetcher(new URL('../build-info.json', import.meta.url).href, { cache: 'no-store' });
    const info = res.ok ? await res.json() : null;
    cached = info && Number.isFinite(info.versionCode) ? info : null;
  } catch { cached = null; }
  return cached;
}
export function buildLabel(info) {
  return info ? `빌드 ${info.versionCode} · ${info.versionName} · ${info.builtAt}` : '웹 판';
}
export const _resetBuildInfoCache = () => { cached = undefined; };
