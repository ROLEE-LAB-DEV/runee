# -*- coding: utf-8 -*-
"""A7 새 품종 그림 (캐릭터 방, 2026-11-20 밤). design/A7-펫.md 4장.
python art/캐릭터만들기/도구/breed_jobs.py list | prompt <이름>
이름: <품종>-sheet(강아지 3×3: 달리기 8 + 서 있기, 고양이 2×2: 서기·기다리기·마중 2) | <품종>-nap
그림: art/캐릭터만들기/품종/원본/<이름>.png (1536×1024). 결은 다시 그린 T5 펫(B3/원본/dog-adult-plain.png)과 같게.
치즈 고양이(pet-cat-cheese)는 그리지 않고 고등어 그림을 코드로 색 바꾼다(breed_build.py).
"""
import sys

OUT = 'art/캐릭터만들기/품종/원본/'
DOG_REF = 'art/캐릭터만들기/B3/원본/dog-adult-plain.png'
CAT_REF = 'art/캐릭터만들기/B3-2차/원본/cat-adult-plain.png'
NAP_REF = 'art/캐릭터만들기/B3/원본/dog-nap.png'
STYLE = ('art/캐릭터만들기/품질올리기/견본/C-믹스견-T5결.png = the ART STYLE for the animal (matte natural 3D look, believable real-animal proportions, '
         'natural-sized eyes, muted natural colors); and art/톤샘플/T5-기준.png = the lighting and color grading of the people this pet lives with.')
ART = ('Art style: exactly the same look as the people in art/톤샘플/T5-기준.png and the animals in the references: theatrical 3D animated '
       'feature film look with believable real-animal anatomy and proportions, natural-sized eyes with only a small soft highlight '
       '(not sparkly, not oversized), soft natural fur with gentle detail, muted natural colors, matte surfaces, soft natural daylight, warm color '
       'grading. A real neighborhood pet that lives with those people, not a toy, plush or mascot.')
SAFE = ('An ordinary individual animal of this breed: it does not resemble any famous dog, cat, internet meme animal, existing animated film, cartoon, '
        'game or mascot character. Absolutely no logos, no brand marks, no text, no letters, no numbers anywhere.')

# id → (종류, 품종 설명)
BREEDS = {
    'maltese': ('dog', 'a small adult Maltese: pure white silky coat kept in a short neat trim for running, soft drop ears with longer white hair, '
                       'dark round eyes of natural size, black nose, small compact body, tail carried over the back'),
    'shiba': ('dog', 'an adult Shiba Inu: red coat with cream markings on the cheeks, throat, chest, belly and inner legs, small pricked triangular ears, '
                     'almond-shaped eyes, a thick tail curled over the back, compact muscular medium-small body'),
    'jindo': ('dog', 'an adult white Korean Jindo dog: thick short cream-white double coat, pricked triangular ears tilted slightly forward, '
                     'almond-shaped dark eyes, a strong curled tail over the back, athletic well-balanced medium body'),
    'labrador': ('dog', 'an adult yellow Labrador Retriever: short dense light golden-yellow coat, broad head, kind brown eyes, soft drop ears, '
                        'a thick otter-like tail, strong medium-large athletic body'),
    'poodle': ('dog', 'an adult miniature Poodle: soft curly apricot coat in a natural rounded all-over trim (no show cut, no pompons), long drop ears '
                      'with curls, dark eyes, a slim elegant small body, a natural tail'),
    'collie': ('dog', 'an adult Border Collie: black and white medium-length coat, a white blaze on the face, white collar ring, chest and paws, '
                      'semi-erect ears with tipped ends, alert brown eyes, a low feathered tail, agile medium body'),
    'greyhound': ('dog', 'an adult Greyhound: very short smooth fawn coat with a white chest, long narrow head, small folded rose ears, deep chest, '
                         'very narrow waist, long slim legs, a long thin tail, tall lean elegant body'),
    'samoyed': ('dog', 'an adult Samoyed: very fluffy thick pure white double coat, upturned mouth corners in a natural smile, small pricked triangular ears, '
                       'dark almond eyes, a plumed tail curled over the back, sturdy medium-large body'),
    'russian-blue': ('cat', 'an adult Russian Blue cat: short dense plush blue-gray coat with a soft silver sheen and no stripes, vivid green eyes of '
                            'natural size, large pointed ears, a slim elegant body, a long tapering tail'),
}
SHEET_DOG = ('Draw a SPRITE SHEET in a grid of 3 columns x 3 rows (read left to right, top row first). Every cell is the same size with clear empty space '
             'between cells, no borders, no lines, no numbers. Cells 1 to 8: one smooth happy running gallop cycle seen exactly from the side, running toward '
             'the RIGHT: 1 front paws reaching forward, back paws pushing behind; 2 front paws landing; 3 front paws under the chest, back paws coming forward; '
             '4 gathered, all paws under the body; 5 back paws landing, front paws lifting; 6 front paws reaching forward again; 7 stretched in the air, ears and '
             'tail flowing back; 8 front paws about to land. Cell 9: the same dog STANDING calmly on all four paws, body seen from the side facing RIGHT, head '
             'turned slightly toward the viewer, happy face. CONSISTENCY IS THE MOST IMPORTANT: in all 9 cells the dog has exactly the same size, the same colors, '
             'the same gear, the same camera and lighting, and the ground line (the bottom of the paws) is at the same height. Nothing is cut off by the cell '
             'edges. Plain flat warm cream background (#F6E6D6) everywhere, only a very soft small shadow under the paws, no scenery.')
