# 지시: 사진 닮은 러너 캐릭터 (방 G 시험)

첨부된 참고 이미지(들)를 써서 그림 생성 기능으로 **지정된 번호의 그림 한 장만** 만들고 `art/사진시험/` 아래에 지정된 이름으로 PNG 저장해라. 세로 2:3(1024×1536 이상). 사용자에게 되묻지 마라. 저장하지 못하면 만든 그림의 원본 경로를 마지막 답변에 적어라. 특정 회사·작품 이름을 넣지 마라. 아래 영어 문장을 조립해 그대로 써라.

프롬프트 = [LIKENESS] + [차림과 자세] + [STYLE-35 또는 STYLE-50]

[LIKENESS] = A stylized 3D animated character version of the adult man in the reference photo. Keep his likeness clearly recognizable: the same hairstyle (short black hair with neatly trimmed sides and the top swept up and back with a soft side part), the same face shape and jawline, the same eyebrows, eye shape and nose, the same calm closed-mouth smile, clean-shaven. The reference photo is black and white, so give him natural healthy skin color and black hair. Ignore the small sparkle marks in the corner of the photo.

[RUNWEAR] = He wears a black short-sleeve running T-shirt with a breathable technical mesh weave, charcoal-gray running shorts, white crew socks and white running shoes with black accents. A black GPS sports watch on the left wrist. No cap, no hat and no sunglasses, so the hairstyle is fully visible.

[POSE-a] = He stands in a relaxed three-quarter view with one hand on his hip and the other hand giving a thumbs up, cheeks slightly flushed right after a run, full body from head to toe, the outer side of one shoe clearly visible.

[POSE-b] = The exact same character as in the character reference image (same face, hair, outfit and style), now in a dynamic mid-stride running pose seen from the side, full body from head to toe, the outer side of the leading shoe clearly visible, a focused happy expression.

[POSE-c] = The exact same character as in the character reference image (same face, hair, outfit and style), upper-body portrait from the waist up, laughing with joy and a little out of breath right after finishing a run, cheeks flushed, a few small sweat drops, making a small peace sign next to the face.

[PHOTO-LOOK] = He wears a black long-sleeve button-up shirt with the sleeves rolled up to the forearms and stands with his arms crossed, facing the viewer with a calm confident smile, shown from the thighs up.

[STYLE-35] = Rendering: the visual language of a modern big-budget 3D animated family feature film, fully three-dimensional with soft volumetric shading and real depth, not a flat 2D illustration. Very cute and appealing mascot-like proportions about 3.5 heads tall with a big rounded head and a small rounded body, and noticeably oversized sneakers. The character must clearly read as a grown adult, not a child and not a teenager: adult facial structure with a defined chin, adult eyebrows and adult styling. Soft natural arms and legs with an ordinary build, no visible muscle bulges, not slimmed and not idealized. Clothing and shoes are rendered with real-product-level material detail (visible fabric weave, stitching, mesh texture, foam and rubber textures); the shoes are a plain original design without any emblem. Soft cinematic key light with a gentle warm rim light, soft contact shadow, plain seamless pastel cream studio background, ultra-detailed, 4K. An original stylized character based only on the reference photo, that does not resemble any existing animated film or series character. Absolutely no logos, no brand marks, no stripe emblems, no text, no letters, no numbers. Vertical 2:3 composition.

[STYLE-50] = same as [STYLE-35] except the second sentence is replaced by: Appealing stylized lead-character proportions about 5 heads tall: a slightly enlarged head with expressive eyes, natural adult body proportions and slightly oversized sneakers.

## 묶음 (한 번 실행에 한 장씩 요청한다. 요청 메시지에 번호와 참고 이미지가 온다)
1. 35-a.png — [LIKENESS] [RUNWEAR] [POSE-a] [STYLE-35] (참고: 사진, 그림체 기준 E6-남성-C)
2. 35-b.png — [POSE-b] [STYLE-35] (참고: 35-a, 사진)
3. 35-c.png — [POSE-c] [STYLE-35] (참고: 35-a, 사진)
4. 50-a.png — [LIKENESS] [RUNWEAR] [POSE-a] [STYLE-50] (참고: 사진)
5. 50-b.png — [POSE-b] [STYLE-50] (참고: 50-a, 사진)
6. 50-c.png — [POSE-c] [STYLE-50] (참고: 50-a, 사진)
7. 35-사진차림.png — [LIKENESS] [PHOTO-LOOK] [STYLE-35] (참고: 사진, 35-a)
8. 50-사진차림.png — [LIKENESS] [PHOTO-LOOK] [STYLE-50] (참고: 사진, 50-a)

# 확장 그림 (방 G2). 원본 사진은 쓰지 않는다. 참고는 35-a.png 또는 50-a.png.
공통 문장 [SAME] = The exact same character as in the character reference image (same face, hairstyle, calm smile, skin tone and rendering style), a grown adult.
[STYLE-35]/[STYLE-50]은 위와 같다. 저장 위치: art/사진시험/확장/
- 성장-1: [SAME] + He looks like a beginner just starting to run: slightly tired relaxed posture, softer unsure smile, plain basic gray T-shirt, simple shorts and plain basic sneakers, same ordinary build (not thinner), full body standing. + [STYLE-35]
- 성장-3: [SAME] + steady runner: confident upright posture, healthy glow, tidy black running T-shirt, charcoal shorts, good white running shoes, a GPS sports watch. + [STYLE-35]
- 성장-5: [SAME] + seasoned veteran runner: proud relaxed stance, bright confident smile, premium technical black running jacket tied at the waist over a performance T-shirt, high-end running shoes, sports watch, a subtle glowing warm aura. same ordinary build. + [STYLE-35]
- 착용-신발: [SAME] + wearing exactly the shoes from the product reference image (same colors and design, reproduce faithfully), black running T-shirt and charcoal shorts, relaxed full-body pose. (참고 두 장: 캐릭터, 신발 제품)
- 착용-바람막이: [SAME] + wearing exactly the jacket from the first product reference and exactly the shoes from the second product reference, same colors and design, full body. (참고: 캐릭터, 재킷, 신발)
- 대회-출발: horizontal 3:2. [SAME] standing on a starting line among five other adult runner characters of clearly different looks (different ages, genders, builds, hair and outfits) in the same 3D style, crouched ready to run, a blank banner with no text, bibs with no numbers.
- 대회-결승: horizontal 3:2. [SAME] crossing a finish line tape with arms raised in triumph, other runners behind, cheering crowd, blank banner, blank bibs.
- 대회-시상: horizontal 3:2. [SAME] on the top step of a podium with a gold medal around his neck on a plain ribbon, holding it up with a big smile, other two runners on lower steps, blank podium faces, no text.
- 표정: [SAME] four upper-body expressions in a 2x2 grid on one image: joy, exhaustion, focus, disappointment. + [STYLE]
- 달리기-동작: [SAME] side-view running cycle, six poses in a single horizontal row, evenly spaced, same size and baseline, same character in each, plain background. 
- 펫과-함께: [SAME] running outdoors side view together with a small cute adult-owned puppy pet dog in the same 3D style, both full body.
