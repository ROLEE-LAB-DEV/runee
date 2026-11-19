`engine/` 안에 `runee-engine/1.0`을 구현했습니다. 성장, 장비, 대결과 121장 재생, 연습 상대, 보상, 작전 추천을 포함합니다. 새 패키지는 설치하지 않았습니다.

### 확인 결과

- `node --test engine/test/` **24/24 통과**, 실패와 건너뜀 0건. 파이썬 성장 20개와 대결 18개 사례도 허용 오차 `1e-6` 안에서 일치했습니다. 이 작업 폴더에서는 Windows 상위 경로 권한 오류가 나서 `NODE_OPTIONS=--preserve-symlinks --preserve-symlinks-main`을 적용해 실행했습니다.
- Node에서 `engine/index.js`의 공개 항목 20개를 가져왔습니다. `rg`로 `engine/lib/`와 `engine/index.js`를 검색한 결과 `node:`, `process`, `fs`, `require`, `Date.now`, `Math.random`은 **0건**이었습니다.
- 기록 1,000개는 Node 24.15.0에서 **첫 실행 51.38ms**, 이후 30회 **중앙값 16.59ms**, 최댓값 **157.52ms**였습니다. 브라우저 직접 실행은 정책으로 차단됐고 브라우저 도구는 시간 초과가 나서, 브라우저의 50ms 목표는 확인하지 못했습니다.

### 만든 파일과 옮긴 파일

- 입구와 문서 `engine/index.js`, `engine/README.md`
- 계산 모듈 `engine/lib/`의 `body.js`, `constants.js`, `dates.js`, `describe.js`, `gear.js`, `growth.js`, `match.js`, `race.js`, `replay.js`, `rng.js`, `runs.js`
- 시험 `engine/test/`의 `index.js`, `growth.test.js`, `battle.test.js`, `python-fixtures.test.js`
- 옛 `src/`, `test/`, `tools/`, `package.json`, `codex-마지막답변.md`는 `engine/legacy-ts/`에 보관했습니다.

### 해석과 연결 사항

- 쉬운 주 보너스는 한국 시각 월요일 0시에 확정하고, 새로 시작한 날의 휴식 감소는 자정에 미리 적용하지 않았습니다. 주간 한도에 닿은 뒤 일곱째 날에 쉬운 달리기 3분을 더하는 시험은 통과했습니다. 강도 구성이 달라지는 경우에는 같은 주간 인정 부하에서도 능력치별 경험치나 쉬운 주 보너스가 달라질 수 있습니다.
- 승부 구간은 순위가 가장 많이 바뀐 곳을 먼저 골랐고, 변화가 같으면 앞뒤 선수와의 시간 차가 더 크게 바뀐 곳을 골랐습니다. 첫 출전에서 이기면 칭호 하나에 `첫 우승`을 담고, 9위에는 땀방울 8개를 적용했습니다.
- 기존 호출은 그대로 쓸 수 있습니다. README의 재생 예시는 요청대로 121장과 `finish` 이벤트를 반영했고, 보상의 `history`는 생략할 수 있습니다. 파이썬 자료의 초 단위 강도와 거리별 시간은 시험에서만 앱 형식으로 바꿨습니다.
- 앱 연결부는 현재 최근 14개 기록만 넘기고 땀방울도 별도로 계산합니다. 엔진 규칙을 앱에 그대로 반영하려면 앱에서 기록 전체를 넘기고 `rewards.sweat`을 사용해야 합니다. 이번 작업은 `engine/` 범위까지만 반영했습니다.