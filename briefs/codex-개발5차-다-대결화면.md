# Codex 지시: 개발 5차 다 — 대결 화면을 엔진 2.3에 맞추기 (2026-11-20)

너는 runee 웹 앱(`app/`, 빌드 없는 순수 JS)의 게임 방 개발자다. 지시문 `briefs/개발-5차-엔진2.3-반영.md`의 맨 앞 공통 규칙과 **"다. 대결 화면"**만 한다.

## 먼저 읽기
`CLAUDE.md`(설계 원칙 5·6·9-1), `engine/README.md`(4-1 리그 칸, `pickLineup`·`cellStanding`·`battleWhatIf`·`applyRun().ladder`, 8장 "화면이 바꿀 곳"), `design/A4-성장모델.md` 먼저 읽을 12줄과 4장, `app/README.md`(store 2판), `app/game/점검.md`, `app/game/` 코드.

## 할 일 (지시문 다 1~4)
1. 상대는 칸의 러너로: `engine.pickLineup({ cell, seed })`로 일곱 명(`makeOpponents`는 연습 판에만).
2. 칸 안의 내 자리: `engine.cellStanding(...)`으로 "이 칸의 열 명 가운데 예상 기록 몇 번째".
3. 결과 화면의 한 줄: `engine.battleWhatIf(...)`로 순위가 실제로 달라진 날에만 "4주 전의 나였다면 ○위", "이 신발이 없었다면 ○위".
4. 승급 연출: `applyRun().ladder`가 칸·리그가 올랐다고 할 때 한 번(움직임 줄이기 설정 존중).
5. 대결 준비 화면의 컨디션 표시를 지운다(엔진은 컨디션을 늘 50으로 준다).

## 지킬 것
- 고쳐도 되는 곳: `app/game/`만. `engine/`, `app/core/`, `app/screens/`, `app/run/`은 읽기만(같은 시간에 다른 방이 `app/screens/`를, 가 묶음 방이 `app/core/`를 고친다). 모자란 것은 마지막 메시지의 "본기지에 올릴 결정 사항"에.
- 문구는 `app/README.md` 10절(해요체, 쓰지 않는 말). 순위·승급 문구가 진 사람을 깎아내리지 않게. 승급 연출에 상점·결제 안내를 두지 않는다.
- 시험을 더하고(칸 2·10·22의 상대 뽑기와 내 자리, 결과 한 줄이 순위가 바뀐 날에만 나오는지) 전부 돌린다: `node --test engine/test/`, `node --test app/core/test/*.test.js`, `node --test app/run/test/*.test.js`, 그리고 `app/game`에 시험이 있으면 그것도. 디렉터리째가 아니라 파일 목록으로.
- 새 패키지 설치, 커밋, 브랜치 조작을 하지 않는다. 브라우저·서버를 띄우지 않는다(본기지가 화면을 확인한다).
- `app/game/점검.md`에 "개발 5차 다" 절을 더한다.

## 마지막 메시지 (한국어)
먼저 읽을 5줄 → 고친 파일과 바꾼 것 표 → 더한 시험과 결과 숫자 → 못 한 것 → 본기지에 올릴 결정 사항.
