# runee 계산 모듈 `engine/` — 다른 방이 부르는 법 (v2 약속, 2026-11-20 게임 설계 방)

달린 기록을 능력치로 바꾸는 **성장 계산**과 키운 캐릭터끼리 겨루는 **캐릭터 대결 계산**을 담은 자바스크립트 모듈이다. 브라우저(ES 모듈)와 node 24에서 **같은 파일**을 그대로 쓴다. 바깥 패키지·빌드 단계가 없다.

- 성장 계산과 기록 중 판정용 `checkRun`을 모두 `engine/index.js`에서 가져온다.
- 성장 곡선(분 단위 성장, 하루·주간 한도)은 `design/A3-성장곡선.md`, 경주 계산은 `design/A2-게임규칙.md`를 따른다.
- **능력치를 정하는 식(기본기 + 폼), 쉼 규칙, 리그 칸은 `design/A4-성장모델.md`를 따른다(2.0부터).** 컨디션은 없앴다. 2.0에서 화면이 바꿀 곳은 맨 아래 8번.
- 옛 TypeScript 판(`legacy-ts/`)은 기록으로 남긴 것이다. 합산 대회 계산은 새 판에서 뺐다.

```js
// app/game/index.js 같은 곳에서
import * as engine from '../../engine/index.js';
// node에서
import * as engine from './engine/index.js';
```

## 0. 공통

