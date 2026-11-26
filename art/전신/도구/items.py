# -*- coding: utf-8 -*-
"""상점 아이템 그림 Codex 프롬프트 (아트 디렉터 방, 2026-11-22). 기준: design/G4-그림결-기준표.md 2·3장
python art/전신/도구/items.py list | prompt <id>
그림: art/전신/아이템/원본/<id>.png (1024x1024, 크로마 배경) → key.py --item 으로 app/assets/items/<id>.webp(384), -s.webp(192)
"""
import sys, os

OUT = os.environ.get('OUTDIR', 'art/전신/아이템/원본/')
GREEN = 'one flat solid pure chroma-key green color (#00B140)'
BLUE = 'one flat solid pure chroma-key blue color (#0047BB)'

ITEMS = {
    # 러닝복 세트(겉모습): 접어 놓지 않고, 보이지 않는 마네킹에 입힌 듯 상의+하의 한 벌을 세워 보인다
    # 배색 러닝복(2026-11-23 research/50): 캐릭터의 기본 윤곽(반팔 래글런 티 + 반바지)에 2구역 배색. 앱 OUTFIT_PALETTES와 같은 색
    'outfit-dawn': ('a running outfit set floating as if worn by an invisible body: a short-sleeve raglan running T-shirt with a soft sky-blue body and '
                    'white shoulders and sleeves (color block at the chest line), and navy running shorts with a white hem trim band', GREEN),
    'outfit-sunset': ('a running outfit set floating as if worn by an invisible body: a short-sleeve raglan running T-shirt with a warm coral body and '
                      'sand-beige shoulders and sleeves (color block at the chest line), and navy running shorts with a coral hem trim band', GREEN),
    'outfit-winter': ('a running outfit set floating as if worn by an invisible body: a short-sleeve raglan running T-shirt with a deep navy body and '
                      'light gray shoulders and sleeves (color block at the chest line), and charcoal running shorts with a light sky-blue hem trim band', GREEN),
    # 모양이 다른 새 옷 세 벌(2026-11-24 그림 방): 앱 전신 그림과 같은 색
    'item-wind': ('a running outfit set floating as if worn by an invisible body: a thin loose teal-blue (peacock blue) spring running windbreaker, zipper pulled down halfway '
                  'showing a small V of a dark navy inner tee, stand-up collar, hood folded down on the back, long sleeves with soft elastic cuffs, hem just below the hips, '
                  'and black running shorts', GREEN),
    'item-vest': ('a running outfit set floating as if worn by an invisible body: a dark navy short-sleeve running tee with a light lavender-violet lightweight padded running vest over it '
                  '(softly quilted with wide horizontal channels, stand-up collar zipped up, two zipped waist pockets, one thin silver-grey reflective band across the chest), both layers clearly visible, and black running shorts', GREEN),
    'item-hoodie': ('a running outfit set floating as if worn by an invisible body: a light powder blue (pale sky blue) thin technical running hoodie with a relaxed roomy fit, the hood down as a soft rounded roll behind the neck, '
                    'large front kangaroo pocket, ribbed cuffs and hem, no drawstrings, and full-length black running tights', GREEN),
    'skin-shoes-white': ('one modern running shoe, clean white knit upper with light gray details and a white cushioned sole', GREEN),
    'skin-shoes-neon': ('one modern running shoe, bright neon yellow-green knit upper with white sole and dark gray laces', BLUE),
    'skin-shoes-black': ('one modern running shoe, matte black knit upper with dark gray details and a black sole', GREEN),
    'skin-acc-red': ('one sporty running visor cap in tomato red with a soft white inner band', GREEN),
    'skin-acc-blue': ('one sporty running visor cap in clear sky blue with a soft white inner band', GREEN),
    'pet-bandana-red': ('one small dog bandana scarf, red cotton with tiny white dots, tied in a triangle shape', GREEN),
    'pet-bandana-yellow': ('one small dog bandana scarf, warm mustard yellow cotton with tiny white dots, tied in a triangle shape', GREEN),
    'pet-vest': ('one small dog running vest harness, orange with a thin reflective stripe and a small clip', GREEN),
    # 인증 틀·지도 테마: 폰 인증 카드 모양의 작은 판(세로 9:16). 안쪽은 비우듯 담백한 지도 무늬, 글자·숫자 없음
    'frame-cloud': ('a small upright phone-story-shaped photo frame card (9:16), its border made of soft fluffy white clouds on a pale sky blue edge, the inside '
                    'showing a simple soft city map pattern in cream, pale blue and light gray (no green anywhere, parks drawn in pale beige) with one orange route line', GREEN),
    'frame-cherry-s': ('a small upright phone-story-shaped photo frame card (9:16), its border decorated with soft pink cherry blossom branches and petals, '
                       'the inside showing a simple soft city map pattern in cream, pale blue and light gray (no green anywhere, parks drawn in pale beige) with one orange route line', GREEN),
    'frame-night-s': ('a small upright phone-story-shaped map card (9:16) showing a night city map: deep navy streets, softly glowing yellow streetlights '
                      'and building windows, one glowing orange route line', GREEN),
}
ALIAS = {'frame-night': 'frame-night-s', 'frame-cherry': 'frame-cherry-s'}

