# J4 화면 — `app/run/index.js`, `dev.html`, `run.css`, `README.md`

먼저 `briefs/codex-훈련-공통약속.md`, `app/README.md`, `app/읽어보기.md`를 읽는다. 그리고 `app/run/lib/*.js`(J1~J3가 만든 것. 함수 이름·모양은 파일을 직접 읽고 확인), `app/core/app.js`(ctx 만드는 곳, `ctx.route`, `ctx.params`, `ctx.applyRun(runId)`가 `{gains, reasons, capped, stageUp, sweat}`를 돌려줌), `app/core/ui.js`(`h`, `button`, `card`, `loadCss` 등 화면 도구), `app/design/tokens.css`·`components.css`(클래스 `rn-*`), `design/ui/시안/03-오늘의훈련.html`과 `05-미니맵인증.html`(+ `시안.css`, `share-card.css`, `design/ui/시안/캡처/`의 그림)을 읽고 시안을 기준으로 만든다. `app/screens/home.js`·`records.js`가 쓰는 방식을 본받는다. **이 작업의 파일만 고친다**(`app/run/` 안의 `index.js`, `dev.html`, `run.css`, `README.md`. lib·test 파일에 버그를 찾으면 고쳐도 되고 마지막 답변에 적는다).

## 앱에 끼우는 법
`export function mount(container, ctx)`가 `ctx.route`로 화면을 고른다: `'run'` = 오늘의 훈련, `'share'` = 인증(미니맵 인증 만들기·저장·공유). `ctx.params.runId`로 보여 줄 기록을 고른다(없으면 가장 최근 기록, 기록이 없으면 "기록 가져오기" 시작 화면). 반환 `{unmount}`에서 이벤트·타이머·위치 기록·애니메이션을 모두 정리한다. CSS는 `loadCss(import.meta.url, 'run.css')`로 불러 쓰고 색·간격은 tokens의 변수만 쓴다. 인증 그림 쪽은 어두운 테마(`data-theme="night"`) 허용.

## 오늘의 훈련 화면 (`run`)
1. **기록 가져오기** (기록이 없거나 "기록 추가" 누름): 시트 또는 카드로 ① 견본 기록 고르기(`samples/index.json`의 3개 + 설명 "직접 만든 견본 경로예요") ② GPX 파일 불러오기(`<input type=file accept=".gpx,.csv">`, 오류는 `parseRouteFile`의 쉬운 한국어 안내를 카드로) ③ (실험) 지금 달리며 기록하기: 시작·멈춤·끝, "화면을 켜 둔 상태에서만 기록돼요. 다른 앱으로 가거나 화면이 꺼지면 끊길 수 있어요" 안내와 "실험 기능" 배지, 끝나면 기록으로 저장 ④ 건강 저장소 연결: "준비 중" 배지(눌러도 동작 없음, 설명만). 가져온 기록은 `buildRun`→`addRunOnce(ctx.store, run)`. 이미 있으면 "이미 가져온 기록이에요"로 안내하고 그 기록을 연다. 견본은 id 규칙대로 하되 시작 시각은 가져온 시각(오늘)으로.
2. **오늘의 길 지도:** 위쪽 큰 지도 캔버스(`mapdraw.drawScene` + `mapstore.getMapFor(보이는 점)`). 보이는 길은 `visibleRoute` 결과(가리기 기본 켬. `ctx.store.get('settings').hideRouteEnds`가 false면 끔). 지도는 손가락·마우스로 끌기, 두 손가락 핀치·휠로 확대·축소(포인터 이벤트, `panView`/`zoomView`, 큰 +/- 버튼도 둔다), "길 전체 보기" 버튼으로 `fitView`로 되돌리기. 지도 자료 받는 동안 격자와 길을 먼저 그리고 도착하면 다시 그린다. 받기 실패 시 안내 한 줄. 지도 아래 `© OpenStreetMap contributors`(지도 있을 때, 캔버스 안에도 그려진다). 지도 자료 상태("미리 넣어 둔 지도"/"저장해 둔 지도"/"새로 받은 지도"/"지도 없음")를 작게 표시.
3. **다시 보기(재생):** ▶/⏸ 버튼과 진행 막대(끌어서 이동). 캐릭터가 길을 따라 달리는 재생(거리 비율 기준, 속도 1×·2×·4×). 캐릭터 그림은 `ctx.character.image(ctx.store.get('character'), 'run')` 결과를 `sprite.prepareSprite`로 처리(실패하면 `../assets/character/preset/p01/run.png`, 그것도 실패하면 sprite의 대체 그림). 화면 숨김·unmount 때 애니메이션 정지.
4. **기록 카드:** 거리(큰 글자), 시간, 평균 페이스, 날짜. 1km 구간별 페이스 목록(막대로 빠르고 느림 비교, 마지막 남는 구간은 "0.2km"처럼 표시). 경로 없는 기록(`route:null`)은 지도 대신 기록 카드만("이 기록에는 길이 없어요. 실내 달리기이거나 길 정보가 없는 기록이에요" 한 줄).
5. **성장 요약:** 아직 반영 안 된 기록이면 "성장에 반영하기" 버튼 → `ctx.applyRun(run.id)` → 무엇이 얼마 올랐는지(능력치 이름은 `ctx.labels`/`app/core/labels.js`의 STATS 한국어 이름, `+0.5` 형식)와 `reasons` 문장, 한도에 걸린 항목 안내, 외형 단계가 오르면 축하 문구, 땀방울 증가, 버튼 "성장 화면으로"(`ctx.navigate('growth')`). 이미 반영된 기록이면 "이미 반영했어요". 이 화면은 `ctx.applyRun`이 없으면(dev.html) `lib/engine-lite.js`의 임시 계산으로 대신한다. 몸 변화 표현을 끄는 설정(`bodyChangeVisible:false`)이면 외형 단계 문구를 빼고 능력치만.
6. **인증 만들기 버튼** → `ctx.navigate('share', {runId})`.
7. 지난 기록 목록(이 화면 맨 아래 "다른 기록" — 최근 5개, 눌러서 바꿈). 기록이 많이 있는 견본 자료(`store runs` 중 `route`가 없는 것 포함)도 깨지지 않아야 한다.

