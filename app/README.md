# runee 앱 — 폴더 구조와 방 사이의 약속 (v0, 2026-11-18 본기지)

여러 하위 채팅방이 한 앱을 같이 만든다. 서로 부딪히지 않게 **폴더의 주인**과 **주고받는 자료의 모양**을 여기서 정한다. 바꿔야 하면 자기 결과 문서의 "본기지에 올릴 결정 사항"에 제안을 적는다. 이 파일은 본기지와 서비스 화면 방만 고친다(서비스 화면 방은 실제 구현에 맞춰 세부를 채운다).

## 1. 어떤 앱인가

- 브라우저에서 열리는 웹 앱이다. 폰 세로 화면(390×844)을 기준으로 만들고 PC에서는 가운데에 폰 크기로 보인다.
- **순수 HTML·CSS·자바스크립트(ES 모듈)로 만든다.** 바깥 라이브러리, 빌드 단계, 인터넷에서 받아 오는 스크립트·글꼴을 쓰지 않는다. 새 프로그램·패키지를 설치하지 않는다.
- 여는 법: `app/시작하기.bat`을 더블클릭하면 이 PC에서 작은 서버(파이썬 내장)가 뜨고 브라우저가 열린다(서비스 화면 방이 만든다). 파일을 직접 더블클릭해 여는 방식은 지원하지 않는다(모듈과 그림 저장이 막히기 때문).
- 자료는 이 브라우저 안에만 저장한다(localStorage 또는 IndexedDB). 서버·계정은 아직 없다.
- 글꼴은 기기에 있는 것을 쓴다(`"Pretendard", "Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif` 순서).

## 2. 폴더와 주인

| 폴더·파일 | 주인 | 내용 |
|---|---|---|
| `app/index.html`, `app/시작하기.bat` | 서비스 화면 | 앱의 입구 |
| `app/core/` | 서비스 화면 | 화면 이동, 저장, 공통 상태, 견본 자료 |
| `app/screens/` | 서비스 화면 | 처음 설정, 홈, 성장, 꾸미기, 대회 목록, 상점, 기록, 설정 |
| `app/design/` | 디자인 | `tokens.css`(색·글자·간격), `components.css`(버튼·카드·탭 등), 아이콘 |
| `app/assets/ui/` | 디자인 | 배경, 장식 그림, 로고 |
| `app/game/` | 게임 | 캐릭터 대결 화면 |
| `engine/` | 게임 | 성장·대결 계산(브라우저와 node 양쪽에서 쓰는 모듈)과 시험 |
| `app/run/` | 오늘의 훈련 | 기록 가져오기, 지도 위 오늘의 길, 미니맵 인증과 공유 |
| `app/character/` | 캐릭터 | 캐릭터 선택지 자료, 캐릭터를 화면에 그리는 모듈 |
| `app/assets/character/`, `app/assets/items/` | 캐릭터 | 캐릭터 그림, 꾸미기 아이템 그림 |

- 각 방은 자기 폴더만 만들고 고친다. 다른 방의 폴더는 읽기만 한다.
- 각 기능 폴더에는 **혼자서도 열리는 개발용 화면** `dev.html`을 둔다(예: `app/game/dev.html`). 다른 방의 모듈이 아직 없어도 임시 자료로 돌아가야 한다.
- 확인용 임시 서버의 포트: 디자인 8801, 게임 8802, 서비스 화면 8803, 오늘의 훈련 8804, 캐릭터 8805. 프로젝트 폴더 맨 위에서 `python -m http.server <포트>`로 띄우고, 끝낼 때 반드시 끈다.

## 3. 기능 모듈을 끼우는 법

기능 모듈(`app/game/index.js`, `app/run/index.js` 등)은 아래 함수를 내보낸다.

```js
// container: 이 화면을 그릴 요소, ctx: 앱이 건네는 것
export function mount(container, ctx) {
  // ... 화면을 그린다 ...
  return { unmount() { /* 정리 */ } };
}
```

`ctx`에 들어 있는 것(서비스 화면 방이 구현한다. 그 전에는 각 방이 `dev.html`에서 같은 모양의 임시 객체를 만들어 쓴다):

