#!/bin/bash
# 사용: bash run.sh stand|run 헤어...  (한 번에 3개까지 함께 돌림)
cd "$(dirname "$0")"; W=$(cygpath -w "$PWD"); pose=$1; shift
COMMON='CHARACTER BODY (stage 1 of 5, the most important part): a very thin, lanky ADULT MAN who has not exercised much yet, drawn on a MALE frame. Shoulders narrow but square and a little bony with a straight horizontal shoulder line (NOT sloping, NOT soft rounded), clearly wider than the hips. Flat chest. The torso is a straight narrow column from armpit to hip with NO waist taper and NO waist curve. Narrow straight hips with no hip curve. Thin straight arms and long thin legs with slightly knobby knees, a slightly long neck. The T-shirt is a regular men'"'"'s fit that hangs a little loosely and straight on him (loose sleeves around the thin arms), NOT fitted to the body; the shorts are loose with wide leg openings ending at mid-thigh. Pale complexion, shy calm smile. Cute and lovable, never a joke, never a caricature. Clearly a grown man (late twenties to early thirties), not a boy and not a woman.
Outfit exactly as in the references: heather light-gray running T-shirt with no print, navy running shorts, white low ankle socks, light gray running shoes with white soles, small black watch on the left wrist. No hat, no glasses, no headphones.
Arms and legs are smooth with NO visible muscle definition. Head and body drawn together as one continuous figure. Long hair falls naturally. Clean crisp silhouette edges.
FRAMING: portrait 1024x1536, exactly one character, the whole body visible from hair to shoe soles, centered horizontally, top of the hair about 7% below the top edge, shoe soles about 6% above the bottom edge. Camera at chest height.
BACKGROUND: one flat solid pure chroma-key green color (#00B140) filling the whole picture edge to edge. No gradient, no floor line, no shadow on the ground, no props. No green anywhere on the character.
Art style: theatrical 3D animated feature film look with natural Korean adult facial features, matte natural skin without pores or sweat, soft natural daylight from the upper left, about 4 heads tall, a slightly big head on a compact adult body.
Original character that does not resemble any existing animated film, cartoon, game or mascot character or any real person. Absolutely no logos, no brand marks, no text, no letters, no numbers anywhere.
Do not ask questions. Do not run shell commands. In the final answer write the saved image path and any visible problem, one line each.'
for h in "$@"; do
  if [ "$pose" = stand ]; then
    imgs="$W\cur-$h-stand.png,$W\body1.png"
    head="Use the image generation tool to create ONE new image (1024x1536 portrait). Draw only this one image, highest quality. Attached reference images, in order:
FIRST image = this exact person: keep the same face, hairstyle, hair length and shape, facial hair if any, skin tone, smile, outfit, lighting, camera and flat green background. But his BODY in this image is wrong: it reads like a slim woman's body. Redraw the body as described below.
SECOND image = a different man (ignore his face and hair) whose BODY and POSTURE are exactly right: copy his body shape, shoulder line, straight torso, narrow straight hips, loose T-shirt fit, shorts fit, leg thickness and straight even stance exactly.
POSE: standing straight, weight evenly on both feet, feet about hip-width apart and pointing forward, shoulders slightly rounded forward in a shy way, arms hanging straight down at the sides with relaxed hands; NO hip shift, NO contrapposto, knees NOT turned inward, no hand on hip. Three-quarter front view with the body turned about 30 degrees toward the right side of the picture, like the FIRST image."
  else
    imgs="$W\new-$h-stand.png,$W\cur-$h-run.png"
    head="Use the image generation tool to create ONE new image (1024x1536 portrait). Draw only this one image, highest quality. Attached reference images, in order:
FIRST image = this exact person standing: keep the same face, hairstyle, facial hair if any, skin tone, outfit, body shape (thin male frame, square shoulders, straight torso, narrow hips, loose T-shirt) and flat green background.
SECOND image = the running pose, camera, side angle and framing to match (same person, but his body there is wrong: it reads like a slim woman's body; do NOT copy that body shape).
POSE: easy-pace jogging toward the right side of the picture, captured mid-stride like the SECOND image: right leg forward with the foot about to land, left leg pushing off behind, opposite arm swing with bent elbows and loosely closed hands, torso upright and slightly forward, face in three-quarter view toward the right with a relaxed happy expression. Natural adult running form, not sprinting, no flexing. The T-shirt hangs straight from the square shoulders with no waist curve."
  fi
  ( printf '%s\n%s\n' "$head" "$COMMON" | codex exec -m gpt-6.1-terra -c model_reasoning_effort=medium --ephemeral --skip-git-repo-check --image="$imgs" > log-$h-$pose.txt 2>&1
    python ../art/전신/도구/pin_output.py log-$h-$pose.txt new-$h-$pose.png > pin-$h-$pose.txt 2>&1 ) &
done
wait
for h in "$@"; do echo "== $h $pose"; tail -3 log-$h-$pose.txt; done
