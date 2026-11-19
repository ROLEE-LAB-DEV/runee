# runee 계산 모듈 `engine/` — 다른 방이 부르는 법 (v1 약속, 2026-11-18 게임 방)

달린 기록을 능력치로 바꾸는 **성장 계산**과 키운 캐릭터끼리 겨루는 **캐릭터 대결 계산**을 담은 자바스크립트 모듈이다. 브라우저(ES 모듈)와 node 24에서 **같은 파일**을 그대로 쓴다. 바깥 패키지·빌드 단계가 없다.

- 성장 계산과 기록 중 판정용 `checkRun`을 모두 `engine/index.js`에서 가져온다.
- 성장 곡선은 `design/A3-성장곡선.md`를 따른다. 주간 정산과 대결은 `design/A2-게임규칙.md`를 따른다.
- 옛 TypeScript 판(`legacy-ts/`)은 기록으로 남긴 것이다. 합산 대회 계산은 새 판에서 뺐다.

```js
// app/game/index.js 같은 곳에서
import * as engine from '../../engine/index.js';
// node에서
import * as engine from './engine/index.js';
```

## 0. 공통

```js
engine.VERSION                 // 'runee-engine/1.8' — 결과 자료에 함께 저장한다
engine.STAT_KEYS               // ['cardio', 'tempo', 'endurance', 'sprint', 'legs']
engine.STAT_LABELS             // { cardio: '심폐력', tempo: '지속력', endurance: '지구력', sprint: '스퍼트', legs: '각력' }
engine.STRATEGIES              // [{ id: 'front', label: '선행', hint: '...' }, { id: 'even', label: '균형', ... }, { id: 'closer', label: '추입', ... }]
engine.COURSES                 // [{ id: 'river-5k', name: '강변 5km', distanceM: 5000, kind: 'flat', hint: '...' }, ...]
engine.GEAR_CAP                // { total: 2, perStat: 1 } — 장비 보정 상한
```

- **능력치 객체**는 늘 `{ cardio, tempo, endurance, sprint, legs }` 다섯 키의 숫자다.
- 모든 함수는 **입력을 바꾸지 않고** 새 객체를 돌려준다. 같은 입력이면 같은 출력이다(시계·`Math.random`을 쓰지 않는다. 날짜가 필요하면 `now`를 받는다).
- 잘못된 입력은 `RangeError`를 던진다. 메시지는 개발자용 영어다.

## 1. 성장 — `applyRun`, `checkRun`, `rebuildBody`, `growthBattery`, `weeklyStreak`

### `engine.applyRun(body, run, recentRuns, options?)`

달린 기록 하나를 몸에 반영한다. 오늘의 훈련 방이 기록을 가져온 직후에 부른다.

| 입력 | 모양 |
|---|---|
| `body` | store `'body'`의 값(없으면 `engine.newBody()`). 비교 기준으로만 쓴다 |
| `run` | store `'runs'`의 기록 하나(`app/README.md` 4번). 쓰는 칸은 `id`, `startedAt`, `durationSec`, `distanceM`, `zones`, `source`, `activity`, `climbM`, `route`다. `climbM`이 없으면 `elevGainM`을 읽는다. |
| `recentRuns` | store `'runs'`에 **이미 있는 기록 전체**(이번 `run`이 들어 있어도 된다. `id`가 같으면 한 번만 센다) |
| `options.now` | 계산 기준 시각(ISO 문자열). 없으면 `run`이 끝난 시각 |

돌려주는 것:

