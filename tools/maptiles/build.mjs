#!/usr/bin/env node
// 지도 묶음 만들기(2026-11-29). 범위(bbox)를 주면 z13 칸마다 파일 하나를 만든다(안의 자료는 z14 상세).
//
//   node tools/maptiles/build.mjs --bbox 37.42,126.76,37.70,127.19 --id seoul --name 서울
//        [--source <PMTiles 주소|파일|*.pbf 폴더>] [--out app/run/mapdata/tiles] [--date 2026-11-16] [--build 20261122_124456_pt]
//
// --source를 안 주면 OpenFreeMap이 자체 호스팅용으로 매주 내는 행성 파일(btrfs.openfreemap.com)의 판을 바이트 구간으로 읽는다.
// 앱용 타일 주소(tiles.openfreemap.org)에는 요청하지 않는다. 받은 양·걸린 시간은 끝에 찍는다.
// 결과: <out>/13/<x>/<y>.json, <out>/index.json(만든 범위·칸 목록·출처·원자료 날짜·보안처리 수)
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join, resolve } from 'node:path';
import { openPmtiles, rangeSource } from './pmtiles.js';
import { assembleCell, ATTRIBUTION, cellsForBbox, convertTile, FORMAT, packCell, SECURITY_RULE, TOOL } from './convert.js';

const DEFAULT_BUILD = '20261122_124456_pt';
const planetUrl = build => `https://btrfs.openfreemap.com/areas/planet/${build}/tiles.pmtiles`;

function args(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) out[argv[i].slice(2)] = argv[i + 1]?.startsWith('--') || argv[i + 1] === undefined ? true : argv[++i];
  }
  return out;
}

/** *.pbf 폴더(이름이 ..._14_<x>_<y>.pbf) 또는 PMTiles(주소·파일)에서 z14 칸을 읽는 곳 */
async function tileReader(source) {
  if (existsSync(source) && !source.endsWith('.pmtiles')) {
    const files = new Map();
    for (const f of await readdir(source)) {
      const m = /_14_(\d+)_(\d+)\.pbf$/.exec(f);
      if (m) files.set(`14/${m[1]}/${m[2]}`, join(source, f));
    }
    return {
      stats: { requests: 0, bytes: 0, ms: 0 },
      async readTiles(list) {
        const out = new Map();
        for (const t of list) {
          const key = `${t.z}/${t.x}/${t.y}`;
          if (files.has(key)) out.set(key, await readFile(files.get(key)));
        }
        return out;
      },
    };
  }
  const src = rangeSource(source);
  const pm = await openPmtiles(src);
  if (pm.header.maxZoom < 14) throw new Error('z14 자료가 없는 파일이에요');
  return pm;
}

async function main() {
  const a = args(process.argv.slice(2));
  if (!a.bbox) {
    console.error('사용법: node tools/maptiles/build.mjs --bbox 남,서,북,동 --id 이름 [--name 화면이름] [--source ...] [--out ...]');
    process.exit(2);
  }
  const bbox = a.bbox.split(',').map(Number);
  if (bbox.length !== 4 || !bbox.every(Number.isFinite) || bbox[0] >= bbox[2] || bbox[1] >= bbox[3]) throw new Error('--bbox는 남,서,북,동 순서예요');
  const build = a.build ?? DEFAULT_BUILD;
  const source = a.source ?? planetUrl(build);
  const out = resolve(a.out ?? 'app/run/mapdata/tiles');
  let date = a.date;
  if (!date && /^https:\/\/btrfs\.openfreemap\.com\//.test(source)) {
    date = (await (await fetch(source.replace(/tiles\.pmtiles$/, 'osm_date'))).text()).trim();
  }
  const started = Date.now();
  const reader = await tileReader(source);
  const cells = cellsForBbox(bbox);
  const wanted = cells.flatMap(({ x, y }) => [[0, 0], [1, 0], [0, 1], [1, 1]].map(([dx, dy]) => ({ z: 14, x: 2 * x + dx, y: 2 * y + dy })));
  console.log(`z13 ${cells.length}칸, z14 ${wanted.length}칸을 읽어요…`);
  const tiles = await reader.readTiles(wanted);
  const readMs = Date.now() - started;

  const indexPath = join(out, 'index.json');
  const index = existsSync(indexPath) ? JSON.parse(await readFile(indexPath, 'utf8'))
    : { fmt: FORMAT, z: 13, detail: 14, attribution: ATTRIBUTION, areas: [], tiles: {} };
  Object.assign(index, { fmt: FORMAT, tool: TOOL, attribution: ATTRIBUTION, data: date ?? index.data, build, security: SECURITY_RULE });
  const total = { files: 0, raw: 0, gz: 0, zones: 0, removed: { building: 0, road: 0, roadName: 0, place: 0 }, missing: 0 };
  for (const { x, y } of cells) {
    const parts = [];
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const t = { z: 14, x: 2 * x + dx, y: 2 * y + dy };
      const buf = tiles.get(`14/${t.x}/${t.y}`);
      if (buf) parts.push(convertTile(buf, t));
      else total.missing++;
    }
    if (!parts.length) continue;
    const file = assembleCell(x, y, parts, { data: date, build, area: a.name ?? a.id ?? '' });
    const text = JSON.stringify(packCell(file));
    await mkdir(join(out, '13', String(x)), { recursive: true });
    await writeFile(join(out, '13', String(x), `${y}.json`), text);
    const gz = gzipSync(text, { level: 9 }).length;
    index.tiles[`${x}/${y}`] = { bytes: text.length, ...(file.partial && { partial: true }) };
    total.files++; total.raw += text.length; total.gz += gz; total.zones += file.security.zones;
    for (const [k, v] of Object.entries(file.security.removed)) total.removed[k] += v;
  }
  const id = a.id ?? 'area';
  index.areas = index.areas.filter(area => area.id !== id);
  index.areas.push({ id, name: a.name ?? id, bbox, cells: total.files, security: { zones: total.zones, removed: total.removed } });
  await mkdir(out, { recursive: true });
  await writeFile(indexPath, JSON.stringify(index, null, 1));
  const report = {
    area: id, bbox, cells: cells.length, files: total.files, missingZ14: total.missing,
    rawMB: +(total.raw / 1048576).toFixed(2), gzipMB: +(total.gz / 1048576).toFixed(2),
    downloadMB: +(reader.stats.bytes / 1048576).toFixed(2), requests: reader.stats.requests, readSec: +(readMs / 1000).toFixed(1),
    totalSec: +((Date.now() - started) / 1000).toFixed(1), military: { zones: total.zones, removed: total.removed }, data: date, build,
  };
  console.log(JSON.stringify(report));
}

main().catch(error => { console.error(error); process.exit(1); });
