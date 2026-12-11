#!/usr/bin/env node
// 권역 지도 묶음 새 판을 한 명령으로(2026-12-11, briefs/개발-지도공급-마무리.md 1번).
//
//   node tools/maptiles/refresh.mjs [--build 20261122_124456_pt] [--skip-table] [--only busan,jeju] [--no-stage] [--report <파일.md>] [--force]
//
// 순서: ① 디스크 여유 확인 ② regions.mjs(권역 범위표, --skip-table이면 건너뜀) ③ region-packs.mjs(묶음을 mobile/out/maps-next/에 새로 만듦)
//       ④ 이전 판(mobile/out/maps/maps.json)과 비교해 권역별 판(v)·크기 변화 표 ⑤ maps-next를 maps로 바꿔 놓기 ⑥ stage-pages.mjs(올릴 폴더 만들기, --no-stage면 건너뜀)
// 서버에는 올리지 않는다. 올리는 명령은 끝에 글로 알려 줄 뿐이다.
// 새 판은 옛 폴더와 따로 만든 뒤 바꿔 놓으므로, 도중에 실패해도 지금 올릴 수 있는 mobile/out/maps는 그대로다.
// 판(v)은 내용 해시라서 원자료·변환이 같으면 판이 그대로 남는다 → 서버에서는 바뀐 권역 폴더만 새로 생긴다.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const MIN_FREE_GB = 15;

function args(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) continue;
    const key = argv[i].slice(2);
    const next = argv[i + 1];
    out[key] = next === undefined || next.startsWith('--') ? true : (i++, next);
  }
  return out;
}

export function freeGb() {
  try {
    const text = execFileSync('powershell', ['-NoProfile', '-Command', '(Get-PSDrive C).Free/1GB'], { encoding: 'utf8' });
    return Number(text.trim());
  } catch { return null; }
}

/** 이전·새 판 목록을 견줘 권역별 줄을 만든다(시험하기 쉽게 따로 뺐다). */
export function compareManifests(before, after) {
  const ids = [...new Set([...Object.keys(before?.regions ?? {}), ...Object.keys(after?.regions ?? {})])];
  return ids.map(id => {
    const o = before?.regions?.[id], n = after?.regions?.[id];
    const status = !o ? '새로' : !n ? '빠짐' : o.v === n.v ? '그대로' : '바뀜';
    return { id, name: n?.name ?? o?.name ?? id, status, oldV: o?.v ?? '-', newV: n?.v ?? '-', oldBytes: o?.bytes ?? 0, newBytes: n?.bytes ?? 0,
      oldCells: o?.cells ?? 0, newCells: n?.cells ?? 0 };
  });
}

const mb = bytes => (bytes / 1048576).toFixed(2);
export function renderTable(rows) {
  const lines = ['| 권역 | 상태 | 이전 판 | 새 판 | 이전 크기(MB) | 새 크기(MB) | 칸 |', '|---|---|---|---|---:|---:|---:|'];
  for (const r of rows) lines.push(`| ${r.name}(${r.id}) | ${r.status} | ${r.oldV} | ${r.newV} | ${mb(r.oldBytes)} | ${mb(r.newBytes)} | ${r.oldCells}→${r.newCells} |`);
  const sum = key => rows.reduce((s, r) => s + r[key], 0);
  const changed = rows.filter(r => r.status !== '그대로');
  lines.push(`| **합계** | 바뀐 권역 ${changed.length}/${rows.length} | | | ${mb(sum('oldBytes'))} | ${mb(sum('newBytes'))} | ${sum('oldCells')}→${sum('newCells')} |`);
  return lines.join('\n');
}

function run(label, script, scriptArgs) {
  console.log(`\n== ${label} ==`);
  const r = spawnSync(process.execPath, [join(root, script), ...scriptArgs], { cwd: root, stdio: 'inherit' });
  if (r.status !== 0) throw new Error(`${label} 실패(종료 코드 ${r.status})`);
}

function main() {
  const a = args(process.argv.slice(2));
  const free = freeGb();
  if (!a.force && free !== null && free < MIN_FREE_GB) {
    console.error(`디스크 여유가 ${free.toFixed(1)}GB예요(${MIN_FREE_GB}GB 아래). 새 판 만들기를 건너뜁니다. 그래도 하려면 --force.`);
    process.exit(2);
  }
  console.log(`디스크 여유 ${free === null ? '확인 못 함' : free.toFixed(1) + 'GB'}`);

  const maps = join(root, 'mobile', 'out', 'maps');
  const next = join(root, 'mobile', 'out', 'maps-next');
  const prev = join(root, 'mobile', 'out', 'maps-prev');
  const before = existsSync(join(maps, 'maps.json')) ? JSON.parse(readFileSync(join(maps, 'maps.json'), 'utf8')) : { regions: {} };

  rmSync(next, { recursive: true, force: true });
  // 일부 권역만 다시 만들 때는 이전 묶음을 바탕으로 깔고 그 권역만 덮는다
  if (a.only && existsSync(maps)) cpSync(maps, next, { recursive: true });
  const buildArgs = a.build && a.build !== true ? ['--build', a.build] : [];

  try {
    if (!a['skip-table']) run('① 권역 범위표 (regions.mjs)', 'tools/maptiles/regions.mjs', buildArgs);
    run('② 권역 묶음 (region-packs.mjs)', 'tools/maptiles/region-packs.mjs',
      [...buildArgs, '--out', next, ...(a.only && a.only !== true ? ['--only', a.only] : [])]);
  } catch (error) {
    rmSync(next, { recursive: true, force: true });
    console.error(String(error.message ?? error));
    process.exit(1);
  }

  const after = JSON.parse(readFileSync(join(next, 'maps.json'), 'utf8'));
  const rows = compareManifests(before, after);
  const table = renderTable(rows);
  console.log('\n== 이전 판과 비교 ==\n' + table);

  // 새 판을 제자리로: maps → maps-prev, maps-next → maps, 이전 판은 지운다
  rmSync(prev, { recursive: true, force: true });
  if (existsSync(maps)) renameSync(maps, prev);
  renameSync(next, maps);
  rmSync(prev, { recursive: true, force: true });
  // stage-pages가 만든 올릴 폴더의 묶음 쪽도 새 판으로 다시 만들어진다(아래)
  if (a.report && a.report !== true) {
    mkdirSync(dirname(resolve(a.report)), { recursive: true });
    writeFileSync(resolve(a.report), `# 권역 지도 묶음 새 판 비교 (${new Date().toISOString().slice(0, 10)})\n\n${table}\n`);
  }

  if (!a['no-stage']) run('③ 올릴 폴더 만들기 (stage-pages.mjs)', 'mobile/scripts/stage-pages.mjs', []);

  const stat = existsSync(join(maps, 'maps.json')) ? statSync(join(maps, 'maps.json')).size : 0;
  console.log(`\n끝. maps.json ${stat}바이트. 서버에는 올리지 않았습니다.`);
  console.log('올리는 명령(본기지·사용자 허락 뒤에 직접): npx wrangler pages deploy mobile/out/pages --project-name <프로젝트> --branch main');
  console.log('올린 뒤: https://runee-assets.ronlee.kr/v1/maps.json 이 열리는지, 바뀐 권역 폴더만 새로 생겼는지 본다.');
}

if (import.meta.url === `file:///${process.argv[1]?.replace(/\\/g, '/')}` || process.argv[1] === fileURLToPath(import.meta.url)) main();
