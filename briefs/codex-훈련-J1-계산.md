# J1 계산 — `app/run/` 계산·파일 읽기·지도 자료 줄이기

먼저 `briefs/codex-훈련-공통약속.md`를 끝까지 읽고 그대로 따른다. 이 작업이 만들 파일(이 밖은 고치지 않는다):

## 1. `app/run/lib/geo.js` (브라우저·node 겸용)
- `haversineM(a,b)`, `bearingDeg(a,b)`, `prepareRoute(points)` → `{pts:[{lat,lon,t,d}], totalM, durationSec, ok}`: 앞뒤 점에서 300m 넘게 혼자 튄 점 버리기, 시간이 역행하면 오류, 시간 없는 경로는 `t:null`. `tools/minimap/make_minimap.py`의 거리·GPS 튐·여러 구간 처리 규칙을 따른다(`tools/minimap/README.md`의 "스스로 정한 것").
- `computeStats(prepared)` → `{distanceM, durationSec, avgPaceSecPerKm, splits:[{km:1, sec, paceSecPerKm, partial:false}...]}`. 구간 기록은 1km마다, 마지막 남는 부분은 `partial:true`와 실제 거리 `distM`. 시간이 없는 경로는 `durationSec:null`. 멈춘 시간을 포함한 전체 시간.
- `formatPace(sec)` → `6'12"`, `formatDuration(sec)` → `31:40` / `1:02:15`, `formatKm(m)` → `5.01`.
- `visibleRoute(prepared, {hideEndsM=200, hideAll=false})` → `{pts, startHidden, endHidden, hideAll, totalM, adjusted}`: 가린 구간의 점은 아예 없다(경계는 보간한 점으로 정확히). 너무 짧아 가릴 수 없으면(전체의 40% 넘게 가려짐) 가리기 거리를 자동으로 줄이고 `adjusted:true`. `hideAll`이면 `pts:[]`.
- `makeRunId(source, key)` 와 `buildRun({source, title, place, startedAt, points, durationSec?, distanceM?})` → Run(공통약속의 모양). 시간이 없는 경로는 `durationSec` 인자를 받는다.
- `addRunOnce(store, run)`: `store.get('runs')||[]`에 같은 id가 없을 때만 넣는다. 돌려주는 값 `{added:bool, run}`. 경로 포함 객체 그대로.
- `estimateZones(prepared)`: 페이스로 강도 구간별 분을 대충 추정 → `{z1..z5}` 분 단위(없으면 null).

## 2. `app/run/lib/gpx.js`
- `parseGpx(text)`: 브라우저 `DOMParser`가 없어도 node에서 시험할 수 있게 **정규식·간단한 직접 읽기**로 `trkpt/rtept`(lat, lon, time, ele)를 읽는다. 여러 `trkseg`는 구간 사이 거리를 세지 않게 `segBreaks`를 표시. `<name>`도 돌려준다.
- `parseCsv(text)`: 한 줄에 `위도,경도,초` 또는 시각. 머리글 허용.
- `parseRouteFile(name, text)` → `{ok:true, points, title}` 또는 `{ok:false, message}`. 확장자 .gpx/.csv만. 잘못된 파일은 **쉬운 한국어 안내** (예: "이 파일에서 달린 길을 찾지 못했어요. GPX 파일(.gpx)인지 확인해 주세요.", "점이 너무 적어요(2개 미만).", "위도와 경도가 바뀐 것 같아요.", "시간이 거꾸로 가는 곳이 있어요.", KML·FIT은 "아직 읽지 못하는 형식이에요. GPX로 내보내 주세요.").
- 시간대 없는 시각은 UTC로 본다. 시간이 하나도 없으면 `t:null`.

## 3. `app/run/lib/engine-lite.js`
`app/README.md` 6번의 `engine.applyRun(body, run, recentRuns) → {body, gains, reasons, capped}` 와 같은 모양으로 **임시 계산**을 둔다(게임 방의 `engine/`이 브라우저용 `index.js`로 생기면 `ctx.engine`으로 바꿔 끼운다. 지금 `engine/src/*.ts`는 서버용 TypeScript라 브라우저에서 못 읽는다). 규칙(임시): 인정 시간 = 하루 60분 한도, 강도는 평균 페이스·거리로 추정한 쉬움/보통/힘듦, 능력치 5개(cardio, tempo, endurance, sprint, legs)에 나눠 소수 첫째 자리까지. 성장 = 달린 시간 × 힘든 정도에 비례하되 하루 한도와 같은 날 이미 반영한 것을 뺀다. `reasons`는 쉬운 한국어 문장("오래 달려서 지구력이 올랐어요" 등), `capped`는 한도에 걸린 항목. 이 파일 맨 위에 "임시 계산, 게임 방 engine으로 교체" 주석.
`displayStats(body)` = 10 + mastery + training, `stageOf(body)`도 같은 임시로 제공(숙련 평균 4·10·20·30 넘으면 2~5단계).

