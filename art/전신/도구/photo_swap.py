# -*- coding: utf-8 -*-
# 사진 캐릭터 바꾸기 시험(2026-11-23, 사진 안 씀): 
#   sheet <buzz|curly>           헤어만 바꾼 얼굴 시트
#   body <buzz|curly|round> <단계> <stand|run>   전신
import sys
N = 'art/사진시범/새방식/'; B = N + '바꾸기/원본/'
SHEET = N + '후보-사진보정/C.png'
HAIR = {'buzz': 'a very short neat black buzz cut (short, even, close to the head)', 'curly': 'short curly black hair (soft round curls, short on the sides)'}
KEEP = ('The eyes, eyebrows, nose, mouth, jaw, chin, ears, face length, face shape and the faint one-sided smile must stay EXACTLY the same as the sheet. ')
TAIL = ('Same matte smooth stylized rendering, no realistic skin texture. Clearly an adult man in his mid-thirties. No logos, text or numbers. '
        'Do not ask questions. In the final answer write the saved path and how many times you redrew, one line each.\n')
cmd = sys.argv[1]
if cmd == 'sheet':
    h = sys.argv[2]
    out = f'{B}시트-{h}.png'
    sys.stdout.write(
        f'Use the image generation tool to create ONE new landscape image (1536x1024) and save it as {out}. Draw only this one image, highest quality.\n'
        f'Reference images: FIRST {SHEET} = this character\'s head design sheet (front, three-quarter, running expression). Keep the same layout, three heads, '
        'same size, same flat chroma green background.\n'
        f'Change ONLY the hair to {HAIR[h]}. ' + KEEP + 'Hair drawn as a few big clean sculpted masses.\n' + TAIL)
else:
    h, st, pose = sys.argv[2], sys.argv[3], sys.argv[4]
    sheet = SHEET if h == 'round' else f'{B}시트-{h}.png'
    body = (f'art/전신/원본-32/round-side-part-{st}-{pose}.png' if h == 'round' else f'art/전신/원본-32/slim-side-part-{st}-{pose}.png')
    out = f'{B}{h}-{st}-{pose}.png'
    extra = ('This is body stage 1 of a chubby body: keep it warm, likable and dignified, never a joke. ' if h == 'round' and st == '1' else '')
    sys.stdout.write(
        f'Use the image generation tool to create ONE new image (1024x1536 portrait) and save it as {out}. Draw only this one image, highest quality.\n'
        f'Reference images in this order: FIRST {sheet} = THIS CHARACTER\'S HEAD DESIGN SHEET: head, face and hair must match exactly. '
        f'SECOND {body} = the BODY, body volume, body stage, pose, clothes, light, camera, framing, head size relative to the body and flat green background to keep exactly '
        '(replace only its head; do not copy its face or hair). THIRD art/톤샘플/T5-기준.png = art style.\n'
        + ('Three-quarter head toward the right, calm confident closed-mouth smile with one corner slightly raised. ' if pose == 'stand' else
           'Running-expression head from the sheet (three-quarter toward the right). ') + KEEP + extra + TAIL)
