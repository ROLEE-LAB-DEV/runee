# 검수용: 앱과 같은 방식으로 모자를 얹은 머리 모음판 (읽기만)
import sys, os, re, json
from PIL import Image, ImageDraw
A = 'app/assets/character'
ex = open('app/character/whole-cut-extras.js', encoding='utf-8').read()
HEAD = json.loads(re.search(r'CUT_HEAD = (\{.*?\});', ex).group(1))
people = sys.argv[1].split(','); stages = [int(x) for x in sys.argv[2].split(',')]; hat = sys.argv[3]; out = sys.argv[4]
T = int(os.environ.get('T','230'))
import numpy as np, cv2
def erase(im, cid, rid, hd_scaled, ox, oy, sc, layer, keep_above=False):
    """모자 아래 가장자리보다 위에서 모자 밖으로 나온 가는 머리 띠를 지운다(두꺼운 뭉치는 남김)"""
    s = im.height / 1080
    arr = np.asarray(im).copy(); H, W = arr.shape[:2]
    mkk = np.asarray(Image.open(f'{A}/whole/{cid}-mask.webp').convert('RGB').resize((W, H)))
    lum = arr[:, :, :3].mean(2)
    hair = ((mkk[:, :, 0] > 100) | ((lum < 90) & (mkk[:, :, 1] < 100))) & (arr[:, :, 3] > 0)   # 머리 지도가 가장자리를 다 못 덮어, 어두운 픽셀(얼굴 아님)도 머리로 본다
    ha = np.asarray(layer)[:, :, 3] > 20
    cols = np.nonzero(ha.any(0))[0]; x0, x1 = cols.min(), cols.max()
    ytop = np.full(W, -1)
    for x in cols: ytop[x] = np.nonzero(ha[:, x])[0].min()
    ytop[:x0] = -1; ytop[x1+1:] = -1   # 모자가 없는 열은 ①을 쓰지 않는다
    yy = np.arange(H)[:, None]
    above = hair & ~ha & (yy < ytop[None, :] - 3 * s)
    by0_, by1_ = np.nonzero(ha.any(1))[0][[0, -1]]
    upper = yy < by0_ + float(os.environ.get("UP","0.8")) * (by1_ - by0_)
    D = max(3, int(int(os.environ.get('D', '26')) * s))
    near = cv2.dilate(ha.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2*D+1, 2*D+1))) > 0
    K = max(3, int(int(os.environ.get('K', '16')) * s))
    thick = cv2.morphologyEx(above.astype(np.uint8), cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (K, K))) > 0
    thick = cv2.dilate(thick.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
    # 모자 옆·뒤를 따라 붙은 가는 머리 선(배경에 닿은 것): 높이와 상관없이. 앞머리는 얼굴에 닿아 있어 걸리지 않는다
    out = hair & ~ha
    thick_all = cv2.morphologyEx(out.astype(np.uint8), cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (K, K))) > 0
    thick_all = cv2.dilate(thick_all.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
    E = max(2, int(8 * s))
    bgnear = cv2.dilate((arr[:, :, 3] < 10).astype(np.uint8), np.ones((2*E+1, 2*E+1), np.uint8)) > 0
    near2 = cv2.dilate(ha.astype(np.uint8), np.ones((1, 2*E+3), np.uint8)) > 0   # 모자가 가로로 바로 옆에 있을 때만(챙 밑 머리는 남김)
    pts = cv2.findNonZero(ha.astype(np.uint8)); hull = np.zeros(ha.shape, np.uint8); cv2.fillConvexPoly(hull, cv2.convexHull(pts), 1)
    outside = hull == 0   # 모자 바깥 윤곽(볼록 둘레) 밖. 챙과 몸통 사이 오목한 자리는 안쪽이라 남는다
    D2 = max(3, int(70 * s))
    near_far = cv2.dilate(ha.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2*D2+1, 2*D2+1))) > 0
    rule1 = above & near & ~thick_all
    kill = rule1 | (out & near2 & bgnear & ~thick_all & upper & outside)
    kill = (cv2.dilate(kill.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0) & ~ha & near & ~thick_all
    R = int(os.environ.get('RESTORE','0'))
    if R:   # 두꺼운 머리 뭉치 바로 옆의 가는 머리는 남긴다(지우면 뭉치와 모자 사이가 파여 배경이 보인다)
        tk = cv2.dilate(thick_all.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2*int(R*s)+1, 2*int(R*s)+1))) > 0
        kill &= ~tk
    # 지우고 남은 작은 머리 조각(섬)도 지운다
    rest = ((arr[:, :, 3] > 0) & ~ha & ~kill & near_far & outside).astype(np.uint8)   # 머리 지도 밖 옅은 가닥도 조각으로 본다
    nlab, lab, stats, _ = cv2.connectedComponentsWithStats(rest, 8)
    bg2 = cv2.dilate((arr[:, :, 3] < 10).astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
    touch = set(np.unique(lab[bg2 & outside & (lab > 0)]))   # 배경에 닿고 모자 윤곽 밖인 조각만(앞머리·귀 그늘은 안쪽이라 남는다)
    small = np.isin(lab, [i for i in range(1, nlab) if stats[i, cv2.CC_STAT_AREA] < 250 * s * s and i in touch])
    small &= outside
    kill |= small
    k = cv2.GaussianBlur(kill.astype(np.float32), (0, 0), 1.0)
    arr[:, :, 3] = (arr[:, :, 3] * (1 - np.clip(k * 1.6, 0, 1))).astype(np.uint8)
    return Image.fromarray(arr)
tiles = []
for p in people:
    for st in stages:
        for cut in ['stand', 'run', 'run-mid', 'run2']:
            cid = f'{p}-{st}-{cut}'
            fp = f'{A}/whole/{cid}.webp'
            if not os.path.exists(fp): continue
            im = Image.open(fp).convert('RGBA')
            hp = f'{A}/headwear/{p}-{st}-{"stand" if cut == "stand" else "run"}-{hat}.webp'
            if hat != 'none' and os.path.exists(hp):
                hd = Image.open(hp).convert('RGBA')
                ox, oy, sc = HEAD.get(cid, [0, 0, 1])
                hd = hd.resize((round(hd.width * sc), round(hd.height * sc)), Image.LANCZOS)
                layer = Image.new('RGBA', im.size); layer.paste(hd, (round(ox), round(oy)), hd)
                if os.environ.get('FIX'):
                    im = erase(im, cid, None, hd, ox, oy, sc, layer, keep_above=any(k in p for k in ('top-bun', 'half-bun', 'ponytail')) or p == 'w')
                im = Image.alpha_composite(im, layer)
            bg = Image.new('RGB', im.size, (200, 210, 225)); bg.paste(im, mask=im)
            a = im.getchannel('A'); bb = a.getbbox()
            top = bb[1]; cx = (bb[0] + bb[2]) // 2
            if os.environ.get('ZOOM'):
                hb = layer.getchannel('A').getbbox(); m = 40
                crop = bg.crop((hb[0]-m, hb[1]-m, hb[2]+m, hb[1]+ (hb[2]-hb[0]) + m)).resize((T, T))
            else:
                crop = bg.crop((cx - 190, top - 20, cx + 190, top + 360)).resize((T, T))
            d = ImageDraw.Draw(crop); d.text((4, 2), f'{p} {st} {cut}', fill=(0, 0, 0)) if os.environ.get('LABEL','1')=='1' else None
            tiles.append(crop)
cols = int(os.environ.get('COLS','8')); rows = (len(tiles) + cols - 1) // cols
sh = Image.new('RGB', (cols * T, rows * T), 'white')
for i, t in enumerate(tiles): sh.paste(t, ((i % cols) * T, (i // cols) * T))
sh.save(out, quality=88); print(len(tiles), sh.size)
