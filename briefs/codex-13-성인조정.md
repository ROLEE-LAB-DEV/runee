# 지시: "성인으로 읽히는 초귀여움" 조정 시안 6장

그림 생성 기능의 **참고 이미지 입력**을 써서 아래 6장을 만들고 이 폴더의 `art/시안5/` 아래에 PNG로 저장해라. 앞선 시안(`art/시안4/`)은 귀엽지만 젊은 캐릭터가 어린아이처럼 보였다. 이번에는 **귀여움은 유지하면서 어른으로 읽히게** 하는 세 가지 방법을 남녀 각각 비교한다. 사용자에게 되묻지 마라. 안 되면 다른 방법으로 대신하지 말고 이유만 적어라.

## 중요
- 특정 회사나 작품의 이름을 프롬프트에 넣지 마라. 아래 영어 프롬프트를 **그대로** 써라.
- 한 프롬프트에 그림 한 장. 가능한 가장 높은 품질, 세로 2:3(1024×1536 이상).
- 로고·상표·줄무늬 문양·글자·숫자가 보이거나 평면 그림처럼 나오면 같은 프롬프트로 한 번만 다시 그려라. 다시 그린 횟수를 기록해라.
- **이 지시문과 함께 "그림 N~M만 만들어라"라는 말을 받으면 그 번호만 만들어라.**

## 참고 이미지
- 신발 제품: `art/시안2/제품-신발.png`
- 바람막이 제품: `art/시안2/제품-바람막이.png` — 재킷만 쓴다. 바지와 신발은 무시한다.
- 그림체 기준: `art/시안4/D6-중년남성-전신.png` (조명·재질·배경의 기준으로만 쓴다. 인물은 따라 그리지 않는다)

## 채워 넣을 문장

- [SHOES] = the exact running shoes from the shoe reference image, with accurate design and colors — engineered-mesh upper with a gradient from bright orange at the toe to magenta at the heel, thick white foam midsole with a zigzag sawtooth sculpted sidewall, mint-green rubber outsole, navy heel pull tab, white flat laces
- [JACKET] = the windbreaker jacket from the jacket reference image, zipped up, with accurate design and colors — mint-green body, navy shoulders and V-shaped navy upper-chest yoke, bright orange full-length front zipper, one orange zipped chest pocket on the wearer's left side, stand collar, a row of small silver reflective dots along the bottom hem
- [WOMAN] = A Korean woman recreational runner about thirty years old, long black hair in a high ponytail pulled through a white running cap, a big happy smile and flushed cheeks right after a run, standing and cheering with one fist raised, full body from head to toe, the outer side of one shoe clearly visible. She wears [JACKET], black running shorts, white crew socks and [SHOES]. A gold finisher medal on a red ribbon over the jacket and a black GPS sports watch on the left wrist.
- [MAN] = A Korean man recreational runner in his early thirties, short neat black hair under a white running cap, a bright cheerful grin and flushed cheeks right after a run, standing in a relaxed three-quarter view giving a small wave, full body from head to toe, the outer side of one shoe clearly visible. He wears a sleeveless mint-green running singlet with a breathable technical mesh weave, black running shorts, white crew socks and [SHOES]. A gold finisher medal on a red ribbon around the neck and a black GPS sports watch on the left wrist.
- [RENDER] = Rendering: the visual language of a modern big-budget 3D animated family feature film, fully three-dimensional with soft volumetric shading and real depth, not a flat 2D illustration; very cute and appealing; noticeably oversized sneakers so the shoe design is easy to see; soft natural arms and legs with an average build and no visible muscle bulges; clothing and shoes rendered with real-product-level material detail (visible fabric weave, stitching, mesh texture, foam and rubber textures). Soft cinematic key light with a gentle warm rim light, soft contact shadow, plain seamless pastel cream studio background, ultra-detailed, 4K. An original character that does not resemble any existing animated film or series character and does not resemble any real person. Absolutely no logos, no brand marks, no stripe emblems, no text, no letters, no numbers. Vertical 2:3 composition.
- [ADULT-A] = Proportions and age: cute stylized proportions about 3.5 heads tall. The character is clearly a grown adult around thirty, not a child and not a teenager: an adult face shape with a gently defined jawline and chin instead of round baby cheeks, large friendly eyes that are not baby-sized, a visible neck, adult shoulder width and adult hands.
- [ADULT-B] = Proportions and age: cute stylized proportions about 4 heads tall with slightly longer legs. The character is clearly a grown adult around thirty, not a child and not a teenager: an adult face shape with a gently defined jawline and chin instead of round baby cheeks, large friendly eyes that are not baby-sized, a visible neck, adult shoulder width and adult hands.
- [ADULT-C] = Proportions and age: extremely cute mascot-like proportions about 3 heads tall with a big rounded head and a small rounded body. Even at these proportions the character must read as a grown adult around thirty, not a child: adult facial structure with a defined chin, calm confident adult expression lines around the eyes, adult eyebrows, sport sunglasses resting on top of the cap brim, and adult styling.

## 프롬프트

### 1. `E1-여성-A.png` (참고: 신발 + 바람막이 + 그림체 기준)
[WOMAN] [ADULT-A] [RENDER]

### 2. `E2-남성-A.png` (참고: 신발 + 그림체 기준)
[MAN] [ADULT-A] [RENDER]

### 3. `E3-여성-B.png` (참고: 신발 + 바람막이 + 그림체 기준)
[WOMAN] [ADULT-B] [RENDER]

### 4. `E4-남성-B.png` (참고: 신발 + 그림체 기준)
[MAN] [ADULT-B] [RENDER]

### 5. `E5-여성-C.png` (참고: 신발 + 바람막이 + 그림체 기준)
[WOMAN] [ADULT-C] [RENDER]

### 6. `E6-남성-C.png` (참고: 신발 + 그림체 기준)
[MAN] [ADULT-C] He has a light stubble shadow on his jaw. [RENDER]

## 마지막 답변
- 저장한 파일 경로, 그림마다 다시 그린 횟수와 이유
- 그림마다 한 줄: 어른으로 보이는가, 아이처럼 보이는가