```js
{
  body: { mastery: {...}, training: {...}, condition: 50, stage: 1, asOf: '2026-11-18', version: 'runee-body/1' },
  gains: { cardio: 0.4, tempo: 0.3, endurance: 0.6, sprint: 0.1, legs: 0.2 },  // 화면 능력치의 변화
  recognized: { minutes: 32.1, load: 64.2, ratio: 0.7 },  // 인정된 시간·부하, 원부하 대비 비율(0~1)
  capped: { day: true, week: false, distance: false, duplicate: false, manual: false,
            dayCap: false, soft: 0.2 },
  reasons: [{ code: 'early-cardio', text: '앞부분에서 심폐력이 자랐어요.' }], // 이번 기록에 맞는 문장 1~3개
  notices: [{ level: 1, code: 'daily_time_soft', key: 'growth-enough',
              text: '오늘 성장은 충분히 쌓였어요. 이 뒤로는 조금씩만 더해져요. 달린 기록과 인증은 그대로 저장돼요.',
              values: { usualMinutes: 30, todayMinutes: 48, ratio: 1.6, battery: 58 } }],
  curve: { usualMinutes: 30, todayMinutes: 48, warmupMinutes: 6, softFrom: 30,
           dayCapHit: false, perMinute: [0.6, 0.6666666666666666, /* … */],
           battery: { before: 100, after: 58, fullMinutesLeft: 0, floor: 10, step: 3 } },
  rewards: { sweat: 19 },                                   // 땀방울. wallet에 더하는 것은 부른 쪽이 한다
  stageUp: false                                            // 이번 기록으로 외형 단계가 올랐는지
}
```

- 몸은 **기록 전체로 다시 계산**한다. 늦게 도착한 기록, 순서가 뒤바뀐 기록도 같은 결과가 된다.
- `run.source === 'manual'`(직접 입력)은 성장에 쓰지 않는다(`capped.manual: true`, `gains`는 모두 0).
- `run.zones`는 강도 구간별 분 `[z1, z2, z3, z4, z5]`(또는 `{ z1, ..., z5 }`)이다. 합이 기록 시간보다 길면 비율을 유지해 줄인다. 심박이 비어 있는 시간은 속도로 추정한다.
- 시간이 0 이하인 기록은 성장과 땀방울에 쓰지 않는다. 시각을 지정하면 그때까지 끝난 기록만 센다.
- 날짜는 **한국 시간 기준 시작 시각의 날짜**다. 자정을 넘긴 달리기도 시작한 날의 한도로 센다.
- 화면 능력치 = `10 + mastery + training`. 숙련(mastery)은 줄지 않고, 단련(training)은 쉬면 천천히 준다.
- `capped.day`는 이번 기록의 성장에 하루 누적 곡선이 적용됐는지, `soft`는 그 곡선만으로 줄어든 부하 비율(0~1)이다. `dayCap`은 이번 달리기까지 그날 경험치가 능력치당 57.9점 또는 합계 190점에 닿았는지다. 분마다 남은 몫만 더한다. 한 능력치가 차면 그 능력치만 멈추고, 합계가 차면 모두 멈춘다. `distance`는 그날 거리가 최근 최장의 1.3배 이상인지다. 거리로 성장량을 깎던 규칙은 알림으로 바뀌었다.
- `notices`는 높은 단계부터 돌려준다. `stat-cap`은 능력치 한도이며 `values.stat`에 능력치 키가 들어간다. `day-cap`은 하루 합계 한도다. 최근 기록이 없는 첫 달리기에는 `first-record`를 돌려준다. 한 단계에 여러 조건이 맞으면 각 알림을 돌려준다. `code`로 같은 알림을 구분하고 `key`로 화면 문구를 찾는다. `text`는 화면에 쓸 문장이고 `values.battery`는 그때의 배터리 퍼센트다. 화면에서 같은 알림을 한 번만 띄우려면 `code`를 기억한다.
- `stat-cap`, `day-cap`, `growth-enough` 문구는 “달린 기록과 인증은 그대로 저장돼요.”로 끝난다.
- 최근 30일 중 달린 시간이 10분 이상인 날을 최근부터 최대 10일 골라 하루 달린 시간의 가운데 값을 구한다. 성장용 T는 20~60분, 알림용 T는 최소 20분이다. 해당하는 날이 3일 미만이면 계산에 30분을 쓰고 2배·3배 시간 알림은 생략한다. 거리도 실제 최근 30일 이력이 있을 때만 비교한다.
- 기준 속도는 10분 이상인 달리기 기록으로 정한다. 6.0m/s 초과는 항상 확인하고, 기준 속도의 1.5배 초과는 기준에 쓰인 기록이 5건 이상일 때만 확인한다. 경로가 있으면 이웃한 두 점 사이가 10m/s를 넘는 구간의 거리를 빼고 1km 구간을 만든다.
- `curve.todayMinutes`는 이번 달리기까지 같은 날의 누적 시간이다. `softFrom`은 하루 곡선이 줄기 시작하는 평소 시간이고 `warmupMinutes`는 이어 달리기를 합친 뒤에도 한 번만 적용되는 준비 시간이다. `perMinute`는 넘긴 기록의 첫 240분까지만 담는다. 각 값은 준비·하루 누적·넘침·연속 고강도를 곱한 배율이며, 마지막 분이 짧아도 배율을 그대로 표시한다. 걷거나 속도가 튄 분은 0이다. 하루·주간 상한 적용 후 인정량은 `recognized`에서 본다.
- `activity: 'walk'`는 속도와 관계없이 기록 전체를 걸음으로 본다. 하루 누적 시간에만 더하며 준비 구간, 평소 시간 T, 기준 속도, 성장과 땀방울에서 뺀다. `applyRun().reasons`에 `activity-walk`와 “걷기 기록이라 성장에 넣지 않았어요. 기록은 그대로 저장돼요.”가 들어간다.
- `activity: 'run'`은 기록 전체의 평균 속도가 1.4m/s 미만이어도 달리기로 본다. 시간 자료가 있는 1km 구간과 마지막 남은 구간은 각각 1.4m/s 미만이면 성장에서 뺀다. 속도가 튀는 기록이나 구간의 판정도 그대로다. `activity`가 없으면 기존 속도 규칙을 쓴다.
- `curve.battery`의 `before`, `after`는 그 기록의 시작과 끝에서 하루 누적 곡선을 퍼센트로 반올림한 값이다. `fullMinutesLeft`는 기록이 끝난 뒤 평소 시간까지 남은 분(최소 0)이다. `floor`는 10이며 `step`은 기록 뒤 표시할 칸 수다(4칸 76~100%, 3칸 51~75%, 2칸 26~50%, 1칸 10~25%).

