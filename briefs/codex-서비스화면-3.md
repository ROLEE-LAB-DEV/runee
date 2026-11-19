먼저 `briefs/codex-서비스화면-공통.md`를 끝까지 읽고 그 약속을 모두 따른다. 이 지시문은 만들 화면만 정한다.

# 이번에 만들 파일: `app/screens/growth.js`(+`growth.css`), `app/screens/wardrobe.js`(+`wardrobe.css`)

아래 탭 "캐릭터"에는 위에 `성장 | 꾸미기 | 상점` 나눔 막대가 뼈대에서 자동으로 붙는다(너는 만들지 않는다).

## growth (route `growth`)
1. **캐릭터 무대**(`rn-stage`, 약 260px)와 이름, 단계 이름·설명(`ctx.labels.STAGES`).
2. **다음 문턱**: `ctx.engine.stageProgress(body)`(`{stage, average, next, toNext}`)로 "숙련 평균 N.N / 다음 단계 문턱 N" 진행 막대(`rn-progress`), 5단계면 "건강하고 탄탄한 러너예요" 같은 완성 문구. 설명 한 줄 "숙련은 줄지 않아요. 달린 시간과 나에게 힘든 정도로 쌓여요."
3. **능력치 다섯 개**: `ctx.ui.statBar(key, displayStats(body)[key], gearBonus.total[key])`. 장비 보정은 "캐릭터 대결에서만 반영돼요"(`rn-note`), 상한에 걸려 잘린 것(`gearBonus.cut`)이 있으면 한 줄 안내. 각 줄을 누르면 시트: 능력치 설명(`labels.STATS[k].desc`), 숙련 값·단련 값("단련은 쉬면 천천히 줄어요").
4. **컨디션**: 30~75 눈금(`rn-progress--gold`)과 말("좋아요/보통/쉬어 가요"), 설명 "그날 상태예요. 성장값이 아니라서 쉬어도 벌을 받지 않아요."
5. **외형 5단계 띠**: 가로로 단계 1~5. 각 칸에 그 단계의 캐릭터(`render(el, {...character, stage:n}, {size:96})`), 지금 단계 강조(`aria-current`), 지나온 단계는 선명, 앞 단계는 흐리게. 아래에 문턱 숫자(`labels.STAGE_THRESHOLDS`). 몸 변화 표현이 꺼져 있으면(`settings.bodyChangeVisible===false`) 띠 대신 "몸 변화 표현이 꺼져 있어요(설정에서 켤 수 있어요)" 안내와 켜기 스위치.
6. **몸 변화 표현** 스위치 한 줄(`settings.bodyChangeVisible` 저장).
7. **지금까지의 변화**: `history`를 날짜 최신순으로 `rn-list`: 날짜, 거리, 오른 능력치 칩들(`rn-gain`, `data-stat`), 단계가 올랐으면 "외형 N단계" 배지. 없으면 `ui.empty`("아직 쌓인 변화가 없어요", "달리면 여기에 하루씩 쌓여요"). 20개까지만 보이고 "더 보기".

## wardrobe (route `wardrobe`)
위에 캐릭터 미리보기 무대(`rn-stage`, 약 260px, 서기/달리기 전환 `rn-chip` 두 개). 아래에 `rn-seg` 4칸: **겉모습 | 장비 | 이력 | 펫**. 고르면 바로 `store.set('character', …)`로 저장되고 미리보기가 `ctrl.update`로 바뀐다. 가진 아이템은 `ctx.ownedItems()`(catalog와 합친 목록, `slot`으로 거름). 못 가진 아이템은 "아직 없어요 · 얻는 법"으로 목록 끝에 흐리게 보여 준다(`ctx.catalog.ITEMS`에서 가진 것을 뺀 나머지).
- **겉모습**: 헤어스타일(`ctx.character.options.hair`), 머리색(`hairColor`, `hex` 동그라미), 안경·수염 — `rn-chip`/`rn-swatch`로 고르기(look만 바꿈). 옷: `slot==='outfit'`인 가진 것 중 하나 고르기(`character.outfit = item.key`). 안 가진 옷은 "상점에서 만나요"(→ `shop`).
- **장비**(신발·의류·액세서리 3칸): 큰 `rn-slot` 3개(`ctx.ui.slotBox`)로 지금 낀 것을 보여 주고, 칸을 누르면 같은 종류 가진 아이템 목록(`rn-list`/`rn-item`, 그림 `ctx.ui.itemImg`, 등급 배지 `data-grade`, 수치 요약)이 바닥 시트로 열린다. 아이템을 누르면 **아이템 상세 시트**: 이름, 등급(`labels.GRADES[grade]`), "대결에서의 수치"(`bonus`를 "지속력 +0.75" 형태로, 강화 단계 `enh`가 있으면 ×(1+0.1×enh) 반영한 값도), "얻은 곳"(`how`), "가진 날"(`got`), 안내 "수치는 캐릭터 대결에서만 반영돼요", 단추 "장착하기"/"빼기"(`character.equipped[slot]` 저장 후 `toast`). 칸 아래에 합계: `ctx.engine.gearBonus(낀 장비들)`로 "장비 보정 합계 +N.NN (상한: 총 +2, 능력치 하나당 +1)", 잘린 값(`cut`)이 있으면 안내 한 줄. 같은 능력치일 때 장비가 이기는 정도에 상한이 있다는 한 줄.
  - **대장간**(장비 아래 카드): 강화 단계(`inventory` 항목의 `enh`, 0~3)를 올린다. 비용은 재료 "밑창 조각" `(enh+1)`개와 땀방울 `20×(enh+1)`(`wallet`에서 빼고 `inventory[i].enh` 증가), 실패 없음("실패하지 않아요"), 부족하면 단추 비활성과 "재료가 모자라요" 글. 강화한 수치는 대결 수치에 `×(1+0.1×enh)`로 반영되며 카드에 "시험판 규칙이에요(수치는 게임 방이 확정)" 작은 글. 분해 기능은 만들지 않는다.
- **이력**: 훈장·문신·기념 장신구 각각 칸 하나에 한 개씩 낄 수 있고(`equipped.medal/tattoo/charm`) 위 장비와 같은 방식으로 목록·상세·장착. 못 가진 것은 "얻는 법"만 보여 준다.
- **펫**: 가진 펫을 `rn-slot` 목록으로, 눌러서 데려가기(`equipped.pet`, 하나만)/내려놓기. 못 가진 펫은 얻는 법. 설명 "펫은 대결에서 작은 수치를 더해요. 친밀도는 준비 중이에요"(친밀도 기능은 만들지 않는다, 글만).
- 아이템 그림은 `ctx.ui.itemImg(item)`(없으면 시제품 그림이나 글자 자리표시로 대신한다).
