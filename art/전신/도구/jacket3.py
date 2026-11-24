# -*- coding: utf-8 -*-
# 재킷 한 벌 판 지시문(2026-11-23): python art/전신/도구/jacket3.py <몸조합> <단계> <stand|run>
#   몸조합 = slim | round | f-slim | f-round (판 바탕은 각 조합의 buzz 인물). 결과 art/전신/재킷/판원본/<몸조합>-<단계>-<자세>.png
import sys
b, st, pose = sys.argv[1], sys.argv[2], sys.argv[3]
src = f'art/전신/원본-32/{b}-buzz-{st}-{pose}.png'
out = f'art/전신/재킷/판원본/{b}-{st}-{pose}.png'
JACKET = ('a navy lightweight running jacket with a HIGH stand-up collar that covers the neck up to the jaw, zipped up, long sleeves, thin orange zipper; '
          'keep the navy running shorts, socks and shoes')
sys.stdout.write(
    f'Use the image generation tool in EDIT mode on the image {src} and save the result as {out} (create the folder if needed). Draw only this one image.\n'
    f'Edit request: Change ONLY the clothes on the upper body to {JACKET}. Keep the head, face, hair, body shape, body volume, pose and everything else exactly the same. '
    'Same art style, light, camera, framing, size and flat chroma green background. No logos, text or numbers.\n'
    'Do not ask questions. In the final answer write the saved path and any visible change outside the requested edit, one line each.\n')
