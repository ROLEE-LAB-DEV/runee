# 지시: runee 성장·대회 계산 엔진을 TypeScript로 옮기기

runee는 달린 기록으로 캐릭터를 키우고 대회를 여는 러닝 게임 앱이다. 대회 결과는 서버가 확정한다는 설계이고, 서버 함수는 TypeScript로 짤 예정이다. 방 A가 파이썬으로 만든 기준 계산(`sim/v03/`)을 **TypeScript 라이브러리로 옮기고, 파이썬과 같은 결과가 나오는지 시험으로 확인**해라. 사용자에게 되묻지 마라.

## 읽을 것
- `design/A-게임핵심.md` (규칙의 기준. "다른 방이 받아 쓸 숫자" 표와 본문)
- `sim/v03/growth.py`, `race.py`, `contests.py`, `population.py`, `gear_check.py`, `run.py`, `repro_compare.py`, `codex-재현/`(문서만 보고 따로 구현한 것)

## 만들 것: `engine/` (이 폴더 밖은 고치지 않는다. `sim/`은 읽기만)
- `engine/src/growth.ts`: 달리기 기록 → 능력치 성장(하루·주간 한도, 최장 거리 110% 규칙, 휴식 처리 포함)
- `engine/src/race.ts`: 캐릭터 대회 계산(작전, 코스 구간, 흔들림, 장비 보정 상한). 같은 씨앗이면 같은 결과. 관전용 구간별 결과 자료를 함께 돌려준다
- `engine/src/contests.ts`: 합산 대회와 기록 대회의 점수·순위·체급 규칙
- `engine/src/rng.ts`: 씨앗을 받는 난수. 파이썬 쪽과 같은 수열이 필요하면 같은 알고리즘을 양쪽에 맞춘 비교용 함수를 `engine/tools/`에 둔다(`sim/`은 고치지 않는다)
- `engine/src/types.ts`, `engine/src/constants.ts`: 숫자는 한 파일에 모으고 방 A 문서의 어느 절에서 왔는지 주석으로 적는다
- 시험: `engine/test/*.test.ts`. 파이썬 기준 구현으로 뽑은 견본 입력·출력(`engine/test/fixtures/*.json`, 파이썬으로 직접 만들어라)을 TypeScript 결과와 견준다. 성장 20건 이상, 캐릭터 대회 20판 이상, 합산·기록 대회 각 10건 이상
- `engine/README.md`(쉬운 한국어): 무엇인지, 돌리는 법, 파이썬과 견준 결과, 못 맞춘 것과 이유

## 환경
- node v24가 있다. **새 패키지를 설치하지 않는다.** TypeScript 컴파일러가 없으면 node의 타입 제거 실행(`node --experimental-strip-types` 또는 기본 지원)과 `node:test`, `node:assert`만 쓴다. 그것도 안 되면 `.mjs`에 JSDoc 타입으로 쓰고 그 사실을 README에 적는다.
- 파이썬 3.14가 있다. 새 패키지를 설치하지 않는다.

## 끝내기 전에
- 시험을 실제로 돌려 통과시킨다. 통과하지 못한 것은 숨기지 말고 README에 적는다.
- 문서와 파이썬 코드가 서로 다른 곳을 발견하면 README의 "방 A에 알릴 것"에 적는다(문서를 기준으로 삼되 어느 쪽을 따랐는지 적는다).
- 마지막 답변: 만든 파일 목록, 시험 결과(통과 수/전체), 못 맞춘 것, 방 A에 알릴 것.
