#!/bin/bash
# 사용: bash 도구/draw.sh 새id=참고id ...   (한 번에 3개까지 함께)
# 예: bash 도구/draw.sh round-half-bun=round-ponytail
cd "$(dirname "$0")/.."; RW=$(cygpath -w /c/Users/user/AppData/Local/Temp/hair8ref)
desc() { case "$1" in
  side-part) echo "a classic neat 7:3 side-part (가르마) for an office worker: short black hair with a clean, clearly visible part line on one side, the hair on top combed smoothly sideways and slightly back over the head with a soft lift at the front, the forehead fully open and visible, sides trimmed short and neat, a light natural sheen. Clean and tidy, no fringe on the forehead, no curls, no spiky hair.";;
  dandy) echo "a Korean 'dandy cut' (내린 머리): soft straight black hair with a full, slightly rounded fringe falling down over the whole forehead to just above the eyebrows, no part, sides trimmed neatly short above the ears, natural soft volume on top. The forehead is covered by the fringe.";;
  two-block) echo "a Korean two-block cut with a comma fringe: the sides and back around the ears clipped very short and close to the head (clearly much shorter than the top, a visible step), the longer black hair on top swept diagonally to one side, ending in one curled comma-shaped fringe tip over one eyebrow, so part of the forehead shows on the other side.";;
  as-perm) echo "a Korean soft 'as perm' with a center part: medium-short black hair parted in the middle, curtain bangs that curve outward in a gentle S-wave on both sides of the forehead, soft loose waves through the hair covering the tops of the ears, airy volume. Clearly wavy, not tight curls.";;
  half-bun) echo "a men's half-up bun on chin-length hair: black hair long enough to reach the jaw, the top half pulled back and tied into one small round bun at the back of the crown, the lower half hanging loose and straight down to the jaw line behind the ears, a couple of short loose strands near the temples. Forehead visible.";;
  pixie) echo "a soft feminine Korean women's short cut (여자 숏컷): short glossy black hair with soft rounded volume on top, long wispy side-swept bangs that fall softly across the forehead toward one eye, the hair tucked neatly behind the ears with small soft wisps in front of the ears, a short tapered nape. Clearly a woman's short haircut, soft and pretty, NOT a man's cut and NOT a buzz cut. Make the face read clearly as a woman: softer rounder jawline, gentle feminine eyes with defined eyelashes, soft arched eyebrows, light natural pink lips and a light blush, while keeping the same person's general face and smile.";;
  hippie-perm) echo "a voluminous Korean 'hippie perm' at shoulder length: the whole black hair has many small loose wavy curls from roots to ends, big airy round volume around the head, the curly ends resting on the shoulders, with light see-through curly bangs.";;
  top-bun) echo "a high top bun: all of the black hair pulled up and twisted into one round, slightly messy bun on the very top of the head, a few short loose wisps around the ears and nape, forehead and ears visible. No ponytail, no hair hanging down the back.";;
  braid) echo "one long single braid: black hair with a slight side part, gathered low at the nape into one thick loose three-strand braid that is brought forward and rests over the front of one shoulder, the braid end reaching the chest, tied with a small dark hair tie. A few soft face-framing strands. No hair hanging loose down the back.";;
esac; }
for pair in "$@"; do
  nid=${pair%%=*}; ref=${pair#*=}
  hair=$(echo "$nid" | sed -E 's/^(f-)?(round|slim)-//')
  if [[ $nid == f-* ]]; then who="woman (late twenties to early thirties)"; else who="man (late twenties to early thirties)"; fi
  P="Use the image generation tool to create ONE new image (1024x1536 portrait). Draw only this one image, highest quality.
The attached reference image = this exact Korean adult $who. Keep EVERYTHING the same as the reference: the same face, facial features, expression, skin tone, body shape and body size, posture, outfit (heather light-gray running T-shirt, navy running shorts, white low socks, light gray running shoes, small black watch on the left wrist), pose, camera angle, framing, character size and position, lighting, art style and the flat chroma-key green background.
CHANGE ONLY THE HAIRSTYLE. Remove the old hairstyle completely (no trace of the old hair shape or length) and give this person: $(desc "$hair")
Hair color: natural black. The hairstyle must look like an ordinary everyday style that a Korean office worker in their late twenties to thirties really wears today, and it must suit a casual runner. It must read clearly as this hairstyle even when the picture is shown very small (about 140 pixels tall).
FRAMING: portrait 1024x1536, exactly one character, whole body visible from the top of the hair to the shoe soles, centered horizontally, top of the hair about 7% below the top edge, shoe soles about 6% above the bottom edge.
BACKGROUND: one flat solid pure chroma-key green color (#00B140) filling the whole picture edge to edge. No gradient, no floor line, no shadow on the ground, no props. No green on the character, no green hair tie.
Art style: theatrical 3D animated feature film look with natural Korean adult facial features, matte natural skin without pores or sweat, soft natural daylight from the upper left, about 4 heads tall. Clearly an adult, not a child. Cute and lovable, never a joke or caricature.
Original character that does not resemble any existing animated film, cartoon, game or mascot character or any real person. Absolutely no logos, no brand marks, no text, no letters, no numbers anywhere.
Do not ask questions. Do not run shell commands. In the final answer write the saved image path and any visible problem, one line each."
  ( printf '%s\n' "$P" | codex exec -m gpt-6.1-terra -c model_reasoning_effort=medium --ephemeral --skip-git-repo-check --image="$(cygpath -w /c/Users/user/AppData/Local/Temp/hair8ref/$ref.jpg)" > 로그/$nid.txt 2>&1
    python -I ../../전신/도구/pin_output.py 로그/$nid.txt 원본/$nid-1-stand.png > 로그/pin-$nid.txt 2>&1 ) &
done
wait
for pair in "$@"; do nid=${pair%%=*}; echo "== $nid"; cat 로그/pin-$nid.txt; tail -3 로그/$nid.txt; done
