// 웹 앱(app/, engine/)을 감싸기용 폴더(mobile/www)로 복사한다. 시험·개발용 파일은 뺀다.
// 쓰는 법: node scripts/sync-web.mjs   (mobile 폴더에서)
// 웹 앱 원본은 고치지 않고, 복사본(www)은 늘 지우고 다시 만든다(손으로 고치지 않는다).
import { cpSync, rmSync, mkdirSync, writeFileSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { applyPlist, privacyHtml } from './apply-permission-copy.mjs';
import { applyPatches } from './apply-patches.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

// 몸 꾸러미(2026-12-10): 저장소 주소가 있을 때는 기본 반팔의 L4~L9 그림(app/character/pack-files.js BODY_RE)도 APK에서 빼고, 복사본의 pack-config.js BODY_PACKED를 true로 바꿔
//   앱이 "L4~L9는 앱 안에 없다"는 것을 알게 한다(받기 전에는 L3 그림). 소스의 BODY_PACKED는 늘 false다.
// 내 인물 꾸러미(2026-11-28): 저장소 주소(app/character/pack-config.js PACK_BASE_URL)가 있을 때만 기본 반팔 밖의 옷 6벌·머리 소품 그림을 APK에서 뺀다.
//   주소가 비어 있으면 지금처럼 모두 싣는다(되돌리기 = 주소를 비우고 다시 빌드). 시험으로 주소 없이 계산만: node scripts/sync-web.mjs --packs-dry
const { PACK_BASE_URL } = await import(pathToFileURL(join(root, 'app', 'character', 'pack-config.js')).href);
const { packOfFile } = await import(pathToFileURL(join(root, 'app', 'character', 'pack-files.js')).href);
const dryPacks = process.argv.includes('--packs-dry');
const packsOn = !!String(process.env.RUNEE_PACK_BASE ?? PACK_BASE_URL ?? '').trim();
const PACK_PREFIX = 'app/assets/character/';
const isPackFile = rel => rel.startsWith(PACK_PREFIX) && !!packOfFile(rel.slice(PACK_PREFIX.length));
const isBodyFile = rel => rel.startsWith(PACK_PREFIX) && (packOfFile(rel.slice(PACK_PREFIX.length)) ?? '').endsWith('.body');
if (dryPacks) {
  let n = 0, b = 0, bn = 0, bb = 0;
  for (const dir of ['whole', 'headwear']) for (const name of readdirSync(join(root, PACK_PREFIX, dir))) {
    const rel = `${PACK_PREFIX}${dir}/${name}`;
    if (!isPackFile(rel)) continue;
    const size = statSync(join(root, PACK_PREFIX, dir, name)).size;
    n++; b += size;
    if (isBodyFile(rel)) { bn++; bb += size; }
  }
  console.log(`저장소 주소가 있으면 APK에서 빠질 그림: ${n}개, ${(b / 1048576).toFixed(1)}MB (이 가운데 몸 꾸러미 ${bn}개, ${(bb / 1048576).toFixed(1)}MB) (지금 주소: ${packsOn ? '있음' : '비어 있음 = 모두 실음'})`);
  process.exit(0);
}

// 플러그인 고침(손 입력 기록 구분 등)을 먼저 덮어쓴다. 맞지 않으면 여기서 멈춘다.
// 시험용 RUNEE_WWW_OUT(다른 폴더에 만들기): 플러그인 고침·iOS 권한 문구는 건드리지 않는다(빌드 중인 폴더와 겹치지 않게)
const testOut = process.env.RUNEE_WWW_OUT || null;
if (!testOut) { try { applyPatches(); } catch (e) { console.error("플러그인 고침 실패:", e.message); process.exit(1); } }
const www = testOut || join(root, 'mobile', 'www');

// 복사하지 않는 것(상대 경로, 슬래시 기준)
const skipDir = new Set(['test', 'tools', 'legacy-ts', 's4', 's25']);       // 시험·도구·옛 TS·그림체 미리보기 묶음(s4·s25)
const skipFile = /(\.md|\.bat|\.py)$|(^|\/)dev\.html$|(^|\/)check-.*\.html$/;
const skipPath = [/^app\/assets\/character\/s(4|25)\//, /^app\/character\/packs\/s(4|25)\./];

let packSkipped = 0, packBytes = 0, bodySkipped = 0, bodyBytes = 0;
function keep(rel, isDir) {
  if (skipPath.some(re => re.test(rel + (isDir ? '/' : '')))) return false;
  if (packsOn && !isDir && isPackFile(rel)) {
    const size = statSync(join(root, rel)).size;
    packSkipped++; packBytes += size;
    if (isBodyFile(rel)) { bodySkipped++; bodyBytes += size; }
    return false;
  }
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
// 몸 꾸러미를 쓰는 판: 복사본에서만 BODY_PACKED를 true로(앱이 L4~L9를 앱 밖에서 받는 줄 안다)
if (packsOn) {
  const cfg = join(www, 'app', 'character', 'pack-config.js');
  const text = readFileSync(cfg, 'utf8');
  if (!/export const BODY_PACKED = false;/.test(text)) { console.error('pack-config.js에서 BODY_PACKED 줄을 찾지 못했어요.'); process.exit(1); }
  writeFileSync(cfg, text.replace(/export const BODY_PACKED = false;/, 'export const BODY_PACKED = true;'));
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
if (!testOut) applyPlist();
writeFileSync(join(www, 'privacypolicy.html'), privacyHtml());

let bytes = 0, files = 0;
(function walk(d) { for (const n of readdirSync(d)) { const p = join(d, n), s = statSync(p); if (s.isDirectory()) walk(p); else { bytes += s.size; files++; } } })(www);
console.log(`www 만들기 끝: 파일 ${files}개, ${(bytes / 1048576).toFixed(1)}MB`);
if (packsOn) console.log(`내 인물 꾸러미: 그림 ${packSkipped}개(${(packBytes / 1048576).toFixed(1)}MB)는 APK에 싣지 않았어요(이 가운데 몸 꾸러미 ${bodySkipped}개, ${(bodyBytes / 1048576).toFixed(1)}MB). 저장소에 같은 판(node scripts/make-packs.mjs)이 올라가 있어야 해요.`);
