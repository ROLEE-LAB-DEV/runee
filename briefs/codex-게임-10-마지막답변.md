A3 성장 곡선을 **`runee-engine/1.4`**에 반영했습니다. 분마다 성장을 계산하고, 하루 경험치는 합계 190점과 능력치당 57.9점에서 제한합니다.

- **시험 75개 통과.** 파이썬 v05 성장 34건은 허용 오차 `1e-6` 안에서 일치했고 알림 단계도 모두 맞았습니다. v04 대결 18건도 통과했습니다. 이 작업 폴더의 Windows 경로 권한 때문에 Node 경로 옵션을 붙여 실행했습니다.
- **1,000건 계산.** 60분 기록 기준 `rebuildBody` 첫 호출은 **51.52ms**, 이후 10회 중앙값은 **24.23ms**였습니다. 기록당 경로점 121개를 넣은 시험의 최대는 **39.13ms**였습니다.
- **README에 더한 모양.** `applyRun`에 `notices`, `curve`, `capped.dayCap`, `capped.soft`를 추가했습니다. `checkRun(partialRun, recentRuns, options?)`은 `{ notices, curve }`를 돌려줍니다. 지정된 수정 범위에 맞춰 `engine/lib/growth.js`에서 가져옵니다.

**명세와 파이썬을 대조하며 정한 점**

- A3 4장은 비어 있어 3장과 파이썬 결과에 공통으로 적힌 확정값을 썼습니다. 하루 누적은 A3 부록대로 현재 분을 더하기 직전 값으로 계산합니다.
- 이어진 GPS 기록은 1km 구간을 이어서 계산합니다. 별도 기록으로 확인된 걷기는 하루 시간에만 더해, 이어 붙여도 준비 구간을 건너뛸 수 없게 했습니다.
- 자정에서 연속 기록을 둘로 나누면 결과가 같았습니다. **자정 뒤 16분 간격**은 기존 15분 합치기 규칙상 다른 날로 계산됩니다. 이 사례에서는 파이썬과 마찬가지로 이득이 남았고, 엔진 시험 입력에서 땀방울이 **29개에서 34개**로 늘었습니다.

**바꾼 파일** `engine/lib/growth.js`, `growth-curve.js`, `growth-feedback.js`, `runs.js`, `constants.js`, `engine/test/growth.test.js`, `python-fixtures.test.js`, [engine/README.md](/C:/Users/user/AppData/Roaming/Claude/scratch-workspaces/cc19c32e-9d5e-4613-941b-dcadbbd1b9a8/f62108ea-a00d-4e5f-be84-defcf48fa9c1/scratch-2026-11-17-0d3dbc/engine/README.md:31).