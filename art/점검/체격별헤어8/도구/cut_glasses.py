# 달리기 가운데(run-mid)·반대 걸음(run2) 컷의 안경 덧그림 자리를 만든다 (2026-12-06 본기지).
# 까닭: 안경 덧그림이 첫 컷(run)에만 있어, 안경을 쓰면 두 컷이 빠지고 한 장으로 흔들리기만 했다(대결의 "단발 안경" 상대 등).
# 방법: 첫 컷의 안경 둘레(얼굴)를 본으로 삼아 각 컷에서 가장 잘 맞는 자리·크기를 찾고(cv2.matchTemplate, 크기 0.92~1.08),
#       첫 컷 안경 그림을 그대로 복사해 <컷 id>-glasses.webp 로 두고, 상자 [x, y, w, h](1080 틀)를 자료 파일에 적는다.
# 쓰는 법: python -I cut_glasses.py <앱 그림 폴더 app/assets/character/whole> <자료 파일 app/character/whole-cut-glasses.js> [--sheet 모음.jpg]
import sys, os, re, json, shutil, argparse
import numpy as np, cv2
from PIL import Image

ap = argparse.ArgumentParser()
ap.add_argument('dir'); ap.add_argument('out_js'); ap.add_argument('--sheet'); ap.add_argument('--data', required=True, help='app/character/whole-data.js (GLASSES 읽기)')
a = ap.parse_args()

src = open(a.data, encoding='utf-8').read()
m = re.search(r'export const GLASSES\s*=\s*(\{.*?\});', src, re.S)
GLASSES = json.loads(m.group(1))

def gray(p):
    im = np.asarray(Image.open(p).convert('RGBA')).astype(np.float32)
    al = im[:, :, 3:4] / 255.0
    rgb = im[:, :, :3] * al + 128 * (1 - al)
    return cv2.cvtColor(rgb.astype(np.uint8), cv2.COLOR_RGB2GRAY), im.shape[0]

out, report, sheet = {}, [], []
for base_run, box in sorted(GLASSES.items()):
    if not base_run.endswith('-run'): continue
    base = base_run[:-4]
    run_p = os.path.join(a.dir, base_run + '.webp')
    gl_p = os.path.join(a.dir, base_run + '-glasses.webp')
    if not (os.path.exists(run_p) and os.path.exists(gl_p)): continue
    g0, H = gray(run_p); s0 = H / 1080
    x, y, w, h = [v * s0 for v in box]
    mx, my = w * 0.45, h * 0.9   # 눈썹·코·귀까지 넣어 본을 넓힌다
    tx, ty = int(max(0, x - mx)), int(max(0, y - my))
    tx2, ty2 = int(min(g0.shape[1], x + w + mx)), int(min(g0.shape[0], y + h + my))
    tpl = g0[ty:ty2, tx:tx2]
    for cut in ['run-mid', 'run2']:
        cid = f'{base}-{cut}'
        cp = os.path.join(a.dir, cid + '.webp')
        if not os.path.exists(cp): continue
        g1, H1 = gray(cp); s1 = H1 / 1080
        best = (-2, None)
        for sc in np.linspace(0.92, 1.08, 17):
            t = cv2.resize(tpl, None, fx=sc, fy=sc, interpolation=cv2.INTER_AREA)
            # 찾는 범위: 첫 컷 자리 둘레 ±80px
            sx, sy = max(0, tx - 80), max(0, ty - 80)
            ex, ey = min(g1.shape[1], tx2 + 80), min(g1.shape[0], ty2 + 80)
            area = g1[sy:ey, sx:ex]
            if area.shape[0] < t.shape[0] or area.shape[1] < t.shape[1]: continue
            r = cv2.matchTemplate(area, t, cv2.TM_CCOEFF_NORMED)
            _, mv, _, ml = cv2.minMaxLoc(r)
            if mv > best[0]: best = (mv, (sx + ml[0], sy + ml[1], sc))
        score, (Mx, My, sc) = best
        nb = [(Mx + (x - tx) * sc) / s1, (My + (y - ty) * sc) / s1, w * sc / s1, h * sc / s1]
        out[cid] = [round(v, 1) for v in nb]
        shutil.copyfile(gl_p, os.path.join(a.dir, cid + '-glasses.webp'))
        report.append((cid, round(float(score), 3), round(float(sc), 3)))
        if a.sheet and len(sheet) < 400:
            sheet.append((cp, gl_p, nb))

with open(a.out_js, 'w', encoding='utf-8', newline='\n') as f:
    f.write('// 달리기 가운데·반대 걸음 컷의 안경 덧그림 자리 [x, y, w, h] (높이 1080 틀). art/점검/체격별헤어8/도구/cut_glasses.py 가 만든다. 손으로 고치지 않는다.\n')
    f.write('// 그림은 첫 컷의 안경(<인물>-<단계>-run-glasses.webp)을 복사한 <컷 id>-glasses.webp. (2026-12-06)\n')
    f.write('export const CUT_GLASSES = ' + json.dumps(out, ensure_ascii=False) + ';\n')

scores = [r[1] for r in report]
print('cuts', len(report), 'score min', min(scores), 'median', float(np.median(scores)))
print('lowest', sorted(report, key=lambda r: r[1])[:8])

if a.sheet:
    # 얼굴 둘레만 잘라 안경을 얹어 모은다(검수용)
    tiles = []
    for cp, gl_p, nb in sheet:
        im = Image.open(cp).convert('RGBA'); s = im.height / 1080
        gl = Image.open(gl_p).convert('RGBA').resize((max(1, round(nb[2] * s)), max(1, round(nb[3] * s))), Image.LANCZOS)
        im.alpha_composite(gl, (round(nb[0] * s), round(nb[1] * s)))
        cx, cy = (nb[0] + nb[2] / 2) * s, (nb[1] + nb[3] / 2) * s
        r = nb[2] * s * 1.3
        crop = im.crop((int(cx - r), int(cy - r), int(cx + r), int(cy + r))).resize((120, 120))
        bg = Image.new('RGB', crop.size, (235, 235, 235)); bg.paste(crop, mask=crop); tiles.append(bg)
    cols = 20; rows = (len(tiles) + cols - 1) // cols
    sh = Image.new('RGB', (cols * 120, rows * 120), 'white')
    for i, t in enumerate(tiles): sh.paste(t, ((i % cols) * 120, (i // cols) * 120))
    sh.save(a.sheet, quality=85)
