엔진을 `runee-engine/1.6`으로 올렸습니다. 성장 배터리는 기존 하루 누적 곡선을 그대로 쓰고, 한국 자정에 100%로 돌아옵니다. 주간 이어 달리기는 한국 시간 월요일 기준으로 성장에서 인정된 달리기만 셉니다. 한도 알림에는 “달린 기록과 인증은 그대로 저장돼요.”와 배터리 퍼센트를 넣었습니다.

**시험 111개 통과**했습니다. 실패와 건너뜀은 0개이며, 파이썬 성장·대결 대조도 통과했습니다. 접전 표시가 붙어도 순위와 결승 시간이 같은 것을 확인했습니다. 이 작업 환경에서는 Node 경로 권한 오류를 해결하기 위해 `--preserve-symlinks`와 `--preserve-symlinks-main`을 설정하고 `node --test engine/test/`를 실행했습니다.

**바꾼 파일**

- `engine/index.js`, `engine/README.md`
- `engine/lib/`의 `constants.js`, `dates.js`, `growth-curve.js`, `growth-feedback.js`, `growth.js`, `replay.js`
- `engine/test/`의 `growth.test.js`, `battle.test.js`, `python-fixtures.test.js`

**README에 더한 모양**

- `growthBattery` — `{ percent, step, fullMinutesLeft, usualMinutes, todayMinutes, dayCapHit, resetsAt }`
- `weeklyStreak` — `{ current, best, totalWeeks, thisWeekRan, weekStart }`
- `applyRun`과 `checkRun`의 `curve.battery` — `{ before, after, fullMinutesLeft, floor, step }`
- `replay.closeFinish` — `{ close, ids, gapSec, fromT }`. 코스 90% 지점의 1·2위를 먼저 보고, 접전 기준을 넘으면 내 선수와 바로 앞·뒤 선수를 확인합니다. 접전이 없으면 `ids`는 빈 배열, `gapSec`과 `fromT`는 `null`입니다.