# -*- coding: utf-8 -*-
"""큰 화면용 한 장 완성 그림(나) Codex 프롬프트 (캐릭터 방, 2026-11-20 밤).
python art/캐릭터만들기/도구/full_jobs.py list | prompt <id>
id = <몸 모양 접두 ''|'f-'><체형>-<단계>-<헤어>  예: round-1-short-up, f-slim-1-ponytail
그림: art/캐릭터만들기/품질올리기/완성2/원본/<id>.png (1024×1536). 앱 재료는 full_build.py가 만든다.
"""
import sys
HAIRS = ['short-up', 'side-part', 'short-curly', 'buzz', 'ponytail', 'bob', 'long-straight', 'wavy-short']
IDS = [f'{pre}{t}-1-{h}' for t in ('round', 'slim') for pre in ('', 'f-') for h in HAIRS]
OUT = 'art/캐릭터만들기/품질올리기/완성2/원본/'
TONE = ('Art style: theatrical 3D animated feature film look with natural Korean adult facial features — gentle almond-shaped eyes with natural single or '
        'inner-double eyelids, a softer modest nose, a natural oval face, calm warm expressions; matte natural skin without pores or sweat; soft natural '
        'daylight; about 4 heads tall, a slightly big head on a compact adult body. Ordinary neighborhood people, not idols, not resembling any real person.')
SAFE = ('Original character that does not resemble any existing animated film, cartoon, game or mascot character and does not resemble any real person. '
        'Absolutely no logos, no brand marks, no text, no letters, no numbers anywhere.')


def split(i):
    pre = 'f-' if i.startswith('f-') else ''
    rest = i[len(pre):]
    t, st, hair = rest.split('-', 2)
    return pre, t, st, hair


def prompt(i):
    pre, t, st, hair = split(i)
    body = f'art/캐릭터만들기/몸/{pre}{t}-{st}-stand.png'
    return (f'Use the image generation tool to create ONE new portrait image (1024x1536) and save it as {OUT}{i}.png (create the folder if needed). '
            f'Draw only this one image, highest quality. References in this order: FIRST {body} = the body, clothes, pose, framing and size to keep exactly. '
            f'SECOND art/캐릭터만들기/머리/{hair}.png = the head, face, hairstyle and smile to use. THIRD art/톤샘플/T5-기준.png = the art style.\n'
            'Full-body single character on a plain flat very light warm cream background (#F6E6D6), only a very soft small shadow under the shoes. '
            'Keep the first reference exactly: the same adult body shape and weight, the same pose, the same plain light lavender-white T-shirt, navy running shorts, '
            'white socks, gray running shoes and black watch, the same framing, position and size in the picture. Give the character the head, face, hairstyle, '
            'black hair color and smile of the second reference, at the same head size relative to the body as the first reference implies. '
            'Draw head and body together as one continuous figure: a natural neck that flows into the T-shirt neckline, soft shadow from the chin and from the '
            'collar onto the neck, one consistent skin tone from face to neck to arms and legs. Long hair falls naturally behind or over the shoulders. '
            'No hat, no glasses, no beard.\n' + TONE + '\n' + SAFE + '\n'
            'If the picture shows any logo, text or number, redraw once with the same prompt. Do not ask questions. In the final answer write the saved path, '
            'how many times you redrew, and any visible problem, one line each. If saving fails, write the original image path instead.\n')


if __name__ == '__main__':
    if sys.argv[1] == 'list': print('\n'.join(IDS))
    else: sys.stdout.write(prompt(sys.argv[2]))
