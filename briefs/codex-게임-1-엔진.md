# Codex 지시: runee 계산 모듈 `engine/` 자바스크립트 판 (게임 방 1)

작업 폴더는 runee 프로젝트 맨 위다. 쉬운 한국어로 답한다. 새 패키지·프로그램을 설치하지 않는다(node 24 내장 기능만). 아래 "고칠 수 있는 곳" 밖의 파일은 고치지 않는다.

## 먼저 읽을 것 (이 순서)

1. `engine/README.md` — **다른 방과 맺은 약속**. 함수 이름·입력·출력 모양을 이대로 지킨다. 약속을 바꿔야 하면 바꾸지 말고 마지막 답변에 적는다(아주 작은 보충은 README에 써도 된다).
2. `design/A2-게임규칙.md` — 규칙. 특히 2장(성장), 3장(대결), 부록 A·B(계산 명세).
3. 참고 구현: `engine/src/growth.ts`, `engine/src/race.ts`, `engine/src/constants.ts`(옛 TypeScript 판), `sim/v03-패치/growth.py`(성장 한도 패치), `sim/v03/race.py`. `app/README.md` 4번(자료 모양).
4. 지금의 `engine/index.js`는 임시 첫 판이다. 통째로 바꿔도 된다(내보내는 이름은 유지).

## 고칠 수 있는 곳

`engine/` 안만. 

## 할 일

1. **정리:** 옛 TypeScript 파일(`engine/src/`, `engine/test/`, `engine/tools/`, `engine/package.json`, `engine/codex-마지막답변.md`)을 `engine/legacy-ts/` 아래로 옮긴다(기록으로 보관, 지우지 않는다).
2. **새 모듈:** `engine/index.js`(입구) + `engine/lib/*.js`(예: `constants.js`, `rng.js`, `dates.js`, `growth.js`, `gear.js`, `race.js`, `match.js`, `reward.js`, `describe.js`). 순수 ES 모듈, 브라우저와 node에서 같은 파일이 돌아야 한다(`node:` 모듈·`process`·`fs`를 lib에서 쓰지 않는다). JSDoc으로 타입을 적는다. 시계(`Date.now`)·`Math.random`을 쓰지 않는다.
3. **성장:** A2 2장·부록 A대로. `rebuildBody(runs, {now})`가 기록 전체를 날짜순으로 처음부터 계산한다. 날짜는 `startedAt`의 한국 시간(+09:00) 날짜, 주는 월요일 시작. 이어 달리기 합치기(끝난 뒤 15분 안), 같은 id 한 번, 겹치는 기록은 긴 것, 직접 입력 제외, 구간 추정(2-2절), 하루 계산(시작 시각순·경계에서 자름), **주간 비율 f를 그 주의 모든 달리기에 똑같이**, 쉬운 주 보너스(쉬는 날 조건 없음), 단련·복귀·컨디션, 땀방울(2-8절). `applyRun`은 README 약속대로 `gains`(이번 기록 덕분의 화면 능력치 변화, 같은 `now`로 앞뒤를 계산해 뺀 값), `recognized`, `capped`(하루·주간·거리 한도에 걸렸는지, 중복, 직접 입력), `reasons`(쉬운 한국어 1~3문장, 의학 표현 금지: "측정·근력·부상" 쓰지 않음), `rewards.sweat`, `stageUp`을 돌려준다. `now`가 없으면 그 달리기가 끝난 시각의 날짜까지 계산한다. `body.asOf`는 계산한 마지막 날짜(YYYY-MM-DD).
   - 기록 1,000개를 `rebuildBody`로 계산하는 데 브라우저에서 50ms를 넘지 않게(node에서 시간을 재서 마지막 답변에 적는다).
