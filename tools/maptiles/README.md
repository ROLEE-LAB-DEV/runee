# 지도 묶음 만들기 (`tools/maptiles/`, 2026-11-29)

인증 지도용 묶음을 만든다. 새 패키지 없이 Node만 쓴다. 지시문 `briefs/개발-지도공급-1단계.md`, 결과 `briefs/개발-지도공급-1단계-결과.md`.

```powershell
node tools/maptiles/build.mjs --bbox 37.413,126.734,37.716,127.270 --id seoul --name 서울
```

- `--bbox 남,서,북,동`(필수): 이 범위에 걸치는 z13 칸마다 파일 하나(`<out>/13/<x>/<y>.json`)를 만든다. 다른 나라 도시나 한국 전체도 범위만 바꾸면 된다.
- `--id`, `--name`: 지역 이름(목록 `index.json`의 `areas`에 들어간다. 같은 `--id`로 다시 만들면 덮어쓴다).
- `--source`: 원자료. 주지 않으면 OpenFreeMap이 **자체 호스팅용으로** 매주 내는 행성 파일(`https://btrfs.openfreemap.com/areas/planet/<판>/tiles.pmtiles`)을 바이트 구간(HTTP Range)으로 필요한 칸만 읽는다. PMTiles 파일 경로나 `*_14_<x>_<y>.pbf` 파일이 든 폴더도 된다. **앱용 타일 주소(`tiles.openfreemap.org`)에는 요청하지 않는다.**
- `--build`: 행성 파일의 판(기본 `20261122_124456_pt`). 판 목록은 `https://btrfs.openfreemap.com/files.txt`. `--date`를 안 주면 같은 판의 `osm_date`를 읽어 원자료 날짜로 적는다.
- `--out`: 기본 `app/run/mapdata/tiles`.

## 하는 일

| 파일 | 내용 |
|---|---|
| `pmtiles.js` | PMTiles v3 머리말·디렉터리·타일을 부분만 읽기(가까운 타일은 한 번에) |
| `mvt.js` | 벡터 타일(protobuf) 해독. 쓰지 않는 층(poi, housenumber 등)은 이름만 보고 건너뜀 |
| `convert.js` | OpenMapTiles 꼴 → 러니 압축 꼴. 칸 테두리 자르기, 구멍 고리, 건물·곳 이름 중복 없애기, 군사 구역 빼기, z13 묶음, 좌표 줄이기(`enc: 'd5'`) |
| `build.mjs` | 위를 엮어 파일과 `index.json`을 쓰고, 받은 양·시간·크기·보안처리 수를 찍는다 |

- 층 대응: 물(`water` lake·pond·river·ocean·dock·basin, 수영장 뺌), 물길(`waterway` river·stream·canal·drain·ditch), 공원(`landcover` grass의 park·garden·grass·meadow·recreation_ground·village_green, wood / `landuse` pitch·track·stadium·recreation_ground·grass), 건물, 큰 길(motorway·trunk·primary·secondary), 작은 길(tertiary·minor·service, 주차장 통로·진입로 뺌), 샛길(path·track, 실내 통로·승강장 뺌), 길 이름(`transportation_name`, 40m 이상), 곳 이름(`place`). **땅속(tunnel) 길·물길은 그리지 않는다.** 이름은 `name:ko`를 먼저 쓴다.
- 단순화(0.8m)·작은 건물(30㎡ 미만) 버리기는 앱의 `osmcompact.js`(`compactRules`) 규칙을 그대로 쓴다.
- 물·공원은 z14 칸 테두리에 딱 맞게 자른다. 앱(`mapdraw.js`)은 묶음 지도(`clip: 14`)에서 칸 테두리 위의 변에는 물가·공원 테두리 선을 긋지 않는다.
- 구멍 고리는 `holes.water`·`holes.park`에 따로 담는다.
- 건물은 자르지 않고 가운데가 든 칸에만, 곳 이름도 그 점이 든 칸에만 넣는다. 길은 칸 테두리에서 잘린 조각으로 두고 잇지 않는다. 길 이름은 이름마다 긴 조각 3개까지.
- **보안처리 기본값**: OpenMapTiles `landuse` class=`military` 면 안의 건물(가운데 기준)·길(약 5m 간격으로 나눠 봄)·길 이름·곳 이름을 뺀다. 파일마다 `security`(구역 수, 뺀 수)를 남기고 `index.json`의 지역마다 합계를 적는다. `road`·`roadName`의 수는 "뺀 길 점(약 5m 간격)", "잘린 길 이름 조각"이다.

## 묶음 꼴 (`fmt: 1`)

