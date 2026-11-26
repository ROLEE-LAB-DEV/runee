# -*- coding: utf-8 -*-
"""출시 새 옷 3벌 전수 모음판 (2026-11-26 그림 방).
  python art/전신/도구/release3.py sheets <옷키> <앱용|앱용-피부고침> [배율]   인물 4명씩 8장 -> art/전신/출시3벌점검/<옷키>/<폴더>/판-N.jpg
  python art/전신/도구/release3.py person <옷키> <폴더> <인물> <출력.jpg> [배율]  한 인물 10장 크게
코디(신발·양말 색 + 소품)까지 얹은 최종 모습."""
import sys, os, re, json
import numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import acc
from kit_shoes import paint, hex_lab, lab_of
ROOT = 'art/전신/'
FONT = 'C:/Windows/Fonts/malgunbd.ttf'
CFG = {
 'winter-ivory': dict(dir='겨울아이보리', shoe='#3f4768', sole=None, socks='#252b49', acc=['beanie-ivory']),
 'charcoal-sage': dict(dir='차콜세이지', shoe='#535156', sole='#8aa17c', socks='#4c4a4c', acc=[]),
 'all-black': dict(dir='올블랙', shoe='#323034', sole=None, socks='#262528', acc=['cap-black']),
}

def render(kit, folder, i, C, coordi=True):
    c = CFG[kit]; D = f'{ROOT}{c["dir"]}/'
    # 그림은 folder(앱용 또는 앱용-피부고침), 지도는 항상 앱용
    im = np.asarray(Image.open(f'{D}{folder}/{i}-{kit}.webp').convert('RGBA'))
    if not coordi: return Image.fromarray(im, 'RGBA')
    A = f'{D}앱용/'
    cl = np.asarray(Image.open(f'{A}{i}-{kit}-cloth.webp').convert('RGB')).astype(np.float32) / 255
    zn = np.asarray(Image.open(f'{A}{i}-{kit}-zone.webp').convert('RGB')).astype(np.float32) / 255
    mk = np.asarray(Image.open(f'{A}{i}-{kit}-mask.webp').convert('RGB')).astype(np.float32) / 255
    lab = lab_of(im[..., :3]); L, Aa, B = lab[..., 0], lab[..., 1], lab[..., 2]
    sh, so = cl[..., 2], zn[..., 2]
    up = sh * (1 - so); sel = up > 0.5
    s = [float(np.median(x[sel])) for x in (L, Aa, B)] if sel.any() else [80, 0, 0]
    L, Aa, B = paint(L, Aa, B, up, hex_lab(c['shoe']), s)
    if c['sole']:
        sel2 = sh * so > 0.5
        s2 = [float(np.median(x[sel2])) for x in (L, Aa, B)] if sel2.any() else [90, 0, 0]
        L, Aa, B = paint(L, Aa, B, sh * so, hex_lab(c['sole']), s2)
    sm = mk[..., 2]; sel3 = sm > 0.5
    if sel3.any():
        s3 = [float(np.median(x[sel3])) for x in (L, Aa, B)]
        L, Aa, B = paint(L, Aa, B, sm, hex_lab(c['socks']), s3)
    rgb = (np.clip(cv2.cvtColor(np.dstack([L, Aa, B]).astype(np.float32), cv2.COLOR_Lab2RGB), 0, 1) * 255).astype(np.uint8)
    out = Image.fromarray(np.dstack([rgb, im[..., 3]]), 'RGBA')
    for k in c['acc']: out.alpha_composite(acc.place_one(k, i, C))
    return out

def people(kit):
    D = f'{ROOT}{CFG[kit]["dir"]}/앱용/'
    ps = sorted({re.sub(rf'-\d-(stand|run)-{kit}\.webp$', '', f) for f in os.listdir(D) if re.search(rf'-\d-(stand|run)-{kit}\.webp$', f)})
    return ps

def cell(kit, folder, p, C, sc, bbox):
    f = ImageFont.truetype(FONT, 14)
    W = int((bbox[2] - bbox[0]) * sc); H = int((bbox[3] - bbox[1]) * sc)
    sheet = Image.new('RGB', (W * 5, H * 2 + 18), (200, 204, 210))
    d = ImageDraw.Draw(sheet); d.text((4, 1), p, fill=(0, 0, 0), font=f)
    for r, q in enumerate(('stand', 'run')):
        for s in range(1, 6):
            im = render(kit, folder, f'{p}-{s}-{q}', C).crop(bbox).resize((W, H), Image.LANCZOS)
            bg = Image.new('RGBA', im.size, (200, 204, 210, 255)); bg.alpha_composite(im)
            sheet.paste(bg.convert('RGB'), ((s - 1) * W, 18 + r * H))
    return sheet

