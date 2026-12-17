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
store.transaction(draft => { /* draft.get / draft.set */ }) // 동기 작업. 성공한 뒤 변경 알림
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
  stage: 1,                   // 보이는 외형 단계 1~9(2026-12-09). growthProfile.stageWithFloor가 body에서 정한다(아래 23절)
  outfit: 'basic',            // 입은 옷(겉모습)
  equipped: { shoes: null, top: null, accessory: null, medal: null, tattoo: null, charm: null, pet: null }
        // 아이템 id. 수치는 캐릭터 대결에서만 반영된다
}

// 능력치 다섯 개의 키: cardio(심폐력), tempo(지속력), endurance(지구력), sprint(스퍼트), legs(각력)

// store 'body' — 달려서 키운 몸 (저장 형식 2판부터 엔진 2.x의 runee-body/2. 기록으로 다시 만든 값이라 직접 고치지 않는다)
{
  mastery:  {...},   // 쌓은 기본기. 줄지 않는다(쌓은 단계의 기준)
  base:     {...},   // 지금 기본기. 오래 쉬면 천천히 줄고 mastery의 80%에서 멈춘다
  training: {...},   // 폼. 최근 6주에 달린 양
  start:    {...},   // 처음 설정의 시작 몫(profile.growth.start와 같음)
  stage: 1,          // 쌓은 단계 1~9(엔진 3.x)
  visibleStage: 1, lookAverage: 0,   // 보이는 단계와 그 진척(오래 쉬면 내려가고 다시 달리면 빨리 돌아온다, 엔진 3.0)
  stamped: false,    // 가입 뒤 10분 이상 달린 날이 있었는가(2단계의 조건, 엔진 3.1)
  power: 10, peakPower: 10, cell: 0, asOf: '2026-11-20', version: 'runee-body/2'
}
// 화면에 보이는 능력치 = engine.displayStats(body) = 10 + start + base + training. 컨디션은 없다(2판에서 저장하지 않음)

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
//   runSweatEarned 달리기 땀방울 누적(이력 문신 조건, 줄지 않음), battleSweat 대결 땀방울 누적, appliedRewardIds 정산한 대결 보상
//   보유 상한 없음(2026-12-12, 안전선 SWEAT_SAFETY 99,999만). 쓸 때는 합쳐서(대결 몫부터) 쓴다
// store 'battles' — 캐릭터 대결 결과의 목록. gearSummary: 출전할 때의 { shoes, top, accessory } 성능 장비 ID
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
engine.stageOf(body)                      // → 쌓은 단계 1~9 (보이는 단계는 engine.visibleStageOf·lookProgress, 23절)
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

- 화면 문구는 `design/D1-말투기준.md`의 용어표와 해요체(10절). "측정", "근력", "부상 위험" 같은 의학적 표현과 운동 지시를 쓰지 않는다.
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
- `app`: `{ onboarded, sample, storeVersion }` — `sample`은 'empty'|'active'(견본 자료 종류), `storeVersion`은 저장 형식 버전(16절)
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
- 성장 반영은 기록 ID를 기준으로 한 번 처리한다. `applied`와 몸·지갑·펫·이력·배지를 `store.transaction`에서 함께 저장한다. 용량 초과 같은 쓰기 오류는 호출자에게 전달돼 같은 기록을 다시 반영할 수 있다. 트랜잭션 자료는 `localStorage`의 내부 키 `runee.v1.__transaction`에 저장하고 예전 개별 키에서 읽어 오기도 한다.
- 대결 보상은 `ctx.wallet.earnBattle(금액, 정산한ID목록)`으로 잔액과 정산한 ID를 함께 저장한다. 주간 목표는 기존처럼 `earnBattle(금액)`을 쓴다. 대결 땀방울은 그 주(한국 시간 월~일) 첫 공식 세 판에 5씩이고, 최근 7일 안에 도장 날이 있을 때만 붙는다(`game/lib/data.js` `battleSweatState`, 주간 횟수는 `store 'battleWeek' = { week, paid }`에 따로 남긴다). 공식 대결 자체는 늘 열려 있다.
- `ctx.growthBattery()`, `ctx.weeklyStreak()`: 엔진 함수 호출(엔진이 없으면 null/간이값).
- 위치·사진 안내 `permissions.ensure(ctx, key, { signal })`는 화면이 닫히면 `false`를 돌려준다. 단독 달리기 개발 화면도 `ctx.ui`와 `ctx.toast`를 넘긴다.
- 새 store 키: `goals`(주간 목표: target, startedWeek, settled, achieved, pending, picks, swapWeek), `pets`({current, since, history}).
- 새 화면 `goals`(캐릭터 탭의 "목표"). 이력 아이템·기념 훈장은 `core/milestones.js`가 기록에서 inventory에 넣는다.
- 아이템 id는 캐릭터 방 그림 이름과 같다. 그림 파일 이름은 `catalog.js`의 `ART` 표 한 곳에서만 다룬다(그림체 교체 대비).

## 10. 문구 약속 (2026-11-20 개정. 기준은 `design/D1-말투기준.md`, 모든 방이 따른다)
**화면 문구의 기준은 [`design/D1-말투기준.md`](../design/D1-말투기준.md)다(용어표 5장, 상황별 톤 6장, 점검표 7장, 맨 끝 "본기지 결정").** 이 절은 요약이고, 다르면 D1을 따른다.
1. 해요체, 능동형("반영했어요"). 같이 달리는 다정한 어른 친구가, 앱에서 흔히 쓰는 말로, 짧게, 사실만 말한다.
2. 용어는 D1 용어표의 "정한 말"만 쓴다: 캐릭터(부를 때 "{이름} 님"), 성장·성장했어요, 단계, 리그·승급, 경기, 스킨, 러닝복, 지도 테마, 받았어요, 달성, 달린 길, 가리기, 헬스 커넥트, 준비 중. 아이 말투(자라요·키운·자랑해요)와 설계 말(몫·칸·문턱·바닥·힘·겉모습·이력 아이템·성능 장비)을 화면에 쓰지 않는다.
3. 지시 대신 제안. 달리라고 권하지 않는다("오늘 30분 뛰어요", "N분 더 달리면" 금지). 쉰 날수·놓친 날수를 숫자로 쓰지 않는다.
4. 쓰지 않는 말: 측정, 부상 위험, 근력, 과훈련, 회복 필요, 실패, 놓쳤어요, 끊겼어요, 벌, 패널티. **걱정거리를 먼저 꺼내 달래지 않는다** — "벌은 없어요" 대신 "쉬어 가도 괜찮아요", "잃는 것은 없어요" 대신 그대로인 것("쌓은 기본기는 그대로예요")을 말한다. 돈·확률·개인정보처럼 "없다"는 사실을 찾아보는 규칙만 "없어요"로 쓴다.
5. 한 문장에 한 가지. "~하실 수 있습니다", "해당", "다뤄요" 같은 번역투를 뺀다.
6. 오류는 세 마디: ① 무엇이 안 됐나 ② 기록은 그대로 있다(저장이 확인됐을 때만) ③ 할 수 있는 것 하나(`ui.errorBox`). 농담·이용자 탓 없음.
7. 한도 문장은 모든 화면이 `app/copy/ko.js`의 `LIMITS`를 그대로 쓴다. 한도 화면에는 상점·결제·땀방울 쓰기 단추를 두지 않는다.
8. 사실이 아닌 시각·일정을 쓰지 않는다. 안 되는 것은 "준비 중이에요", "폰 앱에서 쓸 수 있어요".
9. 진동은 세 곳(성장 반영, 단계 오름, 배지·메달 받음)에서만, 달리는 중에는 쓰지 않는다(`ui.vibrate`).
10. **문구가 사는 곳: `app/copy/`.** `terms.js`(용어표·이름), `josa.js`(이름 뒤 조사 도우미: `josa('콩이', '이/가')`), `ko.js`(한도·성장·쉼·ⓘ·소개·선물 문장), `engine-text.js`(엔진 이유 코드 → 앱 문장), `lines.js`(혼잣말). `core/labels.js`·`gift-copy.js`·`lines.js`·`ui.INFO`·`catalog.INTRO`는 예전 이름 그대로 이것을 다시 내보낸다. 이름 뒤 조사는 고정하지 말고 `josa()`로 붙인다. **(2026-11-22 D1 2판) 새 화면 문구는 `app/copy/`에만 둔다.** 화면 코드(`screens/`·`core/`·`run/`·`game/`) 안에 새 한글 글을 쓰지 않고 `app/copy/`의 묶음을 불러 쓴다(자동 검사 `copy-scan.test.js`가 화면 코드 안 글 개수가 늘면 막는다). 스타일(스포츠·포근)마다 다른 줄은 `app/copy/voice.js`. 자리별 길이·안심 문장 한도는 D1 0장·4-10장.
11. 엔진이 돌려주는 문장(`applyRun().notices·reasons`, `checkRun`)은 화면에 그대로 쓰지 않는다. `core/app.js`와 `run/lib/notices.js`가 `code`로 `app/copy/engine-text.js`의 문장을 고르고, 모르는 code만 엔진 글을 쓴다.

