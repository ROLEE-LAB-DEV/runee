# Codex 지시: 캐릭터 대결 화면 `app/game/` (게임 방 3)

작업 폴더는 runee 프로젝트 맨 위다. 쉬운 한국어로 답한다. 설치 금지, 바깥 라이브러리·인터넷 글꼴·CDN 금지(순수 HTML·CSS·ES 모듈). **`app/game/` 밖은 고치지 않는다.**

## 먼저 읽을 것

1. `app/README.md` 전체(특히 3번 끼우는 법, 4번 자료 모양, 5번 캐릭터 모듈, 8번 지킬 것).
2. `engine/README.md` — 계산은 전부 `ctx.engine`(=`engine/index.js`)으로 한다. 대결 결과를 화면에서 따로 계산하지 않는다.
3. `design/A2-게임규칙.md` 3장(대결 규칙, 한 판과 하루, 보상).
4. 바탕으로 삼을 시제품: `prototype/race/`(`game.js`, `style.css`, `index.html`, `점검.md`) — 흐름·관전 연출을 참고하되 계산은 새 엔진을 쓴다.
5. 디자인: `app/design/tokens.css`, `app/design/components.css`(클래스 `rn-*`), `app/design/icons/`. 어두운 관전 화면은 `data-theme="night"`. 색·간격·글자는 이 변수만 쓴다.
6. 캐릭터: `app/character/index.js`(`render(el, ch, {pose, size})`, `image(ch, pose, {size})`, `runFrames(ch, {size, count})`). 앱이 실제로 끼우는 방식은 `app/core/app.js`의 `buildCtx`, `app/core/modules.js`, 아이템 목록 `app/core/catalog.js`, 저장 `app/core/store.js`(읽기만).

## 만들 것

- `app/game/index.js` — `export function mount(container, ctx)` → `{ unmount() }`. 자기 CSS(`app/game/game.css`)를 `import.meta.url` 기준으로 한 번만 `<link>`로 붙인다. 타이머·애니메이션·구독은 `unmount`에서 모두 정리한다.
- `app/game/game.css`, 필요하면 `app/game/lib/*.js`(화면 조각: 출전, 작전, 관전, 결과).
- `app/game/dev.html` — 혼자 열리는 개발용 화면. `tokens.css`·`components.css`를 불러오고, `app/README.md` 3번 모양의 임시 `ctx`(저장은 `localStorage` 접두사 `runee-dev-game:`, `navigate`는 콘솔에 찍기)를 만든다. 견본 자료: 캐릭터 1명(`app/character/options.js`의 기본값을 쓰거나 비슷하게), 몸(능력치 평균 30 안팎이 되게 `engine.rebuildBody`에 견본 기록 몇 주치를 넣어 만든다), 인벤토리(`catalog.js`의 시작 지급 아이템 + 몇 개, 장착 상태), 지갑. 캐릭터 모듈을 불러오지 못하면 `art/견본세트/*-b.png`를 임시로 쓴다. 화면 위쪽에 "견본 자료 다시 만들기", "오늘 판 수 초기화" 버튼.
- `app/game/tools/strategy-table.mjs` — node로 돌리는 점검: 실제 게임과 같은 방식(나 + `engine.makeOpponents` 7명)으로 코스 3 × 내 능력치 모양 5종(균형·지구력·스퍼트·심폐·각력, 평균 25·45) × 작전 3 × 300판 이상을 돌려 작전별 나의 우승률·평균 순위·3위 안 비율을 표로 `app/game/작전표.md`에 쓴다. 장비: 맨몸 vs 풀장비(+2) 나의 우승률·평균 순위도 같은 방식으로. 결과를 보고 "작전이 결과를 실제로 바꾸는가(가장 좋은·나쁜 작전 차이)", "한 작전이 압도하는가(어느 칸이든 한 작전이 나머지 둘 합보다 큰가)"를 한 줄씩 적는다.

## 화면 흐름 (폰 세로 390×844 기준, PC에서는 가운데)

