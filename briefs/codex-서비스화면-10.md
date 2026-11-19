먼저 `briefs/codex-서비스화면-공통.md`를 읽고 따른다(문구 규칙, 부품, 파일 밖은 고치지 않기). 그림 파일 이름을 화면 코드에 적지 않는다(그림체를 다시 고르는 중). 아이템 그림은 `ctx.ui.itemImg(item)`(내부에서 `character.itemSrc`/자리표시)만 쓴다. 코어는 이미 준비돼 있다: `ctx.wallet`(total/earnRun/earnBattle/spend(n)→bool/isFull()/cap=800), `ctx.goals`(read/setTarget(choice)/status(runs)/settle(runs)/options(entry, ITEMS)/choose(no,item)/canSwap()/swap(oldId,newItem)), `ctx.goalsLib`(TARGET_CHOICES, GOAL_SWEAT=30, gradeForAchievement, weekStats), `ctx.milestones.progress(store, item)`, `ctx.catalog`(ITEMS의 아이템에는 `grade`(0 보통·1 좋음·2 뛰어남·3 최고), 능력치 하나뿐인 `bonus`, `keepsake`(기념, 성능 0), `unlock`, `source`가 있고 `SHOP`, `PET_CHOICES`가 있음), `store 'goals'`, `store 'pets'`({current, since, history:[{id,since}]}).

# 고칠 파일: `app/screens/goals.js`(새 파일, +`goals.css`), `app/screens/shop.js`(+css)
## goals (route `goals`, 아래 탭 "캐릭터"의 윗줄 "목표" 칸. 큰 제목은 생략 가능)
`mount` 때 `ctx.goals.settle(runs)`를 한 번 불러 새로 달성한 횟수가 있으면 `toast('지난주 목표를 달성했어요! 땀방울 +30')`.
1. **목표 고르기**: 아직 목표가 없으면 맨 위 카드에 `ctx.goalsLib.TARGET_CHOICES` 6개를 `rn-choice`로(주 2·3·4회 / 60·90·120분) + 설명 "어떤 목표를 골라도 보상은 같아요. 편하게 정하세요. 바꾸면 다음 주부터 적용돼요." 고르면 `ctx.goals.setTarget(choice)`. 정한 뒤에는 현재 목표를 한 줄로 보이고 "바꾸기"로 다시 고름. 1회 = 서로 다른 날 10분 이상 달린 날, 분 목표는 그 주 달린 시간 합계라는 설명 한 줄(직접 입력 제외).
2. **이번 주 진행**: `ctx.goals.status(runs)`의 `days`/`minutes`를 목표 종류에 맞춰 진행 막대(`rn-progress`, 주색)와 "이번 주 N / 목표" 글로. 못 채운 주·남은 일수를 빨간색·경고 문구로 쓰지 않는다. 채우면 "이번 주 목표를 채웠어요" 도장 느낌의 체크.
3. **누적 달성**: "지금까지 N번 달성"(`goals.read().achieved`, 연속이 아니라 누적이라는 한 줄: "한 주 쉬어도 잃는 것은 없어요"), 앞으로의 보상 줄: 1·2·3번째 "좋음 장비 고르기", 4·6·8번째 "뛰어남 장비 고르기"(`gradeForAchievement`), 다음 보상까지 몇 번 남았는지.
4. **고르기 기다리는 것**: `goals.read().pending`(각 `{no, grade}`)마다 카드 "{no}번째 달성 · {등급 이름} 장비 고르기"(`ctx.labels.GRADES[grade]`) → 누르면 바닥 시트: `ctx.goals.options(entry, ctx.catalog.ITEMS)`의 아이템을 `rn-list`로(그림 `ui.itemImg`, 이름, 칸(`ctx.labels.SLOTS`), 능력치 하나 "지속력 +0.3"(`labels.STATS`), "예상 기록 차이"는 자리만: `ctx.engine.gearTimeDelta`가 함수면 `gearTimeDelta(displayStats(body), 현재 장착 장비 + 이 아이템, 'river-5k')`의 `seconds`(장비 없음 대비)를 "강변 5km 예상 −N.N초"로, 없으면 줄을 보이지 않는다). 4번째(`no===4`)에는 "상점(나중)과 같은 장비예요"를 붙인다. 고르면 확인 후 `ctx.goals.choose(no, item)` → `toast`. 이미 같은 칸·같은 등급을 고른 칸은 목록에서 빠져 있다(코어가 처리).
5. **지금까지 고른 장비**: `goals.read().picks`를 줄로(번호, 이름, 등급). 같은 칸·같은 등급 안에서 "종류 바꾸기"(주 1번 무료, `goals.canSwap()`): 줄의 단추 → 같은 `slot`·`grade`의 다른 아이템 목록 시트 → `ctx.goals.swap(oldId, newItem)`. 이번 주에 이미 바꿨으면 단추를 비활성하고 "이번 주에는 이미 바꿨어요".
## shop
1. 땀방울 사기는 반드시 `ctx.wallet.spend(price)`(true면 inventory에 `{id, got, paid:false}` 추가, false면 "땀방울이 N 모자라요, 달리면 쌓여요")로 한다(직접 `wallet.sweat`를 고치지 않는다). 상품은 `ctx.catalog.SHOP.sweat`(겉모습 3벌 각 400, 인증 틀 2개 각 100, 미니맵 테마 1개 200)이고 `later`가 아니면 모두 살 수 있다. 이미 가진 것은 비활성.
2. 맨 위 땀방울 `rn-coin`과 한 줄: "땀방울은 800까지 모여요". `ctx.wallet.isFull()`이면 "땀방울이 가득 찼어요. 쓰면 다시 쌓여요."(성장 한도 안내와 다른 문구, 빨간색 금지).
3. **성능 장비 카드**: `SHOP.performance.note` 그대로 + "무료로 얻는 길과 걸리는 주 수" 줄: "주간 목표 1·2·3번째 달성 → 좋음 장비 고르기, 4번째 → 뛰어남 장비 고르기(주 3회씩 달리면 약 4주)". "주간 목표 보기 ›" 단추(→ `navigate('goals')`). 돈으로 사는 성능 장비는 없다("가장 강한 것은 돈으로 못 사요").
4. `SHOP.notSold`·`SHOP.later`는 지금처럼. 돈 상품은 "결제 준비 중" 유지.
끝나면 `node --input-type=module --check`로 문법을 본다.