## 11. 러너 유형 칭호와 4차 공용 함수 (2026-11-19)
**러너 유형 칭호 9종** — 화면 능력치(10 + 숙련 + 단련) 상위 두 개로 이름을 붙인다. 계산은 `app/core/runner-type.js`(순수 모듈, node에서도 불러짐), 다른 방은 `ctx`로 쓴다.
```js
ctx.runnerType()               // 내 몸 기준 → { id, name, top: ['sprint','cardio'], balanced: false }
ctx.runnerType(statsOrBody)    // 능력치 객체({cardio,tempo,endurance,sprint,legs}) 또는 body(mastery 포함) 기준. 연습 상대 소개 카드에도 같은 규칙
ctx.runnerTypes                // 9종 목록 [{ id, name, pair }]
// node/단독: import { runnerType } from '../core/runner-type.js'; runnerType(displayStats)
```
이름: 고른 균형형 · 깊은 숨 꾸준형 · 막판 질주형 · 가벼운 오르막형 · 한결같은 장거리형 · 리듬 가속형 · 든든한 오르막형 · 끝까지 가속형 · 힘찬 도약형. 가장 높은 능력치와 가장 낮은 능력치 차이가 2 미만이면 균형형이다(처음 시작한 사람 포함). 같은 값은 심폐력·지속력·지구력·스퍼트·각력 순서로 가른다. 내가 어떻게 달려 왔는지 보여 주는 이름이므로 "근력" 같은 의학적 표현이 없다. 대결 화면(`game/lib/runner-type.js`)도 이 목록 한 벌을 쓴다.
- `ctx.line()`: 캐릭터 혼잣말 한 줄(40줄 은행 `app/copy/lines.js`, `core/lines.js`가 다시 내보냄, 시간대·장착 아이템·펫·러너 유형·요일에 맞춤, 같은 날 반복 없음, 달리라는 말·쉰 날수 없음).
- `ctx.weekCopy()`: 이번 주 7칸 글자(`🟧🟧⬜🟧⬜⬜🟧 runee 3일`, 날짜·장소·거리 없음).
- 설정 `settings.largeText`(글자 크게), `settings.vibration`, `settings.loadNotices`.
- 주간 목표: 이미 목표가 있을 때 바꾸면 `goals.nextTarget`에 두었다가 **다음 주 월요일부터** 적용한다(`ctx.goals.status().nextTarget`).

### 말투 기준
상황별 톤(축하·쉼·오류·한도·상점·선물 확률·개인정보)은 [`design/D1-말투기준.md`](../design/D1-말투기준.md) 6장을 따른다. 예전에 여기 있던 표와 예문("외형이 3단계가 됐어요", "새 훈장을 얻었어요" 등)은 D1로 대신한다.

## 12. ⓘ 설명 부품과 인증 틀·지도 모습 (화면 다듬기 1차, 2026-11-19)

**ⓘ 설명 열기** (`core/ui.js`, 스타일은 `design/components.css` 22절). 화면에는 꼭 필요한 한 줄만 두고 나머지는 제목 옆 ⓘ 안으로 보낸다. 다른 방도 `ctx.ui`로 쓴다.
```js
ui.info('컨디션', ['첫 문단', '둘째 문단'])                    // ⓘ 단추 하나. 누르면 아래에서 작은 창(sheet). 줄은 글 또는 DOM 요소
ui.titleWithInfo(h('h2', {}, '컨디션'), '컨디션', [...])         // 제목 + ⓘ를 한 줄로
ui.INFO.condition | curve | match | runnerType | mastery | goalCount | goalMinutes | shop   // 같이 쓰는 설명 문구(한 곳에서만 고친다)
ui.curveFigure(curve?)                                        // 성장 곡선 세 칸 그림(몸 푸는 시간 → 가장 잘 크는 시간 → 오늘은 여기까지)
```
- 단추는 28px, 누르는 자리는 44px. `aria-haspopup="dialog"`, 창은 `role="dialog"`라 Esc·바깥 누르기·닫기로 닫히고 눌렀던 단추로 돌아온다. 글자 크게에서 창은 `max-height: 86%`로 넘치면 스크롤된다.
- **게임 방 몫**: 대결 출전·결과 화면(`app/game/`)에도 `ui.info('비슷한 실력끼리 붙어요', ui.INFO.match)`를 제목 옆에 붙이면 된다(이 방은 `app/game/`을 고치지 않았다).
- 문구는 10절을 따른다(해요체, 의학 표현 없음).

**인증 틀·지도 모습 적용** (`run/lib/skins.js`, `run/lib/skin-preview.js`). 상점에서 산 틀(`frame-cloud`·`frame-cherry-s`)과 지도 모습(`frame-night-s` = 야경)을 인증 그림·영상·GIF에 실제로 넣는다. 그림 파일 없이 코드(색·테두리·꽃잎 무늬·야경 팔레트 `theme.js`의 `night`)로 그렸다.
- 저장 값 `store 'skins'` = `{ frame: 'none'|틀 id, theme: 'default'|모습 id }`. `resolveSkins(saved, inventory)`는 이전 선택값과 보유 상품 ID를 같은 규칙으로 바꾸고 소유한 선택을 복원한다. 오늘의 훈련 지도는 `skins`·`inventory`가 바뀌면 선택 테마를 다시 계산한다.
- **지도 그림 방식(시안, 2026-12-11)** `run/lib/mapstyle.js`. 색 테마와 따로, 같은 지도 자료를 어떤 붓으로 그릴지 정한다: `flat`(지금 방식, 기본) · `board`(동네 보드판) · `paper`(종이 지도) · `diorama`(미니어처 마을). 이용자 화면·상점에는 없고 개발용으로만 켠다: 주소 뒤 `?mapStyle=board`(예 `app/index.html?mapStyle=paper#/run`, 저장하지 않음, 출시 빌드는 읽지 않음) 또는 코드에서 `setMapStyle()`·`drawScene(..., { options: { mapStyle } })`. `drawScene`은 `flat`이면 예전과 같은 호출만 한다(`run/test/mapstyle.test.js`). 견줌판·속도: `node tools/smoke/map-style.mjs [--runs 5] [--themes]`, 결과 `briefs/지도-우리스타일-시안-결과.md`.
- **상점 지도 테마 "미니어처 마을"(2026-12-11)** `diorama`를 이용자에게 내놓는 길. 땀방울 상점 `frame-map-diorama`("훈련 지도 · 미니어처 마을", 200, 능력치 0, `core/catalog.js`) → `run/lib/skins.js` `MAP_THEMES`(`theme: 'diorama'`, `mapStyle: 'diorama'`, 아이콘은 `drawMapThemeIcon`으로 코드로 그림) → 색 테마 `themes.diorama`(`run/lib/theme.js`, 밝은 테마 바탕 + `mapStyle`). `drawScene`은 `options.mapStyle` → 테마의 `mapStyle` → 개발용 스위치 순서로 그림 방식을 정하므로, 테마 이름만 넘기면 인증 그림·영상·오늘의 훈련 지도에 쓰인다. 달리는 중 지도(`run/lib/live-map.js`)는 그림 방식이 붙은 테마만 쓰고(`liveThemeName`) 나머지는 지금처럼 `game`이다. 밝은 지도일 때 지도 위 글자 띠·단추 색은 `run/live.css`의 `[data-map-style="diorama"]`. 상점 미리보기는 견본 길에 앱에 든 견본 지도를 깐다(`run/lib/skin-preview.js`). 시험 `run/test/map-theme-diorama.test.js`, 캡처 `node tools/smoke/map-theme-diorama.mjs`, 속도 `node tools/smoke/map-style.mjs --speed-only --runs 25`. 결과 `briefs/지도-미니어처마을-상점테마-결과.md`.
- 인증 만들기(`share`)에 "인증 틀"·"지도 모습" 칩이 생겼고, 고르면 `makeSpec()`의 `frame`·`theme`에 들어가 미리보기와 저장 파일에 같이 나온다(`renderCard`가 맨 위에 `drawFrameSkin`을 덧그림). 산 지도 모습은 오늘의 훈련 지도에도 쓴다.
- 상점의 "미리보기"는 같은 `renderStill`로 견본 길(또는 "내 마지막 기록") 위에 틀·모습을 씌운 작은 그림을 보여 준다. 돈 상점 견본 목록의 옛 id(`frame-night`, `frame-cherry`)는 `canonicalSkinId`가 같은 상품으로 본다.