1. **출전**: 내 캐릭터(서 있는 모습), 이름, 외형 단계, 능력치 다섯 개(맨몸 값 + 장비로 더해진 값을 다른 색으로, `engine.gearBonus`의 `total`; 잘린 양이 있으면 "상한 때문에 0.2 덜 적용" 안내), 장착 아이템 작은 목록. 코스 고르기(`engine.COURSES`, 이름·거리·모양 한 줄 + 작은 높낮이 그림). `ctx.params.contestId`가 오면 그에 맞는 코스를 고른다(`hill-cup`→언덕, `long-cup`→막판 언덕 10km, 나머지→강변 5km). 상대 8명 중 7명 보기(이름, 예상 기록, 작전은 출발 전에는 "?"로 숨김, 연습 상대 표시 "연습"). 오늘 공식 판 남은 횟수 "오늘 공식 대결 2/3 남음"(다 쓰면 "연습 — 보상 없음").
2. **작전 고르기**: 카드 3장(선행·균형·추입) — 이름, 쉬운 설명 한 줄, 내 능력치에 맞는 추천 표시(`engine.describeStrategy`, 이유 한 줄). 고른 뒤 "출발".
3. **관전** (기본 45초, 엔진 `replay.durationSec`): 위에서 본 트랙 또는 옆에서 본 차선 — 시제품처럼 8개 차선에 캐릭터가 달리는 모습. 캐릭터는 `ctx.character.runFrames`(있으면 돌려 가며 보여 줘 움직이게) 또는 `render(…, {pose:'run'})`, 내 캐릭터는 강조 테두리. 남은 거리, 실시간 순위표(위 3명 + 나), 남은 힘 막대(나). **연출:** 순위가 바뀌는 순간 해당 차선 번쩍임과 자막(엔진 `events[].text`), 선두가 바뀔 때 "선두 교체!", 막판(마지막 20%)에는 배경 어둡게·속도선·"막판 스퍼트!" 배너, 결승선 통과 순간 깃발과 순위 숫자. 코스 배경은 코스 모양별로 CSS·캔버스로 그린다(강변: 물빛 띠, 언덕: 높낮이 선과 오르막 표시, 막판 언덕: 끝 무렵 오르막). 배속 ×1/×2, **건너뛰기**(바로 결과). 재생은 엔진의 `replay.frames`를 시간에 맞춰 보간한다. 화면이 숨겨지면(visibilitychange) 멈춘다. 움직임 줄이기 설정(`prefers-reduced-motion`)이면 번쩍임·속도선을 끈다.
4. **결과**: 내 순위(크게), 시각, 1위와의 차, 전체 순위표(작전 공개), **승부가 갈린 구간과 이유 한 줄**(`decisive.text`, 구간 표시), 얻은 보상(땀방울, 칭호 — `engine.battleReward`), "다시 하기"(같은 코스·새 판), "작전 바꿔 다시"(연습일 때만 같은 상대·같은 씨앗으로. 공식 판은 결과가 고정이라 같은 씨앗 재도전 없음), "대회 목록으로"(`ctx.navigate('contests')`). 결과 밑에 "결과는 계산으로 정해지고, 관전은 그 결과를 보여 주는 연출이에요" 작은 글씨.

## 자료 저장

- 공식 판의 씨앗: 오늘 날짜(한국 시간) + 그날 몇 번째 판 + 내 id로 정한다(같은 판을 새로 고쳐도 같은 결과). **"출발"을 누르는 순간 결과를 계산해 `battles`에 먼저 저장**한다(관전 도중 나가도 결과가 바뀌지 않고 판 수가 줄어든다). 연습 판의 씨앗은 판마다 새로(날짜+시각+연습 횟수로 만든 정수).
- `store.battles`에 넣을 것: `{ id, at(ISO), contestId, course, seed, official, strategy, entrants(이름·id·작전·출전 능력치·장비 보정 total), places, decisive, rewards, engine: engine.VERSION }`. 오래된 것은 200개만 남긴다.
- 보상: `wallet.sweat`에 더한다. 칭호는 battles 기록의 `rewards.title`로 남긴다(아이템 지급은 첫 버전에 없음). 연습은 보상 0.
- 내 출전 능력치: `engine.displayStats(store.get('body'))`, 컨디션 `body.condition`, 장비: `character.equipped`의 id를 `inventory`에서 찾아(앱이 주는 `ctx.ownedItems`가 있으면 그것) 배열로 만들어 `entrants[].gear`로 넘긴다. 몸 자료가 없으면 `engine.newBody()`.

## 지킬 것

- 화면 문구는 쉬운 한국어. "측정·근력·부상 위험" 같은 표현, 운동 지시("더 달리세요") 금지. 보상을 더 받으려고 더 달리게 하는 문구 금지. 실제 브랜드 이름·로고 금지.
- 서버가 없으므로 "공식 결과는 이 기기 안에만 저장돼요(서버 대결은 준비 중)"를 작게 표시.
- 접근성: 버튼은 `button`, 순위 변화는 `aria-live="polite"` 영역에 짧게.
- 성능: 관전 중 60fps 목표, DOM 갱신은 `requestAnimationFrame` 한 곳에서.

## 확인과 마지막 답변

- `node app/game/tools/strategy-table.mjs`를 실제로 돌려 `app/game/작전표.md`를 만든다.
- `node --input-type=module -e "import('./app/game/index.js').then(m=>console.log(typeof m.mount))"`가 `function`인지(브라우저 전용 코드는 `mount` 안에서만 쓰기 때문에 import만으로는 문제가 없어야 한다).
- 마지막 답변: 만든 파일 목록, 작전표 핵심 숫자, 구현하지 못한 것, 다른 방(캐릭터·디자인·서비스 화면·엔진)에 알릴 것.
