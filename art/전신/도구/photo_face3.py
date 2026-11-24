# -*- coding: utf-8 -*-
# 사진 얼굴 3차(1차와 2차의 중간, 2026-11-23): python art/전신/도구/photo_face3.py <단계> <stand|run>
import sys
st, pose = sys.argv[1], sys.argv[2]
v2 = f'art/사진시범/원본2/본인-{st}-{pose}.png'
v1 = f'art/사진시범/원본/본인-{st}-{pose}.png'
out = f'art/사진시범/원본3/본인-{st}-{pose}.png'
sys.stdout.write(
    f'Use the image generation tool to create ONE new image (1024x1536 portrait) and save it as {out} (create the folder if needed). Draw only this one image, highest quality.\n'
    f'Reference images in this order: FIRST {v2} = STYLE MASTER: keep exactly its matte smooth stylized skin, simple soft planes (no realistic skin texture, no fine '
    'wrinkles, no pores), its head size relative to the body (about 4 heads tall), and its body, pose, clothes, light, camera, framing and flat green background. '
    'SECOND art/사진시범/사진/얼굴-자름.png = a black-and-white photo = FACE SHAPE MASTER. '
    f'THIRD {v1} = the same person drawn more realistically, also a face-shape reference.\n'
    'Redraw the face and hair of the FIRST image so the FACE SHAPE follows the photo and the third image, while the RENDERING stays like the FIRST image: '
    'a long slim oval face, a sharp tapered jaw with a slightly angular chin, a broad forehead with hair swept high back and up with a short side part, '
    'narrow long almond eyes (do NOT enlarge the eyes), straight dark thick eyebrows, a long straight nose bridge, thin lips with a faint closed-mouth smile. '
    'He should read as a man in his mid-thirties, not younger. Do not make the face round or cute. Natural warm medium skin tone, black hair. '
    'Head size must stay the same as the FIRST image. Keep the body exactly as in the FIRST image.\n'
    'Do not copy anything else from the photo: no black shirt, no crossed arms, no gray background, no sparkle or star marks. No logos, text or numbers. '
    'Do not ask questions. In the final answer write the saved path and how many times you redrew, one line each. If saving fails, write the original image path instead.\n')
