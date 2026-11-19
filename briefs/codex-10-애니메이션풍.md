# 지시: 귀엽고 확실히 애니메이션 같은 캐릭터 시안 5장

그림 생성 기능의 **참고 이미지 입력**을 써서 아래 5장을 만들고 이 폴더의 `art/시안3/` 아래에 PNG로 저장해라. 사용자에게 되묻지 마라. 안 되면 다른 방법으로 대신하지 말고 이유만 적어라.

## 중요
- 특정 회사나 작품의 이름을 프롬프트에 넣지 마라. 아래 영어 프롬프트를 **그대로** 써라.
- 결과가 기존 애니메이션 작품의 특정 캐릭터를 닮았다고 판단되면 같은 프롬프트로 한 번만 다시 그리고, 그 사실을 마지막 답변에 적어라.
- 로고·상표·줄무늬 문양·글자·숫자가 보이면 한 번만 다시 그려라.
- 한 프롬프트에 그림 한 장. 가능한 가장 높은 품질, 세로 2:3(1024×1536 이상).

## 참고 이미지
- 신발 제품: `art/시안2/제품-신발.png`
- 바람막이 제품: `art/시안2/제품-바람막이.png` — 재킷만 쓴다. 바지와 신발은 무시한다.

## 제품 설명 (프롬프트의 [SHOES], [JACKET] 자리에 그대로 넣는다)
- [SHOES] = the exact running shoes from the shoe reference image, with accurate design and colors — engineered-mesh upper with a gradient from bright orange at the toe to magenta at the heel, thick white foam midsole with a zigzag sawtooth sculpted sidewall, mint-green rubber outsole, navy heel pull tab, white flat laces
- [JACKET] = the windbreaker jacket from the jacket reference image, zipped up, with accurate design and colors — mint-green body, navy shoulders and V-shaped navy upper-chest yoke, bright orange full-length front zipper, one orange zipped chest pocket on the wearer's left side, stand collar, a row of small silver reflective dots along the bottom hem

## 그림체 문장 (프롬프트의 [STYLE-…] 자리에 그대로 넣는다)

- [STYLE-FILM] = Style: an original character design in the visual language of a modern big-budget 3D animated family feature film — very cute and appealing, with large expressive eyes, soft rounded simplified features, a slightly oversized head (about 4.5 heads tall), natural average build with soft limbs and no muscle definition, simplified hands; clothing and shoes rendered with real-product-level material detail. Soft cinematic key light with a gentle warm rim light, soft contact shadow, plain seamless pastel cream studio background, ultra-detailed, 4K.

- [STYLE-ANIME3D] = Style: an original character design in a stylized 3D animation look strongly influenced by 2D anime and K-pop fashion illustration — clearly animated and not realistic, very cute and charming: large sparkling anime-like eyes with crisp graphic highlights, small simplified nose and mouth, sleek stylized hair in graphic clumps with sharp highlights, smooth stylized skin with soft painterly cel-like shading, a slightly oversized head (about 5 heads tall), natural average build with soft limbs and no muscle definition; trendy Seoul street-running fashion sensibility; vibrant saturated colors with a subtle pink and cyan rim glow. Clothing and shoes keep accurate design, colors and recognizable product details but are rendered in the same stylized painterly way. Plain seamless pastel lavender studio background, soft contact shadow, polished social-media-ready key art, ultra-detailed, 4K.

- [STYLE-CHIBI] = Style: an original character design in a stylized 3D animation look strongly influenced by 2D anime and K-pop fashion illustration — clearly animated and not realistic, extremely cute mascot-like chibi proportions about 3 heads tall with a big head, large sparkling anime-like eyes with crisp graphic highlights, tiny simplified nose and mouth, sleek stylized hair in graphic clumps, soft painterly cel-like shading, small rounded body with soft limbs, noticeably oversized sneakers so the shoe design is easy to see; vibrant saturated colors with a subtle pink and cyan rim glow. Clothing and shoes keep accurate design, colors and recognizable product details but are rendered in the same stylized painterly way. Plain seamless pastel lavender studio background, soft contact shadow, polished sticker-ready key art, ultra-detailed, 4K.

## 모든 프롬프트 끝에 붙일 공통 제한
An original character that does not resemble any existing animated film or series character and does not resemble any real person. Absolutely no logos, no brand marks, no stripe emblems, no text, no letters, no numbers. Vertical 2:3 composition.

## 프롬프트

### 1. `C1-극장판3D-남성.png` (참고: 신발 + 바람막이)
A Korean recreational runner in the late twenties, short black hair under a white running cap, a bright joyful smile and flushed cheeks right after a run, standing in a relaxed three-quarter view with one hand giving a small wave so the outer side of one shoe is clearly visible, full body from head to toe. He wears [JACKET], black split running shorts, white crew socks and [SHOES]. A gold finisher medal on a red ribbon over the jacket and a black GPS sports watch on the left wrist. [STYLE-FILM]

### 2. `C2-애니감성3D-여성.png` (참고: 신발 + 바람막이)
A Korean woman recreational runner in her late twenties, long black hair in a high ponytail pulled through a white running cap, a bright playful smile and flushed cheeks right after a run, standing in a confident relaxed three-quarter pose making a small peace sign so the outer side of one shoe is clearly visible, full body from head to toe. She wears [JACKET], black split running shorts, white crew socks and [SHOES]. A gold finisher medal on a red ribbon over the jacket and a black GPS sports watch on the left wrist. [STYLE-ANIME3D]

### 3. `C3-애니감성3D-남성.png` (참고: 신발)
A Korean recreational runner in the late twenties, short tousled black hair under a white running cap, a bright cheerful grin and flushed cheeks right after a run, standing in a relaxed three-quarter view with one hand giving a small wave so the outer side of one shoe is clearly visible, full body from head to toe. He wears a sleeveless mint-green running singlet, black split running shorts, white crew socks and [SHOES]. A gold finisher medal on a red ribbon around the neck and a black GPS sports watch on the left wrist. [STYLE-ANIME3D]

### 4. `C4-초귀여움-여성.png` (참고: 신발 + 바람막이)
A Korean woman recreational runner, long black hair in a high ponytail pulled through a white running cap, a big happy smile and flushed cheeks right after a run, standing and cheering with both fists raised, full body from head to toe, the outer side of one shoe clearly visible. She wears [JACKET], black running shorts, white crew socks and [SHOES]. A gold finisher medal on a red ribbon over the jacket. [STYLE-CHIBI]

### 5. `C5-애니감성3D-상반신.png` (참고: 바람막이)
Upper-body portrait from the waist up of a Korean woman recreational runner in her late twenties, long black hair in a high ponytail pulled through a white running cap, winking playfully and laughing, a little out of breath right after finishing a run, cheeks flushed, a few stylized sweat drops, holding up a gold finisher medal on a red ribbon next to her face with one hand. She wears [JACKET]. A black GPS sports watch on the left wrist. [STYLE-ANIME3D]

## 마지막 답변
- 저장한 파일 5개의 경로
- 그림마다: 다시 그린 횟수와 이유, 기존 애니메이션 캐릭터를 닮았다고 느꼈는지
- 제품 특징 점검(예/아니오): 신발(그림 1~4) — 주황→자주 그러데이션 / 흰 톱니 중창 / 민트 밑창 / 남색 뒤꿈치 고리 / 흰 끈. 바람막이(그림 1·2·4·5) — 민트 몸판 / 남색 어깨와 V자 가슴 / 주황 지퍼 / 왼쪽 가슴 주황 주머니 / 밑단 은색 점
