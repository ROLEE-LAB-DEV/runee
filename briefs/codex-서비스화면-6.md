먼저 `briefs/codex-서비스화면-공통.md`를 읽고 따른다(문구 규칙, 부품, 파일 밖은 고치지 않기). 아래에서 말하는 캐릭터 모듈 약속은 `app/character/점검.md`의 10-5절·11-2절과 `app/character/index.js`·`options.js`에 있다. 새 아이템 id는 캐릭터 방 그림 이름과 같다(`shoes-1`, `top-1`, `acc-headband`, `acc-sunglasses`, `acc-cap`, `medal-5k` …).

# 고칠 파일: `app/screens/onboarding.js`(+css), `app/screens/wardrobe.js`(+css)
## onboarding
1. **몸 모양 고르기 단계 추가**: 체형 단계 바로 앞이나 뒤에 새 단계(제목 "몸 모양"). `ctx.character.options.build`(`[{id:'a'},{id:'b'}]`)를 두 그림을 나란히 보여 주는 `rn-grid-2`의 `rn-choice`로. 그림은 `character.image({...draft, look:{...draft.look, build:id}, stage:1, equipped:{}}, 'stand', {size:140})`로 캔버스를 만들어 칸에 넣는다(성별 묻기·글자 이름 표시 금지, `aria-label`은 `option.name`). 고른 값은 `draft.look.build`에 저장되고 최종 `character.look.build`로 저장된다(없으면 'a'). 단계 수 표시(점)도 맞춘다. `options.onboardingOrder`가 ['hair','hairColor','face','skin','eyewear','beard','build','bodyType'] 순서다.
2. **얼굴 고르기 칸**: `options.face`가 3종이 됐다. 글자 칩 대신 `character.headImage({...draft, look:{...draft.look, face:id}}, {size:72})` 그림 칸(3열)으로 보여 준다. 피부색은 지금처럼 동그라미.
3. **헤어 고르기 칸**: 글자 알약 대신 `character.headImage({...draft, look:{...draft.look, hair:id}}, {size:64})` 그림 칸(3~4열). 머리색·피부·얼굴을 바꾸면 칸 그림도 다시 그린다(디바운스 가능). 그림 만드는 동안 빈 칸이 아니라 회색 자리표시.
4. **수염 칸**: 고른 헤어가 `options.beardHair`에 없으면 수염 칸을 숨긴다(고른 값이 있었다면 null로).
5. 소개 슬라이드·체형 화면의 단계 표시는 `character.stageOf(ch)`가 있으면 그 `shown`을 쓴다.
6. 그림을 못 만들면(예외) 글자 칩으로 대신 보여 오류가 없게 한다.
## wardrobe
1. 겉모습 탭의 헤어 칸을 `character.headImage`로 만든 그림 칸으로(위와 같은 방식, `{size:64}`), 얼굴 종류도 같은 방식으로 고를 수 있게 한다. 몸 모양(`look.build`)도 두 그림 칸으로 바꿀 수 있게 한다(이름 표시 금지). 수염은 `beardHair`에 없는 헤어면 숨김.
2. 장착(장비·액세서리 칸)을 바꾸거나 해제하면 미리보기 캐릭터가 **바로** 바뀌어야 한다(`preview.update(...)`에 `equipped`가 담긴 새 캐릭터를 넘긴다). 모자(`acc-cap`)·헤어밴드(`acc-headband`)·선글라스(`acc-sunglasses`)는 머리에 보인다.
3. 단계 표시·미리보기는 몸 변화 표현이 꺼져 있으면(`settings.bodyChangeVisible === false`) `bodyChangeVisible:false`를 캐릭터에 넘겨 1단계 모습이 되게 한다(이미 하고 있으면 유지). `data.stage = 1`을 따로 넣지 말고 캐릭터 모듈에 맡긴다.
끝나면 `node --input-type=module --check`로 문법을 본다.
