// 웹 앱(app/, engine/)을 감싸기용 폴더(mobile/www)로 복사한다. 시험·개발용 파일은 뺀다.
// 쓰는 법: node scripts/sync-web.mjs   (mobile 폴더에서)
// 웹 앱 원본은 고치지 않고, 복사본(www)은 늘 지우고 다시 만든다(손으로 고치지 않는다).
import { cpSync, rmSync, mkdirSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyPlist, privacyHtml } from './apply-permission-copy.mjs';
import { applyPatches } from './apply-patches.mjs';

// 플러그인 고침(손 입력 기록 구분 등)을 먼저 덮어쓴다. 맞지 않으면 여기서 멈춘다.
try { applyPatches(); } catch (e) { console.error('플러그인 고침 실패:', e.message); process.exit(1); }

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const www = join(root, 'mobile', 'www');

// 복사하지 않는 것(상대 경로, 슬래시 기준)
const skipDir = new Set(['test', 'tools', 'legacy-ts', 's4', 's25']);       // 시험·도구·옛 TS·그림체 미리보기 묶음(s4·s25)
const skipFile = /(\.md|\.bat|\.py)$|(^|\/)dev\.html$|(^|\/)check-.*\.html$/;
const skipPath = [/^app\/assets\/character\/s(4|25)\//, /^app\/character\/packs\/s(4|25)\./];

function keep(rel, isDir) {
  if (skipPath.some(re => re.test(rel + (isDir ? '/' : '')))) return false;
  const name = rel.split('/').pop();
  if (isDir) return !skipDir.has(name);
  return !skipFile.test(rel);
}

rmSync(www, { recursive: true, force: true });
mkdirSync(www, { recursive: true });
for (const dir of ['app', 'engine']) {
  cpSync(join(root, dir), join(www, dir), {
    recursive: true,
    filter: src => {
      const rel = relative(root, src).split(sep).join('/');
      if (rel === dir) return true;
      return keep(rel, statSync(src).isDirectory());
    },
  });
}
// 빌드 단계가 없는 앱이 폰 플러그인을 부를 수 있게 @capacitor/core 의 단독 실행판을 넣는다(app/core/native.js가 필요할 때만 불러 온다).
mkdirSync(join(www, 'app', 'vendor'), { recursive: true });
cpSync(join(root, 'mobile', 'node_modules', '@capacitor', 'core', 'dist', 'capacitor.js'), join(www, 'app', 'vendor', 'capacitor.js'));
// 앱은 app/ 아래(../../engine/ 같은 상대 경로를 그대로 쓰려고)에 두고, 맨 위 index.html은 app/으로 보낸다.
writeFileSync(join(www, 'index.html'), `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>runee</title><meta http-equiv="refresh" content="0; url=app/index.html"></head>
<body><script>location.replace('app/index.html' + location.hash);</script></body></html>
`);

// 권한 문구(app/copy/permission-text.js)를 iOS Info.plist 와 헬스 커넥트 개인정보 안내 페이지에 반영한다.
applyPlist();
writeFileSync(join(www, 'privacypolicy.html'), privacyHtml());

let bytes = 0, files = 0;
(function walk(d) { for (const n of readdirSync(d)) { const p = join(d, n), s = statSync(p); if (s.isDirectory()) walk(p); else { bytes += s.size; files++; } } })(www);
console.log(`www 만들기 끝: 파일 ${files}개, ${(bytes / 1048576).toFixed(1)}MB`);
