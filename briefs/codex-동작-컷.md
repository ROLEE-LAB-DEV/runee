# Codex 지시: 달리기 움직임 컷 (게임·캐릭터 방, 2026-11-19)

방식 ① 시험용. 한 장 안에 8컷을 4×2 칸으로 그리게 해서 컷 사이 흔들림(얼굴·옷 색·크기)을 줄인다.
실행: `codex exec -p write -m gpt-6.1-terra -c model_reasoning_effort=medium -C <프로젝트> ...` (한 번에 3장 이하, 포그라운드).

## [BODY] 몸 8컷 (`art/캐릭터만들기/동작시험/컷-몸-a.png`, `-b.png`)

참고 그림: `art/캐릭터만들기/몸/round-3-run.png`, `art/톤샘플/T5-기준.png`

```
Use the image generation tool to create ONE new landscape image (1536x1024) and save it as {OUT} (create the folder if needed).
References: FIRST {REF} = the character to draw (exact same person, body build, white T-shirt, navy running shorts, white socks, gray running shoes, black watch on the forward wrist). SECOND art/톤샘플/T5-기준.png = the art style only.

Draw a SPRITE SHEET of one smooth running cycle of this same character, seen exactly from the side, running toward the RIGHT, in 8 frames arranged in a grid of 4 columns x 2 rows (read left to right, top row first). Every cell is the same size, with clear empty space between cells and no borders, no lines, no numbers.
The 8 frames (near leg = the leg closer to the viewer):
1 contact: near leg reaching forward, heel touching the ground, far leg behind; far arm forward, near arm back.
2 down: near foot flat under the hips, near knee bent, body slightly lowest; far leg swinging forward.
3 passing: near leg straight under the body pushing, far knee passing forward beside it.
4 flight: both feet off the ground, near leg pushing off behind, far knee high in front; near arm forward; body slightly highest.
5 contact: far leg reaching forward, heel touching the ground, near leg behind; near arm forward, far arm back.
6 down: far foot flat under the hips, knee bent, body slightly lowest; near leg swinging forward.
7 passing: far leg pushing under the body, near knee passing forward.
8 flight: both feet off the ground, far leg pushing off behind, near knee high in front.
Natural relaxed jogging, elbows bent about 90 degrees, arms swing opposite to legs, torso leaning very slightly forward. A friendly, believable everyday jog, not a sprint.
CONSISTENCY IS THE MOST IMPORTANT: in all 8 cells the character has exactly the same size, the same head, face, hair, body build, clothes and colors, the same camera and lighting. The head is at the same height in every cell (only a tiny up-down bounce), and the ground line (the bottom of the supporting foot) is at the same height in every cell. Nothing is cut off by the cell edges.
Plain flat warm cream background (#F6E6D6) everywhere, no ground shadows except a very soft small one under the feet, no scenery.
{TONE}
{SAFE}
```

## [DOG] 강아지 8컷 (`art/캐릭터만들기/동작시험/컷-강아지.png`)

참고 그림: `app/assets/items/pet-dog.png`

```
(위와 같은 틀) The puppy from the FIRST reference (same orange and cream fur, floppy ears, curly tail, same face) running happily toward the RIGHT, seen exactly from the side, 8 frames of a smooth gallop cycle in a 4x2 grid:
1 front paws reaching forward, back paws pushing behind (stretched);
2 front paws landing;
3 front paws under the chest, back paws coming forward;
4 gathered: all four paws close under the body;
5 back paws landing, front paws lifting;
6 front paws reaching forward again, back paws pushing;
7 stretched in the air (flight), ears and tail flowing back;
8 front paws about to land.
Ears flop up and down, the tail bounces. Same size, same colors, same ground line in every cell.
```
