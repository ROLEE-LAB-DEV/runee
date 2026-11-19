# -*- coding: utf-8 -*-
"""art/캐릭터만들기/완성/<p01>-<stand|run|portrait>.png(T5 결, 2026-11-19) 18장을 배경 지운 PNG로 바꿔 app/assets/character/preset/에 둔다.
쓰는 법: 프로젝트 폴더 맨 위에서  python art/캐릭터만들기/도구/make_presets.py
"""
import sys
from pathlib import Path
from PIL import Image
sys.path.insert(0, str(Path(__file__).parent))
from bg import remove_bg

ROOT = Path(__file__).resolve().parents[3]
SRC = ROOT / 'art' / '캐릭터만들기' / '완성'   # 옛 E결 원본은 art/견본세트/
DST = ROOT / 'app' / 'assets' / 'character' / 'preset'
NAMES = {'p01': '01-여성20대', 'p02': '02-남성30대', 'p03': '03-여성30대',
         'p04': '04-남성40대', 'p05': '05-여성50대', 'p06': '06-남성20대'}
POSES = {'a': 'stand', 'b': 'run', 'c': 'portrait'}
FULL_H, SMALL_H = 768, 240


def save(im, path, h):
    r = h / im.height
    im.resize((max(1, round(im.width * r)), h), Image.LANCZOS).save(path, optimize=True)


for pid, name in NAMES.items():
    (DST / pid).mkdir(parents=True, exist_ok=True)
    for k, pose in POSES.items():
        im = remove_bg(SRC / f'{pid}-{pose}.png')
        save(im, DST / pid / f'{pose}.png', FULL_H)
        save(im, DST / pid / f'{pose}-s.png', SMALL_H)
        print(pid, pose, im.size)