**주간 목표**: `core/goals.js`의 `recentAverage(runs, now)`(지난 4주 주당 평균 회·분, 기록이 없으면 null), `recommendedChoice(runs, 'days'|'minutes', now)`(평균에 가장 가까운 칸).

## 13. B3 적용 — 이름 체계·장비 두 겹·배지·기록장·펫·처음 설정 (2026-11-19 밤, 3차)

기준: `design/B3-장비·배지·펫.md`(첫 시험 1차 범위). `engine/`은 고치지 않았고, 펫 친밀도·배지 계산은 모두 `app/core/`에 있다.

**새 store 키**
| 키 | 모양 | 쓰는 곳 |
|---|---|---|
| `appearance` | `{ lockStage: null\|1~9, skin: { shoes, accessory } }` | 내 모습 고정(성장·설정), 신발·액세서리 겉모습(꾸미기). 1단계 고정은 `settings.bodyChangeVisible=false`와 맞춰 둔다. |
| `badges` | `{ earned: { <id>: { at } }, revealed: [id] }` | 배지 보드. 한 번 받으면 남는다. |
| `contestLog` | 판마다 한 줄(B3 4-6 모양, `raceId`가 같으면 한 번만) | `contestLog.sync`가 `battles`의 출전 장비를 옮긴다. 출전한 때 저장한 장비는 `gearCapturedAtEntry: true`, 알 수 없는 옛 장비는 `gearSummary: null`로 남긴다. |
| `pets` | 기존 `{current, since, history}` + `kind, name, role('pace'\|'cheer'\|'hill'), roleChangedAt, companionSince, togetherSweat, companionWeekSweat` | 펫을 만난 주(한국 시간 월요일 기준)의 동행 몫은 `companionWeekSweat`에 저장한다. 그 주 전체 땀방울을 인정 부하 비율로 나눠 동행 몫을 다시 계산한다. |
| `profile` | `{ starterGrant: {id, at}, onboarding: B3 6-4 모양 }` | 설문 답(`answers`·`lean`·`bodyRecommended`·`bodyPick`·`completedAt`)은 저장하고, 개발 5차 가(2026-11-20)부터 `onboarding.lean`으로 시작 몫(합 5점)을 만든다(아래 `growth` 칸). |
| `onboardingDraft` | 단계 id와 지금까지 고른 것 | 처음 설정을 새로 고쳐도 이어지게. 끝나면 지운다. |

**새 ctx**: `ctx.badges`(`evaluate`·`sync`·`revealPending`·`BADGES`), `ctx.contestLog`(`sync`·`summarize`·`MEDALS`·`rankText`), `ctx.appearance`(`read`·`setLock`·`setSkin`·`skinOf`), `ctx.pet`(`ROLES`·`FORMS`·`progress`·`setRole`·`rename`·`validName`·`adopt`), `ctx.onboardingLib`(설문 문항·`leanOf`·`bodyRecommended`·`goalHint`), **`ctx.shownCharacter(character)`**.

**다른 방에 알릴 것**
- **캐릭터를 그릴 때는 `ctx.shownCharacter(character)`**를 쓰면 홈·성장·꾸미기·달리기·대결에서 "내 모습 고정"이 반영된다. 대결 능력치는 실제 `body`에서 계산한다.
- 아이템 id: 배지는 `badge-steady-1~3`, `badge-volume-1~3`(예전 `medal-steady-*`·`medal-100days`·`tattoo-wave/wing/mountain`은 `migrateIds`가 옮긴다. 그림은 예전 그림 이름을 대신 쓴다). 겉모습 신발·액세서리는 `skin-shoes-*`, `skin-acc-*`(슬롯 `skinShoes`·`skinAccessory`, 능력치 0, 땀방울 150/100). `shownCharacter`가 렌더링 입력에 `skinColors: { shoes, accessory }`를 더하고, `equipped`는 출전에 쓰는 성능 장비 ID를 담는다.
- 펫 그림 `pet-dog`(믹스견)는 그대로 쓰고, 고양이·새는 목록에서 숨겼다(`hidden: true`). 이미 고른 사람은 꾸미기의 펫에서 한 번 믹스견으로 다시 고른다.
- 판 보상을 게임 방이 `battles`에 넣으면 `contestLog`가 따라간다(메달은 저장하지 않고 늘 기록장에서 다시 셈).

## 9. 캐릭터 그림 묶음(그림체 미리보기) (캐릭터 방, 2026-11-19)

> **[2026-11-19 오후 갱신, 본기지]** 그림체는 T5 "우리 동네 러너"로 확정됐고, 기본 그림(`default`)이 T5 그림이다(`art/캐릭터만들기/T5-교체-점검.md`). `character.artPacks`는 `[{ id: 'default', name: '기본' }]` 하나뿐이라 설정 화면의 그림체 칸은 숨겨진다(선택지가 둘 이상일 때만 보임). 아래 S4·S25 묶음 파일은 남아 있지만 개발 확인용(`character.setArtPack('s4')`)이다. 예전에 저장된 `settings.artPack: 's4'|'s25'`는 읽지 않는다.
> **작은 크기 윤곽선:** `character.image(ch, pose, { size, outline })`, `runFrames(ch, { size, count, outline })`, 기본값 `character.setOutline(on)`. 높이 200 이하에서만 밝은 테두리를 두른다. 기본값은 켬(지도·인증·대결에서 또렷하게)으로 정했다.

- 저장 값 `settings.artPack`으로 캐릭터 그림체를 바꾼다. 없거나 `'default'`이면 지금 그림체(기본), `'s4'`이면 미리보기 묶음 "한국 이모티콘풍(성인 변형)", `'s25'`이면 "스티커 캐릭터". 기본은 꺼짐이다. 사용자가 그림체를 고르기 전까지 미리보기는 켠 사람에게만 보인다.
- 다른 방의 코드는 바꿀 것이 없다. `character.render`, `image`, `runFrames`, `headImage`, `toPngBlob` 등이 그리는 순간 `settings.artPack`을 읽는다. 값을 바꾼 뒤 이미 그려 둔 캐릭터는 `update()`를 한 번 불러 다시 그린다.
- 설정 화면의 켬·끔 단추(서비스 화면 방): 선택지는 `character.artPacks`(`[{ id: 'default', name: '기본' }, { id: 's4', name: '미리보기: 한국 이모티콘풍' }, { id: 's25', name: '미리보기: 스티커 캐릭터' }]`). 고르면 `store.set('settings', { ...settings, artPack: id })`.
- 묶음에 없는 그림은 지금 그림체로 물러선다(화면이 비지 않게). s4·s25 묶음에 없는 것: 쉬는 자세(서 있기로 대신), 얼굴 2·3(기본 얼굴), 머리 액세서리 덧그림(그리지 않음), 아이템·펫 그림(지금 그림을 그대로 씀).
- 그림 파일: `app/assets/character/<묶음>/`, 기준점 목록: `app/character/packs/<묶음>.js`(손으로 고치지 않는다. `art/컨셉샘플/미리보기판/build_pack.py`가 만든다).
- 개발·확인용: `character.setArtPack('s4')`는 저장 값보다 먼저 쓰인다(`dev.html`의 "그림 묶음" 단추).

## 14. B3 1차 그림 — 펫 모습·꾸미기, 배지·메달 (캐릭터 방, 2026-11-19 밤)

자세한 것은 `app/character/점검.md` 16절, 모음 그림 `art/캐릭터만들기/B3-1차-한눈에.png`. 모두 WebP(안드로이드 크롬·웹뷰).