```js
ctx = {
  store,                      // 아래 4번의 자료를 읽고 쓰는 곳
  navigate(route, params),    // 다른 화면으로 가기. 예: navigate('battle', { contestId })
  character,                  // 캐릭터 방의 모듈 (아래 5번)
  engine,                     // 게임 방의 계산 모듈 (아래 6번)
}
store.get(key)                // 예: store.get('character')
store.set(key, value)
store.subscribe(key, fn)      // 값이 바뀌면 fn(value) 호출. 돌려받은 함수를 부르면 해제
```

화면 이름(route): `onboarding`(처음 설정), `home`, `run`(오늘의 훈련), `share`(인증), `growth`(성장), `wardrobe`(꾸미기), `battle`(캐릭터 대결), `contests`(대회 목록), `event`(기록 대회 상세), `shop`, `records`, `settings`.

## 4. 주고받는 자료의 모양

코드 안의 이름은 영어, 화면에 보이는 이름은 한국어다.

```js
// store 'character' — 내 캐릭터
{
  id: 'me', name: '새벽바람',
  look: { hair: 'short-up', hairColor: 'black', face: 'f1', skin: 's2', eyewear: null, beard: null },
        // 선택지 목록은 캐릭터 방의 app/character/options.js가 정한다
  bodyType: 'round',          // 'round' / 'slim'. 처음 설정에서 그림을 보고 고른다(화면에 체형 이름은 붙이지 않는다)
  stage: 1,                   // 외형 단계 1~5. 게임 방의 engine이 body에서 계산한다
  outfit: 'basic',            // 입은 옷(겉모습)
  equipped: { shoes: null, top: null, accessory: null, medal: null, tattoo: null, charm: null, pet: null }
        // 아이템 id. 수치는 캐릭터 대결에서만 반영된다
}

// 능력치 다섯 개의 키: cardio(심폐력), tempo(지속력), endurance(지구력), sprint(스퍼트), legs(각력)

// store 'body' — 달려서 키운 몸
{
  mastery:  { cardio: 0, tempo: 0, endurance: 0, sprint: 0, legs: 0 },   // 숙련. 줄지 않는다
  training: { cardio: 0, tempo: 0, endurance: 0, sprint: 0, legs: 0 },   // 단련. 쉬면 천천히 준다
  condition: 50                                                            // 컨디션 30~75
}
// 화면에 보이는 능력치 = 10 + mastery + training

// store 'runs' — 달린 기록의 목록 (오늘의 훈련 방이 넣는다)
{
  id: 'run-20261118-0632', startedAt: '2026-11-18T06:32:00+09:00',
  durationSec: 1930, distanceM: 5200,
  source: 'sample',           // 'sample' 견본, 'gpx' 파일, 'gps' 브라우저 위치, 'health' 건강 저장소(나중)
  route: [ { lat: 37.5283, lon: 126.9341, t: 0 }, ... ] ,  // 없으면 null. t는 시작부터의 초
  zones: null,                // 강도 구간별 분(있으면). 없으면 engine이 페이스로 추정한다
  applied: true               // 성장에 반영했는지
}

// store 'inventory' — 가진 아이템의 목록
{ id: 'shoes-dawn-2', slot: 'shoes', name: '새벽 러닝화', grade: 2,
  bonus: { tempo: 0.5, sprint: 0.1 },    // 캐릭터 대결에서만 쓰는 수치
  art: 'items/shoes-2.png', source: 'weekly-goal', paid: false }
// slot: 'shoes' | 'top' | 'accessory' | 'medal' | 'tattoo' | 'charm' | 'pet' | 'outfit'(겉모습만)

// store 'wallet' — 땀방울(달려서·대결로만 얻는다). 두 칸으로 저장한다(B2 11-2):
//   sweatRun 달리기 땀방울 잔액, sweatBattle 대결·주간 목표 땀방울 잔액, sweat = 둘의 합(읽기용. 쓰기는 core/wallet.js의 ctx.wallet으로)
//   runSweatEarned 달리기 땀방울 누적(이력 문신 조건, 줄지 않음), battleSweat 대결 땀방울 누적(게임 방이 씀), appliedRewardIds 이미 받은 대결 보상(게임 방이 씀)
//   보유 상한 800(넘는 양은 쌓이지 않음). 쓸 때는 합쳐서(대결 몫부터) 쓴다
// store 'battles' — 캐릭터 대결 결과의 목록 (게임 방이 넣는다)
// store 'settings' — { bodyChangeVisible: true, hideRouteEnds: true, ... }
```