4. **장비:** `gearBonus(items)` — 총 +2, 하나당 +1, 칸 순서 `shoes, top, accessory, medal, tattoo, charm, pet`. README 모양.
5. **대결:** `battle({entrants, course, seed})` — A2 3장·부록 B. 난수는 부록 B의 fnv1a32 + mulberry32, 선수마다 `"<seed>|<id>"`. 장비는 `gearBonus`로 상한 적용 뒤 더한다. 결과 모양은 README 4절: `places`, `decisive`(내 기준 — `isMe`인 선수, 없으면 1위 — 승부가 갈린 구간과 이유 한 줄. 구간은 코스를 5등분한 것 중 내 순위나 바로 앞·뒤 선수와의 시간 차가 가장 크게 바뀐 곳. 이유는 그 구간에서 실제로 일어난 일로 고른다: 막판 가속으로 제침, 오르막에서 각력, 초반 선두 다툼으로 힘을 씀, 바람막이로 힘을 아낌, 막힘, 탈진 등), `replay`(시간 기준 프레임 121개: 0초부터 마지막 결승까지 같은 간격, 선수마다 위치 m·순위·남은 힘 %, 이벤트 `kick`·`pass`·`blocked`·`lead`(선두가 바뀜)·`tired`·`finish`와 `at`(0~1 시간 비율), 쉬운 한국어 `text`). 결과와 재생을 나누되 같은 입력이면 늘 같은 값.
6. **보조 함수:** `expectedTime(stats, gearTotal, course)`(흔들림 0, 균형 작전, 혼자 달릴 때), `makeOpponents({me, course, seed, count})`(A2 3-5절, 이름은 한국어 별명 목록에서, `id`는 `bot-<n>`, 이름 앞에 "연습 "), `battleReward({result, meId, todayCount, history})`(A2 3-6절, `history`는 이전 대결 결과 목록 — 칭호 판단용), `describeStrategy(stats, course)`(A2 3-4절), `newBody`, `stageOf`, `stageProgress`, `displayStats`, 그리고 상수 `VERSION`('runee-engine/1.0'), `STAT_KEYS`, `STAT_LABELS`, `STRATEGIES`, `COURSES`, `GEAR_CAP`.
7. **시험:** `engine/test/*.test.js`(`node --test engine/test/`로 실제로 돌려 모두 통과시킨다). 최소한:
   - 성장: 직접 입력 제외, 같은 id 두 번, 도착 순서를 뒤섞어도 같은 몸, 자정을 넘긴 한 기록 = 자정에서 둘로 잘린 기록(합치기), 하루 한도 뒤 전력 달리기를 붙여도 경험치 그대로(패치 시험), 주간 한도 상태에서 일곱째 날 3분을 더해도 몸 평균이 내려가지 않음, 같은 주의 요일 순서를 바꿔도(템포를 주 초 ↔ 주 말) 능력치 차이가 0.05점 이하, 쉬면 단련이 줄고 숙련은 그대로, 외형 단계 문턱, 땀방울 0(직접 입력)·한도.
   - 장비: 상한 자르기와 칸 순서, `cut` 값.
   - 대결: 같은 씨앗 같은 결과, 씨앗이 다르면 다를 수 있음, **작전만 바꿔도 각 선수의 흔들림 값이 같음**(내부 함수로 확인), 2명·9명, 잘못된 입력에 RangeError, 재생 프레임 수·마지막 프레임이 결승 순서와 맞음.
   - 파이썬 대조: `sim/v04/fixtures/`가 있으면 그 안의 사례와 숫자가 맞는지 견주는 시험을 둔다(없으면 그 시험만 건너뛰게 `skip`). 사례 형식: `growth.json` = `[{name, runs:[app 형식], now, expect:{mastery:{..}, training:{..}, condition, stage}}]`, `battle.json` = `[{name, entrants, course, seed, expect:{places:[{id, timeSec}]}}]`. 허용 오차 1e-6.
8. `engine/README.md`의 "돌리는 법"과 "바뀐 내력"을 실제와 맞게 고치고, 맨 끝에 "알려진 한계" 몇 줄을 더한다. 약속(함수 모양)은 바꾸지 않는다.

## 확인과 마지막 답변

- `node --test engine/test/`를 실제로 돌린 출력의 통과/전체 수를 적는다.
- 브라우저에서도 도는지 보려고 `node --input-type=module -e "import('./engine/index.js').then(e=>console.log(Object.keys(e)))"`를 돌리고, lib 파일에 node 전용 코드가 없는지 grep 결과를 적는다.
- 마지막 답변: 만든 파일 목록, 시험 결과, 1,000개 기록 계산 시간, 규칙 문서에서 해석이 갈린 곳과 고른 해석, 약속을 바꿔야 할 점.
