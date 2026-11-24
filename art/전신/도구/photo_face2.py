# -*- coding: utf-8 -*-
# 사진 얼굴 2차(더 단순하게, 2026-11-23): python art/전신/도구/photo_face2.py <단계> <stand|run> [차수 2|3]
import sys
st, pose = sys.argv[1], sys.argv[2]
n = sys.argv[3] if len(sys.argv) > 3 else '2'
base = f'art/전신/원본-32/slim-side-part-{st}-{pose}.png'
out = f'art/사진시범/원본{n}/본인-{st}-{pose}.png'
extra = (' Make the face EVEN SIMPLER and smoother than a typical stylized face: fewer facial lines, softer shapes, larger simple shapes, '
         'like the other characters in the first image.' if n == '3' else '')
sys.stdout.write(
    f'Use the image generation tool to create ONE new image (1024x1536 portrait) and save it as {out} (create the folder if needed). Draw only this one image, highest quality.\n'
    f'Reference images in this order: FIRST {base} = THE STYLE AND PROPORTION MASTER: keep exactly its art style, its matte smooth skin, its simple soft face '
    'shapes, its head size relative to the body (about 4 heads tall), its eye, nose and mouth size and placement style, and its body, pose, clothes, light, camera, '
    'framing and flat green background. SECOND art/사진시범/사진/얼굴-자름.png = a black-and-white photo used ONLY for identity features. '
    'THIRD art/톤샘플/T5-기준.png = art style.\n'
    'Redraw the character of the FIRST image so that he resembles the photo through features only: hair swept back and up with a short side part, straight dark '
    'thick eyebrows, narrow long eyes, a slim tapered jawline, a calm closed-mouth faint smile. Keep everything else in the cartoon style of the FIRST image: '
    'matte smooth skin with soft simple planes, NO realistic skin texture, NO fine wrinkles or pores, NO photographic shading, NO realistic facial proportions, '
    'the head NOT larger than in the FIRST image. Natural warm medium skin tone, black hair. Clearly an adult man around 30.' + extra + '\n'
    'Do not copy anything else from the photo: no black shirt, no crossed arms, no gray background, no sparkle or star marks. No logos, text or numbers. '
    'Do not ask questions. In the final answer write the saved path and how many times you redrew, one line each. If saving fails, write the original image path instead.\n')
