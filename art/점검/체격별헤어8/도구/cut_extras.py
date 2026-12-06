# 달리기 가운데(run-mid)·반대 걸음(run2) 컷의 머리 소품·가슴 번호표 자리를 만든다 (2026-12-06 본기지).
# 까닭: 모자 덧그림과 번호표 자리가 첫 컷(run)에만 있어, 모자를 쓰거나 번호표·패치를 달면 두 컷이 빠지고 한 장으로 흔들리기만 했다.
# 방법: 첫 컷의 머리 둘레(모자 덧그림 자리)와 가슴 둘레(번호표 자리)를 본으로 삼아 각 컷에서 가장 잘 맞는 자리·크기를 찾는다
#       (cv2.matchTemplate, 크기 0.92~1.08). 새 그림은 만들지 않는다. 앱은 첫 컷의 모자 덧그림·번호표를 옮겨 얹는다.
#   CUT_HEAD[컷 id] = [ox, oy, sc]  첫 컷 좌표 p → 컷 좌표 p*sc + (ox, oy)  (높이 1080 틀)
#   CUT_BIB[컷 id]  = [x, y, w]     번호표 자리(whole-cloth.js BIB와 같은 형식)
# 쓰는 법: python -I cut_extras.py <app/assets/character> <app/character/whole-cut-extras.js> --cloth app/character/whole-cloth.js [--sheet 모음.jpg]
import sys, os, re, json, argparse
import numpy as np, cv2
from PIL import Image

ap = argparse.ArgumentParser()
ap.add_argument('assets'); ap.add_argument('out_js'); ap.add_argument('--cloth', required=True); ap.add_argument('--sheet')
a = ap.parse_args()
W_DIR = os.path.join(a.assets, 'whole'); H_DIR = os.path.join(a.assets, 'headwear')
HEADS = ['beanie-ivory', 'cap-black', 'cap-cream']

src = open(a.cloth, encoding='utf-8').read()
BIB = json.loads(re.search(r'export const BIB\s*=\s*(\{.*?\});', src, re.S).group(1))

def rgba(p): return np.asarray(Image.open(p).convert('RGBA'))
def gray(im):
    al = im[:, :, 3:4].astype(np.float32) / 255.0
    rgb = im[:, :, :3].astype(np.float32) * al + 128 * (1 - al)
    return cv2.cvtColor(rgb.astype(np.uint8), cv2.COLOR_RGB2GRAY)

def match(g0, g1, box, reach=90):
    """g0의 box(x0,y0,x1,y1) 부분을 g1에서 찾는다 → (점수, ox, oy, sc). 첫 컷 p → p*sc + (ox, oy)"""
    x0, y0, x1, y1 = [int(v) for v in box]
    x0, y0 = max(0, x0), max(0, y0); x1, y1 = min(g0.shape[1], x1), min(g0.shape[0], y1)
    tpl = g0[y0:y1, x0:x1]
    best = (-2, 0, 0, 1)
    for sc in np.linspace(0.92, 1.08, 17):
        t = cv2.resize(tpl, None, fx=sc, fy=sc, interpolation=cv2.INTER_AREA)
        sx, sy = max(0, x0 - reach), max(0, y0 - reach)
        ex, ey = min(g1.shape[1], x1 + reach), min(g1.shape[0], y1 + reach)
        area = g1[sy:ey, sx:ex]
        if area.shape[0] < t.shape[0] or area.shape[1] < t.shape[1]: continue
        r = cv2.matchTemplate(area, t, cv2.TM_CCOEFF_NORMED)
        _, mv, _, ml = cv2.minMaxLoc(r)
        if mv > best[0]:
            mx, my = sx + ml[0], sy + ml[1]
            best = (mv, mx - x0 * sc, my - y0 * sc, sc)
    return best

