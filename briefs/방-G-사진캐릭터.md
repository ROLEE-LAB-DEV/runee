# 방 G 지시: 사용자 사진 → 닮은 캐릭터 시험

## 목표

사용자 본인 사진 한 장으로 "나를 닮은 러너 캐릭터"가 만들어지는지 시험한다. 두 가지 비율(지금 확정한 귀여운 약 3.5등신 / 조금 더 긴 약 5등신)로 만들어, 어느 쪽이 더 닮고 보기 좋은지 사용자가 그림을 보고 고를 수 있게 한다.

## 사진을 다루는 규칙

- 사진: `art/사진시험/원본/사용자-사진.png` (사용자 본인이 시험용으로 준 사진. 흑백, 상반신, 검은 셔츠, 팔짱 낀 자세)
- 이 사진은 이 시험에만 쓴다. 다른 폴더로 복사하지 않는다. 결과 문서와 비교 그림에 사진을 넣지 않는다.
- 사진을 지우는 것은 본기지가 검수한 뒤에 한다. 이 방은 지우지 않는다.
- 사진 속 인물이 누구인지 추측하거나 적지 않는다.

## 만드는 법

Codex의 그림 생성 기능에 참고 이미지를 넣는다. 앞선 방식은 `briefs/codex-14-견본세트.md`와 `0단계/맞춤캐릭터-제작법.md`를 본다.

