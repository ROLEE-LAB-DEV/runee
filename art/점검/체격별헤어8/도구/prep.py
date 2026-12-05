# -*- coding: utf-8 -*-
"""참고 그림 만들기: 앱 1단계 서기(투명 배경)를 초록 바탕 1024x1536 틀에 얹고 긴 변 1024 JPEG로 줄인다(업로드 절약)."""
import sys, os
from PIL import Image
APP = '../../../app/assets/character/whole/'
for pid in sys.argv[1:]:
    im = Image.open(f'{APP}{pid}-1-stand.webp').convert('RGBA')
    W, H = 1024, 1536
    s = (H * 0.87) / im.height
    im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
    bg = Image.new('RGBA', (W, H), (0, 177, 64, 255))
    bg.alpha_composite(im, ((W - im.width) // 2, H - round(H * 0.06) - im.height))
    bg = bg.convert('RGB'); bg.thumbnail((1024, 1024))
    bg.save(f'참고/{pid}.jpg', quality=85)
    print(pid, os.path.getsize(f'참고/{pid}.jpg') // 1024, 'KB')
