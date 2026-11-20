# -*- coding: utf-8 -*-
"""B3 2차 그림 지시 (캐릭터 방, 2026-11-19 밤). python prompts.py <작업> <저장경로>
작업: corgi-<baby|young|adult>-<plain|bandana|vest> | cat-<baby|young|adult>-<plain|bandana|vest>
      mixvest-<stage> | corgi-nap | cat-nap | badges2 | limited | frame"""
import re, sys
from pathlib import Path
R = Path('.')
com = (R / 'briefs/codex-T5-공통.md').read_text(encoding='utf-8')
SAFE = re.search(r'## \[SAFE\]\n(.+?)\n', com).group(1)
STYLE = ("Art style: soft theatrical 3D animated feature film look matching the reference art/톤샘플/T5-기준.png in lighting and materials: "
         "soft fluffy matte fur, gentle warm colors, soft natural daylight, clean simple shapes.")
BG = "Plain flat warm cream background (#F6E6D6) everywhere, only a very soft small shadow under the paws, no scenery."
HARN = "a simple soft walking harness in teal blue (#2E8B8B) around the chest and shoulders with a small silver ring on the back"
BAND = "a plain solid bright red (#E0453A) triangle bandana tied around the neck, without any pattern"
VEST = ("a lightweight fluorescent yellow-green (#C8E63C) running safety vest with two silver reflective stripes across the chest and back, "
        "fitted closely to the body, no pockets, no text")
AGE = {
    'baby': "BABY PUPPY of a few months: much smaller and rounder, a big head with big eyes, short stubby legs, a fluffy round body",
    'young': "YOUNG DOG of about half a year: a little lankier than an adult, big paws, the head a bit large for the body, playful",
    'adult': "ADULT dog",
}
CAGE = {
    'baby': "KITTEN of a few months: tiny and round, a big head with big eyes and big ears, short stubby legs, a thin short tail",
    'young': "YOUNG CAT of about half a year: a little lanky, long legs, the head a bit large for the body, playful",
    'adult': "ADULT cat",
}
CORGI = ("a Pembroke Welsh Corgi: fawn red-orange coat with a white chest, white socks on the legs and a white muzzle blaze, big upright pointed ears, a fox-like face, "
         "a long sturdy body on very short legs, a fluffy round rear with a tiny stub tail")
CAT = ("a Korean Shorthair cat with a brown-gray MACKEREL TABBY coat (thin vertical dark stripes on the sides, ringed tail, an M-shaped mark on the forehead), "
       "a cream-white chin and chest, medium upright ears, large round green-gold eyes, slim healthy body")
DOGGRID = ("Draw a SPRITE SHEET in a grid of 3 columns x 3 rows (read left to right, top row first). Every cell is the same size with clear empty space between cells, no borders, no lines, no numbers. "
           "Cells 1 to 8: one smooth happy running gallop cycle seen exactly from the side, running toward the RIGHT: "
           "1 front paws reaching forward, back paws pushing behind; 2 front paws landing; 3 front paws under the chest, back paws coming forward; 4 gathered, all paws under the body; "
           "5 back paws landing, front paws lifting; 6 front paws reaching forward again; 7 stretched in the air, ears and tail flowing back; 8 front paws about to land. "
           "Cell 9: the same dog STANDING calmly on all four paws, body seen from the side facing RIGHT, head turned slightly toward the viewer, happy face. "
           "CONSISTENCY IS THE MOST IMPORTANT: in all 9 cells the dog has exactly the same size, the same colors, the same gear, the same camera and lighting, and the ground line (the bottom of the paws) is at the same height. Nothing is cut off by the cell edges. "
           + BG)
CATGRID = ("Draw a SPRITE SHEET in a grid of 2 columns x 2 rows (read left to right, top row first). Every cell is the same size with clear empty space between cells, no borders, no lines, no numbers. "
           "The cat does not run. All cells show the cat seen from the side facing RIGHT with a happy face, looking toward the viewer a little: "
           "1 STANDING calmly on all four paws, tail up in a gentle curve; "
           "2 SITTING upright and waiting patiently, front paws together, tail curled around the feet; "
           "3 RISING to greet someone: the front half lifts, front paws leaving the ground, mouth smiling; "
           "4 STANDING UP tall on the hind legs, front paws raised in a welcoming wave, delighted face. "
           "CONSISTENCY IS THE MOST IMPORTANT: in all 4 cells the cat has exactly the same size, the same colors, the same gear, the same camera and lighting, and the ground line (the bottom of the paws) is at the same height. Nothing is cut off by the cell edges. "
           + BG)