**배지·메달 그림: 새 폴더 `app/assets/badges/`** (아이템 아이콘 `items/`와 나눴다). 파일 `<id>.webp`(256×256, 같은 틀) + `<id>-s.webp`(96×96). 투명 배경.
- 배지 11: `badge-steady-1~3`, `badge-volume-1~3`(손목 밴드 모양), `badge-week-4`, `badge-km-50`, `hidden-seven-days`, `hidden-first-goal`, `hidden-locked`(아직 못 얻은 숨은 배지 실루엣)
- 메달 5: `medal-first-podium`, `medal-first-win`, `medal-course-river-5k`, `medal-course-hill-5k`, `medal-course-final-hill-10k` — `core/contest-log.js`의 메달 id 앞에 `medal-`, 코스의 주인은 `medal-course-<courseId>`
- 경로 함수: `character.badgeSrc(id, { small })`.
- **2차 배지 10개(2026-11-19 밤 추가)**: `badge-week-12`, `badge-week-26`, `badge-km-200`, `badge-km-500`, `hidden-back-again`, `hidden-morning`, `hidden-pet-30`, `hidden-share-10`, `hidden-all-courses`, `hidden-new-year`. 이로써 B3 4-2·4-3의 공개 12 + 숨은 8이 다 있다.

**펫 2차 그림(2026-11-19 밤 추가, 화면에는 아직 연결 안 함)**: `pet-corgi`(웰시코기, 믹스견과 같은 파일 꼴: 모습 3 × 꾸미기 × 달리기 8컷 + 서 있기, `pet-corgi-nap`), `pet-cat`(코리안 숏헤어 고등어, **달리지 않음**: 파일 `pet-cat-<모습>[-<꾸미기>]-stand|sit|greet-1|greet-2`, `pet-cat-nap`). 꾸미기 `wear`는 `bandana-red`·`bandana-yellow`·`bandana-buddy`(단짝 반다나, 한정)·`vest`(러닝 조끼)로 세 펫 모두 같다(믹스견은 `bandana-buddy`·`vest`가 새로 생김).
```js
character.petImageSrc('pet-cat', { stage, wear, pose: 'stand'|'sit'|'greet-1'|'greet-2'|'nap', small })   // 고양이 컷 고르기. 'run'을 주면 서 있기를 준다
character.petPoses(petId)   // 고양이 ['stand','sit','greet-1','greet-2'], 강아지 ['stand']
character.petRuns(petId)    // 달리기 8컷이 있나(고양이 false). petFrames('pet-cat')는 []를 돌려준다
```
한정 겉모습 그림: 아이콘 `items/acc-dawn-cap`·`acc-seven-band`·`acc-newyear-band`(.webp, -s), 머리 덧그림 `character/head/<머리>.cap-dawn(+ -mask)`·`<머리>.headband-newyear(+ -mask)`(기본 `cap`·`headband` 덧그림과 같은 틀), 한정 인증 틀 `ui/frame-dawn.webp`(1080×1920, 가운데 투명). 한정 끈 색·새해 색은 코드로. 자세한 것은 `app/character/점검.md` 18절.

**펫(믹스견 `pet-dog`)**: 모습 3 × 꾸미기 3(하네스만·빨간 반다나·노란 반다나) × (달리기 8컷 + 서 있기) + 낮잠 1. 그림 속 강아지는 늘 하네스를 한다(B3 5-1). 파일 `app/assets/character/pet/pet-dog-<baby|young|adult>[-bandana-red|-bandana-yellow]-run-1..8|-stand(.webp, -s)`, `pet-dog-nap`.
```js
character.petImageSrc('pet-dog', { stage: 1|2|3|'baby'|'young'|'adult', wear: null|'bandana-red'|'bandana-yellow', pose: 'stand'|'run'|'nap', frame, small })
character.petFrames('pet-dog', { size, count, stage, wear })        // 달리기 캔버스. size는 다 큰 모습 키, 모습 배율 PET_STAGE_SCALE(0.72·0.86·1)을 곱해 그린다
character.runFrames(ch, { size, withPet: true, petStage, petWear })  // 캐릭터 + 함께 달리는 펫
character.render(el, ch, { pose, size, petStage, petWear })
```
- `stage`는 `core/pet.js` FORMS의 `n`(1·2·3)을 그대로 넘겨도 된다. 반다나 아이템 id와 `wear` 값의 짝은 화면 방이 정한다(예: 반다나 2색 → `bandana-red`·`bandana-yellow`).
- 예전 `pet-dog-run-*.png`(하네스 없음)는 지웠다. `items/pet-dog.png`(아이콘)는 그대로다.

## 15. 2차 펫 스위치와 2차 id (2026-11-20, 캐릭터·화면 연결)

**기능 스위치 `core/features.js` — `petsPhase2`, 기본 꺼짐.** 꺼져 있으면 화면은 1차(믹스견 하나) 그대로다. 저장 위치 store `dev` = `{ petsPhase2: true }`. 켜는 길(개발 확인용): 주소 뒤 `?phase=2`(끄기 `?phase=1`, 예 `app/index.html?phase=2#/home`) 또는 설정 맨 아래 "개발용" 칸(주소에 `?dev=1`이 있거나 이미 켜져 있을 때만 보인다). 화면 코드는 `ctx.petsPhase2()` 또는 `import * as features`.
- **켜짐에서 달라지는 것**: 처음 설정·꾸미기의 펫 종류 3개(믹스견·웰시코기 `pet-corgi`·코리안 숏헤어 `pet-cat`), 처음 만난 뒤 7일 안 한 번 종류 다시 고르기(`pet.canRepickKind`, `repick(store, kind, { once: true })`, 같은 펫이라 이름·함께한 달리기 그대로), 상점 땀방울 상품 "펫 러닝 조끼"(150), 숨은 배지 4개(아래)와 그 보상, 인증 틀 "새벽빛 틀", 머리 덧그림 한정 겉모습, 홈·인증 끝 장면의 고양이.
- **새 id**: 펫 꾸미기 `pet-vest`(`wear: 'vest'`, 땀방울 150), `pet-bandana-buddy`(`wear: 'bandana-buddy'`, 단짝 반다나, 한정). 한정 겉모습 `acc-dawn-cap`(새벽빛 러닝 캡, 머리 덧그림 `cap-dawn`), `acc-newyear-band`(새해 머리띠, `headband-newyear`), `acc-seven-band`(일곱 요일 손목 밴드, 몸에는 안 그리고 성장 화면 "기록 기념"에만), 인증 틀 `frame-dawn`. 카탈로그 항목의 `phase: 2`(스위치 꺼짐이면 숨김)·`secret: true`(가졌을 때만 보임)를 `catalog.visibleItem(item, phase2, owned)`로 거른다.
- **2차 숨은 배지와 보상**(`core/badges.js` `PHASE2`, `activeBadges(store)`): `hidden-morning` 해가 뜬 뒤 오전 10시 전에 시작한 10분 이상 달리기(서울 일출 근사식 `sunriseMinutes` + 10분 여유, 한국 시간) → `acc-dawn-cap`, `hidden-pet-30` 펫과 함께한 도장 날 30일 → `pet-bandana-buddy`, `hidden-share-10` 인증을 서로 다른 날 10번 저장(`certs`) → `frame-dawn`, `hidden-new-year` 1월 1~7일(한국 시간) 달린 날 → `acc-newyear-band`. `hidden-seven-days`는 2차에서 `acc-seven-band`를 준다. 보상은 `badges.sync`가 `inventory`에 한 번만 넣고(`grantRewards`) 스위치를 늦게 켜도 이미 받은 배지의 보상을 채워 준다.
- **한정 겉모습 그리기**: `appearance.shownCharacter`가 가진 한정 겉모습의 `ch.accessoryLook`('cap-dawn'·'headband-newyear')을 넘기고, `character/assemble.js`의 `accessoryPatchOf`가 기본 캡·머리띠 대신 `head/<머리>.<look>(+ -mask).webp`를 쓴다(`parts.js`의 머리 `patches`에 이름 추가). 꾸미기 > 액세서리 "모습 고르기"에서 고른다. 인증 틀은 `run/lib/skins.js`의 `FRAMES`(`reward: true`, 가졌을 때만 고르는 목록에 나옴)와 `preloadFrameSkin`.
- **고양이**: 달리지 않는다. 홈에서는 달린 날 돌아온 캐릭터를 일어서서 마중(`greet-2`), 그 밖에는 옆에 앉아 기다린다(`sit`). 인증 영상 끝 장면(`run/lib/card.js finale`)에서 러너 곁에 앉아 있다가 러너가 서면 마중한다(`run/index.js catEndImages`, `spec.character.petEnd`). 달리기 화면의 러너·대결 관전에는 고양이가 없다(달리기 컷이 없어서).
- 시험 `app/core/test/phase2.test.js`(스위치·상품·배지 보상·7일 안 다시 고르기·겉모습·틀·고양이 끝 장면).

