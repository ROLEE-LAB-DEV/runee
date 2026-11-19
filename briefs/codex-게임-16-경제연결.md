# Codex 지시: 2차 — 경제(B2) 변경을 엔진과 대결 화면에 연결 (게임 방 16)

작업 폴더는 runee 프로젝트 맨 위. 쉬운 한국어. 설치 금지. **고칠 수 있는 곳: `engine/`(index.js, lib, test, README), `app/game/`만.** `design/`, `app/core/` 등은 읽기만.

읽을 것: `briefs/개발-2차-성장곡선·경제-연결.md`의 "본기지 확인과 결정"·"게임 방" 절, `design/B2-콘텐츠-경제.md` 1~2장(몫과 등급별 수치, 기념 훈장)과 11-1, `engine/README.md`, `engine/lib/describe.js`(battleReward), `match.js`, `race.js`, `gear.js`, `growth-curve.js`, `app/game/index.js`, `lib/data.js`, `lib/result.js`, `app/core/catalog.js`(아이템 id).

## 할 일

1. **대결 보상(`battleReward`)**: 공식 판 땀방울 1위 10 · 2위 8 · 3위 6 · 4~9위 4. 그날 **세 번째 공식 판**(`todayCount === 2`)이면 `bonus: { threeBattles: 3 }`를 더하고 `sweat`에 합산(받은 몫을 화면이 나눠 보여 줄 수 있게 `breakdown: { place, threeBattles }`). 연습은 0. `items: []`는 그대로 빈 배열.
   - **기념 훈장 칸 `keepsake`**: 성능 0의 기념 훈장을 칭호와 따로 돌려준다. 첫 1위 → `{ id: 'medal-win', name: '첫 우승 기념 훈장', slot: 'medal', bonus: {}, keepsake: true }`. 같은 코스 1위 5번 → `{ id: 'keepsake-course-<코스id>', name: '<코스 이름>의 주인 기념 훈장', ... }`. 없으면 `null`. 칭호(`title`)는 지금처럼.
2. **"장비가 없었다면"**: `battle(...)` 결과에 `withoutGear` — `isMe` 선수가 장비를 끼고 있으면 같은 씨앗·같은 입력에서 그 선수의 `gear`만 비운 경주를 다시 계산해 `{ rank, timeSec, gapSec(= 장비 없을 때 시간 − 실제 시간) }`. 장비가 없으면 `null`. 운(선수별 난수)은 id로 정해지므로 다른 선수 결과는 그 경주 안에서만 바뀐다. 원래 `places`는 그대로(시험).
3. **장비의 예상 기록 차이(초)**: `gearTimeDelta(stats, items, course)` → `{ seconds, perItem: [{ id, slot, seconds }] }`. `seconds = expectedTime(stats, gearBonus(items).total, course) − expectedTime(stats, 0, course)`(음수면 빨라짐). `perItem`은 그 아이템 하나를 뺐을 때 늘어나는 시간(상한 때문에 합과 다를 수 있음). README에 장비 카드에서 부르는 예.
4. **연습 상대 장비**: 내 장비 보정 합계 S(=`gearBonus(me.gear).sum`)의 ±0.3 안(0~2로 자름)에서 상대 합계를 씨앗으로 정하고, B2 2-1 모양대로 **아이템 하나가 능력치 하나만** 올리게 만든다: 칸별 최대 신발 0.5 · 의류 0.4 · 액세서리 0.3 · 훈장 0.2 · 문신 0.2 · 기념 장신구 0.2 · 펫 0.2, 능력치는 그 상대 몸 모양에 맞게 고르되 한 능력치 +1 상한을 넘지 않게. 합계를 위 칸들에 앞에서부터 채운다. `app/game/작전표.md`를 다시 만들 필요는 없지만, `node app/game/tools/strategy-table.mjs`가 돌아가는지는 확인(짧게: 판 수 줄이는 옵션이 없으면 실행은 생략하고 import만 확인).
   - 시험: 내 장비 0이면 상대 0~0.3, 내 1.9면 1.6~2.0, 아이템마다 bonus 키 하나, 같은 씨앗 같은 상대.
5. **판 결과와 보상을 한 번에 저장**(`app/game/lib/data.js`): 판 기록에 `rewardId`(날짜+판 번호+내 id)와 `rewards`를 넣어 먼저 저장하고, 지갑에는 `wallet.battleSweat`(대결 땀방울 따로 센다, B2: 달리기 땀방울과 대결 땀방울을 두 칸으로) 증가와 `wallet.appliedRewardIds`(최근 300개)를 같이 저장한다. 화면을 열 때(`mount`) 판 기록에는 있는데 `appliedRewardIds`에 없는 보상을 찾아 한 번만 반영(중간에 끊겼을 때 맞추기). 같은 보상이 두 번 들어가지 않는 것을 node 시험(가짜 store)으로 확인. 기존 `wallet.sweat`에도 지금처럼 더할지: **더한다**(앱의 다른 화면이 `sweat`을 합계로 쓴다), 대신 `battleSweat`을 따로 센다.
6. **결과 화면(`app/game/lib/result.js`)**: 보상 칸에 땀방울(순위 몫 + "세 판 보너스 +3"을 따로), 칭호, 기념 훈장(있으면 "기념" 표시), 그리고 장비를 끼고 있었으면 "장비가 없었다면 N위(약 M초 늦게)" 한 줄. 출전 화면 장비 요약을 펼치면 "장비 덕분에 예상 기록 약 N초 빨라져요"(`gearTimeDelta`).
7. **README**: `battleReward`·`battle(...).withoutGear`·`gearTimeDelta`의 모양, 그리고 **"인정 부하"와 "달리기 땀방울"의 정의**를 A3 부록 7과 지금 코드에 맞게 한 절로: 하루 인정 부하 = 그날 분마다의 성장량 ℓ의 합 ÷ k(오르막 제외, 하루 상한 뒤의 분 제외) × 그 주의 주간 비율 f; 땀방울용 부하 = 같은 값에서 그날 누적이 평소 시간의 1.5배를 넘은 분을 뺀 것; 달리기 땀방울 = round(0.3 × 전체 기간 땀방울용 부하 합)의 증가분. B2가 이 값으로 재료(÷6)·펫 친밀도·문신을 계산한다고 적는다. 화면에 내보내는 이름(`applyRun(...).recognized.load`, `rewards.sweat`)도 적는다.
8. `VERSION` 'runee-engine/1.7', README 바뀐 내력. `node --test engine/test/` 모두 통과, `node --input-type=module -e "import('./app/game/index.js').then(m=>console.log(typeof m.mount))"`가 function.

마지막 답변: 바꾼 파일, 시험 통과 수, 각 항목의 확인 숫자(보상 예, 연습 상대 장비 합계 범위, withoutGear 예, gearTimeDelta 예).
