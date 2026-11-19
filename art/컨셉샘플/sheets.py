# -*- coding: utf-8 -*-
"""컨셉샘플 한눈에 그림 만들기. python art/컨셉샘플/sheets.py [기준|체형|S1..S12|전부]"""
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
D = Path(__file__).parent
F = ImageFont.truetype('C:/Windows/Fonts/malgunbd.ttf', 26)
NAMES = {'S1': '미국 TV 카툰', 'S2': '일본 애니 셀', 'S3': '애니 SD', 'S4': '한국 이모티콘', 'S5': '플랫 벡터', 'S6': '클레이 인형', 'S7': '아트토이', 'S8': '로우폴리 3D', 'S9': '픽셀 아트', 'S10': '그림책·크레용', 'S11': '스포츠 포스터', 'S12': '사실감 뺀 3D', 'S13': '한국 웹툰', 'S14': '미국 고전 만화', 'S15': '유럽 만화', 'S16': '미국 코믹북', 'S17': '수채 일러스트', 'S18': '종이 오림', 'S19': '펠트 인형', 'S20': '원목 인형', 'S21': '3D 툰 렌더링', 'S22': '복셀', 'S23': '마커 낙서', 'S24': '미니멀 선 그림', 'S25': '스티커 캐릭터', 'S26': '콩 모양', 'S27': '레트로 에어브러시'}
KINDS = ['기준', '살찐쪽', '마른쪽', '달리기', '헤어']


def tile(p, w, h):
    im = Image.open(p).convert('RGB'); im.thumbnail((w, h), Image.LANCZOS)
    c = Image.new('RGB', (w, h), (245, 240, 232)); c.paste(im, ((w - im.width) // 2, (h - im.height) // 2)); return c


def grid(cells, cols, w, h, out):
    rows = (len(cells) + cols - 1) // cols
    sh = Image.new('RGB', (cols * (w + 8) + 8, rows * (h + 44) + 8), 'white'); d = ImageDraw.Draw(sh)
    for i, (label, p) in enumerate(cells):
        x, y = 8 + (i % cols) * (w + 8), 8 + (i // cols) * (h + 44)
        d.text((x + 4, y), label, fill=(40, 30, 20), font=F)
        if p.exists(): sh.paste(tile(p, w, h), (x, y + 38))
        else: d.text((x + 10, y + 60), '(아직 없음)', fill=(150, 150, 150), font=F)
    sh.save(D / out)


def one(s):
    grid([(f'{s} {NAMES[s]} · {k}', D / f'{s}-{k}.png') for k in KINDS], 5, 420, 300, f'한눈에-{s}.png')


if __name__ == '__main__':
    what = sys.argv[1] if len(sys.argv) > 1 else '기준'
    if what in ('기준', '전부'):
        grid([(f'{s} {NAMES[s]}', D / f'{s}-기준.png') for s in NAMES], 6, 400, 267, '한눈에-기준.png')
    if what in ('체형', '전부'):
        grid([(f'{s} {NAMES[s]}', D / f'{s}-살찐쪽.png') for s in NAMES], 6, 400, 267, '한눈에-체형.png')
        have = [s for s in NAMES if (D / f'{s}-마른쪽.png').exists()]
        grid([(f'{s} {NAMES[s]} 마른쪽', D / f'{s}-마른쪽.png') for s in have], 6, 400, 267, '한눈에-체형-마른쪽.png')
    if what == '전부':
        for s in NAMES: one(s)
    elif what.startswith('S'):
        one(what)