### `checkRun(partialRun, recentRuns, options?)` → `{ notices, curve }`

기록 중인 화면은 공용 입구에서 `checkRun`을 가져온다.

```js
import { checkRun } from '../../engine/index.js';

const { notices, curve } = checkRun({ id, startedAt, durationSec, distanceM, route }, recentRuns, { now });
```

진행 중인 기록의 `durationSec`, `distanceM`, `route`를 그때까지의 값으로 넘긴다. 경로의 `t`는 시작부터 흐른 초다. `recentRuns`에는 이미 끝난 기록을 넣는다. `now`를 주면 그때까지 끝난 기록과 그때까지 쌓인 진행 기록으로 판정한다. 같은 입력을 `applyRun`에 넘기면 같은 알림과 그래프 값을 돌려준다.

### `engine.growthBattery(runs, { now })`

홈에서 오늘 성장 배터리를 보여 줄 때 쓴다. `runs`는 저장된 기록 전체, `now`는 ISO 시각 또는 한국 날짜다.

```js
{ percent: 65, step: 3, fullMinutesLeft: 0, usualMinutes: 30, todayMinutes: 45,
  dayCapHit: false, resetsAt: '2026-11-18T15:00:00.000Z' }
```

성장 계산과 같은 하루 누적 시간과 평소 시간을 쓴다. `dayCapHit`는 오늘 능력치별 또는 합계 경험치 상한에 닿았는지다. `resetsAt`은 다음 한국 자정을 UTC ISO 시각으로 표시한 값이다. 한국 자정이 되면 배터리는 100%로 돌아오고, 남은 배터리는 이월되지 않는다.

### `engine.weeklyStreak(runs, { now })`

```js
{ current: 2, best: 4, totalWeeks: 8, thisWeekRan: false, weekStart: '2026-11-16' }
```