## 16. 저장 형식 2판 — 엔진 2.3 따라가기 가 묶음 (2026-11-20, 서비스 화면 방)

- **저장 형식 버전** `store 'app'.storeVersion`: 없거나 1 = 엔진 1.x 판, **2 = 지금**(`core/migrate.js`의 `STORE_VERSION`). 처음 쓰는 사람(`EMPTY_STATE`)과 견본은 처음부터 2다.
- **옮기기** `migrate(store, engine, { now })`: 앱을 열 때 진짜 계산 모듈이 있으면 한 번 돈다(임시 계산뿐이면 옛 자료를 그대로 두고 다음에 다시). 저장된 옛 몸은 버리고 `runs`의 반영한 기록(`applied`)으로 `engine.rebuildBody(runs, { now, profile })`를 다시 돌린다. `profile.growth.start`·`profile.joinedAt`·`gifts`를 채우고 캐릭터 단계를 맞춘 뒤 버전을 2로 올린다. 모두 `store.transaction` 한 번에 저장한다.
- **몸은 늘 기록으로 다시 만든다.** 앱을 열 때·처음 설정을 마칠 때 `refreshBody`(`ctx.refreshBody()`), 기록 하나를 반영할 때 `ctx.applyRun`(성장 반영을 한 번에 저장하는 방식은 그대로). 엔진에 넘기는 옵션은 `ctx.engineOptions(now?)` = `{ now?, profile? }`. 저장하는 몸에서는 `condition`을 뺀다(`growthProfile.cleanBody`).
- **`profile`에 더한 칸**: `growth: { start }` — 설문 성향 `onboarding.lean`으로 A4 5장의 식(합 5점, 0.1점 단위, 남은 몫은 lean이 큰 칸부터)대로 나눈 시작 몫. `core/growth-profile.js`의 `startStats`. **설문 답(`onboarding`)이 없는 사람도 고른 몫(다섯 칸 각 1점)을 받는다(본기지 결정 11-20, A4 "모두에게 5점").** 엔진에는 늘 `profile`을 넘긴다. `joinedAt` — 가입일(ISO). 새 사람은 처음 설정을 마친 때, 옛 사람은 `starterGrant.at` → `onboarding.completedAt` → 옮긴 때. (13절 표의 "성장 계산에는 쓰지 않는다"는 이 절이 대신한다.)
- **새 store 키 `gifts`** — 완주 선물 원장 `{ since, entries: [{ kind: 'daily'|'weekly', key: 'YYYY-MM-DD', items, pity, version, openedAt }] }`. `entries`는 같은 `kind + key`는 한 번만, 잠근 순서(날짜 순서로 연다)대로. **`since` = 선물 기능이 이 앱에서 처음 생긴 때(원장을 처음 만든 때). 선물은 가입일과 `since` 가운데 늦은 날부터 준다. 가입일이 더 이르더라도 그 앞의 지난 달린 날을 몰아 주지 않는다(본기지 결정 11-20).** 앱을 열 때 `ensureSince`가 없으면 지금으로 적는다(옛 목록 모양도 이때 바꾼다). 도우미 `core/gifts.js`(`ctx.gifts`): `normalize`(목록만 꺼냄)·`has`·`add(ledger, gift, openedAt)`(순수)·`lock(store|draft, gift)`·`read`·`readSince`·`ensureSince`·`startAt(joinedAt, since)`·`lastPity`(다음 `rollGift`에 넘길 값, 없으면 `null` → `engine.newGiftPity()`)·`pendingKeys(days, ledger, startAt(...), kind)`(시작 날짜 그날 포함 뒤이면서 원장에 없는 날짜를 날짜 순서로)·`dayKey`(한국 날짜). 언제 굴리고 무엇을 보여 줄지는 라 묶음.
- **외형 단계는 내려가지 않는다(본기지 결정 11-20). [2026-12-09부터 23절이 대신한다: 쌓은 단계는 그대로, 보이는 단계는 오래 쉬면 내려간다]** 옮기기 때 옛 `character.stage`가 새로 센 단계보다 높으면 `character.stageFloor`에 남기고, 보일 단계는 `growthProfile.stageWithFloor(engine, body, character)` = 둘 가운데 높은 쪽이다(`ctx.stageNow()`, `ctx.applyRun`, 앱을 열 때 모두 이것). "내 모습 고정"(`appearance.lockStage`)과는 따로다. **단계를 쓰는 화면은 `engine.stageOf(body)` 대신 `character.stage` 또는 `ctx.stageNow()`를 쓴다.**
- 견본(`core/sample.js`)의 기록에는 `recordingMethod`를 붙이지 않는다(`'manual'`이면 성장 0). 견본 'active'는 설문 성향(천천히 오래·숨이 먼저 참)의 시작 몫과 가장 오래된 견본 기록 날의 가입일을 가진다.
- 시험: `app/core/test/store-v2.test.js`(시작 몫, 옮기기 셋, 옮긴 뒤 반영, 원장 둘, 견본, 기록 판정).
- **기록 판정** `core/run-eligibility.js` `isRecordedRun`: 손 입력(`source`·`recordingMethod` `'manual'`)과 `activity` `'walk'`·`'other'`를 뺀다. 값이 없는 옛 기록은 달리기(엔진 2.2 판정과 같음, 마 묶음 제안 반영).

## 17. 완주 선물 — 라 묶음 (2026-11-20, 서비스 화면 방)

규칙(확률·보장·결과)은 엔진 `giftDays`·`rollGift`·`giftOdds`(engine/README 4-2). 앱은 언제 주고, 잠그고, 넣고, 보여 준다.

- **주는 때** `core/gift-grant.js` `grantGifts(store|draft, engine, { now })`: `ctx.applyRun`이 성장 반영과 **같은 transaction**에서 부르고, 앱을 열 때 `settleOnStart`도 한 번 부른다(늦게 들어온 기록·주간 목표). 반영한 기록(`applied`)으로 `giftDays`를 부르고, **선물 시작 = 가입일과 원장 `since` 가운데 늦은 날** 뒤이면서 원장에 없는 날을 고른다. 주간 선물은 주간 목표(`goals`의 그 주에 맞는 목표)를 채운 주, `key`는 그 주 월요일, 그 주 일요일 자리에서 연다. 모두 날짜 순서로 `rollGift({ userId, kind, key, grades, pity })`. `pity`는 원장의 마지막 값, `grades`는 칸마다 가진 가장 높은 등급(`gradesOf`), `userId`는 처음 한 번 만드는 `profile.userId`.
- **넣는 곳**: 장비 → `inventory`에 `{ id: 'gift-<kind>-<key>[-n]', from: 바탕 장비 id, slot, grade, quality, stat, bonus, name, source: 'gift', gift: { kind, key } }`. `ctx.ownedItems()`가 `from`의 그림·칸을 빌려 합치므로(`resolveOwned`) 꾸미기에서 같은 칸 장비와 바꿔 끼고, 대결의 `gearBonus`에 `bonus`가 그대로 들어간다. 캐릭터를 그릴 때는 `appearance.shownCharacter`가 `from`으로 바꿔 넘긴다. 겉모습 조각 → `catalog.GIFT_LOOKS`(`source: 'gift'`, `rarity`, `secret`: 가졌을 때만 꾸미기에 보임, 상점에 없음)에서 가지지 않은 것 가운데 이용자 번호·날짜로 하나. 다 가졌으면 땀방울 5. 땀방울 → `wallet.earnGift`(대결 몫 칸, 보유 상한 없음, 달리기 땀방울 누적에는 안 넣음). **겹친 선물 장비**(2026-12-12): 칸·등급·능력치가 같은 선물 장비(`source: 'gift'`)는 가장 좋은 하나만 남기고 나머지는 받는 순간 땀방울 5(`GEAR_DUPLICATE_SWEAT`). 끼고 있던 것보다 좋은 것이 오면 갈아 낀다. 땀방울로 바꾼 선물 id는 `store 'giftGearConverted'`에 남겨 두 번 주지 않는다. 처음 지급·주간 목표 장비는 건드리지 않는다. 저장 4판이 옛 가방을 한 번 정리하고 `app.bagTidy`를 남긴다(홈이 한 번 알린다).
- **원장 줄**에는 화면용 칸이 더 붙는다: `items[i]`의 `itemId`·`name`·`first`(처음 얻은 종류)·`added`(실제로 들어간 땀방울)·`converted`, 줄의 `odds`(그 선물을 열 때의 실제 확률). `gifts.seen`은 건네받아 본 선물 id(`kind:key`) — `gifts.unseen`·`markSeen`. 받은 것은 잠글 때 이미 들어가 있고, 본 표시는 보여 주기만 한다.
- **화면** `screens/gift-sheet.js`(+`.css`): `ctx.openGifts(entries?)` 건네받는 창(리본을 한 번 눌러 풂, 품질 표지 크게·숫자 작게, "처음", "확률 보기"), `ctx.giftCard({ weekFull })` 결과·홈에 끼우는 카드. 달리기 결과(`app/run/index.js`의 성장 카드)와 홈(`다음 한 걸음` 아래)에 있다. `ctx.applyRun`의 결과에 `gifts`(새로 잠근 줄)와 `giftWeekFull`(이번 주 선물을 다 받은 날)이 더해졌다.
- **문구는 `core/gift-copy.js` 한 곳**(`ctx.giftCopy`). 다시 굴리기·광고·구매·선물하기·거래 안내는 없고, "이번 주 선물은 다 받았어요"에 상점 안내가 없다.
- 시험 `app/core/test/gifts.test.js`.

