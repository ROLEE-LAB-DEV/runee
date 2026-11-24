# -*- coding: utf-8 -*-
# 몸 판 시범 2차 대조군: python art/전신/도구/plate2.py <인물> <단계> <stand|run>  → 재킷을 한 번에 입힌 그림
#   원본 art/전신/원본-32/slim-<인물>-<단계>-<자세>.png → art/전신/몸판시범2/대조/<인물>-<단계>-<자세>.png
import sys
p, st, pose = sys.argv[1], sys.argv[2], sys.argv[3]
src = f'art/전신/원본-32/slim-{p}-{st}-{pose}.png'
out = f'art/전신/몸판시범2/대조/{p}-{st}-{pose}.png'
JACKET = ('a navy lightweight running jacket with a HIGH stand-up collar that covers the neck up to the jaw, zipped up, long sleeves, thin orange zipper; '
          'keep the navy running shorts, socks and shoes')
sys.stdout.write(
    f'Use the image generation tool in EDIT mode on the image {src} and save the result as {out} (create the folder if needed). Draw only this one image.\n'
    f'Edit request: Change ONLY the clothes on the upper body to {JACKET}. Keep the head, face, hair, body, pose and everything else exactly the same. '
    'Same art style, light, camera, framing, size and flat chroma green background. No logos, text or numbers.\n'
    'Do not ask questions. In the final answer write the saved path and any visible change outside the requested edit, one line each.\n')
