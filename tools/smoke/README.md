# 앱 자동 흐름 점검

Windows에서 프로젝트 루트에서 실행합니다. Node.js 24, Python, 기본 경로에 설치된 Chrome을 씁니다. npm 설치는 필요 없습니다.

```powershell
node tools/smoke/run.mjs
node tools/smoke/run.mjs --width 412
node tools/smoke/run.mjs --only home,battle
```

기본 화면은 360×780이고 `--width 412`는 412×915에서 점검·캡처합니다. `--only`에 사용할 이름은 `onboarding,home,growth,wardrobe,goals,shop,contests,battle,run,share,records,settings`입니다. 선택한 화면과 거기까지 도달하는 데 필요한 단계를 실행합니다. 선행 단계에도 오류가 있으면 보고합니다.

전체 실행은 빈 프로필에서 러너 이름과 설문 답, 펫 이름을 입력해 처음 설정을 완료하고 빈 훈련 화면을 확인합니다. 이어 앱의 `loadSample`로 `active` 자료를 넣고 다시 읽어 홈, 성장, 꾸미기, 목표, 상점, 대회, 오늘의 훈련, 내 기록, 설정을 엽니다. 대회에서는 공식 대결을 시작해 ‘결과 바로 보기’로 결과를 확인하고, 인증에서는 앱이 만든 PNG 미리보기를 검증합니다. 크롬에서 다운로드를 막습니다. 실행이 끝나면 도구가 띄운 서버와 크롬을 종료하고 임시 프로필을 지웁니다.

[최근 보고서](결과/최근.md)와 화면별 PNG는 `결과/`에 저장됩니다. 재실행하면 이 도구가 만든 이전 캡처와 보고서를 교체합니다. 콘솔 오류, HTTP 4xx·5xx, 실패한 네트워크 요청, 문서의 가로 넘침, 흐름·실행 오류 중 하나라도 있으면 종료 코드가 1입니다. 네트워크 실패가 크롬 로그에도 나오면 두 열에 함께 표시될 수 있습니다. 작은 단추 수는 검토 지표로 보고하며 종료 코드에 반영하지 않습니다.

이 PC의 관리형 Codex 실행에서 Chrome 하위 프로세스가 시작되지 않아 CDP 시간이 초과됐습니다. 이번 검증에는 환경 변수 `RUNEE_SMOKE_CHROME_DIAGNOSTIC=1`을 사용했습니다. 이 옵션은 테스트용 Chrome에만 `--disable-gpu --in-process-gpu --no-sandbox`를 전달합니다. 기본 명령은 Chrome의 기본 프로세스 격리를 사용합니다.

가로 넘침은 문서의 `scrollWidth > innerWidth`로 확인하므로 내부 스크롤 영역이나 부분적으로 가려진 요소는 캡처를 함께 봐야 합니다. 작은 단추는 활성 컨트롤의 DOM 경계 중 한 변이라도 44 CSS px보다 작은 경우를 셉니다. 레이블이나 CSS로 넓힌 실제 탭 영역과 차이가 날 수 있습니다. 화면 크기는 CDP로 설정하고, 조작은 자동으로 버튼을 찾아 누르는 방식으로 진행합니다. 실제 폰의 제스처, 화면의 미적 품질, 위치·헬스 커넥트, 시스템 공유창은 수동 점검이 필요합니다.

## 폰 앱 흉내 흐름 (`--native`)

```powershell
node tools/smoke/run.mjs --native --width 412 [--km 0.5]
```

크롬에 가짜 `window.Capacitor`(안드로이드, Share·Filesystem·Geolocation·Health 플러그인 흉내, `fake-phone.mjs`)를 넣고 폰에서 쓰는 길을 밟습니다: 처음 설정 → 헬스 커넥트 허락·지난 8주 가져오기(손 입력·겹치는 기록·짧은 기록·자전거를 섞은 가짜 자료) → 성장 연출 → 다시 가져오기(중복 없음) → 가짜 강변 길(`route.mjs`, `--km`)로 위치 기록 → 인증 공유·저장(공유 호출이 들어왔는지) → 백업·요약 내보내기(`<a download>`로만 가면 실패). 결과는 `결과/최근-폰흉내.md`와 `결과/폰흉내-NN.png`(기본 `최근.md`와 따로)이고, 실패가 아닌 관찰(가져온 개수·성장 연출 글 등)은 보고서 끝 "관찰"에 적습니다. 실제 폰 웹뷰에는 `--phone`(`tools/phone/README.md`).

## 느린 폰 흉내 성능 (`perf.mjs`)

```powershell
node tools/smoke/perf.mjs [--slow 4] [--save-baseline] [--skip-video] [--seconds 5]
```

CPU를 4배 느리게 + 412×915로 첫 화면까지 시간(처음 설정·홈), 대결 관전 프레임(평균 fps·느린 5%), 인증 그림·영상·GIF 만들기 시간, 자바스크립트 메모리를 잽니다. `성능기준.json`(git에 포함)과 비교해 30% 넘게 나빠진 항목이 있으면 종료 코드 1이고, `--save-baseline`으로 기준을 새로 저장합니다. 결과는 `결과/성능-최근.md`. 메모리 여유가 1.5GB 아래면 돌리지 않고 미룹니다. 헤드리스 크롬은 그래픽 가속이 없어 프레임 숫자는 같은 PC·비슷한 부하일 때만 비교하세요(다른 작업이 CPU를 쓰면 ±2배 흔들려요).
