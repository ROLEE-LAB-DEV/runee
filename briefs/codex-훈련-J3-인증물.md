# J3 인증물 — `app/run/lib/gif.js`, `sprite.js`, `card.js`, `export.js`

먼저 `briefs/codex-훈련-공통약속.md`를 끝까지 읽고 그대로 따른다. `tools/minimap/README.md`의 "화면에 들어가는 것"과 `tools/minimap/templates/layout.json`의 `video`·`story`, `tools/minimap/견본/영상-장면-한눈에.png`(그림을 열어 구성을 본다)를 참고해 같은 구성으로 새로 짠다. `lib/mapdraw.js`(J2가 같은 시간에 만든다)는 **공통약속의 시그니처만 믿고** 부른다. 이 작업의 파일만 고친다.

## 1. `lib/gif.js` (직접 짠 GIF 인코더, 바깥 라이브러리 금지, node·브라우저 겸용)
- `createGifEncoder({width, height, loop=0, dither=false})` → `{addFrame(rgba /*Uint8ClampedArray*/, delayMs), finish() → Uint8Array}`. 128~256색: 첫 몇 프레임을 모아 전역 팔레트 하나를 median-cut(또는 octree)으로 만들고, 프레임마다 가까운 색으로 바꾼다(가까운 색 찾기는 5비트 색 캐시로 빠르게). LZW 압축은 직접 구현(코드 크기 9~12비트, 4096에서 clear). 앞 프레임과 같은 픽셀 영역이 크면 바뀐 사각형만 쓰는 최적화를 넣어 파일 크기를 줄인다.
- 시험: 작은 그림 몇 장으로 만든 GIF의 `GIF89a` 머리·크기·프레임 수 확인 + **직접 짠 간단한 디코더(시험 파일 안)로 다시 풀어 원래 색과 일치(양자화 오차 허용)** 하는지 확인. 또 python+Pillow로 한 번 열어 보는 확인도 해서 결과를 답변에 적는다(Pillow 있음).

## 2. `lib/sprite.js`
- `prepareSprite(source /*Image·Canvas*/, {outlinePx=6, maxH=256})` → 캔버스: 이미 투명 배경이면 그대로, 불투명이면 네 모서리 색 기준 가장자리에서 시작하는 채우기(flood fill, 허용 오차)로 배경을 지움. 투명 여백 잘라내기, 흰 테두리 두르기, 크기 줄이기. 오른쪽을 보고 달리는 그림이 기준.
- `loadSprite(url)` → Promise<캔버스>. 못 읽으면 단순한 원형 대체 그림.

## 3. `lib/card.js` — 9:16 인증 장면
- `renderCard(ctx, spec, t)`: `spec = { size:[1080,1920], theme, run:{distanceM, durationSec, avgPaceSecPerKm, startedAt, title, place}, nickname, map, route /*visibleRoute 결과*/, character:{img /*sprite 캔버스*/, portrait /*큰 상반신, 선택*/}, options:{hideNote:true, showPlace:false, mapBox:[60,230,960,960]} }`, `t`는 0~1(영상 시간 비율). 흐름(`layout.json`의 video와 같게, 10초 기준): 0~0.08 "출발!" → 달리는 동안 캐릭터가 **시간이 아니라 거리 비율**로 보이는 길을 따라 움직이고(처음·끝은 살짝 천천히) 거리·시간 숫자가 올라감 → "완주!" → 결과 화면으로 넘어가 큰 캐릭터와 기록 카드가 끝까지 정지. 지도 그리기는 `mapdraw.drawScene`(고정 `fitView`), 길 위 위치는 `mapdraw.pointAt`.
- 숫자는 전체 기록(가려도 줄이지 않음), 아래에 작게 "출발·도착 200m 가림"(`hideNote`, 실제 가린 거리를 `route`에서 받아 쓴다), 맨 아래 작은 글자 `runee`. 브랜드 로고 없음. 장소 이름은 `showPlace`일 때만. `© OpenStreetMap contributors`는 map이 있을 때 항상. 구간별 페이스 막대는 공간이 있으면 선택.
- `renderStill(ctx, spec)` = `renderCard(ctx, spec, 1)`.
- 시험: node에서 가짜 ctx로 던지지 않고 끝나는지, `t`가 0·0.5·1에서 다른 호출을 하는지.

## 4. `lib/export.js` — 저장·공유 (브라우저 API는 함수 안에서만 쓰고 주입 가능하게)
- `exportPng(spec, {scale=1})` → `{blob, ms, bytes}`: 오프스크린 캔버스(1080×1920)에 `renderStill`.
- `exportGif(spec, {width=540, fps=12, seconds=8, onProgress, signal})` → `{blob, ms, bytes, frames}`: 프레임을 하나씩 그려 `gif.js`에 넣는다(전부 메모리에 쌓지 않는다). 진행률 콜백, 취소 가능. 10MB 넘으면 한 단계 작게 다시 만들기.
- `exportVideo(spec, {fps=30, seconds=8, onProgress, signal})` → `{blob, mimeType, ext, ms, bytes}`: `canvas.captureStream(fps)` + `MediaRecorder`. `MediaRecorder.isTypeSupported`로 `video/mp4;codecs=avc1.42E01E`(가능하면 MP4) → `video/mp4` → `video/webm;codecs=vp9` → `vp8` 순서. 실시간으로 그리므로 영상 길이만큼 걸린다는 점을 `ms`로 기록. 프레임이 늦어도 속도가 맞게 정해진 시각 기준으로 `t`를 계산. WebCodecs(`VideoEncoder`)로 더 빠르게 만드는 길은 이번에 만들지 않고 주석으로 남긴다. 지원 안 되면 쉬운 한국어 `message`와 함께 GIF·그림으로 안내.
- `shareFiles(files, {title, text})` → `{method:'share'|'download', ok}`: `navigator.canShare({files})`가 되면 `navigator.share`, 아니면 `<a download>` 저장. 공유 창을 닫은 경우(AbortError)는 오류가 아니다.
- `suggestFileName(run, kind)` → `runee-20261118-5.2km.png`. 장소·닉네임은 파일 이름에 넣지 않는다.
- `describeSupport()` → 이 브라우저에서 영상(MP4/WebM)·파일 공유가 되는지 쉬운 한국어 요약.

## 5. 시험 `test/gif.test.js`, `test/card.test.js`, `test/export.test.js`
GIF(위 시험), card·export의 가짜 환경 시험(MediaRecorder·share를 주입해 mimeType 고르기, 공유 불가 시 저장으로 물러서기, 취소). 전부 `node --test`로 통과시킨다.

끝나면 자기 파일 시험 결과를 마지막 답변에 붙인다. 브라우저에서 직접 보는 확인은 상위 세션이 한다.