`weekStart`는 한국 시간 기준 이번 주 월요일 날짜다. 성장에서 인정된 달리기가 하나라도 있으면 달린 주로 센다. 직접 입력, 시간 0, 걸음만 있는 날은 빠진다. `current`는 이어서 달린 주 수다. 이번 주에 아직 안 달렸어도 지난주까지의 기록을 보여 주고, 지난주까지 비었으면 0이다. `best`는 가장 길게 이은 주 수, `totalWeeks`는 달린 주의 누적 수, `thisWeekRan`은 이번 주에 달렸는지다. 입력은 `growthBattery`와 같다.

### `engine.rebuildBody(runs, options?)` → `body`

기록 목록 전체에서 몸을 처음부터 계산한다. 앱을 열 때(쉰 날만큼 단련이 줄어든 값을 보여 주려고), 기록을 지웠을 때 부른다. `options.now`에 ISO 시각을 주면 그때까지 끝난 기록만 센다. 날짜만 주면 한국 시간으로 그날이 끝날 때까지 센다.

### `engine.newBody()` → 아무것도 달리지 않은 몸(모든 값 0, 컨디션 50, 단계 1).

### 인정 부하와 달리기 땀방울

- **하루 인정 부하**는 그날 분마다의 성장량 ℓ을 더해 배율 k(1.05)로 나눈 뒤 그 주의 주간 인정 비율 f를 곱한 값이다. 오르막 보너스는 빼고, 하루 상한에 닿은 분은 남은 몫만 넣으며 이후 분은 뺀다. 화면은 이번 기록에 해당하는 몫을 `applyRun(...).recognized.load`로 받는다.
- **땀방울용 부하**는 같은 계산에서 그날 누적 시간이 평소 시간 T의 1.5배를 넘은 부분을 뺀 값이다. 경계에 걸친 분은 경계까지의 시간만 센다.
- **달리기 땀방울**은 전체 기간 땀방울용 부하의 합에 0.3을 곱해 반올림한 값의 증가분이다. 기록 추가 전후를 각각 반올림해 뺀 뒤 0 이상인 값을 `applyRun(...).rewards.sweat`으로 돌려준다. B2는 이 달리기 땀방울로 재료(÷6)와 펫 친밀도, 문신 조건을 계산한다.

## 2. 외형과 능력치 — `stageOf`, `displayStats`

### `engine.stageOf(body)` → `1 | 2 | 3 | 4 | 5`

숙련 평균이 4·10·20·30에 닿을 때 단계가 오른다. 숙련은 줄지 않으므로 단계도 내려가지 않는다. 체형(`bodyType`)과 관계없이 같은 문턱이다.

### `engine.displayStats(body)` → `{ cardio, tempo, endurance, sprint, legs, average }`

화면에 보일 능력치(장비 보정 없음). 소수 첫째 자리까지 반올림한 값이다. 캐릭터 대결에 넣을 때도 이 값을 쓴다.

### `engine.stageProgress(body)` → `{ stage, average, next, toNext }`

다음 단계 문턱까지 남은 숙련 평균. 성장 화면의 막대에 쓴다(`next`가 `null`이면 마지막 단계).

## 3. 장비 보정 — `gearBonus`, `gearTimeDelta`

### `engine.gearBonus(equippedItems)`

| 입력 | 모양 |
|---|---|
| `equippedItems` | 장착한 아이템의 **배열**(store `'inventory'`의 원소 그대로). `slot`, `bonus`만 쓴다. `null`·`outfit`은 무시 |

```js
{
  total: { cardio: 0, tempo: 1, endurance: 0.5, sprint: 0.5, legs: 0 },   // 실제로 대결에 더해지는 값
  bySlot: { shoes: { tempo: 0.5, sprint: 0.1, ... }, top: {...}, ... },   // 칸별 실제 적용량
  cut: { tempo: 0.2 },                                                     // 상한 때문에 잘린 양(없으면 {})
  sum: 2, cap: { total: 2, perStat: 1 }
}
```

