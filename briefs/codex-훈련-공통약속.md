# 오늘의 훈련(`app/run/`) 모듈 공통 약속 — 모든 Codex 작업이 지킨다

프로젝트 루트(현재 폴더)에서 실행된다. 읽을 것: `app/README.md`(앱 약속, 특히 3·4번), `briefs/개발-오늘의훈련.md`, `tools/minimap/make_minimap.py`와 `tools/minimap/templates/*.json`(지도 그리는 법·색·배치의 원본, 파이썬. 베끼지 말고 같은 느낌으로 자바스크립트로 새로 짠다).
규칙: 순수 ES 모듈 자바스크립트. 바깥 라이브러리·빌드·설치 금지. 브라우저와 node 24 양쪽에서 돌아야 하는 계산 파일은 `document`·`window`를 파일 맨 위에서 쓰지 않는다. 시험은 `node --test app/run/test/` (Windows 샌드박스에서 EPERM이 나면 `--preserve-symlinks --preserve-symlinks-main` 추가). 화면 문구는 쉬운 한국어, "측정/근력/부상" 같은 말 금지. 자기 몫이 아닌 파일은 고치지 않는다(읽기만). 사용자에게 질문하지 말고 판단해서 끝내고, 마지막 답변에 만든 파일·판단·못 한 것을 적는다.

## 파일과 주인

| 파일 | 주인 작업 | 내용 |
|---|---|---|
| `app/run/lib/geo.js`, `lib/gpx.js`, `lib/engine-lite.js`, `lib/recorder.js`, `lib/osmcompact.js`, `tools/build-mapdata.mjs`, `mapdata/*`, `test/geo*.test.js` 등 | J1 계산 | 기록 계산, 파일 읽기, 임시 성장 계산, 위치 기록, 지도 자료 줄이기 |
| `app/run/lib/mapdraw.js`, `lib/mapstore.js`, `lib/theme.js`, `test/map*.test.js` | J2 지도 | 게임풍 지도 그리기, 지도 자료 불러오기·저장 |
| `app/run/lib/gif.js`, `lib/sprite.js`, `lib/card.js`, `lib/export.js`, `test/gif*.test.js` | J3 인증물 | GIF 만들기, 캐릭터 그림 처리, 9:16 인증 장면, 그림·영상·GIF 저장·공유 |
| `app/run/index.js`, `dev.html`, `run.css`, `README.md` | J4 화면 | 화면 조립 (J1~J3가 끝난 뒤) |

## 자료 모양 (이름은 영어, 화면 글은 한국어)

**Run** (store `runs`의 한 항목. `app/README.md` 4번과 같고 아래 선택 필드만 더한다)
```js
{ id, startedAt:'ISO+오프셋', durationSec, distanceM, source:'sample'|'gpx'|'gps'|'health',
  route: [{lat, lon, t}] | null,   // t = 시작부터 초
  zones: null, applied: false,
  title: '올림픽공원 순환', place: '서울 · 올림픽공원' /* 선택 */, elevGainM /* 선택 */ }
```
- 같은 기록을 두 번 넣어도 한 번만: `id` 규칙은 `makeRunId(source, key)`. sample은 `sample-<슬러그>`, gpx·gps는 `<source>-<startedAt의 YYYYMMDDHHmm>-<distanceM반올림>-<점개수>`.

**Point/Route 내부 표현** (`geo.js`): 점 `{lat, lon, t, d}` — `d`는 시작부터 누적 미터(`prepareRoute`가 계산). 모든 곳에서 이 `d`를 "달린 거리"의 기준으로 쓴다.

**지도 자료 (compact v1)** — `mapdata/*.json`과 브라우저 저장·받기가 같은 모양:
```js
{ v:1, bbox:[south, west, north, east], source:'osm', fetchedAt:'ISO', name:'여의도 한강공원 둘레',
  attribution:'© OpenStreetMap contributors',
  layers: {                       // 각 항목은 점들 평탄 배열 [lat,lon,lat,lon,...] (소수점 5자리)
    water:[ [..], ...],           // 닫힌 다각형(호수·강 면)
    waterway:[ [..], ...],        // 선(하천)
    park:[ [..], ...],            // 닫힌 다각형
    building:[ [..], ...],        // 닫힌 다각형(너무 작은 것은 버림)
    road_major:[...], road_minor:[...], path:[...]   // 선
  },
  names: { roads:[{ name, p:[lat,lon,...] }], places:[{ name, lat, lon, kind }] }   // 길 이름, 동네·장소 이름(있는 만큼)
}
```
`mapdata/index.json`: `[{ id, file, name, bbox:[s,w,n,e] }]` (견본 경로 지도 자료 목록).

