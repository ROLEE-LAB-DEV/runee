"""검수용 모음 그림.

  python tools/morph/sheets.py lineup  [--per 4] [--h 300]      인물당 한 줄(stand·run 기본 옷의 L1~L9) → 모음/줄세우기-NN.jpg
  python tools/morph/sheets.py flagged [--h 300]                 검사.csv에서 처음 걸린 행을 L 앞뒤와 함께 → 모음/걸린것-NN.jpg
  python tools/morph/sheets.py small   [--src 모음] [--dst 모음/codex]  긴 변 1024px JPEG 85 사본(Codex에 붙일 것)
"""
import os, sys, csv, argparse, glob
sys.path.insert(0, os.path.dirname(__file__))
from PIL import Image, ImageDraw
import morphlib as M

OUTW = os.path.join(M.OUT, 'out', 'whole')
SH = os.path.join(M.OUT, '모음')


def tile(path, h, bg=(255, 255, 255)):
    im = Image.open(path).convert('RGBA')
    w = max(1, int(round(im.width * h / im.height)))
    im = im.resize((w, h), Image.LANCZOS)
    base = Image.new('RGB', (w, h), bg)
    base.paste(im, (0, 0), im)
    return base


def row(person, pose, h, kit='', Ls=range(1, 10)):
    tiles = [tile(os.path.join(OUTW, f'{person}-L{L}-{pose}{kit}.webp'), h) for L in Ls]
    gap = 6
    W = sum(t.width for t in tiles) + gap * (len(tiles) - 1)
    r = Image.new('RGB', (W, h), 'white')
    x = 0
    for t in tiles:
        r.paste(t, (x, 0))
        x += t.width + gap
    return r


def stack(rows, labels, pad=18):
    W = max(r.width for r in rows)
    H = sum(r.height + pad for r in rows)
    out = Image.new('RGB', (W, H), 'white')
    d = ImageDraw.Draw(out)
    y = 0
    for r, lab in zip(rows, labels):
        d.text((4, y + 2), lab, fill=(0, 0, 0))
        out.paste(r, (0, y + pad))
        y += r.height + pad
    return out


def lineup(per, h):
    os.makedirs(SH, exist_ok=True)
    people = M.persons()
    for pose in ('stand', 'run'):
        for i in range(0, len(people), per):
            chunk = people[i:i + per]
            rows = [row(p, pose, h) for p in chunk]
            img = stack(rows, [f'{p} {pose}  L1..L9' for p in chunk])
            path = os.path.join(SH, f'줄세우기-{pose}-{i // per + 1:02d}.jpg')
            img.save(path, quality=88)
            print(path, img.size)


def flagged(h):
    os.makedirs(SH, exist_ok=True)
    rows = list(csv.DictReader(open(os.path.join(M.OUT, '검사.csv'), encoding='utf-8-sig')))
    bad = [r for r in rows if r['first_flags'] or r['leak_flag'] or r['seq_flag']]
    print('걸린 행', len(bad))
    per, n = 10, 1
    for i in range(0, len(bad), per):
        chunk = bad[i:i + per]
        rs, labs = [], []
        for r in chunk:
            L, kit = int(r['L']), ('' if r['kit'] == 'default' else '-' + r['kit'].lstrip('-'))
            kit = r['kit'] if r['kit'].startswith('-') else ('' if r['kit'] == 'default' else '-' + r['kit'])
            Ls = [x for x in (L - 1, L, L + 1) if 1 <= x <= 9]
            rs.append(row(r['person'], r['pose'], h, kit, Ls))
            labs.append(f"{r['person']} {r['pose']} {r['kit']} L{L} {r['action']} [{r['first_flags']}{r['seq_flag']}{r['leak_flag']}]")
        img = stack(rs, labs)
        path = os.path.join(SH, f'걸린것-{n:02d}.jpg')
        img.save(path, quality=88)
        print(path, img.size)
        n += 1


def small(src, dst):
    os.makedirs(dst, exist_ok=True)
    for f in sorted(glob.glob(os.path.join(src, '*.jpg'))):
        im = Image.open(f)
        s = 1024 / max(im.size)
        if s < 1:
            im = im.resize((int(im.width * s), int(im.height * s)), Image.LANCZOS)
        im.save(os.path.join(dst, os.path.basename(f)), quality=85)
        print(os.path.join(dst, os.path.basename(f)), im.size)


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('kind', choices=['lineup', 'flagged', 'small'])
    ap.add_argument('--per', type=int, default=4)
    ap.add_argument('--h', type=int, default=300)
    ap.add_argument('--src', default=SH)
    ap.add_argument('--dst', default=os.path.join(SH, 'codex'))
    a = ap.parse_args()
    if a.kind == 'lineup':
        lineup(a.per, a.h)
    elif a.kind == 'flagged':
        flagged(a.h)
    else:
        small(a.src, a.dst)