- 상한: **총 +2점, 능력치 하나당 +1점**. 신발 → 의류(`top`) → 액세서리 → 훈장(`medal`) → 문신(`tattoo`) → 기념 장신구(`charm`) → 펫 순서로 더하고, 넘는 몫은 뒤 순서에서 자른다. 같은 칸 안에서는 능력치 순서(`STAT_KEYS`)대로 더한다.
- 꾸미기 화면은 `total`과 `cut`을 그대로 보여 준다("상한 때문에 0.2 덜 적용").

### `engine.gearTimeDelta(stats, items, course)`

전체 `seconds`는 ‘장비를 낀 예상 기록 − 장비를 모두 뺀 예상 기록’이다. 음수면 장비를 낀 쪽이 빠르다. `perItem`의 `seconds`는 ‘그 아이템 하나만 뺀 예상 기록 − 장비를 모두 낀 예상 기록’이다. 상한 때문에 각 아이템의 시간 차이를 더한 값은 전체 효과와 다를 수 있다.

```js
// 장비 카드에서 그 아이템 하나를 빼면 달라지는 예상 기록을 초 단위로 표시
const { seconds, perItem } = engine.gearTimeDelta(stats, equippedItems, 'river-5k');
const cardEffect = perItem.find(({ id }) => id === item.id)?.seconds ?? 0;
// perItem: [{ id: 'shoes-1', slot: 'shoes', seconds: ... }, ...]
```

## 4. 캐릭터 대결 — `battle`과 친구들

### `engine.battle({ entrants, course, seed })`

| 입력 | 모양 |
|---|---|
| `entrants` | 2~9명. `{ id, name, stats, gear?, strategy, condition?, isMe? }`. `stats`는 `displayStats`의 값, `gear`는 장착 아이템 배열(엔진이 `gearBonus`로 상한을 적용한다), `strategy`는 `'front' | 'even' | 'closer'`, `condition`은 30~75(없으면 50) |
| `course` | `COURSES`의 `id` 문자열 또는 그 객체 |
| `seed` | 0 이상의 정수. 같은 씨앗·같은 입력이면 결과가 같다 |

돌려주는 것(**결과 자료**. 서버가 확정한다는 전제로, 화면은 이것을 재생만 한다):

```js
{
  version: 'runee-engine/1.x', seed: 20261118, course: { id, name, distanceM, kind },
  places: [ { rank: 1, id: 'me', name: '새벽바람', timeSec: 1502.31, gapSec: 0, strategy: 'closer' }, ... ],
  withoutGear: { rank: 2, timeSec: 1504.15, gapSec: 1.84 },  // 장비를 모두 뺀 내 기록과 실제 기록의 차이. 장비가 없으면 null
  decisive: { segment: 'final', fromM: 4000, toM: 5000, text: '마지막 1km에서 스퍼트로 두 명을 제쳤어요' },  // 승부가 갈린 구간과 이유 한 줄(내 기준, isMe가 없으면 1위 기준)
  replay: {
    durationSec: 45,                       // 권장 재생 길이
    frames: [ { t: 0..1, distM: [...], order: [...ids], tank: [...0~100] }, ... ],   // 121개(출발~마지막 결승), distM·tank는 entrants 순서
    events: [ { at: 0.82, id: 'me', type: 'kick' | 'pass' | 'blocked' | 'lead' | 'tired' | 'finish', n?, text } ],
    closeFinish: { close: true, ids: ['me', 'rival'], gapSec: 1.2, fromT: 0.88 },
  },
}
```