def main():
    a = sys.argv
    C = json.load(open(acc.F + '머리좌표.json'))
    kit, folder = a[2], a[3]
    bbox = (0, 50, 639, 1070)
    if a[1] == 'sheets':
        sc = float(a[4]) if len(a) > 4 else 0.3
        out = f'{ROOT}출시3벌점검/{kit}/{folder}/'; os.makedirs(out, exist_ok=True)
        ps = people(kit)
        for n in range(0, len(ps), 4):
            cs = [cell(kit, folder, p, C, sc, bbox) for p in ps[n:n + 4]]
            w, h = cs[0].size
            sh = Image.new('RGB', (w * 2, h * 2), (255, 255, 255))
            for k, c in enumerate(cs): sh.paste(c, ((k % 2) * w, (k // 2) * h))
            sh.save(f'{out}판-{n // 4 + 1}.jpg', quality=88); print(out, n // 4 + 1)
    elif a[1] == 'neck':      # 머리·어깨 확대판: 인물 8명씩 4장. 서기 1~5, 달리기 1~5
        sc = float(a[4]) if len(a) > 4 else 0.5
        out = f'{ROOT}출시3벌점검/{kit}/{folder}/'; os.makedirs(out, exist_ok=True)
        ps = people(kit); CW, CH = 300, 330
        cw, ch = int(CW * sc), int(CH * sc)
        for n in range(0, len(ps), 8):
            grp = ps[n:n + 8]
            sh = Image.new('RGB', (cw * 10, (ch + 14) * len(grp)), (200, 204, 210)); d = ImageDraw.Draw(sh); f = ImageFont.truetype(FONT, 12)
            for r, p in enumerate(grp):
                d.text((2, r * (ch + 14)), p, fill=(0, 0, 0), font=f)
                for c, (q, s_) in enumerate([(q, s_) for q in ('stand', 'run') for s_ in range(1, 6)]):
                    i = f'{p}-{s_}-{q}'; t = C[i]; cx = int((t['fl'] + t['fr']) / 2); y0 = max(0, int(t['cy']) - 150)
                    im = render(kit, folder, i, C).crop((cx - CW // 2, y0, cx + CW // 2, y0 + CH)).resize((cw, ch), Image.LANCZOS)
                    bg = Image.new('RGBA', im.size, (200, 204, 210, 255)); bg.alpha_composite(im)
                    sh.paste(bg.convert('RGB'), (c * cw, r * (ch + 14) + 14))
            sh.save(f'{out}목-{n // 8 + 1}.jpg', quality=90); print(out, n // 8 + 1)
    elif a[1] == 'strip':     # 턱·목 띠 확대판: 인물 8명씩 4장 (턱 아래 목 틈·목 색 네모 점검)
        sc = float(a[4]) if len(a) > 4 else 0.85
        out = f'{ROOT}출시3벌점검/{kit}/{folder}/'; os.makedirs(out, exist_ok=True)
        ps = people(kit); CW, CH = 220, 120
        cw, ch = int(CW * sc), int(CH * sc)
        for n in range(0, len(ps), 8):
            grp = ps[n:n + 8]
            sh = Image.new('RGB', (cw * 10, (ch + 12) * len(grp)), (200, 204, 210)); d = ImageDraw.Draw(sh); f = ImageFont.truetype(FONT, 11)
            for r, p in enumerate(grp):
                d.text((2, r * (ch + 12)), p, fill=(0, 0, 0), font=f)
                for c, (q, s_) in enumerate([(q, s_) for q in ('stand', 'run') for s_ in range(1, 6)]):
                    i = f'{p}-{s_}-{q}'; t = C[i]; cx = int((t['fl'] + t['fr']) / 2); y0 = int(t["cy"]) + 15
                    im = render(kit, folder, i, C).crop((cx - CW // 2, y0, cx + CW // 2, y0 + CH)).resize((cw, ch), Image.LANCZOS)
                    bg = Image.new('RGBA', im.size, (200, 204, 210, 255)); bg.alpha_composite(im)
                    sh.paste(bg.convert('RGB'), (c * cw, r * (ch + 12) + 12))
            sh.save(f'{out}턱-{n // 8 + 1}.jpg', quality=92); print(out, n // 8 + 1)
    elif a[1] == 'person':
        sc = float(a[6]) if len(a) > 6 else 0.5
        cell(kit, folder, a[4], C, sc, bbox).save(a[5], quality=90)
if __name__=="__main__": main()
