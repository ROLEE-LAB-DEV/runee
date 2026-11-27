// 달리기 컷(가운데 run-mid·둘째 run2) 그림을 그림 방 앱용 묶음에서 앱으로 옮기고 자료 파일을 만든다 (개발 방, 2026-11-27)
//   node tools/smoke/run-cuts-import.mjs [원본 폴더]
//   원본 기본값: art/전신/달리기2컷/앱용/  (그림 방이 만든다. 이 스크립트는 art/를 읽기만 한다)
//   하는 일:
//   1) <인물>-<단계>-<run1b|run-mid|run2|run-mid2>{,-s,-mask,-cloth,-zone}.webp 를 app/assets/character/whole/ 로 복사(같은 이름이면 덮어씀)
//   2) 자료.json(STATS·CLOTH_STATS)과 측정.json(발바닥 y)으로 app/character/whole-runcuts.js 를 새로 쓴다
//   같은 원본으로 몇 번을 돌려도 같은 결과다. 그림 방이 묶음을 고치면 다시 돌리면 된다.
import { readdir, readFile, writeFile, copyFile, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const repo = resolve(import.meta.dirname, '..', '..');
const src = resolve(process.argv[2] || join(repo, 'art', '전신', '달리기2컷', '앱용-처음판'));
const dest = join(repo, 'app', 'assets', 'character', 'whole');
const dataFile = join(repo, 'app', 'character', 'whole-runcuts.js');
const PARTS = ['', '-s', '-mask', '-cloth', '-zone'];
// 컷별 세로 보정(1080 틀 px, +면 아래로). 눈으로 보고 필요할 때만 여기에 적는다(자료 파일은 이 스크립트가 다시 쓴다)
const DY = {};
// 넣는 묶음은 **처음판**이다(2026-11-27 사용자 확정): 원래의 역동적인 첫 컷(앱의 -run 그대로) + 처음 그린 가운데(run-mid)·둘째(run2) = 3컷 4박.
//   사용자가 폰에서 여러 판을 보고 "처음 이 포즈로 역동적으로 만들었을 때가 가장 나았다"고 했다. 그 뒤에 시험한
//   단계별 폼(1단계 보폭 줄인 run1b), 반대 가운데(run-mid2), 다시 그린 가운데(4차)는 "더 이상하고 부자연스럽다"는 평이라 넣지 않는다.
//   (본기지가 이 말을 "한 장 움직임"으로 잘못 알아듣고 컷을 모두 뺐다가 되돌렸다.)
//   처음판 그림: art/전신/달리기2컷/앱용-처음판/ (restore_first.py 로 다시 만든 것). 뒤 시험 판은 art/전신/달리기2컷/앱용/ 에 남아 있다.
const SKIP = { has: id => /-(run[1-5]b|run-mid2)$/.test(id) };
const CUT_RE = /^(.+-[1-5]-(?:run[1-5]b|run-mid2?|run2))\.webp$/;   // run1b: 움직일 때 쓰는 첫 컷(단계별 폼), run-mid2: 반대 가운데

const files = await readdir(src);
const ids = files.map(f => f.match(CUT_RE)?.[1]).filter(Boolean).filter(id => !SKIP.has(id)).sort();
if (!ids.length) console.log('넣을 컷이 없어요(모두 뺌). 빈 자료 파일을 씁니다.');
const data = JSON.parse(await readFile(join(src, '자료.json'), 'utf8'));
const measure = JSON.parse(await readFile(join(src, '측정.json'), 'utf8'));
const footOf = Object.fromEntries(measure.map(m => [m.id, [m['발바닥y'], m['첫컷발바닥y']]]));

// 그림 방은 새 폼 첫 컷을 run<단계>b(run1b·run5b …)로 내보낸다. 앱은 단계와 상관없이 run1b 하나로 받는다(2026-11-27 본기지).
const appId = id => id.replace(/-run[1-5]b$/, '-run1b');
const ready = [], skipped = [], srcOf = {};
for (const id of ids) {
  const missing = PARTS.filter(p => !files.includes(`${id}${p}.webp`));
  if (missing.includes('') || missing.includes('-s') || missing.includes('-mask') || !data.STATS?.[id]) { skipped.push(`${id}(빠짐: ${missing.join(',') || '머리 칠하기 값'})`); continue; }
  // 첫 컷과 틀 크기가 같은지(앱은 같은 크기일 때만 쓴다)
  const first = id.replace(/-(run[1-5]b|run-mid2?|run2)$/, '-run');
  await stat(join(dest, `${first}.webp`));   // 첫 컷이 앱에 없으면 여기서 멈춘다
  for (const p of PARTS) if (files.includes(`${id}${p}.webp`)) await copyFile(join(src, `${id}${p}.webp`), join(dest, `${appId(id)}${p}.webp`));
  ready.push(appId(id)); srcOf[appId(id)] = id;
}

const pick = (obj, keys) => Object.fromEntries(keys.filter(k => obj?.[srcOf[k] ?? k]).map(k => [k, obj[srcOf[k] ?? k]]));
const out = `// 달리기 컷(움직일 때 첫 컷 run1b, 가운데 run-mid, 반대 걸음 run2, 반대 가운데 run-mid2) 자료 — tools/smoke/run-cuts-import.mjs 가 만든다. 손으로 고치지 않는다(세로 보정 DY는 스크립트의 DY에 적는다).
// 원본: art/전신/달리기2컷/앱용/ (그림 방, 자료.json·측정.json). 그림은 app/assets/character/whole/<id>{,-s,-mask,-cloth,-zone}.webp
// IDS: 앱에 넣은 컷 id. 여기 없는 id는 불러오지 않는다(없는 그림을 찾느라 404가 나지 않게)
// STATS: 머리 Lab 가운데 값(whole-data.js STATS와 같은 모양), CLOTH_STATS: 옷·신발 Lab(whole-cloth.js와 같은 모양)
// FOOT: [이 컷의 가장 낮은 발바닥 y, 첫 컷의 발바닥 y] (높이 1080 틀). 참고용.
// DY: 컷을 아래(+)로 옮길 값(1080 틀 px). 머리 자리가 세 컷에서 같게 그려져 있어 기본 0(발을 맞추려 옮기면 머리가 떨린다)
export const IDS = ${JSON.stringify(ready)};
export const STATS = ${JSON.stringify(pick(data.STATS, ready))};
export const CLOTH_STATS = ${JSON.stringify(pick(data.CLOTH_STATS, ready))};
export const FOOT = ${JSON.stringify(pick(footOf, ready))};
export const DY = ${JSON.stringify(pick(DY, ready))};
`;
await writeFile(dataFile, out);
console.log(`넣음 ${ready.length}컷: ${ready.join(', ')}`);
if (skipped.length) console.log('뺌: ' + skipped.join(' / '));