- 결과(`places`, `decisive`)와 재생(`replay`)은 나뉘어 있다. 저장은 `places`·`decisive`·`seed`·입력만 해도 되고, 재생은 `engine.battle`을 같은 입력으로 다시 부르면 똑같이 나온다.
- `lib/commentary.js`는 추월·선두 교체·막판 가속·막힘·지침·결승의 해설 문장 36개를 담는다. 구간, 코스 모양, 작전에 맞는 문장 중에서 씨앗과 시간순 이벤트 번호로 골라 `replay.events[].text`에 넣는다. 문장을 바꿔도 순위와 기록은 그대로다.
- `closeFinish`는 느린 화면 연출에 쓴다. 코스 90% 지점의 순위로 1·2위를 먼저 보고, 두 선수의 결승 시간 차가 1.5초를 넘으면 `isMe` 선수와 바로 앞·뒤 선수 중 결승 시간 차가 가장 작은 쌍을 본다. 해당 쌍의 결승 시간 차가 1.5초 이하면 `close: true`다. `ids`는 90% 지점의 순서, `gapSec`은 두 선수의 결승 시간 차(초), `fromT`는 그중 먼저 90% 지점에 닿는 순간의 재생 시간 비율이다. 접전이 없으면 `{ close: false, ids: [], gapSec: null, fromT: null }`이다. 순위와 결승 시간은 그대로다.
- 작전을 바꿔도 각 선수의 운(출발 속도 흔들림, 막힘 추첨)은 바뀌지 않는다. 운은 씨앗과 선수 `id`로만 정해진다.
- `withoutGear`는 같은 씨앗으로 `isMe` 선수의 장비만 비워 다시 달린 결과다. `gapSec`은 ‘장비 없이 달린 내 시간 − 실제 내 시간’이다. 실제 `places`와 재생은 원래 경주에서 나온 값이다.

### `engine.nextTip({ result, meId, stats, course, strategy })`

결과 화면에 쓸 “다음 한 수”를 `{ key, text }`로 돌려준다. `result`는 내 선수를 `isMe`로 표시해 얻은 대결 결과, `stats`는 내 기본 능력치, `strategy`는 실제 고른 작전이다. `course`는 코스 ID나 코스 객체다. 1위이거나 결과에 내 선수가 없으면 `null`이다.

추천 작전과 다르면 `strategy`, 승부 구간에 오르막이 있으면 `hill`, 마지막 20% 구간에서 앞 선수와 가장 크게 벌어졌거나 순위가 밀렸으면 `late`, 그 밖에는 `course`를 돌려준다. 앞 조건이 먼저 적용된다.

### `engine.battleReward({ result, meId, todayCount, history })`

`todayCount`는 한국 시간으로 오늘 이미 치른 공식 판 수다. `history`에는 이전 결과를 넣는다(생략하면 빈 목록). 같은 코스에서 다섯 번째로 1위를 하면 코스 칭호와 `keepsake-course-<코스id>` 훈장을 돌려준다. 훈장이 없으면 `keepsake: null`이다.

```js
// 오늘 세 번째 공식 판, 첫 우승
{
  sweat: 13, items: [], title: '첫 우승', official: true,
  keepsake: { id: 'medal-win', name: '첫 우승 기념 훈장', slot: 'medal', bonus: {}, keepsake: true },
  bonus: { threeBattles: 3 },
  breakdown: { place: 10, threeBattles: 3 },
}
```

공식 판의 순위 몫은 1위 10개, 2위 8개, 3위 6개, 4~9위 4개다. 세 번째 공식 판에만 3개를 더하고 다른 판에서는 `bonus: {}`다. 연습은 `official: false`, 순위 몫과 보너스 모두 0이다.

### 함께 쓰는 함수

```js
engine.expectedTime(stats, gearBonusTotal, course)   // → 초. 혼자 달린다고 칠 때의 예상 기록(상대 맺기·출전 화면에 씀)
engine.makeOpponents({ me, course, seed, count })    // → entrants 배열. 실제 이용자가 모자랄 때의 연습 상대. 예상 기록이 내 것과 가까운 상대를 만든다
engine.describeStrategy(stats, course)               // → { suggested: 'even', why: '...' } 추천 작전과 이유 한 줄(강제하지 않음)
```