`osmcompact.js`의 `toCompact`가 내는 꼴(`v: 1`, `layers`, `names`)에 `fmt`(묶음 꼴 판), `tool`(제작 도구 판), `source: 'openmaptiles'`, `data`(원자료 날짜), `build`(행성 파일 판), `attribution: '© OpenMapTiles © OpenStreetMap contributors'`, `tile`(z13 칸), `bbox`(칸 범위), `detail: 'detail'`, `clip: 14`, `holes`, `security`, `enc: 'd5'`를 더했다. `enc: 'd5'`는 좌표를 1e-5도 단위 정수 차이로 담은 것이고, 앱의 `app/run/lib/maptiles.js` `unpackTile`이 읽을 때 되돌린다(원시 크기 58%, 압축 크기 38% 줄어듦).

## 권역(시·도) 묶음 (2026-12-07, 결과 `briefs/개발-지도공급-권역묶음-결과.md`)

```powershell
node tools/maptiles/regions.mjs --png $env:TEMP\regions.png
node tools/maptiles/region-packs.mjs
node mobile/scripts/stage-pages.mjs
```

- `regions.mjs`: 행성 파일 z10 칸(약 12MB 읽음)의 시·도 경계(admin_level 4, 바다 위 경계 포함)·시·군·구 경계(6, 넘으면 비쌈)·바다 면을 약 1km 격자에 그리고, 시청·도청·섬 씨앗에서 채워 **z13 칸마다 권역 하나**를 정한다. 결과 `app/run/mapdata/regions.json`과 앱이 읽는 `regions.js`(약 5KB). 경기는 한강 줄기 대략선으로 북부·남부로 나눈다. 서울은 `bundled`(앱에 든 묶음을 씀). `--png`를 주면 확인용 그림(PPM)을 쓴다.
  - 광역시 둘레가 시·도 경계(4)로 안 들어온 곳(광주 등)이 있어, 광역시 둘레 시·군·구 청사를 씨앗으로 더 넣었다. 경계 가까운 칸은 이웃 시·도로 잡힐 수 있다(지역 이름 안내용이라 받는 범위에는 영향이 적다).
- `region-packs.mjs [--only busan,jeju]`: 권역마다 그 칸들의 z14를 읽어 `build.mjs`와 같은 변환(군사 구역 빼기·출처 포함)을 하고, 물(바다)뿐인 칸은 뺀 뒤 **한 줄 = 칸 하나인 gzip 파일**(`<권역>-<n>.ndjson.gz`, 22MiB 넘으면 나눔)로 쓴다. 판(`v`)은 내용의 SHA-256 앞 12자리. 결과 `mobile/out/maps/maps.json`(판 목록) + `mobile/out/maps/maps/<권역>/<v>/…`. 끝나면 `regions.json/js`의 권역마다 받을 크기(`bytes`)·판을 적는다.
- `stage-pages.mjs`가 `mobile/out/maps/`를 `mobile/out/pages/v1/` 아래로 옮긴다(`/v1/maps.json` 5분 캐시, 판 폴더는 1년).

### 새 판을 한 명령으로 (2026-12-11, 결과 `briefs/개발-지도공급-마무리-결과.md`)

```powershell
node tools/maptiles/refresh.mjs --report mobile/out/refresh-report.md
```

- 순서: 디스크 여유 확인(15GB 아래면 멈춤, `--force`로 넘김) → `regions.mjs`(`--skip-table`로 건너뜀) → `region-packs.mjs`를 `mobile/out/maps-next/`에 새로 만듦 → 이전 판(`mobile/out/maps/maps.json`)과 권역별 비교표(상태·판·크기·칸) → `maps-next`를 `maps`로 바꿔 놓기 → `stage-pages.mjs`(`--no-stage`로 건너뜀). 도중에 실패하면 지금 올릴 수 있는 `mobile/out/maps`는 그대로다.
- `--only busan,jeju`: 그 권역만 다시 만들고 나머지는 이전 묶음을 그대로 깐다. `--build <행성 파일 판>`: 원자료 판을 바꿈(기본 `20261122_124456_pt`).
- 판(`v`)은 내용 해시라서 원자료·변환이 같으면 판도 같다 → 서버에서는 바뀐 권역 폴더만 새로 생긴다. 비교표의 "상태"가 `그대로`인 권역은 올려도 새 파일이 없다.
- **서버에는 올리지 않는다.** 올리는 것은 사람이 한다: `npx wrangler pages deploy mobile/out/pages --project-name <프로젝트> --branch main`.
- 돌리는 동안 `app/run/mapdata/regions.json`·`regions.js`를 다시 쓴다(권역마다). 그 시간에는 이 파일을 읽는 다른 작업(시험·점검)을 돌리지 마세요(윈도에서 쓰기가 막혀 실패한 적이 있다).
- **갱신 주기(2026-12-11 본기지 결정):** OpenFreeMap 새 판이 나오면 분기에 한 번 `refresh.mjs --build <새 판>`을 돌리고, 비교표를 본 뒤 올린다.
- **정식 판(`--edition public`) 빌드**는 `mobile/scripts/public-maps.mjs`로 복사본(www)에서 앱에 든 쿠알라룸푸르 시험 지도 16칸(9.4MB)을 빼고 서울만 남긴다(한국 밖 = 길·캐릭터만). 시험 판은 그대로다.