SHEET_CAT = ('Draw a SPRITE SHEET in a grid of 2 columns x 2 rows (read left to right, top row first). Every cell is the same size with clear empty space '
             'between cells, no borders, no lines, no numbers. The cat does not run. All cells show the cat seen from the side facing RIGHT with a happy face, '
             'looking toward the viewer a little: 1 STANDING calmly on all four paws, tail up in a gentle curve; 2 SITTING upright and waiting patiently, front '
             'paws together, tail curled around the feet; 3 RISING to greet someone: the front half lifts, front paws leaving the ground, mouth smiling; '
             '4 STANDING UP tall on the hind legs, front paws raised in a welcoming wave, delighted face. CONSISTENCY IS THE MOST IMPORTANT: in all 4 cells the '
             'cat has exactly the same size, the same colors, the same gear, the same camera and lighting, and the ground line (the bottom of the paws) is at the '
             'same height. Nothing is cut off by the cell edges. Plain flat warm cream background (#F6E6D6) everywhere, only a very soft small shadow under the '
             'paws, no scenery.')
NAMES = [f'{b}-{k}' for b in BREEDS for k in ('sheet', 'nap')]


def prompt(name):
    b, k = name.rsplit('-', 1)
    kind, desc = BREEDS[b]
    head = (f'Use the image generation tool to create ONE new landscape image (1536x1024) and save it as {OUT}{name}.png (create the folder if needed). '
            'Draw only this one image, highest quality. ')
    if k == 'nap':
        return (head + f'References: FIRST {NAP_REF} = the composition to follow (a sleeping dog on a round cushion; follow only the composition, cushion, '
                f'mood and art style). SECOND {STYLE}\n'
                f'Draw {desc}, taking a cozy nap on a round soft cushion bed, curled up, eyes peacefully closed, a calm content smile, side view slightly from '
                'above, the whole animal and cushion fully visible in the center with plenty of empty space around. No harness, no collar on this rest day. '
                'The animal looks happy and comfortable, not sad. Plain flat warm cream background (#F6E6D6), no other objects, no scenery.\n'
                + ART + '\n' + SAFE + '\n')
    if kind == 'dog':
        return (head + f'References: FIRST {DOG_REF} = the running cycle, sheet layout and art style to follow (a different dog; follow only the gait, layout '
                f'and look). SECOND {STYLE}\n'
                f'Draw {desc}. Same face and markings in every cell, friendly happy face.\n'
                'The dog wears a simple soft walking harness in teal blue (#2E8B8B) around the chest and shoulders with a small silver ring on the back. Nothing else.\n'
                + SHEET_DOG + '\n' + ART + '\n' + SAFE + '\n')
    return (head + f'References: FIRST {CAT_REF} = the sheet layout, poses and art style to follow (a different cat; follow only the poses, layout and look). '
            f'SECOND {STYLE}\n'
            f'Draw {desc}. Same face in every cell.\n'
            'The cat wears a thin soft teal blue (#2E8B8B) collar with a tiny round silver tag. Nothing else.\n'
            + SHEET_CAT + '\n' + ART + '\n' + SAFE + '\n')


# 흰 털이 크림 배경과 섞여 배경 지우기에서 털이 지워지는 품종은 배경을 연초록으로(2026-11-20 사모예드)
GREEN_BG = {'samoyed-sheet', 'maltese-nap'}   # 그림 이름 단위


def prompt_bg(name):
    t = prompt(name)
    if name in GREEN_BG:
        t = t.replace('Plain flat warm cream background (#F6E6D6)', 'Plain flat medium sage green background (#9DB8A4)')
    return t


if __name__ == '__main__':
    if sys.argv[1] == 'list': print('\n'.join(NAMES))
    else: sys.stdout.write(prompt_bg(sys.argv[2]))
