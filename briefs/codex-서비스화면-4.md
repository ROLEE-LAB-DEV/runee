먼저 `briefs/codex-서비스화면-공통.md`를 끝까지 읽고 그 약속을 모두 따른다. 이 지시문은 만들 화면만 정한다.

# 이번에 만들 파일: `app/screens/contests.js`(+`contests.css`), `app/screens/shop.js`(+`shop.css`)

## contests (route `contests`와 `event` 둘 다 이 파일. `ctx.route`로 가른다)
대회는 두 종류뿐이다. 합산 대회는 만들지 않는다. 데이터는 `ctx.catalog.CONTESTS`(`kind: 'battle'|'record'`, `status: 'open'|'soon'|'later'`, `rewards`, `reviewing`, `gear`, `period`, `distance`, `how`, `who`, `when`, `desc`).
### 목록 (route `contests`)
- 제목 "대회". `rn-seg` 두 칸: **캐릭터 대결 | 기록 대회**. 시작 탭은 `ctx.params.tab`('battle'|'record')이고 바꿔도 된다.
- **캐릭터 대결 탭**: 맨 위 "오늘의 한 판" 큰 카드(`daily`: 오늘 오후 8시, 장비 없이 능력치로 겨뤄요, 보상 땀방울) + 단추 "대결 보기"(→ `navigate('battle', {contestId:'daily'})`). 아래에 "열리는 대결" 목록 `rn-list`: 이름, 언제(`when`), 규칙 한 줄(`gear` true면 "장비를 써요", 아니면 "맨몸 · 능력치만"), 상태 배지(open "지금 가능", soon "곧 열려요", later "나중에" — soon·later는 `rn-badge--soon`), 보상 글. open이면 → `navigate('battle', {contestId})`, 아니면 상세 시트("준비 중이에요" + 설명 + 보상). 안내 `rn-note`: "캐릭터 대결의 보상은 게임 안의 것(땀방울·칭호·훈장·외형)만 있어요. 대결에는 달려서 키운 능력치와 장착 아이템의 수치가 쓰여요."
- **기록 대회 탭**: 설명 한 줄 "실제로 달린 기록으로 나가는 이벤트예요." 목록: 이름, 기간(`period`), 거리(`distance`), 상태 배지, 누르면 → `navigate('event', {id})`. 안내 `rn-note`: "직접 입력한 기록은 대회에 쓰지 않아요. 실제 달리기 기록만 써요." `entries`에 관심 등록이 있으면 목록 위에 "관심 등록한 대회 N개".
### 기록 대회 상세 (route `event`, `ctx.params.id`)
뒤로 가기(→ `navigate('contests', {tab:'record'})`) + 이름, 상태 배지, 한 줄 설명(`desc`), 정보 표: 기간, 거리, 참가 방법(`how`), 대상(`who`가 있으면). "보상" 두 칸: **게임 안의 보상**(`rewards`) / **검토 중**(`reviewing`이 있으면 `rn-badge--soon`으로 "검토 중이에요(확정 아님)" — 실물·쿠폰·상금은 이 칸에만). "대회 규칙" 짧은 목록: 직접 입력한 기록은 쓰지 않아요 / 참가는 무료예요 / 경로는 공유를 켠 사람만(동네 대회에 해당) / 능력치와 기록을 합쳐 점수를 내는 일은 없어요 / 승부 예측이나 참가비 상금은 없어요. 단추: status가 'soon'이면 "관심 등록"(토글: `store.set('entries', [...])`에 `{contestId, kind:'interest', at}` 추가·삭제, 문구 "서버가 열리면 알려 드려요(준비 중)"), 'later'이면 "나중에 열려요" 비활성. 없는 id면 목록으로 돌아가는 안내.

## shop (route `shop`)
위에 땀방울 `rn-coin`(보유량)과 한 줄 안내. 아래 탭 "캐릭터" 안에 있어서 큰 제목은 생략해도 된다(작은 소제목 "상점").
1. 맨 위 안내 카드: "돈으로 사는 것은 모두 확정 상품이에요. 무작위로 뽑는 상품은 없어요." 그리고 "몸 능력치는 달려서만 키워요. 상점에서는 팔지 않아요."
2. **외형**(`catalog.SHOP.money`): 카드 격자(2열): 이름, 가격(`labels.won`), 그림(`catalog.itemById(id)`가 있으면 `ctx.ui.itemImg`, 없으면 이름 첫 글자 칸), 이미 가졌으면 "가지고 있어요" 배지. 구매 단추 "사기"에는 `rn-badge--soon`("결제 준비 중")을 함께 보이고, 눌리면 `toast('결제는 아직 준비 중이에요')`. `later:true` 상품은 "나중에" 배지.
3. **땀방울로 사기**(`SHOP.sweat`): 같은 격자, 가격은 땀방울(`rn-coin`). `later`가 아닌 것은 실제 구매 가능: 확인 시트 → `wallet.sweat` 차감 + `inventory`에 `{id, got: ISO, paid:false}` 추가 → `toast`. 부족하면 "땀방울이 N 모자라요, 달리면 쌓여요". `later:true`는 비활성 "준비 중". 이미 가진 것은 비활성. 같은 id가 돈 상품과 땀방울 상품에 모두 있을 수 있다(그대로 둔다).
4. **성능 장비**(`SHOP.performance`): 카드 하나. 글 그대로 + `soon()`. 눌러도 구매 없음. "달려서도 얻을 수 있어요" 설명 포함.
5. **팔지 않는 것**(`SHOP.notSold`) 목록을 `rn-list`로 "이건 팔지 않아요"(잠금 아이콘 `rn-i-lock`).
6. **나중에 열릴 것**(`SHOP.later`): 이름 + 준비 중 배지.
7. 안내 한 줄: "가격은 시안용이에요. 결제 기능이 열리면 따로 알려요."
