#!/usr/bin/env node
// 권역(시·도) 지도 묶음 만들기(2026-12-07, briefs/개발-지도공급-권역묶음-결과.md).
//
//   node tools/maptiles/region-packs.mjs [--only busan,jeju] [--out mobile/out/maps] [--build 20261122_124456_pt]
//
// 권역 범위표(app/run/mapdata/regions.json, 만드는 곳 regions.mjs)에서 권역마다 z13 칸 목록을 얻어,
// OpenFreeMap 자체 호스팅용 행성 파일의 z14 칸을 바이트 구간으로 읽어(build.mjs와 같은 변환·군사 구역 빼기) 묶음을 만든다.
// 앱용 타일 주소(tiles.openfreemap.org)에는 요청하지 않는다.
//
// 결과(이 폴더를 stage-pages.mjs가 mobile/out/pages/v1/ 아래로 옮긴다)
//   <out>/maps.json                               판 목록: 모든 폰이 같은 파일을 본다(권역마다 v·크기·파일)
//   <out>/maps/<권역>/<v>/<권역>-<n>.ndjson.gz     묶음 조각. gzip 안에 한 줄 = 칸 하나(packCell 꼴, enc d5). 첫 줄은 머리말
// 칸이 물(바다)뿐이면 넣지 않는다. 조각 하나는 gzip 22MiB를 넘지 않게 나눈다(Cloudflare Pages 한도 25MiB).
// 끝나면 app/run/mapdata/regions.json의 권역마다 bytes(받을 크기)·v를 적는다(폰이 통신 없이 "약 N MB"를 보여 주려고).
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { join, resolve } from 'node:path';
import { openPmtiles, rangeSource } from './pmtiles.js';
import { assembleCell, ATTRIBUTION, convertTile, FORMAT, packCell, SECURITY_RULE, TOOL } from './convert.js';
import { tableModule } from './region-table.mjs';

const DEFAULT_BUILD = '20261122_124456_pt';
const planetUrl = build => `https://btrfs.openfreemap.com/areas/planet/${build}/tiles.pmtiles`;
const PART_GZ = 22 * 1048576;
const CHUNK = 64;   // 한 번에 읽는 z13 칸 수

function args(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) if (argv[i].startsWith('--')) out[argv[i].slice(2)] = argv[++i];
  return out;
}

/** regions.json의 줄(글자+개수 반복)을 풀어 권역 id → [{x, y}] */
export function regionCells(table) {
  const byCode = new Map(table.regions.map(r => [r.code, r.id]));
  const out = new Map(table.regions.map(r => [r.id, []]));
  table.rows.forEach((row, dy) => {
    let dx = 0;
    for (const [, code, n] of row.matchAll(/(.)(\d+)/g)) {
      const id = byCode.get(code);
      for (let k = 0; k < Number(n); k++, dx++) if (id) out.get(id).push({ x: table.x0 + dx, y: table.y0 + dy });
    }
  });
  return out;
}

const sha = buf => createHash('sha256').update(buf).digest('hex');
const hasLand = file => Object.entries(file.layers).some(([k, v]) => k !== 'water' && v.length) || file.names.roads.length || file.names.places.length;