- 예상 기록은 균형 페이스로 혼자 달리는 기준 기록이다. 상대를 맺을 때는 장비를 뺀 기준 기록을 쓰고, 출전 화면에는 넘겨받은 장비 보정을 더한 기준 기록을 돌려준다.
- 연습 상대는 다섯 능력치 모양을 섞고, 맨몸 예상 기록을 내 것의 ±0.5%에 맞춘다. 한 판에서 이름은 겹치지 않는다. 각자 능력치에 맞는 작전부터 고르며 연습 상대끼리 같은 작전은 최대 3명이다.
- 연습 상대의 장비 합계는 내 장비 합계 ±0.3 범위(최소 0, 최대 2)에서 씨앗으로 정한다. 신발부터 순서대로 칸 최대치까지 채우고, 아이템 하나에 능력치 하나만 올린다.
- 대결에서는 달려서 얻은 능력치의 모양에 따라 작전을 쓰는 구간의 속도가 달라진다. 앞쪽은 심폐력과 각력, 후반은 지구력, 막판은 스퍼트와 각력이 주로 작용한다.

## 5. 돌리는 법

프로젝트 맨 위에서 Node.js 24로 실행한다. 패키지 설치와 빌드가 필요 없다.

```bash
node --test engine/test/
node --input-type=module -e "import('./engine/index.js').then(e=>console.log(Object.keys(e)))"
```

파이썬 결과와 허용 오차 0.000001로 대조한다. 성장은 `sim/v05/fixtures/growth.json` 34건(알림 단계 포함), 대결은 `sim/v04/fixtures/battle.json` 18건이다. 대조 파일이 없으면 해당 시험을 건너뛴다. 브라우저에서는 프로젝트를 제공하는 웹 서버에서 `index.js`를 ES 모듈로 가져온다.

이 PC의 Node.js 24.15.0에서 하루 한 건씩 60분짜리 기록 1,000건을 메모리에 만든 뒤 `rebuildBody`만 쟀다. 심박 구간과 오르막이 있는 기록은 첫 호출 51.52ms, 이어서 10회 중앙값 24.23ms였다. 기록당 경로점 121개로 속도를 추정한 경우는 11회 중 최대 39.13ms였다.

## 6. 바뀐 내력

| 날짜 | 판 | 바뀐 것 |
|---|---|---|
| 2026-11-18 | 1.0 | A2 규칙으로 성장·장비·캐릭터 대결과 연습 상대·보상을 구현. 재생은 마지막 완주까지 121장. 옛 TypeScript 판은 `legacy-ts/`에 보관. |
| 2026-11-18 | 1.1 | 시뮬레이션(`sim/v04/` E3·E5) 결과로 바람막이 0.03→0.0075, 추월 비용 0.125→0.1875, 연습 상대 예상 기록 ±2%→±0.5%. 함수 모양은 그대로. 같은 씨앗의 대결 결과는 1.0과 달라진다. |
| 2026-11-18 | 1.2 | 강도 구간 합을 기록 시간 안으로 줄이고, 시간이 0 이하인 기록은 제외한다. |
| | | 계산 기준 시각을 주면 그때까지 끝난 기록만 센다. |
| | | 땀방울은 전체 기간의 주간 인정 부하 합에 0.3을 곱해 반올림한 뒤, 기록 추가 전후 차이만 지급한다. |
| | | 대결 속도 흔들림 폭은 ±2%로 고정하고, 순항 속도에 컨디션 1점당 0.02%를 반영한다(기준 50). |
| | | 속도로 강도를 추정할 때 30일 기준에 90일 중앙값의 90%를 하한으로 쓰고, 기준이 된 기록이 5개 미만이면 Z3까지만 준다. |
| | | 오르막은 `climbM`이 없으면 `elevGainM`을 읽는다. |
| 2026-11-18 | 1.3 | 연습 상대 이름·능력치·작전을 다양하게 하고, 능력치 모양과 작전에 따른 구간 속도 보정을 추가했다. 함수 모양은 그대로다. 결과는 [작전 깊이 실험](../sim/v04/작전깊이.md)에 있다. |
| 2026-11-18 | 1.4 | A3 분 단위 성장 곡선과 하루 경험치 상한을 적용했다. `applyRun`에 알림과 곡선을 더하고 기록 중 판정 함수 `checkRun`을 추가했다. |
| 2026-11-18 | 1.5 | T를 달린 날 단위로 정하고 기준 속도에 10분 이상 기록만 쓴다. 짧은 GPS 튐을 빼고 걸음 문턱을 1.4m/s로 내리고 비어 있는 심박 시간을 속도로 채운다. 하루 상한은 새 몫에 적용하고 땀방울은 1.5T까지 센다. 알림을 높은 단계부터 돌려주고 공용 입구에 `checkRun`을 내보낸다. |
| 2026-11-18 | 1.5.1 | 첫 기록 알림(`first-record`)은 정말 처음 달린 날만. 이전 기록이 있는데 최근 30일 기록이 없으면 `welcome-back`(단계 1) "오랜만의 달리기를 기록했어요. 오늘 캐릭터 성장에 반영했어요." |
| 2026-11-18 | 1.6 | 오늘 성장 배터리와 주간 이어 달리기를 추가했다. 한도 알림에 기록과 인증이 저장된다는 문구를 더하고, 알림에 배터리 퍼센트를 담는다. 대결 리플레이에 접전 연출 정보를 추가했다. |
| 2026-11-19 | 1.7 | B2 순위 땀방울, 세 판 보너스, 기념 훈장을 적용했다. 장비를 뺀 경주 결과와 장비별 예상 시간 차이를 제공하고, 연습 상대의 장비량을 내 장비에 맞춘다. |
| 2026-11-19 | 1.8 | 경주 해설 36개와 결과의 다음 한 수를 추가했다. 활동 기록에 표시된 걷기·달리기 종류를 성장에서 먼저 확인한다. |

