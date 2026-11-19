[시제품 `index.html`](<C:/Users/user/AppData/Roaming/Claude/scratch-workspaces/cc19c32e-9d5e-4613-941b-dcadbbd1b9a8/f62108ea-a00d-4e5f-be84-defcf48fa9c1/scratch-2026-11-17-0d3dbc/prototype/race/index.html>)을 더블클릭하면 출전 → 작전 → 관전 → 결과를 한 판 진행할 수 있습니다. 결과 화면에는 같은 조건으로 재경기, 작전만 바꿔 재경기, 최근 5판 비교를 넣었습니다.

**만든 파일**은 `prototype/race/`의 `index.html`, `style.css`, `game.js`, `race-engine.js`, `test-balance.js`, `balance-result.md`입니다. 기존 캐릭터 PNG 7장을 사용했습니다.

파이썬 원본의 경주 수식과 계산 순서를 옮기고, 난수를 `mulberry32`로 바꿨습니다. 구간별 통과 시각과 체력, 선수 번호가 붙은 이벤트, 상대 생성, 순위 이유와 중계를 추가했습니다. 조정할 값은 엔진 맨 위 **방 A 확정 뒤 바꿀 숫자** 블록 아래 `CONFIG`에 모았습니다.

**균형 점검 31,500판**에서 평균 순위는 선행 **4.394위**, 균형 **4.308위**, 추입 **4.471위**였습니다. 작전만 바꿨을 때 29.8%의 조건에서 순위가 달라졌습니다. 전체 평균 순위 차이는 최대 0.164칸이었고, 선행은 캐릭터·코스 21개 조합 중 18개에서 가장 좋았습니다. 재현성과 동일 능력치 승률 점검을 통과했으며, 동일 능력치의 5km 평지 우승 평균은 **23:09.9**였습니다. [균형 점검 보고서](<C:/Users/user/AppData/Roaming/Claude/scratch-workspaces/cc19c32e-9d5e-4613-941b-dcadbbd1b9a8/f62108ea-a00d-4e5f-be84-defcf48fa9c1/scratch-2026-11-17-0d3dbc/prototype/race/balance-result.md>)

Windows 작업 경로 제한 때문에 임시 `NODE_OPTIONS`를 적용해 균형 점검과 `node --check`를 실행했습니다. 최종 균형 점검은 **14.3초**에 끝났고 `game.js` 문법 검사도 통과했습니다. Node 모의 환경에서 화면 전환과 재경기, 자동 관전 종료를 확인했습니다. **실제 브라우저의 `file://` 열기와 390×844 화면 배치는 미확인입니다.**