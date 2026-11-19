# 지시: runee 캐릭터 견본 세트 (그림 15장)

그림 생성 기능의 **참고 이미지 입력**을 써서 캐릭터 견본을 만들고 이 폴더의 `art/견본세트/` 아래에 PNG로 저장해라. 그림체는 본기지가 확정한 "극장판 3D 애니메이션풍 + 초귀여움 비율 + 어른 단서"이고, 기준 그림은 `art/시안5/E5-여성-C.png`, `art/시안5/E6-남성-C.png`, `art/시안4/D6-중년남성-전신.png`이다. 사용자에게 되묻지 마라. 안 되면 다른 방법으로 대신하지 말고 이유만 적어라.

## 중요
- 특정 회사나 작품의 이름을 프롬프트에 넣지 마라. 아래 영어 문장을 조립해 **그대로** 써라.
- 한 프롬프트에 그림 한 장. 가능한 가장 높은 품질, 세로 2:3(1024×1536 이상).
- 로고·상표·줄무늬 문양·글자·숫자가 보이거나 평면 그림처럼 나오면 같은 프롬프트로 한 번만 다시 그려라. 다시 그린 횟수를 기록해라.
- **이 지시문과 함께 "묶음 N만 만들어라"라는 말을 받으면 그 묶음만 만들어라.**
- 파일을 폴더에 저장하지 못하면 억지로 다른 방법을 쓰지 말고, 만든 그림의 원본이 어디에 있는지(경로)를 마지막 답변에 적어라.

## 조립 규칙
프롬프트 = [인물 문장] + [자세 문장] + [STYLE]

## [STYLE] (모든 프롬프트 끝에 그대로)
Rendering: the visual language of a modern big-budget 3D animated family feature film, fully three-dimensional with soft volumetric shading and real depth, not a flat 2D illustration. Very cute and appealing mascot-like proportions about 3.5 heads tall with a big rounded head and a small rounded body, and noticeably oversized sneakers. The character must clearly read as a grown adult of the stated age, not a child and not a teenager: adult facial structure with a defined chin, adult eyebrows, age-appropriate facial details and adult styling. Soft natural arms and legs with an ordinary build, no visible muscle bulges, not slimmed and not idealized. Clothing and shoes are rendered with real-product-level material detail (visible fabric weave, stitching, mesh texture, foam and rubber textures); the shoes are a plain original design without any emblem. Soft cinematic key light with a gentle warm rim light, soft contact shadow, plain seamless pastel cream studio background, ultra-detailed, 4K. An original character that does not resemble any existing animated film or series character and does not resemble any real person. Absolutely no logos, no brand marks, no stripe emblems, no text, no letters, no numbers. Vertical 2:3 composition.

## 자세 문장
- [POSE-a-…]는 인물마다 아래에 따로 적었다.
- [POSE-b] = The exact same character as in the character reference image (same face, hair, headwear, outfit and style), now in a dynamic mid-stride running pose seen from the side, full body from head to toe, the outer side of the leading shoe clearly visible, a focused happy expression.
- [POSE-c] = The exact same character as in the character reference image (same face, hair, headwear, outfit and style), upper-body portrait from the waist up, laughing with joy and a little out of breath right after finishing a run, cheeks flushed, a few small sweat drops, making a small peace sign next to the face.

## 인물

### 인물 1 — 여성 20대 후반 (새로 만든다)
[인물 문장] A Korean woman recreational runner in her late twenties, long black hair in a high ponytail pulled through a white running cap, sport sunglasses resting on top of the cap brim, small stud earrings, a bright confident smile and flushed cheeks right after a run. She wears a coral-pink sleeveless running top with a breathable technical mesh weave, black running shorts, white crew socks and white running shoes with coral accents. A black GPS sports watch on the left wrist.
[POSE-a-1] She stands in a relaxed three-quarter view making a peace sign with one hand and the other hand on her hip, full body from head to toe, the outer side of one shoe clearly visible.

### 인물 2 — 남성 30대 초반 (기준 그림 `art/시안5/E6-남성-C.png`이 자세 a다. 다시 그리지 않는다)

### 인물 3 — 여성 30대 후반 (기준 그림 `art/시안5/E5-여성-C.png`이 자세 a다. 다시 그리지 않는다)