## 7. 알려진 한계

- 시각이 없거나 순서가 어긋난 경로는 평균 속도로 강도 구간을 추정한다. 걷기와 달리기가 한 기록의 평균 속도에 섞이면 둘을 따로 고를 수 없다. 시각이 있는 이어 달리기에서는 기록 경계에서도 1km 구간이 이어진다.
- 공식 3판을 기기에서 관리하므로 시계를 바꾸거나 미리 정해진 씨앗으로 결과를 비교하는 일을 막기 어렵다.
- 앱은 공식 판의 결과와 보상을 먼저 기록하고, 지갑에 땀방울과 적용한 보상 ID를 함께 기록한다. 지갑 저장 전에 끊기면 대결 화면을 다시 열 때 복구한다. 여러 탭의 대결 저장은 Web Locks를 지원하는 환경에서 같은 잠금으로 처리한다.
- 주간 한도 뒤에도 고강도 기록을 더하면 땀방울 없이 능력치별 경험치 배분과 쉬운 주 보너스가 달라질 수 있다.
- 달리기 사이 간격이 15분을 넘으면 다른 달리기로 센다. 파이썬 G5에서 자정 뒤 16분 간격으로 나뉜 사례는 다음 날 곡선을 쓰면서 경험치가 더 붙었다. 연속 기록이 자정에서 나뉘는 경우에는 경험치가 같다.
- 재생 위치와 남은 힘은 경주 계산 구간 사이를 보간한다. 추월과 선두 교체는 계산 구간 경계에서 기록한다.
- 보상에는 칭호 칸이 하나라 첫 출전에서 이기면 ‘첫 우승’을 돌려준다. 과거 연습 결과는 저장할 때 `official: false`를 붙여야 칭호 계산에서 빠진다.
- 기록 입력에 휴식 모드 날짜가 없어 쉬는 날은 하루 경험치 0으로 계산한다. `rebuildBody`에 `now`가 없으면 마지막 유효한 달리기가 끝난 한국 날짜를 쓴다. 유효한 기록도 없으면 `asOf`는 `null`이다. 한국 자정에 쉬운 주 보너스를 정산하고, 새로 시작한 날의 휴식 감소는 그날 정산부터 적용한다.

## 본기지에 올릴 결정 사항

- 자정 전후로 15분 넘게 떨어진 기록에 같은 하루 곡선을 이어 쓸지는 별도 규칙이 필요하다.