## 5. 캐릭터 모듈 (캐릭터 방)

```js
import * as character from '../character/index.js';
character.options                         // 처음 설정에서 고를 선택지 목록 (헤어스타일, 머리색, 얼굴, 피부색, 체형 등)
character.render(el, characterData, { pose, size })   // el 안에 캐릭터를 그린다
        // pose: 'stand' 서 있기, 'run' 달리기(움직임), 'portrait' 상반신. size: 픽셀 높이
character.image(characterData, pose)      // Promise<HTMLImageElement 또는 캔버스>. 지도·경주·인증 그림에 그려 넣을 때 쓴다
```

캐릭터 방의 모듈이 생기기 전에는 `art/견본세트/`, `art/사진시험/`, `art/성장시안/`의 그림을 임시로 쓴다.

## 6. 계산 모듈 (게임 방)

```js
import * as engine from '../../engine/index.js';
engine.applyRun(body, run, recentRuns)    // → { body, gains: {cardio: +0.5, ...}, reasons: [...], capped: {...} }
engine.stageOf(body)                      // → 외형 단계 1~5
engine.displayStats(body)                 // → 화면에 보일 능력치
engine.battle({ entrants, course, seed }) // → 캐릭터 대결의 결과와 관전용 자료
engine.gearBonus(equippedItems)           // → 상한을 적용한 실제 보정
```

정확한 모양은 게임 방이 `engine/README.md`에 적는다. 다른 방은 그 문서를 따른다.

## 7. 디자인 (디자인 방)

- 모든 화면은 `app/design/tokens.css`와 `components.css`를 불러 쓴다. 색·글자 크기·간격·둥글기를 화면마다 따로 정하지 않는다.
- 디자인 방의 파일이 생기기 전에는 각 방이 `prototype/app/css/`의 값을 임시로 쓰고, 나중에 바꿔 끼운다.
- 화면 시안(완성도 높은 견본)은 `design/ui/`에 있다. 개발 방은 그 시안을 기준으로 만든다.

## 8. 지킬 것

- 화면 문구는 쉬운 한국어. "측정", "근력", "부상 위험" 같은 의학적 표현과 운동 지시를 쓰지 않는다.
- 실제 브랜드 로고·이름을 넣지 않는다. 다른 서비스의 화면·그림·코드를 베끼지 않는다.
- 견본 경로는 만든 것만 쓴다. 공유 그림에서는 출발·도착 구간 가리기가 기본으로 켜져 있다.
- 아직 진짜가 아닌 것(결제, 서버 대회, 건강 저장소 연동)은 화면에 "준비 중"으로 표시한다.

## 9. 서비스 화면 방이 채운 세부 (실제 구현 기준, 2026-11-18)

### 열기와 포트
- `app/시작하기.bat` → 프로젝트 맨 위를 서버 뿌리로 `python -m http.server 8780`을 띄우고 `http://localhost:8780/app/`을 연다(서버 뿌리가 프로젝트 맨 위라서 `../engine/index.js`, `../prototype/…` 같은 상대 경로가 열린다).
- 개발 중 확인용 임시 서버는 8803(서비스 화면 방).

### ctx에 더해진 것 (약속의 `store`, `navigate`, `character`, `engine`은 그대로)
`ctx.route`(지금 화면 이름), `ctx.params`(화면에 넘어온 값), `ctx.toast(글)`, `ctx.applyRun(runId)`(달린 기록 하나를 성장에 반영하고 `{gains, reasons, capped, stageUp, sweat}`를 돌려줌. `runs`의 `applied`·`body`·`wallet`·`history`를 고침), `ctx.ownedItems()`(가진 아이템을 `core/catalog.js`와 합친 목록), `ctx.catalog`(아이템·대회·상점 견본 목록), `ctx.labels`(능력치·단계 이름과 글자 모양 바꾸기), `ctx.ui`(공통 도우미).
- 기능 모듈은 `mount(container, ctx)`에서 `ctx.route`로 어느 화면인지 안다(`app/run/index.js`는 `run`과 `share` 둘 다 받는다).
- `ctx.character`와 `ctx.engine`은 진짜 모듈이 있으면 그것을, 없거나 불러오다 실패하면 `core/character-lite.js`·`core/engine-lite.js`(같은 함수 이름의 임시판)를 쓴다.