## 4. `app/run/lib/recorder.js` (실험: 브라우저 위치로 기록)
`createRecorder({geo=navigator.geolocation, wakeLock=navigator.wakeLock, now=Date.now})` → `{start(), pause(), resume(), stop(), onUpdate(fn), state}`. watchPosition(고정밀)로 점을 모으고, 정확도 50m보다 나쁜 점·시간 간격이 비정상인 점은 버리고, 이동 3m 미만은 거리에 더하지 않는다. 화면 꺼짐 방지(Screen Wake Lock, 없으면 무시)를 쓰고, 화면이 숨겨지면(`visibilitychange`) 기록이 끊길 수 있다는 `warning`을 상태에 담는다. `stop()`은 `{points, durationSec}`. 위치 권한 거부·지원 안 함은 쉬운 한국어 `error`. 의존은 주입 가능하게 해서 node 시험에서 가짜 geo로 돌린다.

## 5. `app/run/lib/osmcompact.js`와 `app/run/tools/build-mapdata.mjs`, `app/run/mapdata/`
- `toCompact(overpassJson, {name, bbox, maxBytes})`: 오버패스 `out geom` 결과(`tools/minimap/cache/osm-*.json`의 모양: way에 `geometry:[{lat,lon}]`, relation의 `members[].geometry`)를 공통약속의 compact v1로. 분류는 `make_minimap.py`의 `classify`와 같게. 점은 소수점 5자리, 중복 점 제거, 선은 Douglas-Peucker(허용 약 0.8m)로 단순화. 건물은 면적 약 30㎡ 미만 버리고, 한 파일이 **약 1.5MB 이하**가 되도록(넘으면 작은 건물부터 더 버림) 줄인다. 이름이 있는 길은 `names.roads`에(길이 40m 미만은 버림), `place` 태그가 있는 노드는 `names.places`에.
- `overpassQuery(bbox)`: 위 요소 + place 노드를 `out geom`으로 받는 오버패스 질의 문자열(시간 제한 25초). 도로는 `highway` 전체(`service` 중 `parking_aisle`·`driveway`는 제외). `fetchOsm(bbox, {fetchFn, endpoints, timeoutMs=20000})`: 주소 3곳(`overpass-api.de`, `overpass.kumi.systems`, `overpass.private.coffee`)을 차례로 시도, 모두 실패하면 `{ok:false, message}`. 쓰는 쪽은 J2의 `mapstore.js`.
- `bboxForRoute(points, {padRatio=0.45, minPadLat=0.004, minPadLon=0.005, q=0.002})` → `[s,w,n,e]` (`make_minimap.py`의 `osm_bbox`와 같은 방식. 넘겨받는 점은 이미 가린 뒤 남은 길).
- `build-mapdata.mjs`: 이미 받아 둔 `tools/minimap/cache/osm-*.json` 3개(읽기만)를 compact로 바꿔 `app/run/mapdata/<id>.json`과 `mapdata/index.json`을 만든다. id: `yeouido-riverside`(37.518_126.904_37.540_126.952), `olympic-park`(37.512_127.108_37.530_127.134), `downtown-jongno`(37.564_126.950_37.580_127.058), 이름은 한국어. `node app/run/tools/build-mapdata.mjs`로 돌려 실제로 만들어 두고, 각 파일 크기를 마지막 답변에 적는다. 도심은 원본이 17MB라 줄이기 규칙이 잘 도는지 본다. 원본에 place 노드가 없으면 `places`는 비어 있어도 된다(알린다).
- 견본 경로 3개(`app/run/samples/강변왕복-5km.gpx`, `공원순환-3km.gpx`, `도심-10km.gpx`·`.csv`)가 각각 어느 mapdata 안에 완전히 들어가는지 확인해 `index.json`의 항목에 `samples:[파일이름]`으로 연결 정보를 둔다. 또 `app/run/samples/index.json`에 견본 목록(`[{id, file, title, place, mapId}]`)을 만든다.

## 6. 시험 `app/run/test/*.test.js` (node:test)
거리(북쪽 1000m, 반지름 500m 원), 구간 기록(5km 30분 → 1km마다 6'00"), 가리기(보이는 점에 가린 구간 좌표가 없는지, 경계 보간, 너무 짧으면 자동 축소, hideAll), GPX·CSV 읽기(견본: 강변 약 5.0km, 공원 약 3.0km, 도심 약 10.1km, GPX와 CSV가 같은 값), 잘못된 파일 8종의 안내 문구, 같은 기록 두 번 넣기 한 번만, 위치 기록기(가짜 geo, 나쁜 정확도 버리기), toCompact(작은 가짜 자료와 실제 견본 하나), 임시 성장 계산(하루 한도). 전부 통과시킨다. 파일 이름은 `geo.test.js`, `gpx.test.js`, `osmcompact.test.js`, `recorder.test.js`, `engine-lite.test.js`.

끝나면 `node --test app/run/test/` 결과를 마지막 답변에 붙인다.