## 인증 화면 (`share`)
- 9:16 미리보기 캔버스(폰 폭에 맞춰 줄임)에서 `card.renderCard`를 `t`를 돌려 재생·정지, 막대로 이동. 
- **가리기 패널(기본 켬):** "출발·도착 200m 가리기"(스위치), 거리 선택(100/200/500m), "길 전체 숨기기", "장소 이름 숨기기"(기본 숨김). 바꾸면 미리보기가 바로 바뀐다. 저장·공유 버튼 바로 위에 "이렇게 공유돼요" 문구와 함께 **가려진 실제 결과(지금 미리보기 그대로)**를 보이게 둔다(미리보기가 곧 결과이고, 공유 전 확인 단계 문구 "가려진 결과를 확인했어요" 체크 없이도 내보내지만 눈에 띄게 안내).
- 닉네임 입력(캐릭터 이름 기본값). 
- 버튼 3개 + 설명: **그림(PNG)**, **영상**(MP4가 되면 MP4, 아니면 WebM이라고 정직하게 표시. `describeSupport()` 문장 사용), **GIF**. 눌렀을 때 만드는 동안 진행률·취소 버튼, 끝나면 만드는 데 걸린 시간·파일 크기를 보여 주고 결과 미리보기(그림/영상/GIF) + **공유하기**(`shareFiles`)와 **저장하기**(다운로드) 버튼. 만든 파일은 한 번만 만들고 다시 쓴다(설정이 바뀌면 지움).
- 만든 기록을 `ctx.store`의 `cards`에 `{ id, runId, at, kind:'그림'|'영상'|'GIF' }`로 남긴다(`app/core/sample.js` 70행 근처의 모양을 따른다. 파일 자체는 저장하지 않는다).
- "건강 저장소 연동"·"인스타그램 스토리 바로 올리기"는 "준비 중" 표시.

## dev.html
`app/run/dev.html` 혼자 열리는 화면: 폰 크기 틀에 `mount`를 붙이고, 가짜 `ctx`(localStorage 기반 `store`, `navigate`가 라우트만 바꿔 다시 mount, `character.image`는 `../assets/character/preset/p01/run.png`, `engine`은 `lib/engine-lite.js`, `labels`는 `../core/labels.js`)를 만든다. 위쪽에 route(run/share) 전환 줄. `../design/tokens.css`·`components.css`·`../core/shell.css`를 불러온다. 진짜 앱(`app/index.html`의 `#/run`, `#/share?runId=`)에서도 같은 모듈이 돌아야 한다. 확인은 임시 서버 8804로 프로젝트 루트에서 `python -m http.server 8804`(서버 띄우는 일은 상위 세션이 한다).

## README.md
`app/run/README.md`: 폴더 구조, 모듈 설명(lib 파일별 한 줄), mount 약속, 쓰는 법, 시험 돌리는 법(`node --preserve-symlinks --preserve-symlinks-main --test 'app/run/test/*.test.js'`), 지도 자료 갱신법(`node app/run/tools/build-mapdata.mjs`), 알려진 한계.

## 시험
`app/run/test/index.test.js`: 가짜 DOM 없이 가능한 범위(예: 화면 로직을 순수 함수로 뽑은 것 — 예, 구간 페이스 막대 비율, 성장 문구 만들기)만. 전부 통과시킨다. 그리고 `export.test.js`의 "GIF above 10 MB retries once…" 시험이 실패한다(재시도 때 지연 합이 1000ms가 아님). 시험·`export.js` 중 어느 쪽이 틀렸는지 판단해 고친다.

끝나면 `node --preserve-symlinks --preserve-symlinks-main --test 'app/run/test/*.test.js'` 결과와 만든 것·못 한 것을 마지막 답변에 적는다.
