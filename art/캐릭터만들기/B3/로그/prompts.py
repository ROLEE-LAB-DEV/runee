# -*- coding: utf-8 -*-
"""B3 1차 그림 지시 (게임·캐릭터 방, 2026-11-19). python prompts.py <작업> <저장경로>
작업: dog-<baby|young|adult>-<plain|bandana>, dog-nap, badges, medals"""
import re, sys
from pathlib import Path
R = Path('.')
com = (R / 'briefs/codex-T5-공통.md').read_text(encoding='utf-8')
SAFE = re.search(r'## \[SAFE\]\n(.+?)\n', com).group(1)
STYLE = ("Art style: soft theatrical 3D animated feature film look matching the reference art/톤샘플/T5-기준.png in lighting and materials: "
         "soft fluffy matte fur, gentle warm colors, soft natural daylight, clean simple shapes.")
HEAD = ("Use the image generation tool to create ONE new landscape image (1536x1024) and save it as {OUT} (create the folder if needed). "
        "References: FIRST app/assets/items/pet-dog.png = the dog to draw (a mixed-breed Korean dog with warm yellow-orange and cream fur, floppy ears, curly tail, the exact same face and markings). "
        "SECOND art/캐릭터만들기/동작시험/컷-강아지.png = the running cycle to follow. THIRD art/톤샘플/T5-기준.png = art style only.\n")
AGE = {
    'baby': "Draw the dog as a BABY PUPPY of a few months: much smaller and rounder, a big head with big eyes, short stubby legs, a fluffy round body, a tiny curly tail; still clearly the same dog with the same colors and markings.",
    'young': "Draw the dog as a YOUNG DOG (about half a year old): a little lankier than an adult, slightly long legs and big paws, the head a bit large for the body, playful; clearly the same dog with the same colors and markings.",
    'adult': "Draw the dog as the same ADULT dog as in the first reference, same size and proportions.",
}
GEAR = {
    'plain': "The dog wears a simple soft walking harness in teal blue (#2E8B8B) around the chest and shoulders with a small silver ring on the back. No collar decorations, no bandana, nothing else.",
    'bandana': "The dog wears the same simple soft walking harness in teal blue (#2E8B8B) with a small silver ring on the back, AND a plain solid bright red (#E0453A) triangle bandana tied around the neck, the bandana without any pattern. Nothing else.",
}
GRID = ("Draw a SPRITE SHEET in a grid of 3 columns x 3 rows (read left to right, top row first). Every cell is the same size with clear empty space between cells, no borders, no lines, no numbers. "
        "Cells 1 to 8: one smooth happy running gallop cycle seen exactly from the side, running toward the RIGHT: "
        "1 front paws reaching forward, back paws pushing behind; 2 front paws landing; 3 front paws under the chest, back paws coming forward; 4 gathered, all paws under the body; "
        "5 back paws landing, front paws lifting; 6 front paws reaching forward again; 7 stretched in the air, ears and tail flowing back; 8 front paws about to land. "
        "Cell 9: the same dog STANDING calmly on all four paws, body seen from the side facing RIGHT, head turned slightly toward the viewer, happy face. "
        "CONSISTENCY IS THE MOST IMPORTANT: in all 9 cells the dog has exactly the same size, the same colors, the same harness, the same camera and lighting, and the ground line (the bottom of the paws) is at the same height. Nothing is cut off by the cell edges. "
        "Plain flat warm cream background (#F6E6D6) everywhere, only a very soft small shadow under the paws, no scenery.")


def dog(stage, gear):
    return HEAD + AGE[stage] + "\n" + GEAR[gear] + "\n" + GRID + "\n" + STYLE + "\n" + SAFE


NAP = (HEAD.replace("SECOND art/캐릭터만들기/동작시험/컷-강아지.png = the running cycle to follow. ", "")
       + "Draw ONE picture of the same ADULT dog taking a cozy nap on a round soft cushion bed, curled up, eyes peacefully closed, a calm content smile, side view slightly from above, "
       "the whole dog and cushion fully visible in the center with plenty of empty space around. "
       "No harness on this rest day. The dog looks happy and comfortable, not sad. Plain flat warm cream background (#F6E6D6), no other objects, no scenery.\n" + STYLE + "\n" + SAFE)