head, bib, rep_h, rep_b, sheet = {}, {}, [], [], []
bases = sorted(k[:-4] for k in BIB if k.endswith('-run'))
for base in bases:
    run_id = base + '-run'
    run_p = os.path.join(W_DIR, run_id + '.webp')
    if not os.path.exists(run_p): continue
    im0 = rgba(run_p); g0 = gray(im0); s0 = im0.shape[0] / 1080
    # 머리 둘레: 세 모자 덧그림을 합친 자리 + 여백(얼굴 위쪽까지)
    hb = None
    for h in HEADS:
        hp = os.path.join(H_DIR, f'{run_id}-{h}.webp')
        if not os.path.exists(hp): continue
        al = rgba(hp)[:, :, 3]; ys, xs = np.nonzero(al > 10)
        if not len(xs): continue
        b = [xs.min(), ys.min(), xs.max(), ys.max()]
        hb = b if hb is None else [min(hb[0], b[0]), min(hb[1], b[1]), max(hb[2], b[2]), max(hb[3], b[3])]
    for cut in ['run-mid', 'run2']:
        cid = f'{base}-{cut}'
        cp = os.path.join(W_DIR, cid + '.webp')
        if not os.path.exists(cp): continue
        im1 = rgba(cp); g1 = gray(im1); s1 = im1.shape[0] / 1080
        if s1 != s0: continue
        if hb is not None:
            w, h = hb[2] - hb[0], hb[3] - hb[1]
            box = [hb[0] - w * 0.1, hb[1] - h * 0.05, hb[2] + w * 0.1, hb[3] + h * 0.6]   # 모자 아래 이마·눈까지 넣어 본을 단단하게
            sc_, ox, oy, sc = match(g0, g1, box)
            head[cid] = [round(ox / s0, 1), round(oy / s0, 1), round(float(sc), 3)]
            rep_h.append((cid, round(float(sc_), 3)))
        bx, by, bw = [v * s0 for v in BIB[run_id]]
        bh = bw * 0.75
        # 민무늬 가슴만으로는 자리가 흔들려(점수 0.3~0.6), 목둘레·어깨·옷 옆선이 들어가게 본을 넓히고 상의 지도(R)와 함께 맞춘다
        box = [bx - bw * 0.7, by - bh * 1.6, bx + bw * 1.7, by + bh * 1.3]
        c0 = np.asarray(Image.open(os.path.join(W_DIR, run_id + '-cloth.webp')).convert('RGB'))[:, :, 0]
        c1p = os.path.join(W_DIR, cid + '-cloth.webp')
        if os.path.exists(c1p):
            c1 = np.asarray(Image.open(c1p).convert('RGB'))[:, :, 0]
            g0b = cv2.addWeighted(g0, 0.5, c0, 0.5, 0); g1b = cv2.addWeighted(g1, 0.5, c1, 0.5, 0)
        else:
            g0b, g1b = g0, g1
        sc_, ox, oy, sc = match(g0b, g1b, box, reach=60)
        bib[cid] = [round((bx * sc + ox) / s0, 1), round((by * sc + oy) / s0, 1), round(bw * sc / s0, 1)]
        rep_b.append((cid, round(float(sc_), 3)))
        if a.sheet: sheet.append((cid, run_id))

with open(a.out_js, 'w', encoding='utf-8', newline='\n') as f:
    f.write('// 달리기 가운데·반대 걸음 컷의 머리 소품·번호표 자리 (높이 1080 틀). art/점검/체격별헤어8/도구/cut_extras.py 가 만든다. 손으로 고치지 않는다. (2026-12-06)\n')
    f.write('// CUT_HEAD[컷 id] = [ox, oy, sc]: 첫 컷(run)의 모자 덧그림을 sc배 해서 (ox, oy)만큼 옮겨 얹는다. CUT_BIB[컷 id] = [x, y, w]: 번호표 자리(whole-cloth.js BIB와 같은 형식)\n')
    f.write('export const CUT_HEAD = ' + json.dumps(head, ensure_ascii=False) + ';\n')
    f.write('export const CUT_BIB = ' + json.dumps(bib, ensure_ascii=False) + ';\n')

for name, rep in [('head', rep_h), ('bib', rep_b)]:
    sc = [r[1] for r in rep]
    print(name, len(rep), 'min', min(sc), 'median', float(np.median(sc)), 'lowest', sorted(rep, key=lambda r: r[1])[:6])

if a.sheet:
    # 모자(검정 모자) + 번호표 상자를 얹어 머리~가슴만 잘라 모은다(검수용)
    tiles = []
    for cid, run_id in sheet:
        im = Image.open(os.path.join(W_DIR, cid + '.webp')).convert('RGBA'); s = im.height / 1080
        hp = os.path.join(H_DIR, f'{run_id}-cap-black.webp')
        if cid in head and os.path.exists(hp):
            ox, oy, sc = head[cid]; hd = Image.open(hp).convert('RGBA')
            hd = hd.resize((round(hd.width * sc), round(hd.height * sc)), Image.LANCZOS)
            im.alpha_composite(hd, (round(ox * s), round(oy * s))) if ox >= 0 and oy >= 0 else im.paste(hd, (round(ox * s), round(oy * s)), hd)
        x, y, w = [v * s for v in bib[cid]]
        bg = Image.new('RGB', im.size, (235, 235, 235)); bg.paste(im, mask=im)
        arr = np.asarray(bg).copy()
        cv2.rectangle(arr, (int(x), int(y)), (int(x + w), int(y + w * 0.75)), (230, 40, 40), 3)
        cy0 = max(0, int(y - 480 * s)); crop = Image.fromarray(arr).crop((int(x - 170 * s), cy0, int(x + w + 170 * s), int(y + w * 0.75 + 40 * s)))
        tiles.append(crop.resize((110, 160)))
    cols = 20; rows = (len(tiles) + cols - 1) // cols
    sh = Image.new('RGB', (cols * 110, rows * 160), 'white')
    for i, t in enumerate(tiles): sh.paste(t, ((i % cols) * 110, (i // cols) * 160))
    sh.save(a.sheet, quality=85)
