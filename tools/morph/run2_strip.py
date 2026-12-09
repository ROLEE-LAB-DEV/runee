"""원본 run2(1~5단계) 또는 결과 L1~L9를 가로 한 줄로 이어 JPEG로 저장 (눈 검수용). 사용: run2_strip.py <사람> <저장경로> [orig|out]"""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
import numpy as np
from PIL import Image
import morphlib as M
ORIG = os.path.join(M.OUT, '_orig-run2', 'app', 'assets', 'character', 'whole')

def strip(person, mode, pose='run2', h=540):
    if mode == 'orig':
        paths = [os.path.join(ORIG, f'{person}-{s}-{pose}.webp') for s in range(1, 6)]
    else:
        paths = [os.path.join(M.OUT, 'out', 'whole', f'{person}-L{s}-{pose}.webp') for s in range(1, 10)]
    ims = []
    for p in paths:
        im = Image.open(p).convert('RGBA')
        w = int(im.width * h / im.height)
        im = im.resize((w, h), Image.LANCZOS)
        bg = Image.new('RGBA', im.size, (235, 235, 235, 255))
        bg.alpha_composite(im)
        ims.append(bg.convert('RGB'))
    W = sum(i.width for i in ims)
    out = Image.new('RGB', (W, h), (235, 235, 235))
    x = 0
    for i in ims:
        out.paste(i, (x, 0)); x += i.width
    return out

if __name__ == '__main__':
    strip(sys.argv[1], sys.argv[3] if len(sys.argv) > 3 else 'orig').save(sys.argv[2], quality=85)
