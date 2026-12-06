# 검수용: 앱(tint.js drawPatch)과 같은 계산으로 가슴 패치를 얹은 모음판 (읽기만)
import sys, os, re, json
import numpy as np
from PIL import Image, ImageDraw
A = 'app/assets/character'
cl = open('app/character/whole-cloth.js', encoding='utf-8').read()
BIB = json.loads(re.search(r'export const BIB\s*=\s*(\{.*?\});', cl, re.S).group(1))
ex = open('app/character/whole-cut-extras.js', encoding='utf-8').read()
BIB.update(json.loads(re.search(r'CUT_BIB = (\{.*?\});', ex).group(1)))
people = sys.argv[1].split(','); stage = int(sys.argv[2]); patch = sys.argv[3]; out = sys.argv[4]
PATCH_SCALE = 0.6; T = 380
tiles = []
for p in people:
    for pose in ['stand', 'run', 'run-mid', 'run2']:
        cid = f'{p}-{stage}-{pose}'
        if cid not in BIB: continue
        im = Image.open(f'{A}/whole/{cid}.webp').convert('RGBA'); s = im.height / 1080
        kind = 'run' if pose.startswith('run') else 'stand'
        bib = Image.open(f'{A}/whole/bib-{kind}.webp'); pt = Image.open(f'app/assets/items/{patch}-{kind}.webp').convert('RGBA')
        x, y, bw = [v * s for v in BIB[cid]]; bh = bw * bib.height / bib.width
        if os.environ.get('NEW'):
            sx, sy, sc_ = [float(v) for v in os.environ['NEW'].split(',')]   # 가운데 x·y(번호표 상자 비율), 크기(번호표 너비 비율)
            pw = bw * sc_; ph = pw * pt.height / pt.width
            py = y + bh * sy - ph / 2
            cl0 = np.asarray(Image.open(f'{A}/whole/{cid}-cloth.webp').convert('RGB').resize(im.size))[:, :, 0]
            best, bc = sx, -1
            for fx in [0.68, 0.62, 0.56, 0.5, 0.44, 0.38]:
                x0, y0 = max(0, round(x + bw*fx - pw/2)), max(0, round(py))
                cov = (cl0[y0:y0+round(ph), x0:x0+round(pw)] > 150).mean()
                if cov >= 0.9: best = fx; break
                if cov > bc: bc, best = cov, fx
            px = x + bw * best - pw / 2
        else:
            pw = bw * PATCH_SCALE; ph = pw * pt.height / pt.width
            px, py = x + bw / 2 - pw / 2, y + bh / 2 - ph / 2
        layer = Image.new('RGBA', im.size); layer.paste(pt.resize((round(pw), round(ph)), Image.LANCZOS), (round(px), round(py)))
        cloth = np.asarray(Image.open(f'{A}/whole/{cid}-cloth.webp').convert('RGB').resize(im.size))[:, :, 0]
        la = np.asarray(layer).copy(); la[:, :, 3] = (la[:, :, 3] * np.minimum(1, cloth / 200)).astype(np.uint8)
        im = Image.alpha_composite(im, Image.fromarray(la))
        bg = Image.new('RGB', im.size, (205, 215, 228)); bg.paste(im, mask=im)
        d = ImageDraw.Draw(bg); d.rectangle([x, y, x + bw, y + bh], outline=(0, 160, 255), width=2)
        cx, cy = x + bw / 2, y + bh / 2; r = bw * 1.6
        crop = bg.crop((int(cx - r), int(cy - r * 1.1), int(cx + r), int(cy + r * 0.9))).resize((T, T))
        ImageDraw.Draw(crop).text((4, 2), f'{p} {pose}', fill=(0, 0, 0))
        tiles.append(crop)
cols = 8; rows = (len(tiles) + cols - 1) // cols
sh = Image.new('RGB', (cols * T, rows * T), 'white')
for i, t in enumerate(tiles): sh.paste(t, ((i % cols) * T, (i // cols) * T))
sh.save(out, quality=88); print(len(tiles), sh.size)