### 화면 이동 주소
`#/route?키=값` 형태다(예: `#/battle?contestId=daily`, `#/run?runId=run-s01`, `#/event?id=grandprix`). 새로 고쳐도 그 화면이 열린다. 처음 설정을 마치지 않았으면 어느 주소든 `onboarding`으로 보낸다.

### 아래 탭 (5칸)
홈 · 캐릭터(성장·꾸미기·상점은 위쪽 나눔 막대) · 달리기(`run`, `share`) · 대회(`contests`, `event`, `battle`) · 내 기록(`records`, `settings`).

### store에 더해진 키
- `app`: `{ onboarded, sample }` — `sample`은 'empty'|'active'(견본 자료 종류)
- `certs`: 지난 인증 `[{ id, runId, at, kind: '그림'|'영상'|'GIF' }]` (오늘의 훈련 방이 인증을 만들 때 넣는다)
- `history`: 성장 변화 기록 `[{ at, runId, km, gains, stageUp }]` (`ctx.applyRun`이 넣는다)
- `entries`: 기록 대회 관심 등록 `[{ contestId, kind: 'interest', at }]`
- 약속된 키 모양은 4절 그대로다. 아이템 id는 `core/catalog.js`의 `ITEMS`와 같고, 캐릭터의 `outfit`은 `basic`·`dawn`·`sunset`·`winter`(옷 아이템의 `key`)다.
- 몸 변화 표현을 끄면(`settings.bodyChangeVisible === false`) 화면은 캐릭터를 그릴 때 `bodyChangeVisible: false`를 함께 넘긴다.

### 다른 방이 알아야 할 것
- 달리기 기록을 넣는 방(`app/run`)은 `store.set('runs', [...기존, 새 기록])`로 넣고 `applied: false`로 두면 홈에 "새 기록" 알림이 뜬다. 성장 반영은 홈·내 기록 화면의 "성장에 반영하기" 단추가 `ctx.applyRun`으로 한다(모듈이 직접 해도 된다).
- 인증을 만들면 `store`의 `certs`에 한 줄 넣는다.
- 캐릭터 대결 결과는 `battles`에 `{ id, contestId, at, place, of, reward }`로 넣는다.
- 디자인 부품 클래스(`rn-*`)는 `app/design/components.css`가 주인이고, 이 방의 뼈대 전용 스타일은 `app/core/shell.css`다.

### 2차 연결 (2026-11-19, 성장 곡선 A3·경제 B2)
- `ctx.applyRun(id)`는 엔진이 계산하지 못하면 임시 계산으로 몸·지갑을 바꾸지 않고 그 기록에 `pending: true`를 붙이고 `{ pending: true }`를 돌려준다(`ctx.pendingRuns()`, `ctx.retryPending()`). 성공하면 `{ newItems, notices, curve, gains, reasons, capped, stageUp, sweat, sweatFull }`이고 `curve`(성장 배터리 앞·뒤 `curve.battery` 포함)는 엔진 값 그대로다. 마지막 달리기의 `curve`·`reasons`는 `store 'app'.lastRun`에, 알림은 `app.lastNotice`에 남는다.
- `ctx.growthBattery()`, `ctx.weeklyStreak()`: 엔진 함수 호출(엔진이 없으면 null/간이값).
- 새 store 키: `goals`(주간 목표: target, startedWeek, settled, achieved, pending, picks, swapWeek), `pets`({current, since, history}).
- 새 화면 `goals`(캐릭터 탭의 "목표"). 이력 아이템·기념 훈장은 `core/milestones.js`가 기록에서 inventory에 넣는다.
- 아이템 id는 캐릭터 방 그림 이름과 같다. 그림 파일 이름은 `catalog.js`의 `ART` 표 한 곳에서만 다룬다(그림체 교체 대비).

