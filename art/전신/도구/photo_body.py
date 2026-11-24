# -*- coding: utf-8 -*-
# 새 방식 전신(사진 없이): python art/전신/도구/photo_body.py <단계> <stand|run>
#   고른 얼굴 시트(art/사진시범/새방식/후보-사진보정/C.png) + 같은 단계·자세의 몸 기준(slim-side-part) → 초록 배경 전신
import sys
st, pose = sys.argv[1], sys.argv[2]
N = 'art/사진시범/새방식/'
body = f'art/전신/원본-32/slim-side-part-{st}-{pose}.png'
out = f'{N}전신/본인-{st}-{pose}.png'
sys.stdout.write(
    f'Use the image generation tool to create ONE new image (1024x1536 portrait) and save it as {out} (create the folder if needed). Draw only this one image, highest quality.\n'
    f'Reference images in this order: FIRST {N}후보-사진보정/C.png = THIS CHARACTER\'S HEAD DESIGN SHEET (front, three-quarter and running expression): '
    'the head, face, eyes, brows, nose, mouth, ears and the sleek side-parted hair must match this design exactly. '
    f'SECOND {body} = the BODY, body stage, pose, clothes, light, camera, framing, head size relative to the body (about 4 heads tall) and the flat green '
    'background to keep exactly (replace only its head with the designed head). THIRD art/톤샘플/T5-기준.png = art style.\n'
    + ('Use the three-quarter view of the head toward the right, calm confident closed-mouth smile with one corner slightly raised. ' if pose == 'stand' else
       'Use the running-expression head from the sheet (three-quarter toward the right, light happy expression). ')
    + 'Same matte smooth stylized rendering as both references, no realistic skin texture. Clearly an adult man in his mid-thirties. '
    'Arms and legs smooth with no visible muscle definition. No logos, text or numbers.\n'
    'Do not ask questions. In the final answer write the saved path and how many times you redrew, one line each. If saving fails, write the original image path instead.\n')