## 18. 아직 보여 주지 않은 승급 (2026-11-20, 본기지 결정)

- 달리기를 여러 건 반영한 뒤 대결 화면을 열어도 승급을 놓치지 않고 **한 번에 모아** 보여 준다. 저장 `store 'ladder'` = `{ seen: { cell, league } }` — 마지막으로 축하를 보여 준 "내 리그" 칸(`engine.cellOf(body.peakPower)`, 내려가지 않음). 도우미 `core/ladder-seen.js`.
- 기록을 반영할 때는 `seen`을 덮어쓰지 않는다. 처음 한 번(없을 때)만 반영 전 칸으로 적고(`ctx.applyRun`), 앱을 열 때 없으면 지금 칸으로 적는다(옛 자료에 지난 승급을 몰아 보이지 않게).
- **`ctx.promotion.pending()`** → `{ from, to, league: to, leagueUp, steps } | null`(`from`·`to`는 `engine.leagueOf` 모양, 화면은 `labels.leagueLabel(from) + ' → ' + leagueLabel(to)`). **`ctx.promotion.acknowledge()`** — 축하를 보여 준 뒤에만 부른다. 대결 출전 화면은 `app/game/lib/data.js` `takePromotion(ctx)`가 꺼내고 바로 확인 처리한다(한 번만). 예전 키 `battlePromotionSeen`은 쓰지 않는다.

## 19. 자료 옮기기 (2026-11-20)

- 설정 → 자료 옮기기 → 백업 파일 만들기에서 `runee-백업-YYYY-MM-DD.json`을 내려받는다. 설정 또는 처음 설정 첫 화면의 백업 불러오기에서 파일을 고르고, 내용을 확인한 뒤 ‘바꾸기’를 누른다.
- `core/backup.js`의 `makeBackup(store, { includeRoute, now })`는 `{ format: 'runee-backup', storeVersion, createdAt, appVersion, data }`를 만든다. `data`에는 `store.keys()`의 모든 값이 들어간다. 기본은 각 기록의 `route`를 `null`로 둔다. ‘경로도 포함’을 켜면 좌표까지 담긴다. 보관 범위는 앱 store이며 지도 캐시와 이전에 내려받은 인증 파일은 각 기기에 남는다.
- `readBackup(json)`은 백업 형식과 저장 판을 확인한다. `ctx.restoreBackup(backup)`은 파일에 없는 현재 키를 지우고, 옛 판을 옮기거나 앱 시작 때와 같은 함수로 몸을 다시 계산해 한 번에 저장한다. 선물 원장·배지·대회 기록장·지갑은 백업 값을 적용한다. 추가 store 키는 없다.
- 기본 백업은 좌표를 빼고 성장에 쓴 구간별 시간과 거리만 기록의 `pace`에 남긴다. 복원해도 지도·인증에는 길이 없다. 이 값이 없는 옛 백업은 남은 총 시간과 거리로 다시 계산하므로 성장 결과가 달라질 수 있다.

## 20. 사람 시험 전 묶음 가 (2026-11-21)

- **내려받기**: `core/save-json.js` `saveJson(name, json, { title })` — 폰 앱이면 공유 창(`native.saveFile`), 웹이면 `<a download>`. 설정의 백업·기록 요약·문제 보내기가 쓴다. 백업 불러오기의 파일 고르기는 폰 앱에서 `accept='*/*'`(안드로이드 파일 선택기가 .json을 못 알아보는 기기 대비, 내용은 `readBackup`이 검사).
- **같은 달리기 합치기** `core/run-merge.js`: 시간이 겹친 기록(짧은 쪽의 50% 이상)을 하나로 합친다. 둘 다 달린 길이 있으면(앱 GPS·GPX 끼리) 합치지 않는다. 남기는 순서: 달린 길 있음 → 기록 방식(직접>자동>모름>손 입력) → 더 긴 쪽 → 이미 반영한 쪽. 진 기록은 `runs`에서 빠지고 store 새 키 `mergedRuns: [{ id, into }]`(최근 500개)에 남아 다시 가져와도 되살아나지 않는다. 남긴 기록에 `mergedFrom: [{ id, source, sourceName, recordingMethod }]`(기록장이 "같은 달리기로 합쳤어요"). `health-import.mergeRuns`·`run/lib/geo.js addRunOnce`가 저장하면서, 앱을 열 때 `consolidateStore`가 합친다(옛 자료 바로잡기).
- **오류 모음** `core/error-log.js`: 전역 오류·약속 거부·`ctx.reportError(error, where)`를 localStorage `runee.errors`(store와 따로, 최근 200개·약 120KB)에 둔다. **진단 파일** `core/diagnostics.js`(설정 > 문제 보내기): 빌드·기종·안드로이드·웹뷰 버전·화면 크기·최근 오류 50개·헬스 가져오기 요약(개수·기록 방식별·출처별). 건강 기록 내용·달린 길·이름은 넣지 않는다.
- **빌드 번호** `core/build-info.js`: `mobile/scripts/build-debug.mjs`가 빌드마다 `versionCode`(1970년부터 지난 분)·`versionName`(`0.1.YYYYMMDD`)·시각을 gradle과 `app/build-info.json`(앱 파일 안에만 생김)에 넣는다. 웹은 파일이 없어 "웹 판".
- **저장 한도** `core/store.js`: `store.usage()`(글자 수·한도 5백만 대비)와 한도 초과 시 `runee:storage-full` 알림(앱이 안내 토스트). 달린 길은 점이 200개를 넘으면 `run/lib/route-slim.js`로 줄여 저장(소수 6자리 + 오차 2m 이내 점 빼기, 시작·끝·시각·구간 끊김 유지).
- **저장 칸 나누기(2026-12-13)** `core/store.js`: 키마다 칸 하나(`runee.v2.k.<키>~<꼬리표>`), 달린 길은 시작한 달마다 칸 하나(`runee.v2.r.<YYYY-MM>~<꼬리표>`, 이름표를 한 번만 적어 약 40% 작게), 목차 `runee.v2.head`. 바뀐 칸만 새 꼬리표로 쓰고 목차를 마지막에 한 번 바꾼다(실패하면 앞 자료 그대로). `store.get('runs')`의 `route`는 얼린 배열(고칠 수 없음)이라 고치려면 새 배열을 만든다. 옛 형식(`runee.v1.__transaction`)은 처음 열 때 한 번 옮기고 같은지 확인한 뒤 지운다(실패하면 옛 형식으로 계속). 엔진은 날마다 센 값을 쌓아 두므로 앱 쪽 엔진 기억(`engine-memo.js`)은 걷어 냈다. 결과 [`briefs/개발-오래쓴사람-속도-결과.md`](../briefs/개발-오래쓴사람-속도-결과.md).

## 21. 가져오기 한 장 요약·GIF 속도·웹 빌드 정보 (2026-11-21)

