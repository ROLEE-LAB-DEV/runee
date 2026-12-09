"""run2 비교 모음: 사람마다 한 줄에 그림 여러 장을 이어 붙여 JPEG로 저장 (위쪽만 자르기 옵션)."""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
from PIL import Image, ImageDraw
import morphlib as M

def tile(path, h, crop_top=None):
    im = Image.open(path).convert('RGBA')
    if crop_top:
        im = im.crop((0, 0, im.width, int(im.height * crop_top)))
    w = int(im.width * h / im.height)
    im = im.resize((w, h), Image.LANCZOS)
    bg = Image.new('RGBA', im.size, (235, 235, 235, 255)); bg.alpha_composite(im)
    return bg.convert('RGB')

def row(paths, labels, h=360, crop_top=None, gap=2):
    ts = [tile(p, h, crop_top) for p in paths]
    W = sum(t.width for t in ts) + gap * len(ts)
    out = Image.new('RGB', (W, h + 14), (255, 255, 255))
    d = ImageDraw.Draw(out)
    x = 0
    for t, lb in zip(ts, labels):
        out.paste(t, (x, 14)); d.text((x + 3, 1), lb, fill=(200, 0, 0)); x += t.width + gap
    return out

def stack(rows, path, quality=85, maxw=None):
    W = max(r.width for r in rows); H = sum(r.height for r in rows)
    out = Image.new('RGB', (W, H), (255, 255, 255)); y = 0
    for r in rows:
        out.paste(r, (0, y)); y += r.height
    if maxw and out.width > maxw:
        out = out.resize((maxw, int(out.height * maxw / out.width)), Image.LANCZOS)
    out.save(path, quality=quality)

def lpath(person, L, pose, newdir=None):
    n = f'{person}-L{L}-{pose}.webp'
    if newdir and os.path.exists(os.path.join(newdir, 'whole', n)):
        return os.path.join(newdir, 'whole', n)
    return os.path.join(M.OUT, 'out', 'whole', n)

def level_row(person, newdir=None, pose='run2', h=300, crop_top=None, label=None):
    paths = [lpath(person, L, pose, newdir) for L in range(1, 10)]
    marks = ['*' if (newdir and paths[i].startswith(newdir)) else '' for i in range(9)]
    return row(paths, [f'{label or person} L{i+1}{marks[i]}' for i in range(9)], h=h, crop_top=crop_top)

def triple_sheet(persons, path, levels=(2, 3, 4, 5, 6, 7, 8), h=170, crop_top=.62, per_line=4, maxw=1024, quality=85):
    """사람마다 레벨별 (run, run-mid, run2) 세 컷을 가로로: 한 줄에 per_line개 레벨."""
    from PIL import Image
    blocks = []
    for p in persons:
        lines = []
        for k in range(0, len(levels), per_line):
            paths, labs = [], []
            for L in levels[k:k + per_line]:
                for pose, nm in (('run', 'r'), ('run-mid', 'm'), ('run2', '2')):
                    paths.append(os.path.join(M.OUT, 'out', 'whole', f'{p}-L{L}-{pose}.webp')); labs.append(f'{p[:10]} L{L}{nm}' if nm == 'r' else f'{nm}')
            lines.append(row(paths, labs, h=h, crop_top=crop_top, gap=1))
        blocks += lines
    stack(blocks, path, quality=quality, maxw=maxw)
