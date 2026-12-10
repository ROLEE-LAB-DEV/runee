// 꾸러미를 정적 호스팅(Cloudflare Pages)에 올릴 꼴로 차린다 (본기지, 2026-11-29).
//   node mobile/scripts/make-packs.mjs      먼저 꾸러미를 만든다 (mobile/out/packs/)
//   node mobile/scripts/stage-pages.mjs     mobile/out/pages/ 에 올릴 폴더를 차린다
// 만들어지는 것 (이 폴더를 통째로 올린다. 절차: mobile/꾸러미-저장소-올리기.md)
//   _headers          캐시·브라우저 허용 설정 (Pages가 읽는 파일)
//   v1/packs.json, v1/<id>/<v>/files.json, 그림   = mobile/out/packs/ 그대로 (크기표.md는 뺀다)
//   v1/maps.json, v1/maps/<권역>/<v>/<권역>-<n>.ndjson.gz = mobile/out/maps/ 그대로 (있을 때만, 2026-12-07 권역 지도)
//   v1/events.json    = mobile/pages-src/v1/events.json (행사·소식 목록, 2026-12-08 design/A16 3-2).
//                       싣기 전에 tools/events/check.mjs로 검사하고, 버림이 하나라도 있으면 아무것도 차리지 않고 멈춘다.
// 그림은 하드 링크라 디스크를 거의 쓰지 않는다. 무료 한도: 파일 20,000개, 파일 하나 25MiB.
import { readdirSync, statSync, mkdirSync, rmSync, writeFileSync, linkSync, copyFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const src = join(root, 'mobile', 'out', 'packs');
const out = join(root, 'mobile', 'out', 'pages');
const LIMIT_FILES = 20000, LIMIT_BYTES = 25 * 1024 * 1024;

if (!existsSync(join(src, 'packs.json'))) { console.error('꾸러미가 없다. 먼저 node mobile/scripts/make-packs.mjs'); process.exit(1); }
// 행사·소식 목록(2026-12-08): 올리기 전에 앱과 같은 검사로 본다. 실패하면 폴더를 건드리지 않고 멈춘다.
const eventsSrc = join(root, 'mobile', 'pages-src', 'v1', 'events.json');
if (existsSync(eventsSrc)) {
  const check = spawnSync(process.execPath, [join(root, 'tools', 'events', 'check.mjs'), eventsSrc], { stdio: 'inherit' });
  if (check.status !== 0) { console.error('events.json 검사를 통과하지 못했다. 고친 뒤 다시 돌린다(올리지 않는다).'); process.exit(1); }
}
rmSync(out, { recursive: true, force: true });
let files = 0, bytes = 0, biggest = 0;
(function walk(from, to) {
  mkdirSync(to, { recursive: true });
  for (const name of readdirSync(from)) {
    if (from === src && name.endsWith('.md')) continue;
    const a = join(from, name), b = join(to, name), st = statSync(a);
    if (st.isDirectory()) { walk(a, b); continue; }
    try { linkSync(a, b); } catch { copyFileSync(a, b); }
    files++; bytes += st.size; biggest = Math.max(biggest, st.size);
  }
})(src, join(out, 'v1'));

// 권역 지도 묶음(2026-12-07, tools/maptiles/region-packs.mjs → mobile/out/maps/): v1/maps.json(판 목록) + v1/maps/<권역>/<판>/조각
const maps = join(root, 'mobile', 'out', 'maps');
if (existsSync(join(maps, 'maps.json'))) {
  (function walk(from, to) {
    mkdirSync(to, { recursive: true });
    for (const name of readdirSync(from)) {
      if (from === maps && name.endsWith('.md')) continue;
      const a = join(from, name), b = join(to, name), st = statSync(a);
      if (st.isDirectory()) { walk(a, b); continue; }
      try { linkSync(a, b); } catch { copyFileSync(a, b); }
      files++; bytes += st.size; biggest = Math.max(biggest, st.size);
    }
  })(maps, join(out, 'v1'));
}

// 행사·소식 목록: 모두에게 같은 파일 하나(이용자 값 없음). 하드 링크가 아니라 복사(원본을 고쳐도 차린 폴더가 따라 바뀌지 않게)
if (existsSync(eventsSrc)) {
  copyFileSync(eventsSrc, join(out, 'v1', 'events.json'));
  const st = statSync(eventsSrc);
  files++; bytes += st.size; biggest = Math.max(biggest, st.size);
}

// 버전 폴더(/v1/<id>/<v>/…)는 내용이 바뀌면 폴더 이름이 바뀌므로 길게, 목록(packs.json)은 짧게 둔다.
writeFileSync(join(out, '_headers'), [
  '/v1/*',
  '  Access-Control-Allow-Origin: *',
  '  X-Content-Type-Options: nosniff',
  '/v1/packs.json',
  '  Cache-Control: public, max-age=300',
  '/v1/maps.json',
  '  Cache-Control: public, max-age=300',
  // 행사·소식 목록: 앱(웹뷰)이 다른 출처에서 Date 머리말(서버 시각)을 읽을 수 있게 열고, 짧게 둔다(A16 3-2)
  '/v1/events.json',
  '  Access-Control-Expose-Headers: Date',
  '  Cache-Control: public, max-age=60',
  '/v1/:id/*',
  '  Cache-Control: public, max-age=31536000, immutable',
  '',
].join('\n'));
files++;

// 몸 꾸러미(2026-12-10): 인물마다 파일 하나(<id>.body). 낱장으로 풀어 올리지 않으므로 파일 수는 사람 수만큼만 는다
{
  let n = 0, b = 0;
  (function count(dir) { for (const name of readdirSync(dir)) { const p = join(dir, name), st = statSync(p); if (st.isDirectory()) count(p); else if (name.endsWith('.body')) { n++; b += st.size; } } })(join(out, 'v1'));
  if (n) console.log(`몸 꾸러미 ${n}개(파일 하나씩) · ${(b / 1048576).toFixed(1)}MB`);
}
console.log(`차림 끝: ${out}`);
console.log(`파일 ${files}개 (한도 ${LIMIT_FILES}) · ${(bytes / 1048576).toFixed(1)}MB · 가장 큰 파일 ${(biggest / 1024).toFixed(0)}KB (한도 25MiB)`);
if (files > LIMIT_FILES || biggest > LIMIT_BYTES) { console.error('한도를 넘는다. 올리지 않는다.'); process.exit(1); }