TONE = ('Art style: the same theatrical 3D animated feature film look as the reference character picture: soft rounded forms, matte fabric and rubber, '
        'gentle soft daylight from the upper left, soft gentle shading, no glossy product-photo reflections, no hard rim light.')
SAFE = 'Original design. Absolutely no logos, no brand marks, no text, no letters, no numbers anywhere.'


# 꾸미기 장비 아이콘 31종 다시 그리기(2026-11-23): 옛 아이콘의 물건 모양·색은 지키고 결만 상점 그림에 맞춘다
EQUIP = ['shoes-1', 'shoes-2', 'shoes-3', 'shoes-4', 'shoes-5', 'top-1', 'top-2', 'top-3', 'top-4', 'top-5',
         'acc-belt', 'acc-cap', 'acc-sunglasses', 'acc-watch', 'acc-headband',
         'medal-5k', 'medal-10k', 'medal-half', 'medal-full', 'medal-100days', 'medal-win',
         'tattoo-wing', 'tattoo-wave', 'tattoo-bolt', 'tattoo-mountain',
         'pet-dog', 'pet-cat', 'pet-rabbit', 'pet-bird', 'pet-turtle', 'pet-creature']


def prompt_equip(i):
    return (f'Use the image generation tool to create ONE new square image (1024x1024) and save it as {OUT}{i}.png (create the folder if needed). '
            'Draw only this one image, highest quality. Reference images in this order: '
            f'FIRST app/assets/items/{i}.png = the object to draw: keep its kind, shape, design details and colors. '
            'SECOND art/전신/아이템/원본/skin-shoes-white.png and THIRD art/전신/아이템/원본/outfit-dawn.png = the exact art style, materials, light and framing to match.\n'
            'SUBJECT: the same single object as the first reference, redrawn as a game item icon in the style of the second and third references: '
            'three-quarter front view, centered, filling about 70% of the picture. If it is an animal, a cute friendly matte 3D animal standing, whole body. '
            'If it is a tattoo design, show it as a small smooth enamel-like sticker emblem of that design.\n'
            f'BACKGROUND: {GREEN} filling the whole picture edge to edge; if the object itself contains green, use {BLUE} instead. '
            'No pedestal, no floor, no ground shadow, no props, no other objects. Do not use the background color anywhere on the object.\n'
            f'{TONE}\n{SAFE}\n'
            'If the picture shows any logo, text or number, or the background is not flat, redraw once with the same prompt. Do not ask questions. '
            'In the final answer write the saved path, how many times you redrew, and any visible problem, one line each. If saving fails, write the original image path instead.\n')


def prompt(i):
    if i in EQUIP:
        return prompt_equip(i)
    desc, bg = ITEMS[i]
    return (f'Use the image generation tool to create ONE new square image (1024x1024) and save it as {OUT}{i}.png (create the folder if needed). '
            'Draw only this one image, highest quality. Reference images in this order: FIRST art/톤샘플/T5-기준.png = the art style, materials and light to match '
            '(match only the look, do not draw the people). \n'
            f'SUBJECT: {desc}. A game item icon: exactly one object, three-quarter front view, centered, filling about 70% of the picture.\n'
            f'BACKGROUND: {bg} filling the whole picture edge to edge. No pedestal, no floor, no ground shadow, no props, no other objects. '
            'Do not use the background color anywhere on the object.\n'
            f'{TONE}\n{SAFE}\n'
            'If the picture shows any logo, text or number, or the background is not flat, redraw once with the same prompt. Do not ask questions. '
            'In the final answer write the saved path, how many times you redrew, and any visible problem, one line each. If saving fails, write the original image path instead.\n')


if __name__ == '__main__':
    if sys.argv[1] == 'list':
        print('\n'.join(ITEMS))
    elif sys.argv[1] == 'list-equip':
        print('\n'.join(EQUIP))
    else:
        sys.stdout.write(prompt(sys.argv[2]))