FIX = {'plain': HARN, 'bandana': HARN + ", AND " + BAND, 'vest': HARN + ", AND (over the harness) " + VEST}
CFIX = {'plain': "a thin soft teal blue (#2E8B8B) collar with a tiny round silver tag, nothing else",
        'bandana': "a thin soft teal blue (#2E8B8B) collar AND " + BAND + ", nothing else",
        'vest': "a thin soft teal blue (#2E8B8B) collar AND " + VEST}
HEAD = ("Use the image generation tool to create ONE new landscape image (1536x1024) and save it as {OUT} (create the folder if needed). ")


def corgi(stage, gear):
    refs = "References: FIRST art/캐릭터만들기/동작시험/컷-강아지.png = the running cycle to follow (a different dog; follow only the gait and sheet layout). SECOND art/톤샘플/T5-기준.png = art style only.\n"
    if gear != 'plain':
        refs = (f"References: FIRST art/캐릭터만들기/B3-2차/원본/corgi-{stage}-plain.png = the exact same corgi in the exact same sheet layout; redraw this SAME sheet (same poses, same cells, same size) "
                "and only add the new gear described below. SECOND art/톤샘플/T5-기준.png = art style only.\n")
    return (HEAD + refs + f"Draw {CORGI}. Draw it as a {AGE[stage]}. Same face and markings in every cell, friendly happy face.\n"
            f"The dog wears {FIX[gear]}. Nothing else.\n" + DOGGRID + "\n" + STYLE + "\n" + SAFE)


def cat(stage, gear):
    refs = "References: FIRST art/캐릭터만들기/동작시험/컷-강아지.png = soft fluffy fur and sheet look only (a dog; do NOT copy its shape). SECOND art/톤샘플/T5-기준.png = art style only.\n"
    if gear != 'plain':
        refs = (f"References: FIRST art/캐릭터만들기/B3-2차/원본/cat-{stage}-plain.png = the exact same cat in the exact same sheet layout; redraw this SAME sheet (same poses, same cells, same size) "
                "and only add the new gear described below. SECOND art/톤샘플/T5-기준.png = art style only.\n")
    return (HEAD + refs + f"Draw {CAT}. Draw it as a {CAGE[stage]}. Same face and markings in every cell.\n"
            f"The cat wears {CFIX[gear]}. Nothing else.\n" + CATGRID + "\n" + STYLE + "\n" + SAFE)


def mixvest(stage):
    return (HEAD + f"References: FIRST art/캐릭터만들기/B3/원본/dog-{stage}-plain.png = the exact same mixed-breed dog in the exact same sheet layout; redraw this SAME 3x3 sheet (same poses, same cells, same size, same colors) "
            f"and only add: {VEST} (worn over the teal harness, the harness stays visible at the edges). SECOND art/톤샘플/T5-기준.png = art style only.\n"
            + DOGGRID + "\n" + STYLE + "\n" + SAFE)


def nap(kind):
    sub = (f"Draw {CORGI}, as an ADULT" if kind == 'corgi' else f"Draw {CAT}, as an ADULT")
    return (HEAD + "References: FIRST art/캐릭터만들기/B3/원본/dog-nap.png = the composition to follow (a sleeping dog on a round cushion; follow only the composition, cushion and mood). SECOND art/톤샘플/T5-기준.png = art style only.\n"
            + sub + " taking a cozy nap on a round soft cushion bed, curled up, eyes peacefully closed, a calm content smile, side view slightly from above, "
            "the whole animal and cushion fully visible in the center with plenty of empty space around. No harness, no collar, no bandana on this rest day. "
            "The animal looks happy and comfortable, not sad. Plain flat warm cream background (#F6E6D6), no other objects, no scenery.\n" + STYLE + "\n" + SAFE)


ICON = ("Every icon is drawn at the same size, centered in its cell with the same margins, seen from the front, as a soft 3D collectible game item (smooth enamel and metal, soft highlights) "
        "in the style of the reference art/톤샘플/T5-기준.png (style only). Match the look of the reference art/캐릭터만들기/B3-1차-한눈에.png bottom rows (same soft enamel pins). "
        "Each icon must be clearly different from the others in silhouette and color so they can be told apart even when very small. "
        "Plain flat warm cream background (#F6E6D6) everywhere, no shadows on the background, clear empty space between cells, no borders, no lines. "
        "Absolutely no text, no letters, no numbers, no roman numerals anywhere, no logos, no brand marks, no flags of countries.")
