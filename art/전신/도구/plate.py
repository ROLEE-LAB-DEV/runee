# -*- coding: utf-8 -*-
# 시범 2 몸 판 공유(research/50 4장): python art/전신/도구/plate.py <jacket|hair|both> <단계> <stand|run>
#   판 = art/전신/원본-32/slim-buzz-<단계>-<자세>.png (짧은 머리). 결과 art/전신/몸판시범/원본/<종류>-<단계>-<자세>.png
import sys
k, st, pose = sys.argv[1], sys.argv[2], sys.argv[3]
src = f'art/전신/원본-32/slim-buzz-{st}-{pose}.png'
out = f'art/전신/몸판시범/원본/{k}-{st}-{pose}.png'
JACKET = ('a navy lightweight running jacket with a HIGH stand-up collar that covers the neck up to the jaw, zipped up, long sleeves, thin orange zipper; '
          'keep the navy running shorts, socks and shoes')
HAIR = 'long straight black hair falling past the shoulders (over the collar area and down the back)'
change = {'jacket': f'Change ONLY the clothes on the upper body to {JACKET}. Keep the head, face, short hair, body, pose and everything else exactly the same.',
          'hair': f'Change ONLY the hair to {HAIR}. Keep the face, head shape, body, pose, clothes and everything else exactly the same.',
          'both': f'Change the hair to {HAIR} AND change the upper-body clothes to {JACKET}. Keep the face, body, pose and everything else exactly the same.'}[k]
sys.stdout.write(
    f'Use the image generation tool in EDIT mode on the image {src} and save the result as {out} (create the folder if needed). Draw only this one image.\n'
    f'Edit request: {change} Same art style, light, camera, framing, size and flat chroma green background. No logos, text or numbers.\n'
    'Do not ask questions. In the final answer write the saved path and any visible change outside the requested edit, one line each.\n')