async function main() {
  const a = args(process.argv.slice(2));
  const build = a.build ?? DEFAULT_BUILD;
  const source = a.source ?? planetUrl(build);
  const out = resolve(a.out ?? 'mobile/out/maps');
  const tablePath = resolve(a.table ?? 'app/run/mapdata/regions.json');
  const table = JSON.parse(await readFile(tablePath, 'utf8'));
  const cellsOf = regionCells(table);
  const only = a.only ? new Set(a.only.split(',')) : null;
  let date = a.date;
  if (!date && /^https:\/\/btrfs\.openfreemap\.com\//.test(source)) date = (await (await fetch(source.replace(/tiles\.pmtiles$/, 'osm_date'))).text()).trim();
  const pm = await openPmtiles(rangeSource(source));

  const manifestPath = join(out, 'maps.json');
  const manifest = existsSync(manifestPath) ? JSON.parse(await readFile(manifestPath, 'utf8')) : { format: 1, regions: {} };
  Object.assign(manifest, { format: 1, fmt: FORMAT, tool: TOOL, attribution: ATTRIBUTION, data: date ?? manifest.data, build, security: SECURITY_RULE });

  for (const region of table.regions) {
    if (region.bundled || (only && !only.has(region.id))) continue;
    const started = Date.now();
    const before = pm.stats.bytes;
    const cells = cellsOf.get(region.id);
    const lines = [];
    const sec = { zones: 0, removed: { building: 0, road: 0, roadName: 0, place: 0 } };
    let skipped = 0;
    for (let i = 0; i < cells.length; i += CHUNK) {
      const chunk = cells.slice(i, i + CHUNK);
      const wanted = chunk.flatMap(({ x, y }) => [[0, 0], [1, 0], [0, 1], [1, 1]].map(([dx, dy]) => ({ z: 14, x: 2 * x + dx, y: 2 * y + dy })));
      const tiles = await pm.readTiles(wanted);
      for (const { x, y } of chunk) {
        const parts = [];
        for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
          const buf = tiles.get(`14/${2 * x + dx}/${2 * y + dy}`);
          if (buf) parts.push(convertTile(buf, { z: 14, x: 2 * x + dx, y: 2 * y + dy }));
        }
        if (!parts.length) { skipped++; continue; }
        const file = assembleCell(x, y, parts, { data: date, build, area: region.name });
        if (!hasLand(file)) { skipped++; continue; }
        sec.zones += file.security.zones;
        for (const [k, v] of Object.entries(file.security.removed)) sec.removed[k] += v;
        lines.push({ key: `${x}/${y}`, text: JSON.stringify(packCell(file)) });
      }
      process.stdout.write(`\r${region.id} ${Math.min(i + CHUNK, cells.length)}/${cells.length}칸`);
    }
    // 조각 나누기: 줄을 차례로 담다가 gzip이 PART_GZ를 넘으면 반으로
    const groups = [];
    const pack = list => {
      const head = JSON.stringify({ fmt: FORMAT, region: region.id, name: region.name, cells: list.length, data: date, build, attribution: ATTRIBUTION });
      return gzipSync([head, ...list.map(l => l.text)].join('\n') + '\n', { level: 9 });
    };
    const split = list => {
      const gz = pack(list);
      if (gz.length <= PART_GZ || list.length < 2) groups.push({ list, gz });
      else { split(list.slice(0, list.length >> 1)); split(list.slice(list.length >> 1)); }
    };
    if (lines.length) split(lines);
    const v = sha(groups.map(g => sha(g.gz)).join('')).slice(0, 12);
    const dir = join(out, 'maps', region.id);
    await rm(dir, { recursive: true, force: true });   // 옛 판 폴더는 지운다(서버는 올릴 때마다 통째로 바뀐다)
    await mkdir(join(dir, v), { recursive: true });
    const files = [];
    for (const [n, g] of groups.entries()) {
      const name = `${region.id}-${n + 1}.ndjson.gz`;
      await writeFile(join(dir, v, name), g.gz);
      const raw = (await import('node:zlib')).gunzipSync(g.gz);
      files.push({ n: name, b: g.gz.length, h: sha(g.gz), r: raw.length, hr: sha(raw), cells: g.list.length });
    }
    const bytes = files.reduce((s, f) => s + f.b, 0);
    manifest.regions[region.id] = { v, name: region.name, bytes, cells: lines.length, data: date, build, files, security: sec };
    region.bytes = bytes; region.v = v; region.packCells = lines.length;
    const report = { region: region.id, cells: cells.length, packed: lines.length, skipped, parts: files.length, gzMB: +(bytes / 1048576).toFixed(2), rawMB: +(files.reduce((s, f) => s + f.r, 0) / 1048576).toFixed(2), biggestGzMB: +(Math.max(0, ...files.map(f => f.b)) / 1048576).toFixed(2), downloadMB: +((pm.stats.bytes - before) / 1048576).toFixed(1), sec: +((Date.now() - started) / 1000).toFixed(0) };
    console.log('\n' + JSON.stringify(report));
    await mkdir(out, { recursive: true });
    await writeFile(manifestPath, JSON.stringify(manifest, null, 1));
    await writeFile(tablePath, JSON.stringify(table));
    await writeFile(tablePath.replace(/\.json$/, '.js'), tableModule(table));
  }
  console.log(`끝. 행성 파일에서 받은 양 ${(pm.stats.bytes / 1048576).toFixed(1)}MB, 요청 ${pm.stats.requests}번`);
}

main().catch(error => { console.error(error); process.exit(1); });