## mapdraw.js 의 약속 (J2가 만들고 J3·J4가 쓴다)

```js
export function fitView(points /* [{lat,lon}] 보이는 점들 */, w, h, margin)  // → view
        // view = { lat, lon /*화면 중심*/, mpp /*픽셀당 미터*/ } 북쪽이 위(정사영 근사: 위도 방향 미터 = 111320, 경도 방향 = 111320*cos(위도))
export function project(view, w, h, lat, lon)   // → {x, y}
export function unproject(view, w, h, x, y)     // → {lat, lon}
export function panView(view, dxPx, dyPx)       // → 새 view
export function zoomView(view, factor, anchorX, anchorY, w, h)   // → 새 view (anchor 위치가 고정되게). mpp 범위 0.2~200 으로 제한
export function drawScene(ctx, scene)           // 캔버스 2D로 그린다. 아래 scene
/* scene = {
     w, h,                       // 그릴 상자 크기(px). ctx는 이미 (0,0)을 상자 왼쪽 위로 두었다고 본다
     view, map /*compact v1 또는 null*/, theme /*'game'|'light' 또는 theme.js의 객체*/,
     route: { pts:[{lat,lon,d}] /*보이는 부분만*/, totalM /*전체 거리*/, startHidden:bool, endHidden:bool, hideAll:bool },
     progressM,                  // 지나온 길 표시 기준(달린 거리). null이면 전체를 '지나온 길'로
     character: { img /*캔버스·이미지*/, heightPx, flip /*왼쪽 보기*/, bob /*0~1 위상*/ } | null,   // progressM 위치에 그린다
     options: { km:true, compass:true, scaleBar:true, credit:true, frame:true, grid:true, names:true, hideKmNumbers:false, frameRadius, dpr }
   } */
export function pointAt(route, distanceM)       // → {lat, lon, bearingDeg} 보이는 경로 위의 그 거리 지점(선형 보간, 범위 밖은 끝점)
```
- 지도 자료가 없으면(null) 격자 + 길만 그린다. 있으면 물·공원·건물(입체 느낌의 그림자)·도로(테두리)·길 이름·동네 이름을 게임풍으로. 색은 `tools/minimap/templates/theme-game.json`·`theme-light.json`(osm 항목 포함)을 `lib/theme.js`에 자바스크립트 객체로 옮긴다(`export const themes = {game, light}`, 색은 'rgb()/rgba()' 문자열 또는 [r,g,b,a] 중 하나로 통일).
- 지도 자료가 큰 경우(건물 수천 개)에도 끌기·확대가 부드러워야 한다: 화면 밖은 bbox 검사로 건너뛰고, 확대 단계가 낮으면(멀리 보기) 건물·작은 길은 생략.
- `route.pts`의 `d`로 1km마다 번호 표시(진행 방향 오른쪽으로 비켜 놓기), 출발 깃발(초록)·도착 깃발(체크무늬), 진행 방향 화살, 지나온 길은 빛나는 선, 남은 길은 점선. `hideAll`이면 길 대신 "길 숨김" 표시만(지도 위에 길을 그리지 않는다). 가려진 출발·도착은 깃발 대신 흐린 끝점.

## 지키는 것

- 출발·도착 가리기는 **그리지 않는 것**이다(그린 뒤 덮기 금지). `geo.js`의 `visibleRoute(prepared, {hideEndsM:200, hideAll:false})`가 보이는 점만 돌려준다. 지도 범위(fitView)·지도 자료 요청 영역도 보이는 점으로만 계산한다.
- 경로는 브라우저 안에서만 쓴다. 서버로 보내는 코드는 지도 자료 받기(보이는 길 둘레의 네모 좌표만)뿐이다.
- 오픈스트리트맵 자료를 쓰는 화면·그림·영상 안에는 `© OpenStreetMap contributors`를 넣는다.