### 인물 4 — 남성 40대 후반 (기준 그림 `art/시안4/D6-중년남성-전신.png`이 자세 a다. 다시 그리지 않는다)

### 인물 5 — 여성 50대 초반 (새로 만든다)
[인물 문장] A Korean woman recreational runner in her early fifties with a slightly plump build, short wavy dark hair with a few gray strands under a white sun visor, a warm proud smile with gentle laugh lines and flushed cheeks right after a run. She wears a lavender long-sleeve running top with a breathable technical knit, black capri running tights, white crew socks and white running shoes with lavender accents. A black GPS sports watch on the left wrist.
[POSE-a-5] She stands facing three-quarters with both arms raised in a happy cheer, full body from head to toe, the outer side of one shoe clearly visible.

### 인물 6 — 남성 20대 후반 (새로 만든다)
[인물 문장] A Korean man recreational runner in his late twenties with an ordinary slim build, short curly black hair held back by a thin navy sports headband, clear-framed glasses, wireless earbuds, a cheerful grin and flushed cheeks right after a run. He wears a sunny-yellow short-sleeve running T-shirt with a breathable technical mesh weave, navy running shorts, white crew socks and navy running shoes with yellow accents. A black GPS sports watch on the left wrist.
[POSE-a-6] He stands in a relaxed three-quarter view giving a thumbs up with one hand, full body from head to toe, the outer side of one shoe clearly visible.

## 묶음 (한 번 실행에 한 묶음, 묶음 안에서는 적힌 순서대로)

### 묶음 1
1. `01-여성20대-a.png` — 인물 1 + [POSE-a-1] + [STYLE] (참고: 그림체 기준으로 `art/시안5/E5-여성-C.png`)
2. `01-여성20대-b.png` — [POSE-b] + [STYLE] (참고: 방금 만든 `01-여성20대-a.png`를 캐릭터 참고로)
3. `01-여성20대-c.png` — [POSE-c] + [STYLE] (참고: `01-여성20대-a.png`)

### 묶음 2
4. `02-남성30대-b.png` — [POSE-b] + [STYLE] (참고: `art/시안5/E6-남성-C.png`를 캐릭터 참고로. 이 그림에서는 메달을 빼라: add "No medal in this image.")
5. `02-남성30대-c.png` — [POSE-c] + [STYLE] (참고: `art/시안5/E6-남성-C.png`. add "No medal in this image.")
6. `03-여성30대-b.png` — [POSE-b] + [STYLE] (참고: `art/시안5/E5-여성-C.png`. add "No medal in this image.")

### 묶음 3
7. `03-여성30대-c.png` — [POSE-c] + [STYLE] (참고: `art/시안5/E5-여성-C.png`. add "No medal in this image.")
8. `04-남성40대-b.png` — [POSE-b] + [STYLE] (참고: `art/시안4/D6-중년남성-전신.png`. add "No medal in this image.")
9. `04-남성40대-c.png` — [POSE-c] + [STYLE] (참고: `art/시안4/D6-중년남성-전신.png`. add "No medal in this image.")

### 묶음 4
10. `05-여성50대-a.png` — 인물 5 + [POSE-a-5] + [STYLE] (참고: 그림체 기준으로 `art/시안5/E5-여성-C.png`)
11. `05-여성50대-b.png` — [POSE-b] + [STYLE] (참고: 방금 만든 `05-여성50대-a.png`)
12. `05-여성50대-c.png` — [POSE-c] + [STYLE] (참고: `05-여성50대-a.png`)

### 묶음 5
13. `06-남성20대-a.png` — 인물 6 + [POSE-a-6] + [STYLE] (참고: 그림체 기준으로 `art/시안5/E6-남성-C.png`)
14. `06-남성20대-b.png` — [POSE-b] + [STYLE] (참고: 방금 만든 `06-남성20대-a.png`)
15. `06-남성20대-c.png` — [POSE-c] + [STYLE] (참고: `06-남성20대-a.png`)

## 마지막 답변
- 이번 실행에서 만든 파일의 경로(폴더에 저장하지 못했으면 원본이 있는 경로)
- 그림마다 다시 그린 횟수와 이유
- 그림마다 한 줄: 어른으로 보이는가, 참고 캐릭터와 같은 인물로 보이는가
