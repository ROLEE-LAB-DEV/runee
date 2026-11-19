import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { parseRouteFile } from '../lib/gpx.js';
import { toCompact } from '../lib/osmcompact.js';

const cache = new URL('../../../tools/minimap/cache/', import.meta.url);
const maps = new URL('../mapdata/', import.meta.url);
const samples = new URL('../samples/', import.meta.url);
const mapIndex = [
  { id: 'yeouido-riverside', name: '여의도 한강공원', bbox: [37.518, 126.904, 37.540, 126.952] },
  { id: 'olympic-park', name: '올림픽공원', bbox: [37.512, 127.108, 37.530, 127.134] },
  { id: 'downtown-jongno', name: '청계천과 종로', bbox: [37.564, 126.950, 37.580, 127.058] },
].map((entry) => ({ ...entry, file: `${entry.id}.json`, samples: [] }));

const routes = [
  { id: 'riverside-5km', file: '강변왕복-5km.gpx', title: '강변 왕복 5km', place: '서울 · 여의도 한강공원' },
  { id: 'park-loop-3km', file: '공원순환-3km.gpx', title: '공원 순환 3km', place: '서울 · 올림픽공원' },
  { id: 'downtown-10km', file: '도심-10km.gpx', title: '도심 10km', place: '서울 · 청계천과 종로' },
  { id: 'downtown-10km', file: '도심-10km.csv', title: '도심 10km', place: '서울 · 청계천과 종로' },
];

for (const route of routes) {
  const parsed = parseRouteFile(route.file, await readFile(new URL(route.file, samples), 'utf8'));
  if (!parsed.ok) throw new Error(`${route.file} — ${parsed.message}`);
  const map = mapIndex.find(({ bbox: [s, w, n, e] }) => parsed.points.every(({ lat, lon }) =>
    s <= lat && lat <= n && w <= lon && lon <= e));
  if (!map) throw new Error(`${route.file} — 경로 전체가 들어가는 지도가 없어요.`);
  map.samples.push(route.file);
  route.mapId = map.id;
}

await mkdir(maps, { recursive: true });
for (const entry of mapIndex) {
  const key = entry.bbox.map((coord) => coord.toFixed(3)).join('_');
  const raw = await readFile(new URL(`osm-${key}.json`, cache), 'utf8');
  const compact = toCompact(JSON.parse(raw), entry);
  const json = JSON.stringify(compact);
  await writeFile(new URL(entry.file, maps), json);
  console.log(`${entry.file} ${Buffer.byteLength(json)} B (${compact.names.places.length} places)`);
}
await writeFile(new URL('index.json', maps), JSON.stringify(mapIndex, null, 2) + '\n');
await writeFile(new URL('index.json', samples), JSON.stringify(routes, null, 2) + '\n');
