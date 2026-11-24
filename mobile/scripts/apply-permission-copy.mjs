// app/copy/permission-text.js 의 권한 문구를 플랫폼 파일에 써 넣는다(문구는 그 파일 한 곳에서만 고친다).
//   · iOS  ios/App/App/Info.plist 의 NSHealthShareUsageDescription·NSLocationWhenInUseUsageDescription·NSPhotoLibraryAddUsageDescription
//   · 안드로이드  www/privacypolicy.html (헬스 커넥트 "개인정보 안내" 화면. 플러그인이 assets/public/privacypolicy.html 을 연다)
// sync-web.mjs 가 부른다. 단독 실행: node scripts/apply-permission-copy.mjs
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const T = await import(pathToFileURL(join(root, 'app', 'copy', 'permission-text.js')).href);
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function applyPlist() {
  const p = join(root, 'mobile', 'ios', 'App', 'App', 'Info.plist');
  if (!existsSync(p)) return false;
  let s = readFileSync(p, 'utf8');
  const values = {
    NSHealthShareUsageDescription: T.health(T.STORE_NAME.ios).short,
    NSLocationWhenInUseUsageDescription: T.LOCATION.short,
    NSPhotoLibraryAddUsageDescription: T.PHOTO.short,
  };
  for (const [key, text] of Object.entries(values)) {
    const at = s.indexOf(`<key>${key}</key>`);
    const open = at < 0 ? -1 : s.indexOf('<string>', at);
    const close = open < 0 ? -1 : s.indexOf('</string>', open);
    if (close < 0) throw new Error(`Info.plist에 ${key}가 없어요`);
    s = s.slice(0, open + 8) + esc(text) + s.slice(close);
  }
  writeFileSync(p, s);
  return true;
}

/** 전체 개인정보 처리방침 주소(app/core/release.js의 LEGAL.privacyUrl). 비어 있으면 빈 문자열 */
function policyUrl() {
  try {
    const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'app', 'core', 'release.js'), 'utf8');
    return /privacyUrl:\s*'([^']*)'/.exec(src)?.[1] ?? '';
  } catch { return ''; }
}

export function privacyHtml() {
  const h = T.health(T.STORE_NAME.android);
  const url = policyUrl();
  return `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>runee 건강 기록 안내</title></head>
<body style="font-family:sans-serif;line-height:1.6;padding:20px">
<h1>runee 건강 기록 안내</h1>
${h.notice.map(t => `<p>${esc(t)}</p>`).join('\n')}
<p>${esc(T.LOCATION.notice[1])}</p>
${url ? `<p><a href="${esc(url)}">개인정보 처리방침 전체 보기</a></p>` : '<p>개인정보 처리방침 전체는 앱 설정의 "약관과 문의"에서 볼 수 있어요.</p>'}
</body></html>
`;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  console.log('Info.plist', applyPlist() ? '갱신' : '건너뜀(ios 폴더 없음)');
}
