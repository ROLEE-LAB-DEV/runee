# -*- coding: utf-8 -*-
# 아이템 기획 시안 지시문 (2026-11-24 기획 방): python art/아이템기획/도구/sketch.py <키>
#   바탕: art/전신/원본-32/f-round-bob-3-stand.png (여성형 둥근 몸, 단발, 3단계, 서기) → art/아이템기획/시안/<키>.png
#   옷 설명은 art/전신/공장/명세/<키>.json 의 garment_en 과 같은 글이다(시안과 명세가 어긋나지 않게).
import sys, json, os
key = sys.argv[1]
spec = json.load(open(f'art/전신/공장/명세/{key}.json', encoding='utf-8'))
src = 'art/전신/원본-32/f-round-bob-3-stand.png'
out = f'art/아이템기획/시안/{key}.png'
FIT = 'the hem and waistband follow the curve of the belly and fall naturally, nothing rides up or looks tight'
ARMS = ('Any visible arm is a smooth plain cylindrical shape with soft even shading: no muscle outline, no biceps bulge, no veins. ')
sys.stdout.write(
    f'Use the image generation tool in EDIT mode on the image {src} and save the result as {out} (create the folder if needed). Draw only this one image.\n'
    f'Edit request: Change ONLY the clothes to {spec["garment_en"]}. On this body {FIT}. ' + ARMS +
    ' The clothes sit on the body as it is; keep the body shape, body volume, width, pose, head, face, hair and everything else exactly the same. '
    'Adult runner, about 4 heads tall, matte opaque functional fabric, no muscle lines, no sweat, no gloss, no see-through fabric, no logos, text or numbers. '
    'Same art style, light, camera at chest height, framing, size and flat chroma green background.\n'
    'Do not ask questions. In the final answer write the saved path and any visible change outside the requested edit, one line each.\n')
