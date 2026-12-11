// 정식 판(--edition public) 빌드의 복사본(www)에서 앱에 든 한국 밖 시험 지도를 뺀다(2026-12-11 본기지 결정: 한국 밖 = 길·캐릭터만).
// 비공개 시험 판은 그대로 둔다(해외 시험용 쿠알라룸푸르 16칸). 원본 app/run/mapdata/tiles/는 건드리지 않는다.
//   node mobile/scripts/public-maps.mjs <www 폴더>      (build-release.mjs가 정식 판일 때 부른다)
// 남기는 지역: KEEP_AREAS(서울). 뺄 지역(bbox)과 겹치고 남길 지역(bbox)과는 겹치지 않는 칸만 뺀다(서울 가장자리 칸은 지킨다).
import { existsSync, readFileSync, readdirSync, rmSync, rmdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const KEEP_AREAS = ['seoul'];
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

export async function trimBundledMaps(www, { keep = KEEP_AREAS, log = console.log } = {}) {
  const dir = join(www, 'app', 'run', 'mapdata', 'tiles');
  const indexPath = join(dir, 'index.json');
  if (!existsSync(indexPath)) { log('앱에 든 지도 묶음 목록이 없어 건너뜀'); return { removedAreas: [], removedTiles: 0, removedBytes: 0 }; }
  const { cellBounds } = await import(pathToFileURL(join(root, 'app', 'run', 'lib', 'maptiles.js')).href);
  const index = JSON.parse(readFileSync(indexPath, 'utf8'));
  const kept = (index.areas ?? []).filter(a => keep.includes(a.id));
  const dropped = (index.areas ?? []).filter(a => !keep.includes(a.id));
  const inside = (key, area) => {
    const [x, y] = key.split('/').map(Number);
    const [s, w, n, e] = cellBounds(x, y);
    return s < area.bbox[2] && n > area.bbox[0] && w < area.bbox[3] && e > area.bbox[1];   // 칸이 지역 범위와 겹치는가(범위는 칸 묶음보다 조금 작게 적혀 있다)
  };
  let removedTiles = 0, removedBytes = 0;
  for (const key of Object.keys(index.tiles ?? {})) {
    if (kept.some(a => inside(key, a)) || !dropped.some(a => inside(key, a))) continue;
    removedBytes += index.tiles[key]?.bytes ?? 0;
    delete index.tiles[key];
    rmSync(join(dir, '13', `${key}.json`), { force: true });
    removedTiles++;
  }
  const removedAreas = (index.areas ?? []).filter(a => !keep.includes(a.id)).map(a => a.id);
  index.areas = kept;
  writeFileSync(indexPath, JSON.stringify(index));
  const levelDir = join(dir, '13');
  if (existsSync(levelDir)) for (const name of readdirSync(levelDir)) { try { rmdirSync(join(levelDir, name)); } catch { /* 비어 있지 않으면 둠 */ } }
  log(`정식 판: 앱에 든 한국 밖 시험 지도를 뺐어요(${removedAreas.join(', ') || '없음'}, 칸 ${removedTiles}개, ${(removedBytes / 1048576).toFixed(1)}MB). 남은 지역: ${kept.map(a => a.id).join(', ')}`);
  return { removedAreas, removedTiles, removedBytes };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const www = process.argv[2];
  if (!www) { console.error('사용법: node mobile/scripts/public-maps.mjs <www 폴더>'); process.exit(2); }
  await trimBundledMaps(www);
}
