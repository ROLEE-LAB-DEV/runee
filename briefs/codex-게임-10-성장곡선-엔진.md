# Codex 지시: 성장 곡선을 엔진에 반영 (게임 방 10)

작업 폴더는 runee 프로젝트 맨 위다. 쉬운 한국어로 답한다. 설치 금지. **고칠 수 있는 곳: `engine/`(lib, test, README)만.** `sim/`은 읽기만(대조용 사례).

## 읽을 것

1. `design/A3-성장곡선.md` — 새 성장 규칙과 부록 계산 명세. **4장의 확정 숫자(k, 하루 상한 등)를 쓴다.**
2. `sim/v05/결과.md`와 `sim/v05/fixtures/growth.json` — 파이썬으로 따로 구현한 판의 결과와 대조 사례. 문서와 파이썬이 다르게 보이면 문서를 따르고 차이를 마지막 답변에 적는다.
3. `engine/README.md`(다른 방과의 약속), `engine/lib/growth.js`, `engine/lib/runs.js`, `engine/test/`.

## 할 일

1. 성장 계산을 A3으로 바꾼다(분 단위 쌓기, 준비 곡선, 하루 누적 곡선, 넘침, 속도 표·구간 표·공통 몫, 오르막, 걷기 0, 연속 고강도, 하루 상한, 주간 규칙 이하 A2 그대로). 지금 있는 규칙(같은 id, 겹침, 직접 입력, 이어 달리기 합치기, 시작한 날, 기준 속도, `now`까지 끝난 기록, 시간과 맞지 않는 구간 줄이기, 땀방울 누적 반올림)은 유지한다.
2. **`applyRun`이 돌려주는 모양은 지금과 호환**(`body`, `gains`, `recognized`, `capped`, `reasons`, `rewards`, `stageUp`). 여기에 더한다:
   - `notices: [{ level: 1|2|3, code, key, text, values }]` — A3 6장의 단계·조건·문구. `key`는 화면 문구 키(예: `'growth-enough'`, `'over-usual'`, `'week-over'`), `values`는 숫자(평소 시간, 오늘 시간, 비율 등). 문구에 "부상", "위험", "측정", "근력"과 운동 지시를 쓰지 않는다.
   - `curve: { usualMinutes, todayMinutes, warmupMinutes, softFrom, dayCapHit, perMinute: [...] }` — 성장 화면이 그래프로 그릴 수 있는 값(perMinute는 이번 달리기 1분마다의 성장 배율, 최대 240개).
   - `capped`에 `dayCap`(하루 상한에 닿음), `soft`(하루 누적 곡선으로 줄어든 비율) 추가. 옛 `day`·`distance` 칸은 남기되 새 의미로(하루 곡선에 걸림 / 최근 최장의 1.3배 넘김).
   - `reasons`를 새 규칙에 맞게: 예 "앞부분에서 심폐력이 자랐어요", "뒷부분을 버텨서 지구력이 올랐어요", "마지막에 속도를 올려 스퍼트가 자랐어요", "오르막에서 각력이 자랐어요", "평소 시간을 넘긴 뒤로는 조금씩만 더해졌어요". 이번 기록에서 실제로 가장 크게 기여한 것 1~3개.
3. **새 함수 `checkRun(partialRun, recentRuns, options?)`** → `{ notices, curve }`: 기록 중인 달리기(지금까지의 시간·거리·경로)로 같은 알림 판정. 오늘의 훈련 방이 기록 중 화면에 쓴다.
4. 시험: `sim/v05/fixtures/growth.json` 전부와 대조(1e-6, notices 단계 목록도), 기존 성장 시험 중 A3에서 의미가 바뀐 것은 새 규칙에 맞게 고치고 왜 바꿨는지 주석. 꼼수 시험: 쪼개 올리기·짧게 여러 번·걷기 섞기·자정 걸치기에서 이득 없음, 하루 시간을 늘리면 하루 총량은 늘되 분당 성장은 줄어듦(곡선 모양), 같은 기록 같은 결과, 알림 문구 금지어 검사. 대결 시험과 `sim/v04/fixtures/battle.json` 대조는 그대로 통과해야 한다(성장 대조만 v05로 옮김). `node --test engine/test/` 모두 통과.
5. `VERSION` `'runee-engine/1.4'`, README에 `notices`·`curve`·`checkRun` 모양과 "바뀐 내력" 1.4 줄. 기록 1,000개 `rebuildBody` 시간을 재서 적는다(분 단위 계산이라 느려질 수 있다. 200ms 넘으면 빠르게 고친다).

## 마지막 답변

바꾼 파일, 시험 통과 수, 파이썬 대조 결과, 1,000개 기록 계산 시간, 문서와 파이썬이 다르게 보였던 곳, README에 더한 모양.