- Codex를 부를 때 모델과 강도를 반드시 지정한다: `codex exec -p write --skip-git-repo-check -s workspace-write --color never -o <마지막답변 파일> - < <지시문 파일>`
- Codex용 지시문은 `briefs/codex-16-사진캐릭터-묶음N.md`로 만든다. 아래 영어 문장을 조립해 **그대로** 쓰게 한다. 특정 회사·작품 이름을 넣지 않는다.
- 한 번 실행에 3장 이하, 포그라운드로. 백그라운드로 띄운 채 턴을 끝내지 않는다.
- Codex가 폴더에 저장하지 못하면 `C:\Users\user\.codex\generated_images\`에서 방금 만든 그림을 복사한다. 샌드박스를 풀지 않는다.
- 세로 2:3(1024×1536 이상), 한 프롬프트에 그림 한 장.

## 프롬프트 조립

프롬프트 = [LIKENESS] + [차림과 자세] + [STYLE-35 또는 STYLE-50]

- [LIKENESS] = A stylized 3D animated character version of the adult man in the reference photo. Keep his likeness clearly recognizable: the same hairstyle (short black hair with neatly trimmed sides and the top swept up and back with a soft side part), the same face shape and jawline, the same eyebrows, eye shape and nose, the same calm closed-mouth smile, clean-shaven. The reference photo is black and white, so give him natural healthy skin color and black hair. Ignore the small sparkle marks in the corner of the photo.
- [RUNWEAR] = He wears a black short-sleeve running T-shirt with a breathable technical mesh weave, charcoal-gray running shorts, white crew socks and white running shoes with black accents. A black GPS sports watch on the left wrist. No cap, no hat and no sunglasses, so the hairstyle is fully visible.
- [POSE-a] = He stands in a relaxed three-quarter view with one hand on his hip and the other hand giving a thumbs up, cheeks slightly flushed right after a run, full body from head to toe, the outer side of one shoe clearly visible.
- [POSE-b] = The exact same character as in the character reference image (same face, hair, outfit and style), now in a dynamic mid-stride running pose seen from the side, full body from head to toe, the outer side of the leading shoe clearly visible, a focused happy expression.
- [POSE-c] = The exact same character as in the character reference image (same face, hair, outfit and style), upper-body portrait from the waist up, laughing with joy and a little out of breath right after finishing a run, cheeks flushed, a few small sweat drops, making a small peace sign next to the face.
- [PHOTO-LOOK] = He wears a black long-sleeve button-up shirt with the sleeves rolled up to the forearms and stands with his arms crossed, facing the viewer with a calm confident smile, shown from the thighs up.
- [STYLE-35] = Rendering: the visual language of a modern big-budget 3D animated family feature film, fully three-dimensional with soft volumetric shading and real depth, not a flat 2D illustration. Very cute and appealing mascot-like proportions about 3.5 heads tall with a big rounded head and a small rounded body, and noticeably oversized sneakers. The character must clearly read as a grown adult, not a child and not a teenager: adult facial structure with a defined chin, adult eyebrows and adult styling. Soft natural arms and legs with an ordinary build, no visible muscle bulges, not slimmed and not idealized. Clothing and shoes are rendered with real-product-level material detail (visible fabric weave, stitching, mesh texture, foam and rubber textures); the shoes are a plain original design without any emblem. Soft cinematic key light with a gentle warm rim light, soft contact shadow, plain seamless pastel cream studio background, ultra-detailed, 4K. An original stylized character based only on the reference photo, that does not resemble any existing animated film or series character. Absolutely no logos, no brand marks, no stripe emblems, no text, no letters, no numbers. Vertical 2:3 composition.
- [STYLE-50] = [STYLE-35]와 같되 둘째 문장만 이렇게 바꾼다: Appealing stylized lead-character proportions about 5 heads tall: a slightly enlarged head with expressive eyes, natural adult body proportions and slightly oversized sneakers.

## 만들 그림 (8장, `art/사진시험/`)

### 묶음 1 — 약 3.5등신
1. `35-a.png` — [LIKENESS] [RUNWEAR] [POSE-a] [STYLE-35] (참고: 사진, 그림체 기준으로 `art/시안5/E6-남성-C.png`)
2. `35-b.png` — [POSE-b] [STYLE-35] (참고: 방금 만든 `35-a.png`를 캐릭터 참고로, 사진도 함께)
3. `35-c.png` — [POSE-c] [STYLE-35] (참고: `35-a.png`, 사진)

### 묶음 2 — 약 5등신
4. `50-a.png` — [LIKENESS] [RUNWEAR] [POSE-a] [STYLE-50] (참고: 사진)
5. `50-b.png` — [POSE-b] [STYLE-50] (참고: `50-a.png`, 사진)
6. `50-c.png` — [POSE-c] [STYLE-50] (참고: `50-a.png`, 사진)

### 묶음 3 — 사진과 같은 차림(바로 견주어 보기)
7. `35-사진차림.png` — [LIKENESS] [PHOTO-LOOK] [STYLE-35] (참고: 사진, `35-a.png`)
8. `50-사진차림.png` — [LIKENESS] [PHOTO-LOOK] [STYLE-50] (참고: 사진, `50-a.png`)

## 그림마다 확인할 것

직접 열어 사진과 견주어 본다.

- 닮았는가: 머리 모양, 얼굴형과 턱선, 눈과 눈썹, 인상
- 어른으로 보이는가, 그림체가 유지됐는가
- 로고·글자·숫자가 없는가, 마르거나 근육질로 과장되지 않았는가
- 닮지 않았거나 선을 어긴 그림은 [LIKENESS]를 그대로 둔 채 한 번만 다시 그린다. `35-a.png`와 `50-a.png`는 뒤의 그림들의 기준이 되므로, 닮지 않으면 두 번까지 다시 그려도 된다. 다시 그린 횟수를 적는다.

## 그림을 만든 뒤

1. 한 장짜리 비교 그림 `art/사진시험/한눈에.png`를 만든다. 위 줄에 3.5등신 4장, 아래 줄에 5등신 4장, 한글 이름표. 사진은 넣지 않는다. Pillow를 쓴다(한글 글꼴: `C:/Windows/Fonts/NotoSansKR-VF.ttf`, 안 되면 `malgunbd.ttf`).
2. 인증 카드 견본 두 장을 만든다(도구 사용법은 `tools/card/README.md`):
   - `python tools/card/make_card.py --character art/사진시험/35-a.png --date 2026-11-18 --distance 5.2 --time 31:40 --type character --format story --out art/사진시험/카드/35-카드.png`
   - 같은 방식으로 `50-a.png` → `art/사진시험/카드/50-카드.png`
   - 캐릭터 가장자리에 얼룩이 남는지 직접 열어 본다. `tools/card/`는 고치지 않는다.

## 결과물

- `art/사진시험/`의 그림 8장, `한눈에.png`, `카드/` 2장
- `art/사진시험/점검.md`. 순서: 먼저 읽을 5줄 → 그림마다 한 줄 평가(닮음, 어른스러움, 다시 그린 횟수) → 두 비율의 비교와 추천 → 한 장 만드는 데 걸린 시간 → 사진 한 장으로 캐릭터를 만드는 순서 제안(앱 기능으로 옮길 때) → 더 닮게 하려면 필요한 사진의 조건 → 본기지에 올릴 결정 사항

`art/사진시험/`과 `briefs/codex-16-*` 밖은 고치지 않는다.