## 10. 문구 약속 (3차, 2026-11-19. `research/44` 14번 초안, 모든 방이 따른다)
1. 해요체, 능동형("반영했어요").
2. 지시 대신 제안. 달리라고 권하지 않는 쪽이 기본이다("오늘 30분 뛰어요" 금지).
3. 쉰 날수·놓친 날수를 숫자로 쓰지 않는다. 돌아온 날은 "다시 만나서 반가워요".
4. 쓰지 않는 말: 측정, 부상 위험, 근력, 과훈련, 회복 필요, 실패, 놓쳤어요, 끊겼어요, 벌. (이 문서의 "벌은 없어요" 같은 안심 문구는 예외.)
5. 한 문장에 한 가지. "~하실 수 있습니다", "해당" 같은 군더더기를 뺀다.
6. 오류에서 농담하지 않는다. 세 마디: ① 무엇이 안 됐나 ② 기록은 그대로 있다 ③ 할 수 있는 것 하나(`ui.errorBox`). 이용자 탓으로 쓰지 않는다("이 파일은 읽지 못했어요").
7. 한도에 닿았다는 화면에는 상점·결제·땀방울 쓰기 단추를 두지 않는다. "오늘 성장은 여기까지 반영돼요. 달린 기록과 인증은 그대로 저장돼요. 내일 다시 채워져요."
8. 사실이 아닌 시각·일정을 쓰지 않는다(지금 앱에서 되는 것만 말한다).
9. 진동은 세 곳(성장 반영, 외형 단계 오름, 훈장 얻음)에서만, 달리는 중에는 쓰지 않는다(`ui.vibrate`).

## 11. 러너 유형 칭호와 4차 공용 함수 (2026-11-19)
**러너 유형 칭호 9종** — 화면 능력치(10 + 숙련 + 단련) 상위 두 개로 이름을 붙인다. 계산은 `app/core/runner-type.js`(순수 모듈, node에서도 불러짐), 다른 방은 `ctx`로 쓴다.
```js
ctx.runnerType()               // 내 몸 기준 → { id, name, top: ['sprint','cardio'], balanced: false }
ctx.runnerType(statsOrBody)    // 능력치 객체({cardio,tempo,endurance,sprint,legs}) 또는 body(mastery 포함) 기준. 연습 상대 소개 카드에도 같은 규칙
ctx.runnerTypes                // 9종 목록 [{ id, name, pair }]
// node/단독: import { runnerType } from '../core/runner-type.js'; runnerType(displayStats)
```
이름: 고르게 자라는 균형형 · 깊은 숨 꾸준형 · 막판 질주형 · 가벼운 오르막형 · 한결같은 장거리형 · 리듬 가속형 · 든든한 오르막형 · 끝까지 가속형 · 힘찬 도약형. 가장 높은 능력치와 가장 낮은 능력치 차이가 2 미만이면 균형형이다(처음 시작한 사람 포함). 같은 값은 심폐력·지속력·지구력·스퍼트·각력 순서로 가른다. 몸을 판단하는 말이 아니라 키운 방식의 이름이므로 "근력" 같은 의학적 표현이 없다.
- `ctx.line()`: 캐릭터 혼잣말 한 줄(40줄 은행 `core/lines.js`, 시간대·장착 아이템·펫·러너 유형·요일에 맞춤, 같은 날 반복 없음, 달리라는 말·쉰 날수 없음).
- `ctx.weekCopy()`: 이번 주 7칸 글자(`🟧🟧⬜🟧⬜⬜🟧 runee 3일`, 날짜·장소·거리 없음).
- 설정 `settings.largeText`(글자 크게), `settings.vibration`, `settings.loadNotices`.
- 주간 목표: 이미 목표가 있을 때 바꾸면 `goals.nextTarget`에 두었다가 **다음 주 월요일부터** 적용한다(`ctx.goals.status().nextTarget`).

