# -*- coding: utf-8 -*-
"""펫을 T5 결로 다시 그리기 (캐릭터 방, 2026-11-20 밤). 옛 B3 프롬프트(품질올리기/펫2/프롬프트-옛/)를 고쳐 새 프롬프트를 만든다.
python art/캐릭터만들기/도구/t5pet_jobs.py prompt <이름>   → 표준 출력에 프롬프트
python art/캐릭터만들기/도구/t5pet_jobs.py list            → 순서대로 이름
새 그림은 처음에 art/캐릭터만들기/품질올리기/펫2/원본/<이름>.png로 그렸고, 지금은 옛 자리(dog-* → B3/원본, 나머지 → B3-2차/원본)로 옮겼다.
다시 그릴 때는 그 두 폴더의 그림을 펫2/원본에 복사해 두고 실행한다(이어 그리는 그림이 펫2/원본의 그림을 참고한다). 옛 이름 그대로(dog-<모습>-plain|bandana, mixvest-<모습>, corgi-*, cat-*, *-nap).
"""
import sys, re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
OLD = ROOT / 'art/캐릭터만들기/품질올리기/펫2/프롬프트-옛'
NEW = 'art/캐릭터만들기/품질올리기/펫2/원본/'
STYLE_DOG = 'art/캐릭터만들기/품질올리기/견본/C-믹스견-T5결.png'
STAGES = ('adult', 'young', 'baby')

ORDER = (['dog-adult-plain', 'dog-young-plain', 'dog-baby-plain'],
         ['corgi-adult-plain', 'cat-adult-plain', 'dog-nap'],
         ['corgi-young-plain', 'corgi-baby-plain', 'cat-young-plain'],
         ['cat-baby-plain', 'corgi-nap', 'cat-nap'],
         ['dog-adult-bandana', 'dog-young-bandana', 'dog-baby-bandana'],
         ['mixvest-adult', 'mixvest-young', 'mixvest-baby'],
         ['corgi-adult-bandana', 'corgi-young-bandana', 'corgi-baby-bandana'],
         ['corgi-adult-vest', 'corgi-young-vest', 'corgi-baby-vest'],
         ['cat-adult-bandana', 'cat-young-bandana', 'cat-baby-bandana'],
         ['cat-adult-vest', 'cat-young-vest', 'cat-baby-vest'])

STYLE_REF = (f'{STYLE_DOG} = the ART STYLE for the animal (matte natural 3D look, believable real-animal proportions, '
             'natural-sized eyes, muted natural colors); and art/톤샘플/T5-기준.png = the lighting and color grading of the people this pet lives with.')
ART = ('Art style: exactly the same look as the people in art/톤샘플/T5-기준.png and the dog in the style reference: theatrical 3D animated '
       'feature film look with believable real-animal anatomy and proportions, natural-sized eyes with only a small soft highlight '
       '(not sparkly, not oversized), soft natural fur with gentle detail, muted natural colors (no saturated orange), matte surfaces, '
       'soft natural daylight, warm color grading. A real neighborhood pet that lives with those people, not a toy, plush or mascot.')
SAME_SHEET = ' = the exact same animal in the exact same sheet layout; redraw this SAME sheet (same poses, same cells, same size, same colors) and only add the new gear described below.'


def prompt(name):
    t = (OLD / f'{name}.txt').read_text(encoding='utf-8').strip().split('\n')
    head = t[0]
    head = re.sub(r'save it as art/캐릭터만들기/B3(-2차)?/원본/', 'save it as ' + NEW, head)
    m = re.match(r'(dog|corgi|cat|mixvest)-(adult|young|baby|nap)(?:-(plain|bandana|vest))?$', name)
    kind, stage, gear = m.group(1), m.group(2), m.group(3)
    refs = None
    if name == 'dog-nap':
        refs = f'FIRST {STYLE_DOG} = the dog to draw (same face, coat colors and markings) and the art style. SECOND art/톤샘플/T5-기준.png = lighting and color grading.'
    elif stage == 'nap':
        refs = f'FIRST {NEW}dog-nap.png = the composition to follow (a sleeping dog on a round cushion; follow only the composition, cushion, mood and art style). SECOND {STYLE_REF}'
    elif kind == 'dog' and gear == 'plain':
        refs = (f'FIRST {STYLE_DOG} = the dog to draw (a mixed-breed Korean dog with warm tan and cream fur, floppy ears, curly tail; the exact same face, '
                f'coat colors and markings) and the art style. SECOND art/캐릭터만들기/동작시험/컷-강아지.png = the running cycle and sheet layout to follow only '
                '(do NOT copy its cartoon look, big head or big eyes). THIRD art/톤샘플/T5-기준.png = lighting and color grading.')
    elif kind == 'mixvest' or gear in ('bandana', 'vest'):
        base = f'{"dog" if kind == "mixvest" else kind}-{stage}-plain.png'
        refs = f'FIRST {NEW}{base}{SAME_SHEET} SECOND {STYLE_REF}'
    elif kind == 'corgi':
        refs = (f'FIRST {NEW}dog-adult-plain.png = the running cycle, sheet layout and art style to follow (a different dog; follow only the gait, '
                f'layout and look). SECOND {STYLE_REF}')
    elif kind == 'cat':
        refs = f'FIRST {NEW}dog-adult-plain.png = the sheet look and art style only (a dog; do NOT copy its shape). SECOND {STYLE_REF}'
    head = re.sub(r'References: .*$', 'References: ' + refs, head)
    if kind == 'mixvest':   # 옛 문장의 "add: ...vest..."는 참고 이미지 문장 안에 있었다 → 장비 문장을 따로
        head += (' New gear to add: a lightweight fluorescent yellow-green (#C8E63C) running safety vest with two silver reflective stripes across the chest '
                 'and back, fitted closely to the body, no pockets, no text (worn over the teal harness, the harness stays visible at the edges).')
    body = []
    for line in t[1:]:
        if line.startswith('Art style:'):
            line = ART
        line = line.replace('a big head with big eyes and big ears', 'a slightly larger head and ears for the body like a real kitten, natural-sized eyes')
        line = line.replace('a big head with big eyes', 'a slightly larger head for the body like a real puppy, natural-sized eyes')
        line = line.replace('large round green-gold eyes', 'round green-gold eyes of natural size')
        line = line.replace('as in the first reference, same size and proportions', 'as in the first reference, same size, proportions and pose in every cell')
        body.append(line)
    return '\n'.join([head] + body) + '\n'


if __name__ == '__main__':
    if sys.argv[1] == 'list':
        for b in ORDER: print(' '.join(b))
    else:
        sys.stdout.write(prompt(sys.argv[2]))
