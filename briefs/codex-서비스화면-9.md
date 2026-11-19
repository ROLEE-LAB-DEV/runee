먼저 `briefs/codex-서비스화면-공통.md`를 읽고 따른다(문구 규칙, 부품, 파일 밖은 고치지 않기). 그림 파일 이름을 화면 코드에 적지 않는다(그림체를 다시 고르는 중). 고칠 파일: **`app/screens/home.js`(+css), `app/screens/growth.js`(+css)** 뿐이다. 코어(`app/core/app.js`)는 이미 아래 값을 준다.

## 코어가 주는 것 (ctx)
- `ctx.applyRun(runId)` → `{ pending: true }`(계산을 못 해 "반영 대기"로 둠) 또는 `{ newItems, notices, curve, gains, reasons, capped, stageUp, sweat, sweatFull }`. `notices`는 `[{level 1|2|3, text, code, values}]`(높은 단계부터, 없을 수도). `curve`는 `{ usualMinutes, todayMinutes, warmupMinutes, softFrom, dayCapHit, perMinute:[배율...], battery:{ before, after, fullMinutesLeft, floor, step } }`.
- `ctx.pendingRuns()`(반영 대기 기록 배열), `ctx.retryPending()`(다시 계산, 반영된 개수 반환).
- `ctx.growthBattery()` → `{ percent, step, fullMinutesLeft, usualMinutes, todayMinutes, dayCapHit }` 또는 null(엔진이 없을 때 → 아무것도 그리지 않는다).
- `ctx.weeklyStreak()` → `{ current, best, totalWeeks, thisWeekRan }`.
- `ctx.goals.status(runs)` → `{ target:{type:'days'|'minutes', n}|null, days, minutes, met }`(이번 주 진행), `ctx.goalsLib.TARGET_CHOICES`.
- `store 'app'`: `lastNotice {at, items}`, `lastRun {at, runId, curve, reasons}`, `noticeDismissed`(홈 카드를 닫은 시각 ISO, 없으면 undefined).
- `store 'settings'.loadNotices`(기본 켜짐, false면 1단계 알림을 숨긴다).
- 지갑: `store 'wallet'`의 `sweat`는 합계(읽기만 한다). 쓰는 것은 `ctx.wallet`(spend/earn)로만.

## home
1. **성장 반영 시트**(새 기록 카드를 눌렀을 때): 결과가 `{pending:true}`면 "지금은 계산을 마치지 못했어요. 기록은 그대로 저장돼요. 잠시 뒤 다시 반영해요."와 "다시 시도"(`ctx.retryPending()` 뒤 화면 다시 그리기) 단추만 보여 준다(능력치·땀방울 줄 없음). 정상 결과면 시트 **맨 위에** `notices[0]`를 크게 보여 준다(`settings.loadNotices === false`면 1단계는 빼되 2·3단계는 항상 보임). 단계 색(토큰만): 1단계 `--sky-500`/배경 `--sky-100`, 2단계 `--sun-500`/`--sun-100`, 3단계 `--sun-700`/`--sun-200`. 빨강·"위험" 표현 금지, 글은 `text` 그대로. 알림이 2·3단계면 단계 상승 축하 문구·능력치 줄·땀방울 줄을 **알림 아래**에 작게(축하 연출보다 알림이 앞). 그 아래에 `reasons[].text`를 한 줄씩. `curve.battery`가 있으면 "오늘 성장 배터리 {before}% → {after}%". `result.sweatFull`이면 "땀방울이 가득 찼어요. 쓰면 다시 쌓여요."(성장 한도 문구와 다른 문구). `result.newItems`가 있으면 "새 이력 아이템을 얻었어요"(아이템 이름은 `ctx.catalog.itemById(id)?.name`). 한도(`capped.dayCap` 등 true)이거나 `curve.dayCapHit`이면 "오늘 성장은 여기까지 반영돼요. 달린 기록과 인증은 그대로 저장돼요."를 넣고 **이 시트에는 상점·결제 단추나 문구를 넣지 않는다.**
2. **홈 알림 카드**: `app.lastNotice`가 있고 `items[0].level`이 2면 그 날(`ctx.labels.isToday(at)`)만, 3이면 3일 동안(`at`부터 3일 안) `rn-note` 카드로 보인다. 3단계 카드에는 닫기(✕) 버튼 → `store.set('app', {...app, noticeDismissed: 지금ISO})` 후 `noticeDismissed`가 `at`보다 늦으면 안 보인다. **1단계는 홈에 띄우지 않는다.** (지금 있는 "첫 항목만 한 줄" 표시를 이 규칙으로 바꾼다.)
3. **반영 대기 카드**: `ctx.pendingRuns().length > 0`이면 "반영 대기 N개" 작은 카드 + "다시 시도" 단추. 새 기록 알림 카드(applied false·pending 아닌 것)와 따로 둔다.
4. **성장 배터리 한 줄**: 능력치 요약 카드 위나 아래에 `ctx.growthBattery()`가 있을 때만: "오늘 성장 배터리 {percent}%" + `step` 칸(0~4 점 네 개)의 작은 막대(`rn-progress` 또는 네 칸). `fullMinutesLeft > 0`이면 "{N}분 더 가득 자라요". `dayCapHit`이면 "오늘 성장 한도에 닿았어요. 달린 기록과 인증은 그대로 저장돼요."를 쓰고, 이때 **홈의 바로가기 "상점" 단추를 숨긴다**. 색은 4단계(초록→연두→주황→회색, 빨강 금지, 토큰 `--mint-500`, `--mint-400`, `--sun-400`, `--ink-300`).
5. **이번 주 카드**: 이어 달리기는 `ctx.weeklyStreak().current >= 2`일 때만 "N주째 이어 달리는 중"(지금의 `labels.weeksStreak` 사용을 이것으로 교체). 주간 목표: `ctx.goals.status(runs).target`이 없으면 "주간 목표 정하기 ›" 줄(→ `navigate('goals')`), 있으면 링/문구를 "이번 주 목표 {라벨} · {days}일 / {minutes}분"으로(못 채워도 빨간색·경고 금지) + "목표 보기 ›"(→ `navigate('goals')`). 기존의 고정 "3일" 링은 이 값으로 대체.
## growth
1. **성장 곡선 그래프**(능력치 위): `app.lastRun.curve`가 있으면 작은 선 그래프(SVG를 `ui.h`가 아니라 `innerHTML`이 아닌 `document.createElementNS`로 만든다): x = 이번 달리기 분(0~perMinute 길이), y = `perMinute` 배율. 세로 점선으로 `warmupMinutes`("준비 끝"), `softFrom`("줄어들기 시작")을 표시하고, 아래 세 구간 이름 "준비 → 정점 → 줄어듦". 색은 `--c-accent`/`--sun-500` 토큰. 그래프 아래 `app.lastRun.reasons[].text`를 한 줄씩, 도움말 한 줄 "성장 곡선은 게임 규칙이에요. 몸 상태를 재는 것이 아니에요." `lastRun`이 없으면 그래프는 그리지 않고 도움말 줄과 "달리고 나면 여기에 이번 달리기의 성장 곡선이 보여요"만.
2. 능력치 막대 줄에서 장비 보정 표시는 지금대로. 한도 관련 글에는 상점·결제 안내를 넣지 않는다.
끝나면 `node --input-type=module --check`로 문법을 본다.
