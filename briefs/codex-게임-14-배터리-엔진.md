# Codex 지시: 성장 배터리·주 단위 이어 달리기·접전 표시 (게임 방 14, 엔진)

작업 폴더는 runee 프로젝트 맨 위. 쉬운 한국어. 설치 금지. **고칠 수 있는 곳: `engine/`(index.js, lib, test, README)만.** 같은 시간에 다른 작업이 `app/game/`을 고치고 있으니 그 폴더는 건드리지 않는다.

읽을 것: `design/A3-성장곡선.md`의 **3-9 오늘 성장 배터리, 3-10 주 단위 이어 달리기, 6장의 하루 상한 문구**, `engine/README.md`, `engine/lib/growth-curve.js`, `growth-feedback.js`, `race.js`, `replay.js`.

## 할 일

1. **성장 배터리:** 배터리(%) = round(100 × 하루누적(D)), D = 오늘(한국 날짜) 이미 달린 분, 바닥 10, 4칸(`step`: 4=100~76, 3=75~51, 2=50~26, 1=25~10). 성장 계산에 쓰는 하루 누적 곡선(평소 시간 T 기준)과 **같은 함수**를 써서 숫자가 어긋나지 않게 한다.
   - `applyRun(...).curve.battery = { before, after, fullMinutesLeft, floor: 10, step }` — 이번 기록 전·후의 배터리, 평소 시간까지 남은 분(0 아래면 0).
   - `checkRun(...).curve.battery` 같은 모양(진행 중 기록 기준).
   - 새 함수 `growthBattery(runs, { now })` → `{ percent, step, fullMinutesLeft, usualMinutes, todayMinutes, dayCapHit, resetsAt }` (`resetsAt`은 다음 한국 자정 ISO). 앱을 열 때 홈이 쓴다.
2. **주 단위 이어 달리기:** `weeklyStreak(runs, { now })` → `{ current, best, totalWeeks, thisWeekRan, weekStart }`. 한국 시간 월요일 시작 주. 인정된 달리기(직접 입력·시간 0·걸음 기록만인 날 제외 — 성장 계산과 같은 판정)가 그 주에 하나라도 있으면 달린 주. `current`는 지난주까지 이어진 달린 주 수(+ 이번 주를 달렸으면 1). 이번 주를 아직 안 달렸어도 지난주를 달렸으면 끊기지 않는다.
3. **한도 문구:** `stat-cap` "오늘 {능력치}에 더할 몫이 찼어요. 달린 기록과 인증은 그대로 저장돼요.", `day-cap` "오늘은 여기까지 자랐어요. 내일 또 자랄 수 있어요. 달린 기록과 인증은 그대로 저장돼요.", `growth-enough`에도 끝에 "달린 기록과 인증은 그대로 저장돼요."를 붙인다. 알림 객체에 `values.battery`(그때의 배터리 %)를 더한다.
4. **접전 표시(연출용, 결과에 영향 없음):** `battle(...).replay.closeFinish = { close, ids, gapSec, fromT }` — 마지막 10% 구간에 들어설 때 1·2위(또는 `isMe` 선수와 바로 앞·뒤 선수) 사이의 결승 시간 차가 1.5초 이하이면 `close: true`, `ids`는 그 두 선수, `gapSec`은 결승 시간 차, `fromT`는 느린 화면을 시작할 재생 시간 비율(마지막 10% 구간에 들어서는 시점). 같은 입력이면 같은 값. `places`·시간은 바뀌지 않아야 한다(시험으로 확인).
5. 시험 추가: 배터리가 하루 누적 곡선과 같은 값(평소 30분: 30분 100, 45분 65, 60분 39, 120분 11, 150분 10), 자정에 100으로 돌아옴, 이월 없음(어제 안 달려도 오늘 100 그대로), 주간 이어 달리기(이번 주 아직·한 주 빠지면 끊김·직접 입력 제외), 한도 문구에 "그대로 저장돼요" 포함·금지어 없음, closeFinish가 결과를 바꾸지 않음. `node --test engine/test/` 모두 통과(파이썬 대조 포함).
6. `VERSION` 'runee-engine/1.6', README에 `growthBattery`·`weeklyStreak`·`curve.battery`·`replay.closeFinish` 모양과 바뀐 내력.

마지막 답변: 바꾼 파일, 시험 통과 수, README에 더한 모양 요약.
