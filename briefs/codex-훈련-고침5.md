# `app/run/` 고침 5차: 성장 곡선(A3) 엔진 값 연결

먼저 `briefs/개발-2차-성장곡선·경제-연결.md`의 "본기지 확인과 결정"과 "오늘의 훈련 방" 절, `app/game/점검.md`의 "오늘의 훈련 방" 항목(230~234행 근처, 261행), **`engine/README.md`의 1절(`applyRun`·`checkRun`·알림·`curve.battery` 모양)**, `app/run/점검.md`를 읽는다. `app/run/` 밖은 고치지 않는다(`engine/`, `app/core/`는 읽기만). 끝나면 `node --preserve-symlinks --preserve-symlinks-main --test 'app/run/test/*.test.js'` 통과, 마지막 답변에 항목별로 적는다. 앞서 한 것(가리기 구간·페이드, 지도 받기 동의, 3비율 카드, 몰입 `ctx.setImmersive`, 성장 순간)을 깨지 않는다. 화면 문구에 "측정·부상 위험·근력"과 운동 지시("속도를 줄이세요" 등), 상점·결제 안내를 쓰지 않는다. 한도·쉬는 날을 벌처럼 보이게 하지 않는다.

## 1. 기록 중 알림 (실험 위치 기록 화면)
`lib/recorder.js`로 기록하는 동안 약 60초에 한 번(그리고 기록을 끝내기 직전 한 번) `ctx.engine.checkRun(진행 중 기록, 최근 기록, {now})`를 부른다. 진행 중 기록 = `{id, startedAt, durationSec, distanceM, route(점 t 포함), source:'gps'}`, 최근 기록 = `ctx.store.get('runs')` 중 이미 있는 것. `ctx.engine.checkRun`이 없거나 던지면 조용히 건너뛴다(알림이 없다고 기록이 멈추면 안 된다). 돌려받은 `notices`를 높은 단계부터 보되 **같은 `code`의 알림은 한 번만**(기록 시작 때마다 기억 초기화) 화면 띠로 보인다. 띠: 단계별 색(1단계 파랑, 2단계 주황, 3단계 진한 주황 — `design/ui`·`app/design/tokens.css`의 변수), 문장은 `notice.text` 그대로(엔진이 준 문장에 운동 지시·상점 문구를 더하지 않는다. `상점·결제·구매·충전` 단어가 든 알림은 걸러 낸다), 닫기 버튼, 일정 시간(예 15초) 뒤 자동으로 접힘, **소리·진동 없음**(`navigator.vibrate`, `Audio` 호출 금지, 시험으로 확인). 접근성용 `role="status"`(`aria-live="polite"`). 1단계는 설정에서 끌 수 있는 약속(`store 'settings'.hideLevel1Notices`)을 존중한다(`true`면 1단계 띠를 안 보인다). 기록 화면 상태와 unmount 때 타이머 정리. 시험: 가짜 `checkRun`으로 같은 code가 두 번 와도 한 번만 보이는지, 1분 간격 호출, 없는 엔진·던지는 엔진, 진동·소리 호출 없음, 필터.

## 2. 달린 뒤 화면: 성장 배터리 앞 → 뒤, 알림 먼저
`ctx.applyRun(runId)`(app/core)는 `curve`를 돌려주지 않는다. 그래서 **반영 직전에** `ctx.engine.checkRun(run, 이 기록을 뺀 반영된 기록들)`을 불러 `curve.battery.before/after`를 얻어 둔다(실패하면 배터리 줄을 그냥 뺀다). 성장 요약과 성장 순간 화면에 "이번 달리기로 100% → 72%"(같은 값이면 "오늘 성장은 그대로예요" 같은 중립 문장, 하루 한도에 닿으면 알림 문장 그대로, 쉬운 말) 한 줄을 보인다. 4칸 막대(`curve.battery.step`)는 그리지 않아도 된다. **알림(`ctx.applyRun`의 `notices`, 없으면 반영 직전 `checkRun`의 `notices`)이 있으면 축하 연출(`growth-moment.js`의 빛·캐릭터·능력치 알약·막대)보다 먼저** 맨 위에 크게 보인다: 2·3단계가 있으면 알림이 먼저 나오고 "확인" 뒤에 연출이 시작되며, 1단계는 연출 끝에 작게. 색은 1단계 파랑·2단계 주황·3단계 진한 주황. 한도(`day-cap`/`stat-cap`/`growth-enough`) 알림이 있을 때는 그 화면에 상점·결제 단추가 없고 "달린 기록과 인증은 그대로 저장돼요"(엔진 문장에 이미 있으면 중복하지 않음)가 보인다. 현재 `notices`를 문자열로만 다루는 `index.js`의 `summary.notices`를 `{level, code, text}` 객체로 바꾼다. 시험: 알림 정렬·선택, 배터리 문장 만들기, 연출 순서(알림 있을 때 알림 단계가 먼저인 상태 기계), 상점 문구 필터.

## 3. 기록 형식 (`lib/geo.js` `buildRun`, `lib/gpx.js`, `index.js`, `lib/recorder.js`)
- **같은 운동은 늘 같은 id:** 시간이 없는 GPX·CSV에서 파일 수정 시각(`lastModified`)으로 `startedAt`을 만들고 있다면, **id는 `startedAt`을 쓰지 않고** 정규화한 경로·점 수·거리의 지문으로만 만든다(파일 수정 시각을 id에 넣지 않는다). 시간이 있는 파일은 지금처럼. 견본은 `sample-<슬러그>` 그대로. 같은 파일을 두 번 불러도 한 번만 들어가는 시험.
- `zones`: 분 단위 `[z1,z2,z3,z4,z5]` 배열(숫자). 엔진이 둘 다 받지만 약속대로 배열로. 시간·거리 정보로 추정한 값이라 `estimateZones` 결과를 배열로 바꿔 넣거나, 신뢰하기 어려우면 `null`로 두고 엔진이 속도로 채우게 한다(판단해서 점검.md에 적는다).
- `climbM`: 오르막(m)을 `climbM`으로 넣는다(있으면 `elevGainM`도 유지).
- 경로 점에 `t`(초, 시작부터). 시간이 없으면 null(그대로).
- `startedAt`: 시간대가 든 ISO(예 `2026-11-18T06:32:00+09:00`, UTC `Z`면 `Z`도 허용하되 기기에서 만든 시각(위치 기록·견본 가져오기)은 기기의 시간대 오프셋으로).
- `activity: 'run' | 'walk'`: 평균 속도가 1.4m/s 미만이면 `'walk'`, 아니면 `'run'`(GPX 안의 `<type>`(running/walking)이 있으면 그것을 우선). 걷기 기록도 그대로 넣되 화면에서 "걷기 기록이에요(성장은 달리기만 올라요)" 한 줄.
- 시험: 위 필드가 `buildRun` 결과에 들어 있는지, id 안정성, 걷기·달리기 판정.

## 4. 시험·확인
위 시험을 더해 전부 통과시킨다. 이 방에서 지켜야 할 것: `ctx.engine.checkRun`·`growthBattery`가 없는 환경(`dev.html`의 임시 엔진)에서도 던지지 않는다(그때는 알림·배터리 줄이 안 보임).
