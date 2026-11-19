먼저 `briefs/codex-서비스화면-공통.md`와 `app/README.md` 10절 "문구 약속"을 읽고 따른다. 그림 파일 이름을 화면 코드에 적지 않는다(새 그림 없음, 단순한 도형·아이콘으로). 코어는 준비돼 있다: `ctx.ui.vibrate(kind, settings)`('growth' | 'stage' | 'medal'), `ctx.ui.countUp(el, from, to, {digits, ms, delay})`, `ctx.ui.errorBox(what, actionEl)`, `ctx.goals`, `ctx.milestones.stampDays(runs)`/`.progress(store,item)`. 고칠 파일: `app/screens/home.js`, `records.js`, `settings.js`, `growth.js`(+각 css)만.

## home
1. **돌아온 날 인사(말풍선)**: 마지막 달린 기록(`runs` 중 `source !== 'manual'`)부터 지난 날수로 문구를 고른다. 오늘 달림 "오늘도 함께 달렸어요!", 1~2일 "오늘은 쉬어도 괜찮아요", 3~13일 "다시 만나서 반가워요", 14일 이상 "기다리고 있었어요. 천천히 시작해요". 기록이 하나도 없으면 "첫 기록을 기다리고 있어요". **쉰 날수 숫자는 어디에도 쓰지 않는다.** 같은 날 두 번째로 열면(`sessionStorage`에 오늘 날짜+횟수) 혼잣말 세 개를 돌아가며("신발 끈을 다시 묶는 중이에요", "오늘 하늘이 맑네요", "물 한 모금 마시고 왔어요") 보인다. 달리라는 말은 넣지 않는다.
2. **주간 도장 + 만든 날 별**: 안 달린 날은 연한 빈 원 그대로(지난 날이라도 색·엑스·흐림 없음). `app.onboardedAt`(ISO, 없으면 `character`가 있는 첫 열림)이 이번 주 안이면 그날 칸에 달리기 도장과 다른 모양의 작은 별(아이콘 `rn-i-star`)을 찍고 아래 한 줄 "캐릭터를 만든 날이에요". 이 별은 `ctx.goals.status`의 일수·주 목표 개수에 넣지 않는다.
3. **다음 한 걸음 하나만 크게**: 홈 무대 아래 "다음 한 걸음" 영역에 **한 개**만 크게 보이고 나머지(주간 목표 줄·대결·바로가기)는 그 아래로. 고르는 순서: ① 반영 안 된 새 기록이 있으면 "새 기록 반영하기" ② 오늘 대결이 남았으면(`battles`에 오늘 `contestId==='daily'`가 3판 미만) "오늘의 대결" ③ 다음 외형 단계까지 숙련 평균 차이가 1 이하면 "{다음 단계 이름}까지 조금 남았어요"(눌러도 성장 화면) ④ 그 밖에는 "이번 주 달린 날 N일"(지시형 금지). **`ctx.growthBattery()?.dayCapHit`인 날에는 "더 달리기"류 걸음을 보이지 않는다.**
4. **성장 반영 시트**: (a) 능력치 `+값` 옆 숫자 위 "오른 값"은 `ctx.ui.countUp`으로 0에서 값까지 굴러 올라가고(0.6초, 능력치 5개는 `delay` 150ms씩) +값은 12px 떠오르다 0.8초 뒤 사라지는 CSS(`@keyframes`, 움직임 줄이기이면 없음). (b) 시트를 열 때 한 번 `ctx.ui.vibrate('growth', settings)`, 외형 단계가 올랐으면 `vibrate('stage', …)`, `result.newItems`가 있으면 `vibrate('medal', …)`(각각 한 번만). (c) 한도(`capped.dayCap`/`curve.dayCapHit`)일 때 문구 끝에 "내일 다시 채워져요"를 붙이고 시트에 상점·땀방울 쓰기·장비 단추를 두지 않는다. 배터리 그림이 가득 찬 모습으로 한 번 반짝(0.4초 CSS)하고 끝.
## records
빈 화면 3곳(달린 기록 없음 / 지난 인증 없음 / 지난 대결 없음)에 `ui.empty` 대신 작은 아이콘(`rn-i-run`, `rn-i-image`, `rn-i-swords`) + 한 줄 + 버튼 하나: "첫 기록을 기다리고 있어요"[달리기 탭 가기](→ run), "달린 길이 생기면 여기서 다시 볼 수 있어요"[오늘의 훈련 보기](→ run), "지금 나갈 수 있는 대결을 둘러봐요"[대결 보기](→ contests). **사실이 아닌 시각("오늘 저녁 8시")을 쓰지 않는다.** 탓하는 말 금지.
## settings
1. **"내 기록 내려받기"**(자료 지우기 바로 위): 체크박스 "경로 좌표도 포함"(기본 꺼짐), 단추 → `store.keys()`의 자료로 `{app 일부(onboarded), character, body, runs(경로 route는 체크 안 하면 빼고 점 개수만), inventory, wallet, goals, pets, certs, battles, history, settings}`를 JSON으로 만들어 `Blob`+`<a download="runee-내기록-YYYY-MM-DD.json">`으로 내려받는다. 아래 한 줄 "내 기록은 언제든 이렇게 가져갈 수 있어요. 경로는 이 기기 안에서만 다뤄요." 서비스 종료 약속 문구는 넣지 않는다. 실패하면 `ui.errorBox('파일을 만들지 못했어요', 다시 시도 단추)`.
2. **"진동" 스위치**(`settings.vibration`, 기본 켜짐): "성장 반영·외형 단계가 오를 때·훈장을 얻을 때 짧게 울려요."
3. 화면 안의 오류 문구가 있으면 `ui.errorBox` 틀(무엇이 안 됐나 + 기록은 그대로 + 다음 한 가지)로.
## growth (11번: 달린 날 누적 훈장 진행)
성장 화면 맨 아래 카드 "훈장까지": `ctx.catalog.ITEMS`에서 `unlock.stampDays`가 있는 훈장(꾸준함 Ⅰ·Ⅱ, 100일 훈장)을 `ctx.milestones.progress(store,item)`로 진행 막대 + "다음 훈장까지 달린 날 N번"(가장 가까운 못 얻은 것 하나). 누적 횟수만 보이고 연속 일수는 쓰지 않는다. 한 주에 최대 4일까지만 센다는 한 줄 설명. 모두 얻었으면 "모든 훈장을 모았어요".
끝나면 `node --input-type=module --check`로 문법을 본다.