ICON = ("Every icon is drawn at the same size, centered in its cell with the same margins, seen from the front, as a soft 3D collectible game item (smooth enamel and metal, soft highlights) "
        "in the style of the reference art/톤샘플/T5-기준.png (style only). "
        "Each icon must be clearly different from the others in silhouette and color so they can be told apart even when very small. "
        "Plain flat warm cream background (#F6E6D6) everywhere, no shadows on the background, clear empty space between cells, no borders, no lines. "
        "Absolutely no text, no letters, no numbers, no roman numerals anywhere, no logos, no brand marks, no flags of countries.")
BADGES = ("Use the image generation tool to create ONE new landscape image (1536x1024) and save it as {OUT} (create the folder if needed).\n"
          "Draw a SHEET of 12 achievement badge icons for a cozy running game, in a grid of 4 columns x 3 rows (read left to right, top row first):\n"
          "1 a round enamel pin with a small running shoe print stamp in the middle, a BRONZE rim, ONE small star on top of the rim.\n"
          "2 the same round pin design, a SILVER rim, TWO small stars on top.\n"
          "3 the same round pin design, a GOLD rim with a small laurel wreath around it, THREE small stars on top.\n"
          "4 a soft fabric sports WRISTBAND (sweatband) seen at a slight angle, mint green, with a small water-drop emblem and ONE stripe.\n"
          "5 the same wristband, sky blue, a water-drop emblem and TWO stripes.\n"
          "6 the same wristband, coral orange, a water-drop emblem and THREE stripes.\n"
          "7 a round enamel pin, warm violet color, showing FOUR small running shoe prints stepping in a gentle arc from lower left to upper right (do NOT draw rings or circles in a row).\n"
          "8 a round enamel pin showing a winding road going toward small hills with a tiny pennant on a pole at the end of the road (the pennant is plain, one color), teal and sand colors.\n"
          "9 a soft fabric wristband with SEVEN small round dots in seven rainbow colors along it (a hidden achievement), cream color band.\n"
          "10 a round enamel pin with a ribbon bow and a small check mark, pink and white (a promise kept).\n"
          "11 a round pin shape completely in flat dark gray-blue silhouette with a small keyhole shape in the middle (a locked hidden badge), no details.\n"
          "12 leave this cell EMPTY (only background).\n" + ICON + "\n" + SAFE)
MEDALS = ("Use the image generation tool to create ONE new landscape image (1536x1024) and save it as {OUT} (create the folder if needed).\n"
          "Draw a SHEET of 6 game medal icons, each a round medal hanging from a short folded ribbon, in a grid of 3 columns x 2 rows (read left to right, top row first):\n"
          "1 a BRONZE-and-silver medal with a small three-step podium emblem in relief, ribbon in warm orange and cream.\n"
          "2 a shiny GOLD medal with a star in relief inside a laurel ring, ribbon in red and gold.\n"
          "3 a GOLD medal whose face shows a calm river with a small arched bridge and two round trees in soft enamel colors, ribbon in sky blue.\n"
          "4 a GOLD medal whose face shows gentle rolling green hills with a small path going over a hill, ribbon in leaf green.\n"
          "5 a GOLD medal whose face shows a steep mountain slope going up to a peak with a small plain pennant on the top, ribbon in violet.\n"
          "6 leave this cell EMPTY (only background).\n"
          "The three medals 3, 4, 5 share exactly the same medal frame and ribbon shape (a matching course set); only the picture and ribbon color differ.\n" + ICON + "\n" + SAFE)

job, out = sys.argv[1], sys.argv[2]
if job.startswith('dog-') and job != 'dog-nap':
    _, st, gr = job.split('-')
    t = dog(st, gr)
else:
    t = {'dog-nap': NAP, 'badges': BADGES, 'medals': MEDALS}[job]
print(t.replace('{OUT}', out))