- **지난 기록 한 장 요약**: 홈에 반영 전 기록이 2개 이상이면 단추가 "지난 기록 N개 성장에 반영하기" 하나가 되고, 누르면 오래된 기록부터 차례로 반영한 뒤 **창을 한 번만** 띄운다(기간, 능력치별 오른 양 합계, 기본기·폼 변화, 단계·승급 하나, 직접 입력·합친 기록 수, 한도에 닿은 날이 있으면 `SAVED` 문장, 효과음·진동 한 번). 기록이 1개면 예전 창 그대로. 합계 계산은 `core/growth-batch.js`(`summarizeBatch`, node 시험 `core/test/growth-batch.test.js`), 창은 `screens/home.js`의 `applyBatch`. 처음 설정 뒤 헬스 커넥트 가져오기(`importHealthRuns`)는 지금처럼 창 없이 조용히 반영한다.
- **인증 GIF**: 색 줄이기·압축(`run/lib/gif.js`)을 Web Worker(`run/lib/gif-worker.js`, 포장 `gif-async.js`)에서 한다. Worker가 없으면(시험·옛 환경) 같은 줄기 인코더로 물러난다. 기본값은 너비 540·초당 10장(전 12장). 가만히 있는 구간(출발 전·"완주!"·마지막 장면이 다 나온 뒤)은 `card.js` `frameKey`가 같은 이름을 주어 한 번만 그리고 보여 주는 시간만 늘린다. GIF를 만드는 동안만 배경 원본을 CPU 쪽 캔버스에 둔다(`useCpuLayers`). 진행 %는 기존 그대로.
- **웹 빌드 정보**: `app/build-info.js`(웹 기본 `export default null`)를 `core/build-info.js`가 불러온다. 폰 앱 빌드(`mobile/scripts/build-debug.mjs`)는 `mobile/www/app/build-info.js`만 빌드 번호가 든 모듈로 바꾼다. 개발 서버 콘솔의 404가 없어졌다(`tools/smoke/lib.mjs`의 예외도 지움).
- `tools/smoke/perf.mjs`: `--gif-only`(GIF만 빠르게), `--save-gif <이름>`(만든 GIF 저장), `--profile`(함수별 시간). GIF 단계별 시간은 `window.__runeeProfile = true`일 때 `window.__runeeGifTimings`에 남는다.

## 22. 지난 기록은 성장에 넣지 않고 기준으로만 (2026-11-22 사용자 결정, 엔진 2.9)

- **규칙**: 성장은 가입한 뒤(store `profile.joinedAt`)에 달린 기록으로만 쌓는다. 가입 전에 시작한 달리기는 `past: true`가 붙고 `applied`가 되지 않는다. 성장·땀방울·완주 선물·배지·메달·목표·펫 만남·도장 어디에도 세지 않고, "내 평소 달리기"(강도와 알림의 기준)로만 쓴다.
- **`core/past-runs.js`**: `markPastRuns(store)`(가입 시각에 맞춰 `past`를 붙이거나 떼고, 가입 전 기록의 반영 표시·변화 기록을 걷는다. 앱을 열 때·백업을 불러올 때·처음 설정을 마칠 때·가져올 때 돈다), `startedBeforeJoin`, `baselineOf(store, engine)`(계산 모듈의 `baselineFrom`).
- **`core/run-eligibility.js`**: `isRecordedRun`은 가입 전 기록을 뺀다. `isWaitingRun`(반영할 수 있는 기록), `engineRuns(runs)`(**계산 모듈에 넘길 기록 = 반영한 기록 + 가입 전 기록**. 가입 전 기록을 빼고 넘기면 내 기준이 사라진다). 계산 모듈을 부르는 곳은 `ctx.engineOptions()`(이제 `profile.joinedAt`이 들어 있다)와 `engineRuns`를 함께 쓴다.
- **가져오기**(`core/health-import.js`): 읽는 범위는 가입한 뒤 전부 + 그 앞 8주(`importWeeks`). 기준으로 삼을 기록이 셋이 안 되면 지난 1년까지 한 번 넓혀 읽는다. 결과에 `past`(가입 전 기록 수)·`baseline`(평소 달리기)이 붙는다. 처음 설정 중에 읽은 기록은 모두 가입 전의 것이다.
- **화면**: 처음 설정의 "지난 8주 기록 가져오기" → "평소 달리기 수준 알아보기"(읽은 기록 수·기간·평소 속도·한 번에 달린 시간, "지난 기록은 성장에 넣지 않고 내 기준으로만 써요"). 가입한 뒤의 단추는 "달린 기록 가져오기". 홈의 한꺼번에 반영 단추는 "달린 기록 N개 성장에 반영하기"("지난 기록"은 가입 전 기록을 가리키는 말이 됐다). 기록장의 가입 전 기록은 "가입 전 기록 · 내 기준으로만" 표시만 있고 반영 단추가 없다.
- **옛 자료**: 지난 기록이 성장에 들어가 있던 자료는 앱을 열 때(`rebuildStoredBody`) 바로잡힌다. 이미 받은 땀방울·선물은 되돌리지 않는다.
- **출처 이름**: `mobile/patches/HealthManager.kt`가 운동 기록의 `sourceId`(기록한 앱의 패키지 이름)·`sourceName`(그 앱의 이름, 못 찾으면 패키지 이름)·`device`(기기 이름)를 따로 싣는다. 앱의 기록에도 `sourceId`·`device`가 들어간다. 앱 코드에는 다른 회사의 앱 이름 표를 두지 않는다(문구 검사).
- 시험: `core/test/past-runs.test.js`, `engine/test/joined.test.js`, `tools/smoke/flow-native.mjs`(처음 설정에서 읽은 기록이 기준으로만 들어오는지 → 가입 두 달 뒤를 흉내 내 한 장 요약).

## 23. 외형 9단계 — 보이는 단계·쌓은 단계 (2026-12-09, 개발 방)

결정 [`briefs/결정-2026-12-09-몸9단계.md`](../briefs/결정-2026-12-09-몸9단계.md), 결과 [`briefs/개발-몸9단계-결과.md`](../briefs/개발-몸9단계-결과.md). 엔진 쪽 식은 [`engine/README.md`](../engine/README.md) 2절.

- **단계는 1~9다.** 문턱(쌓은 기본기 평균) 0.01·2·5·8·12·16·22·30. 가입 뒤 처음 10분 이상 달린 날 바로 2단계, 그 전에는 기본기가 쌓여도 1단계(엔진 3.1 `body.stamped`). 이름 9개는 `copy/terms.js` `STAGES`.
- **두 가지 단계**
  - **쌓은 단계** `engine.stageOf(body)` · `growthProfile.builtStageWithFloor`: 줄지 않는다. 기념품·배지(레이스 킷 7단계, 레이스 기념 패치 9단계)의 기준.
  - **보이는 단계** `body.visibleStage` · `growthProfile.stageWithFloor` = `character.stage`: 그림과 이름에 쓴다. 마지막 10분 이상 달린 날 뒤 28일은 그대로, 그 뒤 21일마다 한 단계 내려가고, 다시 달린 날 바로 한 단계 + 3배 빠르게 되찾는다. 내려갔다는 알림·빨간 표시는 없다(쉬는 동안 "쉬는 중이에요. 다시 달리면 빨리 돌아와요" 한 줄).
  - `ctx.applyRun` 결과의 `stageUp`은 `{ from, to, first? }`(처음 보는 단계) 또는 `{ from, to, back: true }`(쉬었다 되찾음), `look`은 다음 모습까지 `{ stage, next, toNext, fraction, resting, rate, runs }`(`growthProfile.lookNext`).
- **`core/stage9.js`**: 단계 수·문턱, 옛 5단계 값 옮기기 표. 저장 3판(`migrate.js` `STORE_VERSION` 3)에서 `character.stage`·`stageFloor`·지난 `history`의 단계 오름은 `STAGE_FROM_OLD`(1·3·5·7·9)로, 내 모습 고정 `lockStage`·친구 사본은 그림이 가장 닮은 `LOOK_FROM_OLD`(1·2·4·6·9)로 옮긴다. 내려가는 사람은 없다.
- **`character/stage-art.js`**: 단계 → 그림 이름 토막. `ART_LEVELS = 9`이면 `L1`~`L9`(그림 이름 `<인물>-L<n>-<자세>[-옷][-mask|-cloth|-zone|-s|-glasses].webp`, 자료 `whole-*.js`의 키도 같은 꼴). 그림 방의 9단계 그림(`art/몸9단계/out`)을 넣었다. 그림 이름을 코드에 직접 쓰지 말고 `wholeId`·`wholeSrc`·`artToken`을 거친다.
- **달리기 컷**: 모든 단계(L1~L9)가 세 컷(첫 → 가운데 → 둘째 → 가운데)으로 달린다. 사이 단계 L2~L8의 반대 걸음 컷(run2)은 12-09에 팔 잔상 때문에 `RUN2_OFF`로 뺐다가, 12-10에 그림 방이 팔 자세 묶음 안에서 다시 계산한 그림(120칸 × 6종)과 숫자 표를 넣고 `RUN2_OFF`를 지웠다(`briefs/그림-run2-다시-결과.md`). 달리기 화면·인증 카드·영상·대결 화면 모두 `character/run-cuts.js` 목록(`hasCutId` → `runCutsOf`·`runFrames`)을 거친다.
- **친구 코드**: `g`(옛 판이 읽는 그림 1~5)와 `l`(9단계)을 함께 싣는다. 읽을 때 `l`이 먼저.
- **화면**: 첫 2단계는 결과 창에 "처음 ↔ 지금" 겹쳐 밀기 비교(`run/lib/look-compare.js`)와 다음 모습 미리보기·"오늘 같은 달리기로 약 N번". 10분이 안 된 첫 달리기는 "10분 넘게 달린 날, 처음으로 모습이 바뀌어요" 한 줄(`firstLookLine`). 성장 화면에 "다음 모습까지" 칸.
- 시험: `app/core/test/body9.test.js`, `run-motion.test.js`(run2 규칙), 엔진 `engine/test/body9.test.js`. 화면 확인 `node tools/smoke/body9.mjs`, 컷 모음 `node tools/smoke/body9-cuts.mjs`.

