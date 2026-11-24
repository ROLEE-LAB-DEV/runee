# -*- coding: utf-8 -*-
# 사진 얼굴로 다시 그리기 시범 지시문 (2026-11-23, 본기지 지시). 결과는 art/사진시범/ 안에만 둔다(git 제외, 개인 얼굴).
# python art/전신/도구/photo_face.py <단계> <stand|run>
import sys
st, pose = sys.argv[1], sys.argv[2]
base = f'art/전신/원본-32/slim-side-part-{st}-{pose}.png'
out = f'art/사진시범/원본/본인-{st}-{pose}.png'
sys.stdout.write(
    f'Use the image generation tool to create ONE new image (1024x1536 portrait) and save it as {out} (create the folder if needed). Draw only this one image, highest quality.\n'
    f'Reference images in this order: FIRST {base} = keep EXACTLY its body, body stage, pose, clothes, art style, light, camera, framing, size and the flat green background. '
    'SECOND art/사진시범/사진/얼굴-자름.png = a black-and-white photo of the person whose FACE and HAIR the character must have. THIRD art/톤샘플/T5-기준.png = art style.\n'
    'Redraw only the face and hair of the first image so the character clearly looks like the person in the photo, translated into the same stylized 3D animated '
    'look as the first image (not photorealistic): the same eye shape and gaze, eyebrow shape, nose, jawline and face shape, the same calm closed-mouth smile, '
    'and the same short black hair swept back and up with a side part. Natural warm medium skin tone (the photo is black-and-white; do not make the character gray), '
    'black hair. Clearly an adult man around 30. Keep the body, outfit and everything else unchanged.\n'
    'Do not copy anything else from the photo: no black shirt, no crossed arms, no gray background, no sparkle or star marks. '
    'No logos, text or numbers. Do not ask questions. In the final answer write the saved path and how many times you redrew, one line each. '
    'If saving fails, write the original image path instead.\n')
