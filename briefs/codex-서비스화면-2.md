먼저 `briefs/codex-서비스화면-공통.md`를 끝까지 읽고 그 약속을 모두 따른다. 이 지시문은 만들 화면만 정한다.

# 이번에 만들 파일: `app/screens/home.js`(+`home.css`), `app/screens/records.js`(+`records.css`)

## home (route `home`)
위에서 아래로:
1. 위쪽 줄: 왼쪽 "안녕하세요, {이름}"(보조 글: 오늘 날짜 `ctx.labels.dateKo(new Date().toISOString())`), 오른쪽 땀방울 `rn-coin`(`wallet.sweat`)과 설정 아이콘 버튼(→ `settings`).
2. **캐릭터 무대**(`rn-stage`, 높이 약 300px, `rn-stage--float`): `ctx.character.render`로 서 있는 캐릭터(몸 변화 표현 끄기는 공통 문서의 방법). 아래에 단계 이름(`ctx.labels.STAGES`)과 "외형 N/5 단계"(`rn-badge`), 무대 위에 말풍선(`rn-bubble`)으로 짧은 인사(상황별: 새 기록 있음 / 오늘 쉬는 날 / 아직 달린 적 없음. 쉬는 날 말: "오늘은 쉬어도 괜찮아요").
3. **새 기록 알림**: `runs` 중 `applied === false`가 있으면 가장 최근 것을 큰 카드(`rn-card--sun` 또는 `rn-card--tinted`)로 "새 기록이 들어왔어요 · 5.2km · 32분"과 두 단추: "성장에 반영하기"(→ `ctx.applyRun(id)`를 부르고 결과 `{gains, reasons, capped, stageUp, sweat}`를 `ctx.ui.sheet`로 보여 준다: 오른 능력치별 `+값`(`rn-gain`, `data-stat`), 이유 글(`reasons[].text`), 땀방울 +N, 단계가 올랐으면 큰 축하 한 줄("외형이 N단계가 됐어요"), 하루 한도에 걸렸으면(`capped`에 true인 값이 있으면) 안내 한 줄. 닫으면 화면을 다시 그린다), "오늘의 훈련 보기"(→ `navigate('run', {runId})`). 이 알림이 없으면 같은 자리에 "달리기 시작" 큰 단추(→ `navigate('run')`).
4. **능력치 요약**: `ctx.engine.displayStats(body)`의 다섯 개를 작은 막대 5줄(`ctx.ui.statBar`)과 컨디션(30~75, `rn-progress--gold`와 "좋아요/보통/쉬어 가요" 말). "성장 자세히 보기"(→ `growth`). 컨디션 설명: "그날 상태예요. 쉬어도 벌은 없어요."
5. **이번 주**: 월~일 일곱 칸 막대(그 주 `runs`의 날짜별 km; 오늘 칸 강조)와 "이번 주 N일 달렸어요 · 합계 N.Nkm". 주간 목표는 "3일"로 `rn-ring`(`--val`)과 "이번 주 목표 3일 중 N일". 압박하는 문구 금지.
6. **오늘의 캐릭터 대결 한 판**: `ctx.catalog.contestById('daily')`를 카드로("오늘의 대결 · 매일 오후 8시 · 장비 없이 능력치로 겨뤄요"). 단추 "대결 보기"(→ `navigate('battle', {contestId:'daily'})`). 오늘 이미 `battles`에 `contestId==='daily'`가 오늘 날짜로 있으면 결과 한 줄(등수).
7. 바로가기 줄: "꾸미기"(→ wardrobe), "상점"(→ shop), "대회"(→ contests) 작은 단추 3개.
빈 상태(기록 0개)도 어색하지 않게: 능력치는 시작값 10, 이번 주 막대는 모두 0, 말풍선 "첫 달리기를 기다리고 있어요".
숫자 표시는 `ctx.labels`의 `km`, `dur`, `pace`, `isToday`, `dateKo`, `clock`을 쓴다.

## records (route `records`, 아래 탭 "내 기록")
1. 제목 "내 기록", 오른쪽 설정 아이콘(→ settings).
2. 요약 `rn-metrics` 3칸: 이번 달 거리(km), 이번 달 횟수, 누적 거리(km). 아래 작은 글: "달린 시간 누적 N시간 N분".
3. `rn-seg` 3칸: 달린 기록 / 지난 인증 / 지난 대결.
   - **달린 기록**: 최신순 `rn-list`. 줄: 날짜(`dateKo`), 거리·시간·페이스, 출처 배지(`source`: sample→"견본", gpx→"파일", gps→"위치", health→"건강 저장소", manual→"직접 입력"), 성장 반영 여부(반영함 / 아직 반영 전 — 반영 전이면 "성장에 반영" 작은 단추 → `ctx.applyRun`), 줄을 누르면 바닥 시트로 상세(경로 유무, 출처, "인증 만들기" → `navigate('share', {runId})`, "오늘의 훈련에서 보기" → `navigate('run', {runId})`). 직접 입력 기록에는 "대회에는 쓰이지 않아요" 한 줄. 기록이 없으면 `ui.empty`("아직 달린 기록이 없어요", "달리기 탭에서 시작할 수 있어요", 단추 → run).
   - **지난 인증**: `certs`(runId로 `runs`와 연결해 날짜·거리, 종류: 그림/영상/GIF). 줄을 누르면 `navigate('share', {runId})`. 없으면 빈 화면.
   - **지난 대결**: `battles`(대회 이름은 `ctx.catalog.contestById(contestId)`, 등수 "3위 / 8명", 보상 글, 날짜). 없으면 빈 화면("아직 나간 대결이 없어요" + 대회로 가기).
4. 달린 기록이 길면 처음 10개만 보이고 "더 보기" 단추(누르면 10개씩 추가).
5. 아래에 안내 `rn-note`: "경로는 이 기기 안에서만 다뤄요. 공유할 때 출발·도착 구간은 기본으로 가려져요."