## 24. 몸 꾸러미 — 높은 단계(L4~L9) 기본 반팔 그림을 앱 밖에서 받기 (2026-12-10, 개발 방)

지시 [`briefs/개발-run2넣기-몸꾸러미.md`](../briefs/개발-run2넣기-몸꾸러미.md), 결과 [`briefs/개발-run2넣기-몸꾸러미-결과.md`](../briefs/개발-run2넣기-몸꾸러미-결과.md). 사이 단계 그림이 APK를 키워서, 인물마다 L4~L9 기본 반팔 그림(144장)을 파일 하나로 묶어 저장소에서 받는다.

- **켜짐**: `character/pack-config.js`의 `BODY_PACKED`가 `true`일 때만. 소스는 늘 `false`(그림이 앱 안에 다 있음). `mobile/scripts/sync-web.mjs`가 저장소 주소가 있는 빌드의 복사본에서만 `true`로 바꾸고 L4~L9 그림을 APK에서 뺀다. 시험은 `window.RUNEE_BODY_PACKED`로 켠다.
- **형식**: `character/body-pack.js` — `RNBODY1\n` + 머리 길이(u32) + 머리 글(JSON: id·v·그림 목록 이름/길이/SHA-256) + 그림 바이트 이어 붙임. 저장소에는 `v1/<인물>.body/<v>/pack.body` 한 개, `packs.json` 칸은 `{ v, bytes, count, list(파일 전체 SHA-256), format:'body' }`. 옷·머리 꾸러미 형식은 그대로(옛 앱은 이 칸을 찾지 않는다).
- **받기**: `character/packs.js` `ensureBody(person, { needNow })`. 파일 하나 받기 → 전체 해시 → 그림마다 해시 확인하며 기기 폴더에 풀기 → 한꺼번에 바꾸기. 앱을 열 때·인물/단계가 바뀔 때·연결이 돌아올 때 `core/app.js` `startBodyPacks`가 조용히 받는다(묻는 창 없음). 이미 4단계 이상이면 바로, 아니면 모바일 데이터일 때만 와이파이를 기다린다.
- **못 받았을 때**: `bodyArtStage`가 가진 가장 가까운 아래 단계(최소 L3)로 그린다(`character/whole.js` `wholeId`). 그림은 깨지지 않고, 성장 화면·결과 창·단계 오름 연출에 안내 한 줄과 "다시 받기"(`run/lib/body-notice.js`)가 뜬다. 능력치·대결·기록은 영향 없다. 처음 설정의 "다 큰 모습" 예시는 못 받았으면 3단계까지.
- **설정 > 받은 그림 자료**(`screens/pack-settings.js`): 받은 사실·크기·다시 받기.
- 시험: `app/core/test/body-pack.test.js`, 폰 흉내 `node tools/smoke/body-pack.mjs`(① 새로 깔고 받기 ② 인터넷 없이 L5 → L3 + 안내 ③ 받은 뒤 L5). 꾸러미 만들기는 `node mobile/scripts/make-packs.mjs`.
- **자동 받기 끄기(2026-12-10 사용자 결정 A안)**: 설정 > 받은 그림 자료의 "새 모습 그림 자동으로 받기"(`settings.bodyPackAuto`, 기본 켜짐, 백업·복원에 함께 들어간다). 끄면 `ensureBody`가 받지 않고(`reason: 'off'`, 요청 0), 안내 한 줄은 "새 모습 그림을 받지 않았어요" + "다시 받기"가 된다. **이용자가 직접 누른 받기**(`ensureBody(person, { manual: true })`: 설정의 "받기", 안내의 "다시 받기")는 꺼져 있어도 그 한 번만 받고 설정은 꺼진 채 그대로다. 자동으로 부르는 쪽(앱을 열 때·인물/단계 바뀔 때·연결 돌아올 때·안내가 열릴 때)은 `manual`을 주지 않는다. 설정 값은 `app.js`가 `packs.setBodyAutoSource`로 읽게 건다(첫 화면 전). 근거: 처리방침이 Cloudflare 그림 받기를 이용자가 끌 수 있게 적는 것과 앱을 맞추려고(`법무/게시판-개인정보처리방침.md` 1-2·4장).
- **L9 서기는 앱 안(처음 설정 "다 큰 모습" 예시용)**: 인물마다 `L9-stand`의 `-s`(예시가 52px로 그리는 작은 그림)·`-mask`·`-cloth`·`-zone`·`-glasses` 5장(32명 160장)을 앱 안에 남기고 몸 꾸러미(인물당 139장)에서 뺐다. 큰 본 그림 `L9-stand.webp`는 예시가 쓰지 않아 꾸러미에 둔다(`pack-files.js` `PREVIEW_RE`). **미리보기에만** 쓴다: 처음 설정 예시가 `{ ...draft, stage: 9, artPreview: true }`로 그리면 `resolve`가 `wholeId(…, preview)`로 L9 서기를 고른다(`packs.bodyArtStage(person, stage, pose, preview)`). 내 러너 본 그림(홈·결과·달리기)은 `artPreview` 없이 늘 위 규칙(꾸러미를 받기 전까지 L3)이고, 달리기 컷·9단계 아닌 단계는 미리보기여도 L3다(서기와 달리기 단계가 섞이지 않게).
- **성장 화면의 미리보기(2026-12-10, 출시 다듬기 3)**: 그림이 이 폰에 없는 단계(꾸러미를 못 받은 4~9단계)는 다른 단계(L3) 그림으로 대신하지 않는다. "다음 모습" 미리보기는 흐린 점선 자리 + "새 모습 그림을 받으면 보여요." + "받기", "내 모습 고정"은 그 단계 칸을 막고(`disabled`) 같은 안내 + "받기". "받기"는 이용자가 누른 것이라 `ensureBody(person, { needNow: true, manual: true })`: 자동 받기가 꺼져 있어도 그 한 번은 받고 설정은 그대로. 받으면 칸이 바로 바뀐다(`run/lib/body-notice.js`의 `newLookGap`·`lookGetBox`, `screens/growth.js`). 다음 모습이 9단계면 앱 안의 L9 서기 그림(`artPreview`)으로 그려 흐린 자리가 없다. 이미 그 단계로 고정해 둔 사람은 고정을 풀지 않고(가장 가까운 단계 그림 + 안내 한 줄) 그대로다.
- **정식 판 리허설(2026-12-10)**: `node tools/smoke/run.mjs --native --width 412 --edition public`, `node tools/smoke/body-pack.mjs --edition public`, `node tools/smoke/public-sweep.mjs`(화면마다 "준비 중"류 글과 막힌 단추를 센다). `--edition public`은 앱이 읽는 `core/tester-edition.js`(TESTER_EDITION=false)와 `core/release-flag.js`(RELEASE=true)만 크롬 요청 가로채기로 바꿔 `build-release.mjs`가 복사본에 쓰는 값과 같게 만든다(원본 파일은 그대로).
- **빌드 정리**: `node mobile/scripts/clean-build.mjs`(기본은 목록만, `--yes`일 때만 지움. `mobile/www`·`android/app/build`·`android/build`·`out/pages`·`out/*.apk`·`out/*.aab`. **`out/packs`·`out/maps`·로그는 지우지 않음**). 시험 `app/core/test/clean-build.test.js`. 절차는 `mobile/꾸러미-저장소-올리기.md` 8장.
