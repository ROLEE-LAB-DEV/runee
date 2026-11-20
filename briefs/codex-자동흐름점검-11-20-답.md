`tools/smoke/`에 설치 없이 실행하는 자동 점검 도구를 만들었습니다. 실행 명령은 `node tools/smoke/run.mjs`입니다. [사용법](C:/Users/user/Documents/runee/tools/smoke/README.md) · [최근 보고서와 캡처](C:/Users/user/Documents/runee/tools/smoke/결과/최근.md)

360×780 전체 34개 화면·단계와 412×915 `home,battle`을 실제로 점검했습니다. 빈 상태의 처음 설정, 공식 대결 결과 저장, 인증 PNG 생성을 확인했습니다.

- **처음 설정 첫 화면** — `/favicon.ico` 요청이 HTTP 404로 실패했습니다. 콘솔 첫 줄은 `Failed to load resource: the server responded with a status of 404 (File not found)`입니다. 두 실행 모두 이 오류로 종료 코드 `1`을 반환했습니다.
- **작은 조작 요소** — 360px에서 한 변이 44px 미만인 요소가 설정 11개, 성장 8개, 홈에서 상태별 4개로 집계됐습니다. 가로 넘침은 관찰되지 않았습니다.

관리형 Codex에서 기본 Chrome 실행은 CDP 응답 시간이 초과되어, 실제 점검에는 테스트용 Chrome에 `--no-sandbox`를 전달하는 진단 옵션을 사용했습니다. 점검용 Chrome과 서버를 종료하고 임시 프로필 삭제를 확인했습니다. 변경은 `tools/smoke/`에만 저장했고 커밋하지 않았습니다.