```js
engine.VERSION                 // 'runee-engine/3.4' — 결과 자료에 함께 저장한다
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
| `options.now` | 계산 기준 시각(ISO 문자열). 없으면 `run`이 끝난 시각. 옛 기록을 나중에 반영하여 뒤 날짜의 기록이 빠질 때는 마지막 묶음 끝까지 센다. 특정 시점의 몸을 보려면 그 시각을 준다 |
| `options.profile` | store `'profile'`의 값. 쓰는 칸은 `growth.start`(처음 설정의 시작 몫: 다섯 능력치에 나눈 점수, 합계 5 이하) 하나다. 없으면 0 |
| `options.utcOffsetMinutes` | 하루·주의 경계를 정하는 시간대(UTC와의 차이, 분). **없으면 한국 시간(540).** 기록에 `utcOffsetMinutes`가 적혀 있으면 그 기록의 날짜는 그것으로 정한다 |

돌려주는 것:

```js
{
  body: { mastery: {...}, base: {...}, training: {...}, start: {...}, condition: 50, stage: 1,
          power: 31.4, peakPower: 31.4, cell: 10, asOf: '2026-11-18', version: 'runee-body/2' },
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
  stageUp: false,                                           // 이번 기록으로 처음 보는 외형 단계에 올랐는지(3.0: 보이는 단계 기준)
  stageBack: false,                                         // 쉬어서 내려갔던 모습으로 돌아왔는지(3.0, stageUp과 따로)
  look: { from: 1, to: 2, built: 2 },                       // 보이는 단계 앞·뒤와 쌓은 단계(3.0)
  ladder: { cell: 10, promoted: true, leagueUp: false, opponentCell: 10 }   // 내 리그 칸(가장 높이 오른 칸), 이번 기록으로 칸·리그가 올랐는지, 오늘의 상대 칸
}
```

- 몸은 **기록 전체로 다시 계산**한다. 늦게 도착한 기록, 순서가 뒤바뀐 기록도 같은 결과가 된다.
- `run.source === 'manual'`(직접 입력)이나 `run.recordingMethod === 'manual'`(건강 저장소가 손 입력이라고 적은 기록)은 성장에 쓰지 않는다(`capped.manual: true`, `gains`는 모두 0).
- `run.zones`는 강도 구간별 분 `[z1, z2, z3, z4, z5]`(또는 `{ z1, ..., z5 }`)이다. 합이 기록 시간보다 길면 비율을 유지해 줄인다. 심박이 비어 있는 시간은 속도로 추정한다.
- **가입 전 기록은 기준으로만(2.9, 2026-11-22 사용자 결정).** `options.profile.joinedAt`(가입한 시각, 시간대가 붙은 ISO)을 주면 **그 앞에 시작한 달리기는 성장에 넣지 않는다**: 기본기·폼·능력치·리그·땀방울·도장 날·선물 받는 날(`giftDays`)·공식 판(`officialEntry`)·이어 달린 주(`weeklyStreak`)·오늘의 성장 여유(`growthBattery`) 어디에도 들어가지 않는다. 대신 **내 기준**으로 쓴다: 기준 속도(강도 판정), 평소 달리는 시간, 평소 거리(30% 넘김 표시), 주간 부하 알림, 어제 빠르게 달렸는지. 그래서 지난 기록이 있는 사람은 가입한 뒤 첫 달리기부터 "내 평소"에 견줘 강도와 알림이 정해지고, 없는 사람은 2.8의 규칙(처음 세 번은 보통 강도)을 따른다. 가입 전 기록을 `applyRun`에 넣으면 몸은 그대로이고 `reasons`에 `before-join`("가입하기 전의 기록이라 성장에 넣지 않았어요. 내 평소 달리기를 아는 데만 써요."), `capped.past: true`, `recognized`와 땀방울은 0이다. 가입한 날에 가입 전·뒤 달리기가 섞이면 뒤의 것만 센다. `joinedAt`을 주지 않으면 모든 기록이 성장에 들어간다(2.8과 같다).
  - `engine.baselineFrom(runs, { before: joinedAt })` → `{ count, known, from, to, days, paceSecPerKm, usualMinutes, usualKm, longestKm, runsPerWeek, stale }`: 화면에 보여 줄 "평소 달리기" 요약. 가장 최근의 가입 전 기록에서 거슬러 8주(1년보다 오래된 것은 쓰지 않는다), 달리기로 판정된 10분 이상 기록만. `known`은 기록이 셋 이상, `stale`은 가장 최근 기록이 가입보다 30일 넘게 앞(그러면 성장 계산의 기준 속도 창(최근 30일·90일)에 들지 않을 수 있다).
  - 엔진의 기준 창은 그대로다: 기준 속도는 최근 30일의 10분 이상 기록(셋 이상)과 90일 중앙값의 90%, 평소 시간은 최근 30일의 달린 날, 평소 거리는 최근 30일.
- **처음 세 번은 느려도 보통 강도(2.8).** 속도로 강도를 볼 때 기준은 내 최근 기록의 속도다. 10분 이상 기록이 셋 모이기 전에는 기준이 시작값(2.5m/s, 1km에 6분 40초)이라, 그보다 느린 초보의 첫 달리기들이 가장 낮은 강도(부하 1배)로 깎였다. 이제 기준 속도를 모르는 동안에는 느려도 보통 강도(2배)로 본다. 시작값보다 빠른 기록은 전과 같다.
- **심박은 능력치를 나누는 데만 쓴다(2.7, A4 결정 7).** 인정 부하·땀방울·하루와 주간 한도·빠른 구간 덜어 내기·쉬운 달리기 비율 같은 **총량은 누구나 내주는 기록(시간·거리)에서 본 강도로만** 정한다. 같은 시간·거리의 기록은 `zones`가 있든 없든 `recognized.load`와 땀방울이 같다. `zones`는 그 부하를 다섯 능력치로 나누는 비율과 국면(막판 스퍼트)에만 쓰인다. 예외: 한 능력치의 하루 상한(57.9)에 닿는 날은 나누는 비율에 따라 잘리는 양이 달라질 수 있다. 시각이 있는 경로(`route`)는 전처럼 1km 구간 속도로 강도를 본다(경로를 내준 사람은 구간별, 아닌 사람은 평균 속도).
- 시간이 0 이하인 기록은 성장과 땀방울에 쓰지 않는다. 시각을 지정하면 그때까지 끝난 기록만 센다.
- 날짜는 **시작 시각의 날짜**이고, 기본은 한국 시간이다. 자정을 넘긴 달리기도 시작한 날의 한도로 센다. 다른 시간대는 `options.utcOffsetMinutes`(이용자 기준)나 기록의 `utcOffsetMinutes`(그 기록만)로 준다. 기록에 적어 두면 이용자가 나중에 시간대를 옮겨도 지난 기록의 날짜·주가 바뀌지 않는다. 하루·주의 경계를 정하는 코드는 `lib/dates.js` 한 곳이다.
- **화면 능력치 = `10 + start + base + training`**(시작 몫 + 지금 기본기 + 폼). `mastery`는 **쌓은 기본기**로 평생 달린 양이고 줄지 않는다. `base`는 **지금 기본기**로, 10분 이상 달린 날 없이 28일이 지나면 줄기 시작해 `mastery`의 80%에서 멈추고, 다시 달리면 얻는 경험치의 3배로 되찾는다. `training`은 **폼**(최근 6주에 달린 양)이다. 식과 숫자는 `lib/body.js`와 A4 2장.
- `condition`은 늘 50이다(옛 자료와의 모양 맞춤용). 화면에 보이지 않고 대결에도 넣지 않는다.
- `body.power`는 **달리기 힘**(장비를 뺀 몸으로 세 코스를 달린 예상 기록을, 같은 기록을 내는 고른 몸의 평균 점수로 바꾼 값), `peakPower`는 지금까지 가장 높았던 힘, `cell`은 **오늘의 상대 칸**이다(지금 힘을 따라가고, 아래로는 0.5점 여유). **내 리그**는 `engine.cellOf(body.peakPower)`의 칸이며 내려가지 않는다.
- `capped.day`는 이번 기록의 성장에 하루 누적 곡선이 적용됐는지, `soft`는 그 곡선만으로 줄어든 부하 비율(0~1)이다. `dayCap`은 이번 달리기까지 그날 경험치가 능력치당 57.9점 또는 합계 190점에 닿았는지다. 분마다 남은 몫만 더한다. 한 능력치가 차면 그 능력치만 멈추고, 합계가 차면 모두 멈춘다. `distance`는 그날 거리가 최근 최장의 1.3배 이상인지다. 거리로 성장량을 깎던 규칙은 알림으로 바뀌었다.
- `notices`는 높은 단계부터 돌려준다. `stat-cap`은 능력치 한도이며 `values.stat`에 능력치 키가 들어간다. `day-cap`은 하루 합계 한도다. 첫 기록(`first-record`)과 복귀(`welcome-back`) 알림은 그날 처음 인정한 몫이 든 기록에만 준다. 한 단계에 여러 조건이 맞으면 각 알림을 돌려준다. `code`로 같은 알림을 구분하고 `key`로 화면 문구를 찾는다. `text`는 화면에 쓸 문장이고 `values.battery`는 그때의 배터리 퍼센트다. 화면에서 같은 알림을 한 번만 띄우려면 `code`를 기억한다.
- `stat-cap`, `day-cap`, `growth-enough` 문구는 “달린 기록과 인증은 그대로 저장돼요.”로 끝난다.
- 최근 30일 중 달린 시간이 10분 이상인 날을 최근부터 최대 10일 골라 하루 달린 시간의 가운데 값을 구한다. 성장용 T는 20~60분, 알림용 T는 최소 20분이다. 해당하는 날이 3일 미만이면 계산에 30분을 쓰고 2배·3배 시간 알림은 생략한다. 거리도 실제 최근 30일 이력이 있을 때만 비교한다.
- 기준 속도는 10분 이상인 달리기 기록으로 정한다. 6.0m/s 초과는 항상 확인하고, 기준 속도의 1.5배 초과는 기준에 쓰인 기록이 5건 이상일 때만 확인한다. 시각이 있는 길은 10m/s를 넘는 구간의 시간만 남긴다.
- 3.4부터는 앱처럼 앞뒤 두 걸음이 모두 300m와 초속 10m를 넘고, 앞뒤 점 사이 거리가 짧은 걸음의 30% 미만이면 가운데 점을 건너뛴다. 마지막으로 남긴 점부터 시간과 거리를 잇는다. 끊김을 가로지르거나 모든 점에 이동 거리(`movingM`)가 있으면 이 규칙을 쓰지 않는다. 이미 저장한 구간 요약은 그대로 읽는다.
- GPS 끊김(2-14)은 다음 점에 `segBreak`가 있거나 두 점 사이가 50km를 넘을 때다. 추정 표시(`est`)가 없으면 시간만 남기고, 있으면 위 속도 기준 안에서 거리도 센다. `growthRoute`도 같다.
- `curve.todayMinutes`는 이번 달리기까지 같은 날의 누적 시간이다. `softFrom`은 하루 곡선이 줄기 시작하는 평소 시간이고 `warmupMinutes`는 이어 달리기를 합친 뒤에도 한 번만 적용되는 준비 시간이다. `perMinute`는 넘긴 기록의 첫 240분까지만 담는다. 각 값은 준비·하루 누적·넘침·연속 고강도를 곱한 배율이며, 마지막 분이 짧아도 배율을 그대로 표시한다. 걷거나 속도가 튄 분은 0이다. 하루·주간 상한 적용 후 인정량은 `recognized`에서 본다.
- `activity: 'walk'`는 속도와 관계없이 기록 전체를 걸음으로 본다. 하루 누적 시간에만 더하며 준비 구간, 평소 시간 T, 기준 속도, 성장과 땀방울에서 뺀다. `applyRun().reasons`에 `activity-walk`와 “걷기 기록이라 성장에 넣지 않았어요. 기록은 그대로 저장돼요.”가 들어간다.
- **달리기 판정 세 겹(2.2).** 기록을 읽는 쪽이 아는 값만 넘긴다. 값이 없는 겹은 건너뛰고 결과는 2.1과 같다.
  1. **종류 `activity`**: `'run'`·`'treadmill'`은 달리기, `'walk'`는 걸음, `'other'`(등산·자전거처럼 달리기가 아닌 운동)는 걸음과 같이 다루고 `reasons`에 `activity-other`를 넣는다. 그 밖의 값이나 없음은 속도로 판정한다. 헬스 커넥트에서는 `EXERCISE_TYPE_RUNNING`(56)·`RUNNING_TREADMILL`(57)·`WALKING`(79)이다.
  2. **기록 방식 `recordingMethod`**: `'active'`(직접 시작) · `'auto'`(자동 감지) · `'manual'`(손 입력) · `'unknown'`. `'manual'`만 뺀다. 헬스 커넥트의 `Metadata.recordingMethod`(1·2·3·0)이고, 기록한 앱이 적는 값이다.
  3. **달리는 발걸음의 몫 `runCadenceShare`**(0~1): 그 기록에서 분당 걸음 수가 `engine.RUN_CADENCE_SPM`(140) 이상인 시간의 몫. 읽는 쪽이 헬스 커넥트의 `StepsCadenceRecord` 표본으로 계산해 넘긴다. `engine.RUN_CADENCE_MIN_SHARE`(0.2)보다 작으면 `activity: 'run'`이어도 기록 전체를 걸음으로 보고 `reasons`에 `cadence-walk`와 “걸음에 가까운 기록이라 성장에 넣지 않았어요. 기록은 그대로 저장돼요.”를 넣는다. 달리다 걷다 하는 기록(몫 0.3 안팎)은 그대로 달리기다. 0~1 밖의 값은 `RangeError`.
  - 걸음으로 본 기록은 도장 날(하루 10분 이상 달린 날)에도 들지 않는다. 두 문턱(140, 0.2)은 추정이고 실제 기록으로 맞춘다. 근거와 남은 구멍은 `design/A5-다섯쟁점.md` 3-7.
- `activity: 'run'`은 기록 전체의 평균 속도가 1.4m/s 미만이어도 달리기로 본다. 시간 자료가 있는 1km 구간과 마지막 남은 구간은 각각 1.4m/s 미만이면 성장에서 뺀다. 속도가 튀는 기록이나 구간의 판정도 그대로다. `activity`가 없으면 기존 속도 규칙을 쓴다.
- `curve.battery`의 `before`, `after`는 그 기록의 시작과 끝에서 하루 누적 곡선을 퍼센트로 반올림한 값이다. `fullMinutesLeft`는 기록이 끝난 뒤 평소 시간까지 남은 분(최소 0)이다. `floor`는 10이며 `step`은 기록 뒤 표시할 칸 수다(4칸 76~100%, 3칸 51~75%, 2칸 26~50%, 1칸 10~25%).

### `checkRun(partialRun, recentRuns, options?)` → `{ notices, curve }`

기록 중인 화면은 공용 입구에서 `checkRun`을 가져온다.

```js
import { checkRun } from '../../engine/index.js';