BADGES2 = (HEAD + "Draw a SHEET of 10 achievement badge icons for a cozy running game, in a grid of 4 columns x 3 rows (read left to right, top row first):\n"
           "1 a round enamel pin showing a long gentle arc of many tiny footprints, a silver-blue rim (twelve consecutive weeks).\n"
           "2 a round enamel pin showing a sunrise-colored half sun over a road with a long arc of footprints, a gold rim with a small ribbon at the bottom (half a year of weeks), coral and gold colors.\n"
           "3 a round enamel pin showing a winding road crossing a green landscape with a small plain pennant, a thin BRONZE rim (a first long distance).\n"
           "4 a round enamel pin showing a long winding road to far blue mountains, a SILVER rim (a longer distance), teal and silver colors.\n"
           "5 a round enamel pin showing a long road to a high mountain peak above clouds, a GOLD rim with tiny laurel leaves (a very long distance), deep blue and gold colors.\n"
           "6 a soft pink-and-white round pin with a small running shoe and a tiny heart (a runner who came back), warm rose colors.\n"
           "7 a round pin with a rising half sun just above a soft horizon with gentle light rays, peach and soft yellow colors (a run after sunrise).\n"
           "8 a round pin showing a small friendly dog paw print and a small cat paw print side by side with a tiny heart (a loyal pet companion), warm brown and mint.\n"
           "9 a round pin showing three small picture frames overlapping like instant photos with a tiny route line in one of them (sharing ten routes), blue and white.\n"
           "10 a round pin showing three small simple tracks of different shapes (a river bridge, a hill, a mountain) joined by one thin line (all three courses), green violet and sky blue.\n"
           "11 and 12: leave these two cells EMPTY (only background).\n"
           "Badge 1 and badge 2 must differ clearly (different color, different picture).\n" + ICON + "\n" + SAFE)
LIMITED = (HEAD + "Draw a SHEET of 3 collectible game item icons in a grid of 2 columns x 2 rows (read left to right, top row first), each seen from the front on its own, with clear empty space between cells:\n"
           "1 a soft fabric running CAP (baseball-style, short brim) in a sunrise gradient from warm peach pink to light gold, with a tiny pale half-sun emblem on the front, no letters.\n"
           "2 a soft fabric sports WRISTBAND (sweatband) with SEVEN thin vertical stripes in seven rainbow colors, cream base, no letters.\n"
           "3 a soft knitted festive HEADBAND in deep red with small gold stitch details and a tiny round gold bead tassel on the side, a simple new-year feeling, no letters, no numbers.\n"
           "4 leave this cell EMPTY.\n"
           "Every item is drawn at the same size, centered in its cell with the same margins, as a soft 3D collectible game item in the style of the reference art/톤샘플/T5-기준.png (style only). "
           "Plain flat warm cream background (#F6E6D6) everywhere, no shadows on the background, no borders, no lines. No text, no letters, no numbers, no logos, no brand marks.\n" + SAFE)
FRAME = ("Use the image generation tool to create ONE new PORTRAIT image (1024x1536) and save it as {OUT} (create the folder if needed).\n"
         "Draw a decorative photo FRAME border for a running-game share card: a soft border band along all four edges of the picture, about 12 percent of the width on each side, "
         "in a warm sunrise theme: a gentle gradient of peach pink and pale gold with soft small round sun rays and tiny sparkles, with a few small half-sun shapes at the four corners. "
         "The whole inside of the frame (the large center area) must be filled with one flat solid pure magenta color (#FF00FF) with nothing in it, so that it can be cut out. "
         "Symmetric, calm, adult-friendly, no characters, no animals, no text, no letters, no numbers, no logos.\n" + STYLE + "\n" + SAFE)

NEWYEAR = (HEAD + "Draw ONE achievement badge icon centered in the image with generous empty space around: a round enamel pin showing a small first sunrise over a snowy hill with a tiny sparkle, deep red rim with small gold details, deep blue sky and warm gold sun (the first run of the new year).\n" + ICON.replace("Every icon is drawn at the same size, centered in its cell with the same margins, ", "The icon is ") + "\n" + SAFE)
job, out = sys.argv[1], sys.argv[2]
a = job.split('-')
if job in ('corgi-nap', 'cat-nap'): t = nap(a[0])
elif a[0] == 'corgi': t = corgi(a[1], a[2])
elif a[0] == 'cat': t = cat(a[1], a[2])
elif a[0] == 'mixvest': t = mixvest(a[1])
else: t = {'badges2': BADGES2, 'limited': LIMITED, 'newyear': NEWYEAR, 'frame': FRAME}[job]
print(t.replace('{OUT}', out))
