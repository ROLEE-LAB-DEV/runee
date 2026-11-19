먼저 `briefs/codex-서비스화면-공통.md`를 읽고 따른다(문구 규칙, 부품, 파일 밖은 고치지 않기). 아래에서 말하는 캐릭터 모듈 약속은 `app/character/점검.md`의 10-5절·11-2절과 `app/character/index.js`·`options.js`에 있다. 새 아이템 id는 캐릭터 방 그림 이름과 같다(`shoes-1`, `top-1`, `acc-headband`, `acc-sunglasses`, `acc-cap`, `medal-5k` …).

# 고칠 파일: `app/screens/home.js`(+css), `app/screens/growth.js`(+css)
## home
1. **이번 주 칸은 도장**: 월~일 일곱 칸 중 달린 날에만 도장(채워진 원 + 체크 아이콘 `rn-i-check`, 주색)을 찍고, 안 달린 날은 **그냥 비워 둔다**(빨간 표시·경고 색·"못 달렸어요" 글 금지, 점선도 쓰지 말고 연한 빈 원). 오늘 칸만 테두리로 구분. 거리 막대는 지금처럼 두어도 되지만 도장이 눈에 띄어야 한다.
2. **이어 달리기는 주 단위**: `ctx.labels.weeksStreak(runs)`(코어가 곧 추가, 숫자 반환: 그 주에 한 번이라도 달린 주가 이어진 개수. 이번 주에 아직 안 달렸어도 지난주까지 이어졌으면 끊지 않는다)로 "N주째 이어 달리는 중"을 이번 주 카드에 작게 보여 준다(2 이상일 때만, 큰 숫자 금지). 기존의 "연속 며칠" 표현이 있으면 모두 없앤다. 주간 목표 링은 "이번 주 달린 날 N일" 정보로만 쓰고 압박 문구 금지.
3. **알림 자리(notices)**: `ctx.applyRun`의 결과 `result.notices`(배열, 원소는 문자열 또는 `{text}`; 없을 수도 있음)가 있으면 성장 반영 시트의 능력치 목록 아래에 `rn-note`로 한 줄씩 보여 준다. 홈에는 `ctx.store.get('app')?.lastNotice`(`{at, items}`; `ctx.labels.isToday(at)`일 때만)를 `rn-note` 한 줄로(첫 항목만). 값이 없으면 아무것도 보이지 않는다. 한도에 닿았다는(`capped`) 안내 글은 "오늘 성장은 여기까지 반영돼요. 기록과 인증은 그대로 저장돼요." 로 쓰고, **그 시트·카드에는 상점·결제 단추나 문구를 넣지 않는다.**
4. 몸 변화 끄기는 지금처럼 `bodyChangeVisible`만 캐릭터에 넘긴다(`stage: 1`을 따로 넣지 않는다, 캐릭터 모듈이 처리). 단계 이름 줄은 `ctx.character.stageOf?.(character)`의 `shown`을 쓸 수 있으면 쓴다.
## growth
1. 지금 단계 표시와 5단계 띠의 "현재" 칸은 `ctx.character.stageOf(character)`가 있으면 `shown`을 기준으로(몸 변화가 꺼져 있으면 1단계 모습), 문턱 진행 막대는 엔진 값(`stageProgress`) 그대로.
2. 지금까지의 변화 목록·캐릭터 그림에서 `data.stage = 1` 같은 덮어쓰기를 없애고 `bodyChangeVisible`만 넘긴다.
3. 한도(`capped`) 관련 글이 있으면 위와 같은 문구 원칙(상점·결제 안내 없음).
끝나면 `node --input-type=module --check`로 문법을 본다.