const { notices, curve } = checkRun({ id, startedAt, durationSec, distanceM, route }, recentRuns, { now });
```

진행 중인 기록의 `durationSec`, `distanceM`, `route`를 그때까지의 값으로 넘긴다. 경로의 `t`는 시작부터 흐른 초다. `recentRuns`에는 이미 끝난 기록을 넣는다. `now`를 주면 그때까지 끝난 기록과 그때까지 쌓인 진행 기록으로 판정한다. 같은 기준 시각으로 `applyRun`에 넘기면 같은 알림과 그래프 값을 돌려준다.

### `engine.runDays(runs, options?)`

묶음에 남은 원본 기록을 첫 기록의 날짜(`YYYY-MM-DD`)에 연결한 `Map`을 돌려준다. 걷기도 포함해 앞 기록 종료 후 15분 이내에 이어지면 묶되 `profile.joinedAt`에서 나눈다. 손 입력, 시간 0, 겹침·같은 id로 빠진 기록과 `now` 뒤에 끝난 기록은 제외한다. `now`를 생략하면 전체를 본다.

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

기록 목록 전체에서 몸을 처음부터 계산한다. 앱을 열 때(쉰 날만큼 폼과 기본기가 줄어든 값을 보여 주려고), 기록을 지웠을 때 부른다. `options.now`에 ISO 시각을 주면 그때까지 끝난 기록만 센다. 날짜만 주면 그 시간대(기본 한국 시간)로 그날이 끝날 때까지 센다. **`options.profile`을 함께 넘겨야 시작 몫이 들어간다**(`applyRun`도 같다). 헬스 커넥트에서 가져온 지난 8주 기록은 보통 기록과 똑같이 넣는다.

### `engine.newBody()` → 아무것도 달리지 않은 몸(모든 값 0, 컨디션 50, 단계 1, 달리기 힘 10, 칸 0).

### 인정 부하와 달리기 땀방울

- **하루 인정 부하**는 그날 분마다의 성장량 ℓ을 더해 배율 k(1.05)로 나눈 뒤 그 주의 주간 인정 비율 f를 곱한 값이다. 오르막 보너스는 빼고, 하루 상한에 닿은 분은 남은 몫만 넣으며 이후 분은 뺀다. 화면은 이번 기록에 해당하는 몫을 `applyRun(...).recognized.load`로 받는다.
- **땀방울용 부하**는 같은 계산에서 그날 누적 시간이 평소 시간 T의 1.5배를 넘은 부분을 뺀 값이다. 경계에 걸친 분은 경계까지의 시간만 센다.
- **달리기 땀방울**은 전체 기간 땀방울용 부하의 합에 0.3을 곱해 반올림한 값의 증가분이다. 기록 추가 전후를 각각 반올림해 뺀 뒤 0 이상인 값을 `applyRun(...).rewards.sweat`으로 돌려준다. B2는 이 달리기 땀방울로 재료(÷6)와 펫 친밀도, 문신 조건을 계산한다.

## 2. 외형과 능력치 — `stageOf`, `displayStats`

### `engine.stageOf(body)` → `1` ~ `9` (쌓은 단계)

**3.0(2026-12-09 사용자 결정, `briefs/결정-2026-12-09-몸9단계.md`)부터 외형은 9단계다.** 쌓은 기본기(`mastery`) 평균이 `STAGE_THRESHOLDS` = 0.01·2·5·8·12·16·22·30에 닿을 때 단계가 오른다(`STAGE_COUNT` 9). 첫 문턱이 아주 작아서 **가입 뒤 처음 10분 이상 달린 날(도장 날, 하루 합계. 걷기·손 입력·가입 전 기록 제외)에 바로 2단계**가 된다. **3.1부터 2단계 이상은 도장 날이 하루라도 있어야 한다**(`body.stamped`, 2026-12-09 본기지 결정, 쉼·복귀와 같은 기준): 3분·9분 달리기는 기본기가 쌓여도 1단계에 머문다. `stamped`가 없는 예전 몸 자료는 막지 않는다. 옛 5단계 문턱(4·10·20·30)은 새 문턱의 3·5·7·9단계 자리보다 높거나 같아서, 판을 올려도 내려가는 사람이 없다. 쌓은 기본기는 줄지 않으므로 **쌓은 단계**는 내려가지 않는다. 체형(`bodyType`)과 관계없이 같은 문턱이다. `stageAt(평균)`, `stageFloor(단계)`(그 단계의 문턱)도 내보낸다.

### 보이는 단계 — `body.visibleStage`, `visibleStageOf(body)`, `lookProgress(body)`, `runsToNextLook(before, after)` (3.0)

화면 그림은 **보이는 단계**를 쓴다. `calculate`가 기록 전체를 다시 셈하면서 하루마다 따라간다(`body.lookAverage`, 보이는 쪽의 기본기 평균).

- 평소에는 쌓은 기본기 평균을 그대로 따른다(보이는 단계 = 쌓은 단계).
- **쉼(`LOOK_REST`)**: 마지막 도장 날(10분 이상 달린 날) 뒤 **28일(`graceDays`)은 그대로**, 그 뒤 **21일(`stepDays`)마다 한 단계씩** 내려간다(1단계 아래로는 내려가지 않는다). 쌓은 단계·능력치·리그는 이 규칙과 관계없다.
- **복귀**: 내려간 뒤 처음 도장 날에 **바로 한 단계** 오르고(`stageBack`), 그 뒤로는 쌓은 평균에 닿을 때까지 **3배(`regain`)** 빠르게 따라간다.
- `visibleStage = min(쌓은 단계, stageAt(lookAverage))`. 옛 몸 자료(칸 없음)는 `visibleStageOf`가 쌓은 단계로 읽는다.
- `lookProgress(body)` → `{ stage, built, resting, rate, average, next, toNext, fraction }`: 보이는 단계, 쌓은 단계, 되찾는 중인지, 따라가는 빠르기(1 또는 3), 다음 모습까지 남은 평균과 몫. 성장 화면의 "다음 모습까지" 칸에 쓴다.
- `runsToNextLook(before, after)` → 이번 달리기(`before`→`after`)와 같은 달리기를 몇 번 더 하면 다음 모습에 닿는지 어림(성장 곡선대로 경험치 공간에서 셈, 되찾는 중이면 3배). 모르면 `null`.
- `applyRun().stageUp`은 **처음 보는 단계**에 올랐을 때만(`visibleStage`가 앞의 보이는 단계와 쌓은 단계 둘 다보다 높을 때), `stageBack`은 쉬어서 내려간 모습을 되찾을 때다. 둘은 함께 참이 되지 않는다.

### `engine.displayStats(body)` → `{ cardio, tempo, endurance, sprint, legs, average }`

화면에 보일 능력치(장비 보정 없음). 소수 첫째 자리까지 반올림한 값이다. 캐릭터 대결에 넣을 때도 이 값을 쓴다.

### `engine.stageProgress(body)` → `{ stage, average, next, toNext }`

다음 **쌓은** 단계 문턱까지 남은 쌓은 기본기 평균(`next`가 `null`이면 9단계). 그림과 맞춰 보여 줄 때는 `lookProgress`를 쓴다.

### `engine.statParts(body)` → 능력치마다 `{ floor: 10, start, base, toRegain, form }`

능력치 막대를 나눠 그릴 때 쓴다. `base`는 지금 기본기, `toRegain`은 **되찾을 몫**(쌓은 기본기 − 지금 기본기, 오래 쉰 뒤에만 0보다 크다), `form`은 폼이다. `floor + start + base + form`이 화면 능력치다. 되찾을 몫은 빨간 감소 표시가 아니라 빈 칸(되찾을 자리)으로 그린다(A4 6장).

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
| `entrants` | 2~9명. `{ id, name, stats, gear?, strategy, condition?, isMe? }`. `stats`는 `displayStats`의 값, `gear`는 장착 아이템 배열(엔진이 `gearBonus`로 상한을 적용한다), `strategy`는 `'front' | 'even' | 'closer'`. `condition`은 넘기지 않는다(2.0부터 모두 50으로 달린다. 30~75를 넘기면 옛 규칙대로 반영되므로 넣지 않는다) |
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

### `engine.battleWhatIf({ entrants, course, seed }, { stats?, gear? })` → `{ rank, timeSec }`

같은 판(같은 상대·같은 씨앗)을 **내 몸이나 장비만 바꿔** 다시 달린 결과다. 재생 자료는 만들지 않는다. "4주 전의 나였다면 N위"(`stats`에 `displayStats(rebuildBody(runs, { now: 4주 전, profile }))`), "이 신발이 없었다면 N위"(`gear`에 그 신발을 뺀 배열)에 쓴다. "4주 전의 나" 문구는 **지금 순위가 더 좋을 때만** 보여 준다(A4 6장).

## 4-1. 리그 칸 — `power`, `cellOf`, `leagueOf`, `ladderAt`, `cellRoster`, `pickLineup`, `cellStanding` (2.0)

캐릭터 대결의 상대는 예상 기록 맞춤(`makeOpponents`)이 아니라 **칸에 정해진 러너**다(A4 3장). `makeOpponents`는 남겨 두지만 새 화면에서는 쓰지 않는다.

```js
engine.power(stats)               // → 달리기 힘(10~100쯤). body.power 와 같은 값
engine.cellOf(power)              // → 칸 번호(0부터). 힘 10~50은 2점 폭, 그 위는 1.5점 폭
engine.cellLow(cell)              // → 그 칸의 아래 경계
engine.leagueOf(cell)             // → { cell, low, high, summit: false, league: 3, step: 2 }  리그 1~8(네 칸씩, step 4→1), 그 위는 정상(league 9, summit: true)
engine.ladderAt(power)            // → leagueOf(…)에 { power, toNext, toNextSeconds } 를 더한 것. 다음 칸까지 남은 힘과 강변 5km 기준 초
engine.typicalGear(cell)          // → 그 칸 러너들의 장비 합계(0.5~1.5)
engine.cellRoster(cell)           // → 그 칸의 러너 열 명(누구에게나 같다). battle 의 entrants 에 그대로 넣을 수 있다. { id: 'runner-10-3', name, stats, gear, strategy, cell, spot }
engine.pickLineup({ cell, seed, rivalId? })   // → 한 판에 나올 일곱 명(라이벌은 늘, 나머지는 칸의 아래 2 · 가운데 3 · 위 2)
engine.cellStanding({ stats, gear }, cell, course)   // → { timeSec, ahead, of: 10, next, runners } 그 코스에서 칸의 열 명과 내 예상 기록 비교("N명보다 빠름", 바로 앞 러너와 몇 초)
engine.LADDER                     // 칸 폭·리그 수 같은 상수
```

- 한 판 만들기: `const cell = body.cell; const entrants = [me, ...engine.pickLineup({ cell, seed, rivalId })]; engine.battle({ entrants, course, seed })`. `me`는 `{ id, name, stats: displayStats(body), gear, strategy, isMe: true }`.
- **내 리그**(화면의 큰 표시)는 `engine.leagueOf(engine.cellOf(body.peakPower))`, **오늘의 상대**는 `body.cell`이다. 오래 쉬어 둘이 달라지면 "내 리그 3 · 오늘은 리그 2 러너들과 달려요"처럼 조용히 보인다. 내려갔다는 연출은 없다.
- 칸 배정은 **장비를 뺀 몸**으로 한다. 장비는 같은 칸 안의 대결에서만 차이를 만든다.
- 승급은 `applyRun(...).ladder`의 `promoted`·`leagueUp`으로 안다(달려서 힘이 올랐을 때만 오른다. 대결 결과로는 오르내리지 않는다).

## 4-2. 달려서 받는 선물 — `giftDays`, `rollGift`, `giftOdds`, `newGiftPity`, `GIFT` (2.3)

설계는 `design/A5-다섯쟁점.md` 3장. 돈·유료 재화와 닿지 않는 무료 보상이다. 화면 이름은 정하는 중이고(A5 3-8), 코드의 이름은 `gift`다.

```js
engine.giftDays(runs, options)          // ['2026-11-09', '2026-11-13', ...] 달린 날의 선물을 받는 날짜
const gift = engine.rollGift({ userId, kind: 'daily', key: '2026-11-13', grades: { shoes: 1, top: 0, accessory: 0 }, pity });
// → { version: 'gift-1', kind, key, items: [...], odds, pity }
engine.giftOdds('daily', pity)          // 이번 선물의 실제 확률과 보장까지 남은 횟수(화면에 그대로 보인다)
```

- **받는 날.** `giftDays`는 도장 날(하루 10분 이상 달린 날. 걷기로 판정된 기록과 손 입력은 빠진다) 가운데 그 주의 앞 사흘을 돌려준다. `deleted: true`인 기록은 묶음 날짜만 정하고 선물 판정에서는 뺀다. 주간 목표 선물(`kind: 'weekly'`, `key`는 그 주 월요일)은 목표를 아는 앱이 목표를 채운 주에 하나 준다. 가져온 지난 8주 기록에는 주지 않는다(가입일 뒤의 날짜만 쓴다. 앱의 일).
- **결과.** `이용자 번호 + 종류 + 날짜 + 확률표 버전`으로 정해진다. 같은 입력이면 늘 같고 다시 굴릴 수 없다. 앱은 받은 결과와 돌려받은 `pity`를 저장에 잠그고(같은 `kind + key`는 한 번만), 다음 선물에 그 `pity`를 넘긴다. 날짜 순서로 연다.
- **`items`.** 달린 날은 하나, 주간은 둘(장비 + 겉모습 조각).
  - `{ type: 'gear', slot, stat, grade, quality, bonus }` — 칸과 종류(신발: 지속력·스퍼트 / 의류: 지구력·지속력 / 액세서리: 심폐력)가 무작위. `grade`는 넘겨준 `grades`(칸마다 내가 연 등급, 0 입문 ~ 3 레이스) 그대로다. `quality`는 `'plain'`(일반) · `'fine'`(우수) · `'select'`(특선), `bonus`는 등급 값 + 품질의 덤(신발·의류 +0.03 · +0.06, 액세서리 +0.02 · +0.04). `gearBonus`에 그대로 넣을 수 있다.
  - `{ type: 'look', rarity }` — 겉모습 조각. `'basic'` 80% · `'rare'` 20%. 어떤 색·무늬인지는 앱의 목록에서 고른다.
  - `{ type: 'sweat', amount }` — 땀방울 5~15.
- **확률.** 달린 날: 장비 35% · 겉모습 45% · 땀방울 20%, 품질 일반 60 · 우수 30 · 특선 10. 주간: 품질 우수 70 · 특선 30.
- **보장(`pity`).** 장비가 다섯 번 이어서 안 나오면 여섯째는 장비, 장비 열 개 안에 특선이 없으면 다음 장비는 특선, 겉모습 기본이 세 번 이어지면 다음은 희귀. 처음은 `newGiftPity()`.
- 확률표를 바꾸면 `GIFT.version`을 올린다. 이미 잠근 결과는 바뀌지 않는다.

## 4-3. 메달의 능력치와 배지 수집 보상 — `medalsFrom`, `bestMedal`, `badgeCollection`, `MEDALS`, `BADGE_COLLECTION` (2.4)

설계는 `design/A6-메달·배지.md`(2026-11-20 사용자 결정 "메달에도 능력치").

```js
const medals = engine.medalsFrom(officialResults)   // [{ rank, course }] 공식 판을 오래된 것부터. 연습 판은 넣지 않는다
// → [{ id: 'medal-podium', slot: 'charm', kind: 'podium', name, bonus: { cardio: 0.05 }, at: 1 }, ...]
const equipped = engine.bestMedal(medals, displayStats)   // 메달 칸에 자동으로 끼울 하나(없으면 null)
engine.gearBonus([...gear, equipped])                     // 그대로 넣는다
engine.badgeCollection(badgeCount)                        // { reached: [...], next, left }
engine.rollGift({ userId, kind: 'collection', key: 'badges-6', grades, pity })
```

- **메달 칸은 `charm` 칸이다**(옛 이름 완주 장신구 칸, 최대 0.2). 하나만 낀다. 장비 보정 상한(총 +2, 능력치 하나당 +1)은 그대로이고, 상한에 닿으면 `GEAR_ORDER`의 뒤 칸부터 잘린다.
- **메달과 값.** 첫 시상대(공식 판 첫 3위 안) 심폐력 +0.05 · 첫 우승 스퍼트 +0.1 · 코스의 주인(같은 코스 1위 `COURSE_MASTER_WINS` = 5번) +0.15(강변 지속력, 언덕 각력, 막판 언덕 10km 지구력). 리그·컵 순위권(+0.2)은 그다음 버전.
- `bestMedal`은 값이 가장 큰 것, 같으면 내 몸에서 가장 센 능력치를 올리는 것, 그래도 같으면 나중에 얻은 것을 고른다. 이용자가 다른 메달로 바꿔 낄 수 있다(앱의 일).
- **배지 수집.** 배지 보드에 모은 배지 수(메달은 세지 않는다)가 3·6·10에 닿을 때 한 번씩: 칭호, 프로필 테두리(6개 동, 10개 은), 수집 선물. 능력치를 직접 주지 않는다. 수집 선물은 장비 하나 + 겉모습 조각 하나이고, `badges-3`은 주간 선물과 같은 확률(우수 70 · 특선 30), `badges-6`·`badges-10`은 특선과 희귀 겉모습이 정해져 있다. 등급은 내가 연 등급 그대로다. 달린 날 선물의 장비 보장 횟수는 건드리지 않는다.
- `giftOdds('collection', pity, key)`로 그 단계의 실제 확률을 본다.
- **공식 판은 달린 사람에게만(2.5).** `engine.officialEntry(runs, options)` → `{ open, lastRunDay, openUntil }`. 도장 날이 오늘을 넣어 최근 `OFFICIAL_WINDOW_DAYS`(7)일 안에 있으면 열린다. 연습 판은 늘 열려 있다. 메달과 순위 보상은 공식 판에만 걸린다.

## 4-4. 펫 — `PETS`, `petMeets`, `petItem`, `petBond` (2.6)

설계는 `design/A7-펫.md`. 펫은 모두 정해진 조건으로 만난다(무작위·판매 없음). 데리고 달리는 한 마리의 능력치만 펫 칸(`pet`)에 들어간다.

```js
engine.petMeets(progress, ownedIds)
// → { basic: { open, picks, choices, next }, pets: [{ id, name, kind, tier, how, owned, ready, have, need }] }
engine.petItem({ petId: 'pet-jindo', sweat: 300 })          // { id, slot: 'pet', name, tier, bond: 'close', bonus: { tempo: 0.15, endurance: 0.038 } }
engine.petItem({ petId: 'pet-dog', sweat: 0, role: 'cheer' }) // 기본 펫은 역할이 능력치를 정한다
engine.petBond(sweat)                                        // { id, label, scale, next, left }
```

- **등급**(`PET_TIERS`): 기본 0.2 · 특별 0.25 · 희귀 0.3(단짝일 때의 능력치 합). 가장 큰 능력치는 어느 등급이든 0.2.
- **친해지는 단계**(`PET_BOND`): 그 펫과 함께한 달리기 땀방울 0 · 220 · 1,000에서 새 친구(능력치 50%) · 친한 친구(75%) · 단짝(100%).
- **기본 펫 셋**은 `BASIC_MEETS`의 조건이 열릴 때마다 아직 없는 것 가운데 하나를 고른다(`basic.picks` = 지금 고를 수 있는 수). 첫 만남은 도장 날 2일, 가입 7일이 지났으면(`progress.daysSinceJoin >= 7`) 1일에도 열린다.
- **특별·희귀 펫**은 `PETS[i].mission`의 `progress[stat] >= need`이면 `ready`.
- **`progress`는 앱이 기록 전체로 다시 셈해 넘긴다:** `stampDays` · `goalsMet` · `certDays` · `officialRaces` · `streakWeeks` · `totalKm`(주에 30km까지만 더한 누적) · `badgeCount` · `peakLeague` · `hillMasters` · `winterEvent` · `daysSinceJoin`. 없는 값은 0.
- 칸의 러너(가상의 상대)의 펫은 0.2 그대로다.

## 5. 돌리는 법

프로젝트 맨 위에서 Node.js 24로 실행한다. 패키지 설치와 빌드가 필요 없다.

```bash
node --test engine/test/
node --input-type=module -e "import('./engine/index.js').then(e=>console.log(Object.keys(e)))"
```

시험은 187개다(`engine/test/index.js`가 목록). 2.0의 기본기·폼·쉼 규칙은 `sim/a4/model.mjs`의 채택안과 `sim/a4/fixtures/growth-a4.json` 8사례 49시점에서 허용 오차 0.000000001로 대조한다(`node sim/a4/make-fixtures.mjs`로 다시 만든다). 파이썬 결과와의 대조도 남아 있다: 성장은 `sim/v05/fixtures/growth.json` 34건(경험치·알림은 그대로 대조하고, 능력치는 파이썬의 숙련·단련 값을 새 식으로 옮겨 대조), 대결은 `sim/v04/fixtures/battle.json` 18건. 대조 파일이 없으면 해당 시험을 건너뛴다. 브라우저에서는 프로젝트를 제공하는 웹 서버에서 `index.js`를 ES 모듈로 가져온다.

2.0부터 `rebuildBody`는 날마다 달리기 힘을 셈해 가장 높았던 힘과 오늘의 상대 칸을 구한다. 3년치 기록(468건)에 110~260ms다. `applyRun`은 기록 앞뒤로 두 번 셈한다. 느리면 앱에서 몸을 저장해 두고 기록이 바뀔 때만 다시 부른다.

아래는 1.8 때 잰 값이다. 이 PC의 Node.js 24.15.0에서 하루 한 건씩 60분짜리 기록 1,000건을 메모리에 만든 뒤 `rebuildBody`만 쟀다. 심박 구간과 오르막이 있는 기록은 첫 호출 51.52ms, 이어서 10회 중앙값 24.23ms였다. 기록당 경로점 121개로 속도를 추정한 경우는 11회 중 최대 39.13ms였다.

## 6. 바뀐 내력

| 날짜 | 판 | 바뀐 것 |
|---|---|---|
| 2026-12-18 | 3.5 | 50km 넘는 한 걸음은 추정 구간 표시가 있어도, 옛 길 요약·지운 기록 구간에서도 거리 0으로 센다(앱 geo.js와 같다). 다시 셀 때 보이는 단계는 앱의 바닥으로 지킨다. |
| 2026-12-17 | 3.4 | 길과 성장용 요약에서 앱과 같은 300m 튐을 뺀다. 다시 셀 때 보이는 단계는 앱의 기존 바닥으로 지킨다. |
| 2026-12-17 | 3.3 | 저장한 길의 끊김과 추정 구간을 구분하고 가입 경계에서 묶음을 나눈다. `runDays` 추가. 첫 기록·복귀 알림과 막판 작전 중복을 막고 옛 기록 반영 때 뒷날을 지킨다. |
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

| 2026-11-20 | 2.0 | **A4 성장 모델.** 능력치 = 10 + 시작 몫 + 지금 기본기 + 폼. 기본기 곡선의 끝을 눕힘(35점 위, 최대 75). 쉼 규칙 "나"(28일 뒤부터 줄고 바닥 80%, 되찾기 3배). 컨디션을 없앰(늘 50). 달리기 힘과 리그 칸(`power`, `cellOf`, `leagueOf`, `ladderAt`, `cellRoster`, `pickLineup`, `cellStanding`), `statParts`, `battleWhatIf`, `applyRun().ladder`를 더함. 몸 자료의 판은 `runee-body/2`(칸 `base`, `start`, `power`, `peakPower`, `cell`이 늘었다). 옛 몸 자료는 `rebuildBody`로 다시 만든다. |
| 2026-12-09 | 3.1 | **2단계(첫 변화)는 도장 날에만.** 가입 뒤 10분 이상 달린 날(하루 합계)이 하루라도 있어야 쌓은 단계가 2 이상이 된다(`body.stamped`, `stageOf`·`stageProgress`). 그 전까지는 기본기가 쌓여도 1단계. 쉼·복귀의 기준과 같다. 능력치·땀방울은 3.0과 같다. |
| 2026-12-09 | 3.0 | **외형 9단계.** 문턱 `STAGE_THRESHOLDS` = 0.01·2·5·8·12·16·22·30(`STAGE_COUNT` 9), 가입 뒤 첫 달리기에 2단계. 보이는 단계(`visibleStage`, `lookAverage`): 28일 그대로, 21일마다 한 단계 내려감, 복귀 첫 도장 날 한 단계 + 3배로 되찾음(`LOOK_REST`). `applyRun`에 `stageBack`, `look`; `stageUp`은 처음 보는 단계만. `stageAt`, `stageFloor`, `visibleStageOf`, `lookProgress`, `runsToNextLook`을 내보낸다. 능력치·대결·리그·땀방울은 2.9와 같다. 파이썬 대조는 옛 문턱으로 단계를 다시 셈해 견준다. |
| 2026-11-22 | 2.9 | **가입 전 기록은 기준으로만.** `options.profile.joinedAt` 앞에 시작한 달리기는 성장·땀방울·도장·선물·공식 판에서 빼고 강도와 알림의 기준으로만 쓴다. `baselineFrom`, `BASELINE`, 이유 코드 `before-join`, `capped.past`. `joinedAt`을 주지 않으면 2.8과 같다. 파이썬 대조판에는 넣지 않았다(대조 사례는 `joinedAt` 없이 돈다). |
| 2026-11-21 | 2.8 | 내 기준 속도를 모르는 동안(10분 이상 기록이 셋 모이기 전)에는 시작 기준보다 느려도 보통 강도로 본다(사용자 결정). 느린 초보의 첫 세 번의 부하가 2.7의 두 배가 된다. 그 뒤와 빠른 기록은 같다. 파이썬 대조판도 같이 고쳤다. |
| 2026-11-21 | 2.7 | **심박은 배분에만.** 인정 부하·땀방울 등 총량은 속도(시간·거리)로 본 강도로 정하고 `zones`는 다섯 능력치로 나누는 데만 쓴다(A4 결정 7). `zones`가 있는 기록의 부하가 2.6과 달라진다(속도와 심박이 같은 강도를 가리키면 같다). 파이썬 대조판 `sim/v05/rules.py`도 같이 고쳤다. |
| 2026-11-20 | 2.6 | 펫: `PETS`(기본 3 · 특별 6 · 희귀 4), `petMeets`, `petItem`, `petBond`(4-4). 다른 결과는 2.5와 같다. |
| 2026-11-20 | 2.5 | `officialEntry`, `OFFICIAL_WINDOW_DAYS`: 공식 판은 최근 7일 안에 달린 사람에게만(사용자 결정). 다른 결과는 2.4와 같다. |
| 2026-11-20 | 2.4 | 메달의 능력치와 배지 수집 보상: `medalsFrom`, `bestMedal`, `badgeCollection`, `MEDALS`, `BADGE_COLLECTION`, `rollGift`의 `kind: 'collection'`(4-3). 성장·대결·기존 선물의 결과는 2.3과 같다. |
| 2026-11-20 | 2.3 | 달려서 받는 선물: `giftDays`, `rollGift`, `giftOdds`, `newGiftPity`, `GIFT`(4-2). 성장·대결의 결과는 2.2와 같다. |
| 2026-11-20 | 2.2 | 달리기 판정 세 겹: `activity`에 `'treadmill'`·`'other'`, `recordingMethod`, `runCadenceShare`를 받는다. 값을 주지 않으면 결과는 2.1과 같다. `RUN_CADENCE_SPM`, `RUN_CADENCE_MIN_SHARE`를 내보낸다. |
| 2026-11-20 | 2.1 | 하루·주의 경계를 한 곳(`lib/dates.js`)에서 정한다. `options.utcOffsetMinutes`와 기록의 `utcOffsetMinutes`를 받는다(없으면 한국 시간, 결과는 2.0과 같다). **폼의 식을 `min(12, 14 × (w/100)^0.75)`로 넓혔다**(2.0은 `12 × w/(w+40)`. `design/A5-다섯쟁점.md` 1장). 같은 기록의 능력치가 2.0보다 조금 높게 나온다. |

## 7. 알려진 한계

- 시각이 없거나 순서가 어긋난 경로는 평균 속도로 강도 구간을 추정한다. 걷기와 달리기가 한 기록의 평균 속도에 섞이면 둘을 따로 고를 수 없다. 시각이 있는 이어 달리기에서는 기록 경계에서도 1km 구간이 이어진다.
- 공식 3판을 기기에서 관리하므로 시계를 바꾸거나 미리 정해진 씨앗으로 결과를 비교하는 일을 막기 어렵다.
- 앱은 공식 판의 결과와 보상을 먼저 기록하고, 지갑에 땀방울과 적용한 보상 ID를 함께 기록한다. 지갑 저장 전에 끊기면 대결 화면을 다시 열 때 복구한다. 여러 탭의 대결 저장은 Web Locks를 지원하는 환경에서 같은 잠금으로 처리한다.
- 주간 한도 뒤에도 고강도 기록을 더하면 땀방울 없이 능력치별 경험치 배분과 쉬운 주 보너스가 달라질 수 있다.
- 달리기 사이 간격이 15분을 넘으면 다른 달리기로 센다. 파이썬 G5에서 자정 뒤 16분 간격으로 나뉜 사례는 다음 날 곡선을 쓰면서 경험치가 더 붙었다. 연속 기록이 자정에서 나뉘는 경우에는 경험치가 같다.
- 재생 위치와 남은 힘은 경주 계산 구간 사이를 보간한다. 추월과 선두 교체는 계산 구간 경계에서 기록한다.
- 보상에는 칭호 칸이 하나라 첫 출전에서 이기면 ‘첫 우승’을 돌려준다. 과거 연습 결과는 저장할 때 `official: false`를 붙여야 칭호 계산에서 빠진다.
- 기록 입력에 휴식 모드 날짜가 없어 쉬는 날은 하루 경험치 0으로 계산한다. `rebuildBody`에 `now`가 없으면 마지막 유효한 달리기가 끝난 한국 날짜를 쓴다. 유효한 기록도 없으면 `asOf`는 `null`이다. 한국 자정에 쉬운 주 보너스를 정산하고, 새로 시작한 날의 휴식 감소는 그날 정산부터 적용한다.

## 8. 2.0에서 화면 방이 바꿀 곳 (제안, `app/`은 이 방이 고치지 않았다)

1. **컨디션 표시를 지운다.** 홈·대결 출전 화면의 컨디션 숫자와 문구, 대결 입력의 `condition`.
2. **`rebuildBody`·`applyRun`에 `profile`을 넘긴다**(`{ now, profile }`). 처음 설정이 `profile.growth.start`에 다섯 능력치의 시작 몫(합계 5 이하)을 저장한다.
3. **상대는 `pickLineup`으로 뽑는다**(`makeOpponents` 대신). 칸은 `body.cell`. 라이벌(자주 만나는 한 명)의 `id`를 저장해 `rivalId`로 넘긴다.
4. **능력치 막대**는 `statParts`로 나눠 그린다(기본기 · 되찾을 몫 · 폼). 말은 "숙련·단련" 대신 "기본기·폼".
5. **내 리그와 오늘의 상대**를 보인다(4-1). 승급 연출은 `applyRun().ladder.promoted`·`leagueUp`.
6. **성장이 보이는 문구**: 라이벌과의 차이(`cellStanding`), "4주 전의 나였다면 N위"(`battleWhatIf`), "칸의 러너 N명보다 빨라요".
7. 저장된 몸(`runee-body/1`)은 앱을 열 때 `rebuildBody`로 다시 만든다. 기록 시각은 가능하면 그 지역 시각과 시간대(`+09:00`)로 저장하고, 해외를 열 때는 기록마다 `utcOffsetMinutes`를 함께 남긴다.

## 본기지에 올릴 결정 사항

- 자정 전후로 15분 넘게 떨어진 기록에 같은 하루 곡선을 이어 쓸지는 별도 규칙이 필요하다.