### 말투 기준 (문구 약속 10절에 덧붙임: 상황 네 가지의 톤)
목소리는 늘 같다(해요체, 짧게, 사실만). 톤만 상황에 맞춘다.
| 상황 | 톤 | 예문 |
|---|---|---|
| 축하(성장 반영, 외형 단계, 훈장) | 조용히 반가움. 느낌표는 한 번, 비교·최고라는 말 없음 | "달리기를 성장에 반영했어요" · "외형이 3단계가 됐어요" · "새 훈장을 얻었어요" |
| 쉼(쉬는 날, 돌아온 날) | 편안함. 쉰 날수·놓친 것 이야기 없음, 달리라는 말 없음 | "오늘은 쉬어도 괜찮아요" · "다시 만나서 반가워요" · "기다리고 있었어요. 천천히 시작해요" |
| 오류 | 차분함. 농담 없음, 이용자 탓 없음, 기록이 안전하다고는 저장이 확인됐을 때만 | "파일을 만들지 못했어요. 기록은 그대로 있어요. 다시 시도해 볼까요?" · "이 파일은 읽지 못했어요" |
| 한도 | 사실만. 벌이 아니라 하루의 끝. 상점·결제 안내 없음 | "오늘 성장은 여기까지 반영돼요. 달린 기록과 인증은 그대로 저장돼요. 내일 다시 채워져요." |
약속하는 말은 사실만: "쉬어도 줄지 않아요"가 아니라 "쌓은 숙련과 외형 단계는 그대로예요"(단련은 천천히 줄 수 있다).

## 9. 캐릭터 그림 묶음(그림체 미리보기) (캐릭터 방, 2026-11-19)

> **[2026-11-19 오후 갱신, 본기지]** 그림체는 T5 "우리 동네 러너"로 확정됐고, 기본 그림(`default`)이 T5 그림이다(`art/캐릭터만들기/T5-교체-점검.md`). `character.artPacks`는 `[{ id: 'default', name: '기본' }]` 하나뿐이라 설정 화면의 그림체 칸은 숨겨진다(선택지가 둘 이상일 때만 보임). 아래 S4·S25 묶음 파일은 남아 있지만 개발 확인용(`character.setArtPack('s4')`)이다. 예전에 저장된 `settings.artPack: 's4'|'s25'`는 읽지 않는다.
> **작은 크기 윤곽선:** `character.image(ch, pose, { size, outline })`, `runFrames(ch, { size, count, outline })`, 기본값 `character.setOutline(on)`. 높이 200 이하에서만 밝은 테두리를 두른다. 기본값은 켬(지도·인증·대결에서 또렷하게)으로 정했다.

- 저장 값 `settings.artPack`으로 캐릭터 그림체를 바꾼다. 없거나 `'default'`이면 지금 그림체(기본), `'s4'`이면 미리보기 묶음 "한국 이모티콘풍(성인 변형)", `'s25'`이면 "스티커 캐릭터". 기본은 꺼짐이다. 사용자가 그림체를 고르기 전까지 미리보기는 켠 사람에게만 보인다.
- 다른 방의 코드는 바꿀 것이 없다. `character.render`, `image`, `runFrames`, `headImage`, `toPngBlob` 등이 그리는 순간 `settings.artPack`을 읽는다. 값을 바꾼 뒤 이미 그려 둔 캐릭터는 `update()`를 한 번 불러 다시 그린다.
- 설정 화면의 켬·끔 단추(서비스 화면 방): 선택지는 `character.artPacks`(`[{ id: 'default', name: '기본' }, { id: 's4', name: '미리보기: 한국 이모티콘풍' }, { id: 's25', name: '미리보기: 스티커 캐릭터' }]`). 고르면 `store.set('settings', { ...settings, artPack: id })`.
- 묶음에 없는 그림은 지금 그림체로 물러선다(화면이 비지 않게). s4·s25 묶음에 없는 것: 쉬는 자세(서 있기로 대신), 얼굴 2·3(기본 얼굴), 머리 액세서리 덧그림(그리지 않음), 아이템·펫 그림(지금 그림을 그대로 씀).
- 그림 파일: `app/assets/character/<묶음>/`, 기준점 목록: `app/character/packs/<묶음>.js`(손으로 고치지 않는다. `art/컨셉샘플/미리보기판/build_pack.py`가 만든다).
- 개발·확인용: `character.setArtPack('s4')`는 저장 값보다 먼저 쓰인다(`dev.html`의 "그림 묶음" 단추).
