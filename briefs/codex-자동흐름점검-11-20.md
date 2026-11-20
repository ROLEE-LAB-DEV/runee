# Codex 지시: 앱 전체 흐름 자동 점검 도구 만들기 (2026-11-20)

`tools/smoke/` 아래에 **설치 없이** 돌아가는 자동 점검 도구를 만든다. 사람이 손으로 누르던 확인(처음 설정 → 홈 → 성장·꾸미기·목표·상점 → 대회·대결 한 판 → 오늘의 훈련 → 인증 만들기 → 내 기록·설정)을 한 번에 돌려, 화면이 깨진 곳을 찾게 한다. **`app/`·`engine/`은 고치지 않는다**(다른 방이 고치는 중). 커밋하지 않는다.

## 만드는 법
- Node 24 내장 기능만 쓴다(전역 `WebSocket`, `fetch`, `child_process`). npm 패키지 설치 금지. 크롬은 `C:\Program Files\Google\Chrome\Application\chrome.exe`.
- 크롬 실행 옵션(이 PC 규칙, 빼면 안 됨): `--headless=new --remote-debugging-port=<빈 포트> --user-data-dir=<임시 폴더> --disable-extensions --disable-component-update --disable-background-networking --disable-default-apps --disable-sync --no-first-run`. **끝나면(실패해도) 크롬을 끄고 임시 프로필 폴더를 지운다.** 견본: `C:\Users\user\claude\ronleehomepage\_mission\site\ops\bin\chrome-temp.mjs`(읽기만).
- 앱 서버: `python app/core/serve.py <포트>`를 도구가 띄우고 끝나면 끈다(환경 변수 `RUNEE_NO_BROWSER=1`로 브라우저 자동 열기를 막는다). 포트가 겹치면 serve.py가 다음 번호를 쓰므로 출력의 "주소" 줄을 읽는다.
- CDP(크롬 개발자 도구 규약)로 `Page.navigate`, `Runtime.evaluate`(버튼 글자로 찾아 누르기), `Emulation.setDeviceMetricsOverride`(360×780, 412×915), `Page.captureScreenshot`를 쓴다. 콘솔 오류(`Runtime.exceptionThrown`, `Log.entryAdded` error), 실패한 요청(`Network.loadingFailed`, 404)을 모은다.
- 두 상태로 돈다: ① 빈 상태에서 처음 설정을 끝까지(이름 입력, 설문 답, 다음…) ② 견본 자료('active', `app/core/sample.js`의 `loadSample`을 `Runtime.evaluate`로 불러와 다시 읽기). 대결은 공식 한 판을 "결과 바로 보기"로 끝까지. 인증은 그림(PNG) 하나를 만들 때까지(파일 저장 대화상자는 막거나 건너뛴다).
- 화면마다: 콘솔 오류 수, 실패한 요청, 가로 넘침(`scrollWidth > innerWidth`), 44px보다 작은 누르는 것의 수, 캡처 한 장(360 폭).

## 결과
- 실행: `node tools/smoke/run.mjs` (선택: `--width 412`, `--only home,battle`). 오류가 하나라도 있으면 종료 코드 1.
- 보고: `tools/smoke/결과/최근.md`(화면별 표: 화면 | 오류 | 실패한 요청 | 넘침 | 작은 단추 | 캡처 파일)와 캡처 PNG. **최근 한 벌만 남기고 예전 결과는 지운다.**
- `tools/smoke/README.md`: 쓰는 법, 무엇을 보는지, 한계.
- 다 만든 뒤 **한 번 실제로 돌리고**, 마지막 메시지(한국어)에 찾은 문제 목록(화면, 증상, 콘솔 메시지 첫 줄)을 적는다. 앱은 고치지 않는다.
