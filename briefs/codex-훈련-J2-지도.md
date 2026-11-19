# J2 지도 — `app/run/lib/mapdraw.js`, `mapstore.js`, `theme.js`

먼저 `briefs/codex-훈련-공통약속.md`를 끝까지 읽고 그대로 따른다(특히 compact v1 자료 모양과 mapdraw 약속). `tools/minimap/make_minimap.py`의 `MiniMap`·`_draw_osm`·깃발·1km 표시·나침반·축척 막대 그리는 부분과 `tools/minimap/templates/theme-*.json`을 읽고, **같은 느낌으로 캔버스 2D용 자바스크립트로 새로 짠다**. 이 작업의 파일만 고친다.

## 1. `lib/theme.js`
`themes.game`, `themes.light`: 두 JSON의 모든 색·크기(osm 항목 포함)를 옮긴다. 색 표기를 통일하는 보조 함수 `css(color, alphaMul=1)`.

## 2. `lib/mapdraw.js` — 공통약속의 함수 전부
- `fitView/project/unproject/panView/zoomView/pointAt/drawScene`. 좌표 변환은 약속의 정사영 근사. 나침반(N)·축척 막대(자동으로 50m·100m·250m·500m·1km·2km)는 `options`에 따라.
- 그리는 순서: 바탕(그라데이션 + 격자 + 점) → 물(면, 가장자리 선)·하천 → 공원 → 건물(그림자, 윗면 살짝 밝게) → 도로(테두리 + 본선, major/minor/path 굵기는 확대 단계에 따라) → 길 이름(도로를 따라 글자, 겹침 피하기, 확대가 충분할 때만)·동네/장소 이름 → 남은 길(점선) → 지나온 길(빛나는 겹선) → 1km 표시 → 깃발 → 캐릭터(진행 지점, 발밑 빛나는 고리, 진행 방향 화살, 뒤에 빛 자국) → 나침반·축척·`© OpenStreetMap contributors`(map이 있을 때만, `credit` 옵션) → 창틀(`frame`).
- 성능: 모든 레이어를 화면 안 bbox 검사로 거르고, 확대가 낮으면(mpp가 크면) 건물·작은 길을 건너뛴다. 큰 자료(건물 수천 개)에서도 한 장 그리는 데 폰에서 16~30ms 안팎이 되게 노력하고, node에서 못 시험하는 부분은 주석으로 적는다. `drawScene`은 `CanvasRenderingContext2D`(또는 OffscreenCanvas의 것)라고만 가정한다.
- 글꼴은 `"Pretendard","Noto Sans KR","Apple SD Gothic Neo","Malgun Gothic",sans-serif`.
- `pointAt`는 `d`로 이분 탐색.

## 3. `lib/mapstore.js` — 지도 자료 불러오기
- `createMapStore({baseUrl='./mapdata/', fetchFn=fetch, storage /*IndexedDB 래퍼. 없으면 메모리*/, osm /*osmcompact.js 모듈*/ })` → `{ getMapFor(visiblePoints) → Promise<{map|null, source:'bundled'|'cache'|'network'|'none', message}> }`.
- 순서: ① `mapdata/index.json`을 읽어 보이는 점들의 bbox를 통째로 담는 견본 자료가 있으면 그것(인터넷 필요 없음) ② 브라우저 저장소(IndexedDB, 실패하면 메모리)의 이전에 받은 자료 중 영역을 통째로 담는 것 ③ 없으면 `osm.bboxForRoute(visiblePoints)`로 영역을 정해 `osm.fetchOsm`→`osm.toCompact`(J1이 `lib/osmcompact.js`에 만든다. 같은 이름·시그니처. 시험에서는 가짜를 주입) → 저장 후 반환 ④ 실패하면 `{map:null, source:'none', message:'지도 자료를 받지 못해 격자와 길만 보여 드려요.'}`. 받기 전에 영역이 보이는 길 둘레의 네모뿐이라는 점(가린 구간 좌표 금지)을 주석으로 남긴다.
- 같은 영역 동시 요청은 하나로 합치고, 한 번 받은 곳은 다시 받지 않는다. 저장소 항목이 8개 넘으면 오래된 것부터 지운다.

## 4. 시험 `test/map*.test.js` (node:test)
`mapdraw.test.js`, `mapstore.test.js`: project→unproject 왕복(오차 < 0.01m), fitView가 모든 점을 상자 안에 넣는지, zoomView가 anchor를 고정하는지, pointAt(보간·범위 밖), mapstore의 4가지 경로(가짜 fetch·저장소), 같은 요청 합치기. `drawScene`은 가짜 ctx(호출 기록만 하는 Proxy)로 던지지 않고 끝나는지, `hideAll`일 때 길 선을 그리는 호출이 없는지 확인한다.

끝나면 `node --test app/run/test/map*.test.js` 결과를 마지막 답변에 붙인다. 화면에서 직접 보는 확인은 상위 세션이 한다.
