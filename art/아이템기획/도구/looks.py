# -*- coding: utf-8 -*-
# 전체 룩 목록(지금 옷 7 + A9 시안 7 + 2차 32) 과 한눈 판 (2026-11-25 디자인 방)
#   python art/아이템기획/도구/looks.py 전체 <저장 경로>   → 46벌 한 판(제미나이 평가용)
import sys, importlib.util
from PIL import Image, ImageDraw, ImageFont
def _mod(name, path):
    sp = importlib.util.spec_from_file_location(name, path); m = importlib.util.module_from_spec(sp); sp.loader.exec_module(m); return m
b1src = open('art/아이템기획/도구/board.py', encoding='utf-8').read().split('F = ')[0]
ns = {}; exec(b1src, ns)
b2 = _mod('b2', 'art/아이템기획/도구/board2.py'); s2 = b2.s2
# 그림 방이 고친 지금 파일(11-25): 베스트는 새 판이 남성형만 있어 남성형으로, 후디는 새 여성형으로
FIX = {'vest': 'art/전신/베스트/앱용/round-bob-3-stand-vest.webp', 'hoodie': 'art/전신/후디/앱용/f-round-bob-3-stand-hoodie.webp'}
LOOKS = []  # (키, 이름, 경로, 묶음)
for title, row in ns['ROWS']:
    for k, name, path, how in row:
        path = FIX.get(k, path)
        LOOKS.append((k, name.replace('① ', '').replace('② ', '').replace('③ ', '').replace('④ ', '').replace('⑤ ', '').replace('⑥ ', '').replace('*', ''), path, '지금 옷' if '있는' in title else 'A9 시안'))
for k, (name, _) in s2.O.items():
    LOOKS.append((k, name, f'art/아이템기획/시안2/{k}.png', '2차 ' + s2.FAM[k[0]]))
ALT = {'art/전신/베스트/앱용/round-bob-3-stand-vest.webp': 'art/전신/베스트/옛-얇은조끼/앱용/f-round-bob-3-stand-vest.webp'}
def load(path):
    try:
        return b2.load(path) if path.endswith('.png') else ns['load'](path)
    except Exception:  # 그림 방이 파일을 고쳐 쓰는 중이면 옛 파일로
        return ns['load'](ALT[path])

def overview(out, cols=12):
    F = ImageFont.truetype('C:/Windows/Fonts/malgunbd.ttf', 17)
    CW, IH = 150, 290
    rows = (len(LOOKS) + cols - 1) // cols
    bd = Image.new('RGB', (20 + cols * CW, 20 + rows * (IH + 50)), '#f5f3ee'); d = ImageDraw.Draw(bd)
    for i, (k, name, path, grp) in enumerate(LOOKS):
        x, y = 20 + (i % cols) * CW, 20 + (i // cols) * (IH + 50)
        im = load(path); s = IH / im.height; im = im.resize((int(im.width * s), IH), Image.LANCZOS)
        bd.paste(im, (x + (CW - im.width) // 2, y), im)
        d.text((x + 4, y + IH + 4), k, font=F, fill='#c03' if grp.startswith('2차') else '#333')
        d.text((x + 4, y + IH + 24), name[:8], font=ImageFont.truetype('C:/Windows/Fonts/malgun.ttf', 14), fill='#333')
    bd.save(out, quality=88) if out.endswith('.jpg') else bd.save(out, optimize=True)

if __name__ == '__main__':
    if sys.argv[1] == '전체': overview(sys.argv[2])
    else:
        for l in LOOKS: print(*l, sep='\t')
