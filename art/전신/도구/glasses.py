# -*- coding: utf-8 -*-
# 안경만 더하기 지시문: python art/전신/도구/glasses.py <id> [원본 폴더] [안경 원본 폴더]
#   기본: 시범 B안(art/전신/시범-2026-11-22/원본-B) → art/전신/시범-2026-11-22/색시험/안경/원본
import sys
i = sys.argv[1]
sdir = sys.argv[2] if len(sys.argv) > 2 else 'art/전신/시범-2026-11-22/원본-B'
odir = sys.argv[3] if len(sys.argv) > 3 else 'art/전신/시범-2026-11-22/색시험/안경/원본'
src = f'{sdir}/{i}.png'
out = f'{odir}/{i}.png'
sys.stdout.write(
    f'Use the image generation tool in EDIT mode on the image {src} and save the result as {out} (create the folder if needed). Draw only this one image.\n'
    'Edit request: add ONLY a pair of simple thin dark-brown rectangular eyeglasses with clear lenses, sitting naturally on the nose and ears, fitting the face. '
    'Keep EVERYTHING else exactly the same as the input image: the same face, expression, hair, body, pose, clothes, colors, lighting, framing, size and the flat green background. '
    'Do not redraw or restyle anything else. No sunglasses, no tinted lenses. No logos, text or numbers.\n'
    'Do not ask questions. In the final answer write the saved path, how many times you redrew, and any visible change outside the glasses, one line each. '
    'If saving fails, write the original image path instead.\n')
