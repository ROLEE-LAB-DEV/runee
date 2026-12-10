// 빌드 결과 정리 (개발 방, 2026-12-10, briefs/개발-몸꾸러미-뒷정리.md 4번).
//   빌드를 거듭하면 www(웹 복사본)·gradle 결과·pages(저장소 올릴 준비물)·APK/AAB가 쌓여 2GB 가까이 된다.
//   PC 디스크 관리 세션과 약속한 정리 도구: 기본은 "지울 목록과 크기"만 찍고, --yes를 줄 때만 지운다.
//
//   node mobile/scripts/clean-build.mjs          목록만(아무것도 지우지 않는다)
//   node mobile/scripts/clean-build.mjs --yes    목록의 것을 지운다
//
//   지우는 것(이 스크립트가 있는 mobile 폴더 기준, 아래 목록 밖은 건드리지 않는다):
//     www · android/app/build · android/build · out/pages · out/*.apk · out/*.aab
//   지우지 않는 것:
//     out/packs  폰 흉내 점검(tools/smoke)이 가짜 저장소로 쓴다
//     out/maps   지역 지도 원본. Cloudflare Pages 올리기는 폴더 통째로 바뀌므로 지도가 없으면 저장소에서 지도가 사라진다
//     로그(out/*.log) · android 소스 · node_modules · 서명 열쇠(keystore-*) · 그 밖의 모든 것
//   콘솔 업로드와 저장소 올리기를 모두 마친 뒤에 돌린다(mobile/꾸러미-저장소-올리기.md 맨 끝).
import { existsSync, lstatSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** 폴더째 지우는 것(mobile 기준 상대 경로) */
export const DIR_TARGETS = ['www', join('android', 'app', 'build'), join('android', 'build'), join('out', 'pages')];
/** out 폴더에서 확장자로 고르는 것 */
export const OUT_EXTENSIONS = ['.apk', '.aab'];
/** 지우지 않는다고 알려 주는 것(목록 출력용. 실제 안전은 위 목록 밖은 지우지 않는 구조로 지킨다) */
export const KEPT = [
  [join('out', 'packs'), '폰 흉내 점검이 가짜 저장소로 씀'],
  [join('out', 'maps'), '지역 지도 원본(저장소 올리기가 폴더 통째로 바꿈)'],
  [join('out', '*.log'), '로그'],
];

const here = dirname(fileURLToPath(import.meta.url));
export const MOBILE_DIR = resolve(here, '..');

/** 파일·폴더의 크기(바이트). 바로가기(심볼릭 링크)는 따라가지 않는다 */
export function sizeOf(path) {
  let st;
  try { st = lstatSync(path); } catch { return 0; }
  if (!st.isDirectory()) return st.size;
  let sum = 0;
  for (const name of readdirSync(path)) sum += sizeOf(join(path, name));
  return sum;
}

/** 지울 목록: [{ rel, path, bytes, dir }] — 실제로 있는 것만 */
export function planClean(mobile = MOBILE_DIR, { sizes = true } = {}) {
  const root = resolve(mobile);
  const found = [];
  const add = (rel, dir) => {
    const path = join(root, rel);
    if (!existsSync(path) && !isLink(path)) return;
    found.push({ rel, path, bytes: sizes ? sizeOf(path) : 0, dir });
  };
  for (const rel of DIR_TARGETS) add(rel, true);
  const out = join(root, 'out');
  if (existsSync(out)) {
    for (const name of readdirSync(out).sort()) {
      if (OUT_EXTENSIONS.some(ext => name.toLowerCase().endsWith(ext)) && !lstatSync(join(out, name)).isDirectory()) add(join('out', name), false);
    }
  }
  return found;
}
const isLink = path => { try { return lstatSync(path).isSymbolicLink(); } catch { return false; } };

/** 지우기 전 마지막 확인: 목록의 경로가 mobile 안이고, 허용한 이름(위 목록)과 같은 것일 때만 */
export function isAllowed(path, mobile = MOBILE_DIR) {
  const root = resolve(mobile);
  const abs = resolve(path);
  if (abs === root || !abs.startsWith(root + sep)) return false;
  const rel = relative(root, abs);
  if (DIR_TARGETS.includes(rel)) return true;
  const parts = rel.split(sep);
  return parts.length === 2 && parts[0] === 'out' && OUT_EXTENSIONS.some(ext => parts[1].toLowerCase().endsWith(ext));
}

/** 정리 실행: yes가 아니면 아무것도 지우지 않고 목록만 돌려준다 → { plan, removed: [rel], skipped: [rel], bytes } */
export function runClean(mobile = MOBILE_DIR, { yes = false } = {}) {
  const plan = planClean(mobile);
  const removed = [], skipped = [];
  let bytes = 0;
  if (yes) {
    for (const item of plan) {
      if (!isAllowed(item.path, mobile)) { skipped.push(item.rel); continue; }
      try { rmSync(item.path, { recursive: true, force: true }); removed.push(item.rel); bytes += item.bytes; }
      catch (error) { skipped.push(`${item.rel} (${error.code ?? error.message})`); }
    }
  }
  return { plan, removed, skipped, bytes };
}

const fmt = bytes => (bytes >= 1073741824 ? `${(bytes / 1073741824).toFixed(2)}GB` : `${(bytes / 1048576).toFixed(1)}MB`);

function main(argv) {
  const known = new Set(['--yes']);
  const unknown = argv.filter(a => !known.has(a));
  if (unknown.length) { console.error(`알 수 없는 옵션: ${unknown.join(' ')}\n사용: node mobile/scripts/clean-build.mjs [--yes]`); process.exit(2); }
  const yes = argv.includes('--yes');
  const { plan, removed, skipped, bytes } = runClean(MOBILE_DIR, { yes });
  const total = plan.reduce((sum, item) => sum + item.bytes, 0);
  console.log(`빌드 결과 정리 — ${MOBILE_DIR}`);
  console.log(yes ? '지우기 모드(--yes)\n' : '목록만 보여 줘요(지우지 않아요). 지우려면 --yes를 붙이세요.\n');
  if (!plan.length) console.log('지울 것이 없어요.');
  for (const item of plan) console.log(`${yes ? (removed.includes(item.rel) ? '지움  ' : '못 지움') : '지울 것'}  ${fmt(item.bytes).padStart(10)}  ${item.rel}${item.dir ? sep : ''}`);
  console.log(`\n${yes ? `지운 크기 ${fmt(bytes)} (목록 합계 ${fmt(total)})` : `지울 크기 합계 ${fmt(total)}`}`);
  if (skipped.length) console.log(`못 지운 것: ${skipped.join(', ')}`);
  console.log('\n지우지 않는 것:');
  for (const [rel, why] of KEPT) console.log(`  ${rel}  — ${why}`);
  if (skipped.length) process.exit(1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main(process.argv.slice(2));
