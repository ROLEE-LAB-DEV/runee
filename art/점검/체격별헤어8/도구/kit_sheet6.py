# -*- coding: utf-8 -*-
"""한 인물의 옷 6벌 모음판 (2026-12-05): python -I art/점검/체격별헤어8/도구/kit_sheet6.py <인물> <출력.jpg> [옛인물|-]
줄 = 옷 6벌, 칸 = 1·3·5단계 × 서기·달리기. 옛인물을 주면 각 칸 왼쪽에 git HEAD의 옛 앱 그림을 작게 붙인다."""
import sys, io, subprocess
from PIL import Image, ImageDraw, ImageFont
pid, out = sys.argv[1], sys.argv[2]; old = sys.argv[3] if len(sys.argv) > 3 and sys.argv[3] != '-' else None
KITS = [('winter-ivory', '겨울아이보리'), ('charcoal-sage', '차콜세이지'), ('all-black', '올블랙'), ('jacket', '재킷'), ('race', '레이스'), ('halfzip', '하프집')]
H = 300; f = ImageFont.truetype('C:/Windows/Fonts/malgunbd.ttf', 20)
def git_img(p):
    r = subprocess.run(['git', 'show', f'HEAD:{p}'], capture_output=True)
    return Image.open(io.BytesIO(r.stdout)).convert('RGBA') if r.returncode == 0 else None
def fit(im, h):
    return im.resize((max(1, round(im.width * h / im.height)), h), Image.LANCZOS)
cw = 200 if not old else 330
bd = Image.new('RGB', (140 + cw * 6, 10 + (H + 10) * 6), (236, 233, 226)); d = ImageDraw.Draw(bd)
for r, (k, dname) in enumerate(KITS):
    y = 10 + r * (H + 10); d.text((8, y + H // 2), dname, font=f, fill=(30, 30, 30))
    sub = '앱용-피부고침' if k in ('winter-ivory', 'charcoal-sage', 'all-black') else '앱용'
    for c, (s, q) in enumerate([(1, 'stand'), (1, 'run'), (3, 'stand'), (3, 'run'), (5, 'stand'), (5, 'run')]):
        x = 140 + c * cw
        try: im = Image.open(f'art/전신/{dname}/{sub}/{pid}-{s}-{q}-{k}.webp').convert('RGBA')
        except FileNotFoundError:
            try: im = Image.open(f'art/전신/{dname}/앱용/{pid}-{s}-{q}-{k}.webp').convert('RGBA')
            except FileNotFoundError: d.text((x + 20, y + H // 2), '없음', font=f, fill=(170, 30, 30)); continue
        im = fit(im, H)
        if old:
            o = git_img(f'app/assets/character/whole/{old}-{s}-{q}-{k}.webp')
            if o: o = fit(o, int(H * 0.6)); bd.paste(o, (x, y + H - o.height), o)
            bd.paste(im, (x + cw - im.width - 4, y), im)
        else:
            bd.paste(im, (x + (cw - im.width) // 2, y), im)
bd.thumbnail((2000, 2000)); bd.save(out, quality=88); print('저장', out)
