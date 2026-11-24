# -*- coding: utf-8 -*-
"""밤샘 그림 → 앱 완성본 + 모음판 (화면 그림 방, 2026-11-24 밤)
python art/밤샘/도구/post.py <종류> <id ...>
  item    : 초록·파랑 누끼 → app/assets/items/<id>.webp 384, -s 192
  ui-item : 같은 누끼 → app/assets/ui/<id>.webp 384, -s 192
  badge   : 같은 누끼 → app/assets/badges/<id>.webp 384, -s 192
  wide    : 누끼, 가로로 긴 그림(시상대·빈 화면) → app/assets/ui/<id>.webp (높이 480, 투명)
  bg      : 세로 배경 9:16 → app/assets/ui/<id>.jpg 900x1600
  poster  : 포스터 3:4 → app/assets/ui/<id>.jpg 900x1200
  frame   : 마젠타 창 → 투명. -story → 1080x1920(+ -feed 1080x1350), -square → 1080x1080 (app/assets/ui/)
  patch   : 누끼 → items 아이콘 384/192 + 번호표 모양대로 기울인 <id>-stand.webp·<id>-run.webp (가로 400)
  sheet <묶음> : art/밤샘/<묶음>/모음판.png (어두운·밝은 바탕)
기존 앱 파일이 있으면 덮어쓰지 않고 멈춘다.
"""
import sys, os, glob
import numpy as np, cv2
from PIL import Image, ImageDraw
sys.path.insert(0, 'art/전신/도구')
from key import key, fit_item  # noqa

sys.path.insert(0, 'art/밤샘/도구')
from night import J  # noqa

APP = 'app/assets/'


def src(i):
    return f'art/밤샘/{J[i][0]}/원본/{i}.png'


def save(im, path, **kw):
    if os.path.exists(path) and not os.environ.get('NIGHT_REDO'):
        # 이번 밤에 만든 파일인지: 기록 파일에 있으면 다시 써도 된다
        made = open(LOG, encoding='utf-8').read().split() if os.path.exists(LOG) else []
        if path not in made:
            raise SystemExit(f'이미 있는 앱 파일, 멈춤: {path}')
    im.save(path, **kw)
    open(LOG, 'a', encoding='utf-8').write(path + '\n')
    print('만듦', path, im.size)


LOG = 'art/밤샘/앱에-둔-파일.txt'


def icon(i, folder):
    im = fit_item(key(Image.open(src(i))))
    save(im, f'{APP}{folder}/{i}.webp', format='WEBP', quality=90, method=6)
    save(im.resize((192, 192), Image.LANCZOS), f'{APP}{folder}/{i}-s.webp', format='WEBP', quality=90, method=6)
    return im


def wide(i, h=480):
    im = key(Image.open(src(i)))
    bb = im.getchannel('A').point(lambda v: 255 if v > 24 else 0).getbbox()
    im = im.crop(bb)
    k = h * 0.94 / im.height
    im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
    can = Image.new('RGBA', (im.width + 24, h), (0, 0, 0, 0))
    can.alpha_composite(im, (12, h - im.height - round(h * 0.03)))
    save(can, f'{APP}ui/{i}.webp', format='WEBP', quality=90, method=6)


def crop_to(im, rw, rh):
    w, h = im.size
    if w / h > rw / rh:
        nw = round(h * rw / rh); x = (w - nw) // 2; return im.crop((x, 0, x + nw, h))
    nh = round(w * rh / rw); y = (h - nh) // 2; return im.crop((0, y, w, y + nh))


def bg(i):
    im = crop_to(Image.open(src(i)).convert('RGB'), 9, 16).resize((900, 1600), Image.LANCZOS)
    save(im, f'{APP}ui/{i}.jpg', format='JPEG', quality=86, optimize=True, progressive=True)


def poster(i):
    im = crop_to(Image.open(src(i)).convert('RGB'), 3, 4).resize((900, 1200), Image.LANCZOS)
    save(im, f'{APP}ui/{i}.jpg', format='JPEG', quality=86, optimize=True, progressive=True)


def magenta_key(im):
    a = np.asarray(im.convert('RGB')).astype(np.float32)
    R, G, B = a[..., 0], a[..., 1], a[..., 2]
    mag = np.minimum(R, B) - G              # 마젠타스러움
    alpha = np.clip((150 - mag) / 90, 0, 1)  # 마젠타면 0
    # 테두리와 이어진 마젠타는 없어야 하므로 가운데 덩어리만 투명으로
    m = (alpha < 0.5).astype(np.uint8)
    n, lab, stats, _ = cv2.connectedComponentsWithStats(m, 8)
    if n > 1:
        big = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
        hole = lab == big
        hole = cv2.dilate(hole.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
        alpha = np.where(hole, alpha, 1.0)
    # 가장자리 마젠타 번짐 누르기
    edge = alpha < 0.999
    lim = G + 30
    R2 = np.where(edge & (R > lim), lim, R); B2 = np.where(edge & (B > lim), lim, B)
    out = np.dstack([R2, G, B2, alpha * 255]).clip(0, 255).astype(np.uint8)
    return Image.fromarray(out, 'RGBA')


def stretch_mid(im, th):
    """세로 길이를 th로: 가운데 띠를 복제(늘릴 때)하거나 잘라 내고(줄일 때) 이음매를 섞는다. 테두리 장식은 가로가 같아 이어진다."""
    w, h = im.size
    a = np.asarray(im).astype(np.float32)
    d = th - h; f = 40
    mid = h // 2
    if d > 0:
        top = a[:mid + f]; band = a[mid - d:mid + f]; bot = a[mid:]
        # top 끝 f줄과 band 앞 f줄, band 끝 f줄과 bot 앞 f줄을 섞는다
        t = np.linspace(0, 1, f)[None, :, None].transpose(1, 0, 2)
        j1 = top[-f:] * (1 - t) + band[:f] * t
        j2 = band[-f:] * (1 - t) + bot[:f] * t
        out = np.concatenate([top[:-f], j1, band[f:-f], j2, bot[f:]])
    else:
        d = -d
        top = a[:mid - d // 2 + f]; bot = a[mid + (d - d // 2):]
        t = np.linspace(0, 1, f)[None, :, None].transpose(1, 0, 2)
        j = top[-f:] * (1 - t) + bot[:f] * t
        out = np.concatenate([top[:-f], j, bot[f:]])
    return Image.fromarray(out.clip(0, 255).astype(np.uint8), 'RGBA')


def frame(i):
    im = magenta_key(Image.open(src(i)))
    if i.endswith('-square'):
        save(im.resize((1080, 1080), Image.LANCZOS), f'{APP}ui/{i}.webp', format='WEBP', quality=90, method=6)
        return
    base = im.resize((1080, round(1080 * im.height / im.width)), Image.LANCZOS)   # 1080x1620
    name = i[:-len('-story')]
    save(stretch_mid(base, 1920), f'{APP}ui/{name}-story.webp', format='WEBP', quality=90, method=6)
    save(stretch_mid(base, 1350), f'{APP}ui/{name}-feed.webp', format='WEBP', quality=90, method=6)


def frame_from_existing(path, name):
    """기존 1080x1920 틀(frame-dawn)에서 피드 비율만 새로 만든다"""
    im = Image.open(path).convert('RGBA')
    save(stretch_mid(im, 1350), f'{APP}ui/{name}-feed.webp', format='WEBP', quality=90, method=6)


def bib_quad(pose):
    """번호표 그림의 네 귀퉁이(왼위·오위·오아래·왼아래)를 알파에서 찾는다"""
    a = np.asarray(Image.open(f'{APP}character/whole/bib-{pose}.webp'))[..., 3] > 128
    ys, xs = np.nonzero(a)
    pts = np.stack([xs, ys], 1).astype(np.float32)
    s = pts.sum(1); d = pts[:, 0] - pts[:, 1]
    return np.array([pts[s.argmin()], pts[d.argmax()], pts[s.argmax()], pts[d.argmin()]], np.float32), a.shape


def patch(i):
    im = icon(i, 'items')                 # 384 정사각 아이콘
    flat = key(Image.open(src(i)))
    bb = flat.getchannel('A').point(lambda v: 255 if v > 24 else 0).getbbox()
    flat = flat.crop(bb)
    for pose in ('stand', 'run'):
        q, (H, W) = bib_quad(pose)
        # 패치는 번호표 자리 가운데에 번호표 폭의 60%로, 번호표와 같은 기울기
        c = q.mean(0); qq = c + (q - c) * 0.6
        sw, sh = flat.size
        k = min((qq[1][0] - qq[0][0]) / sw, (qq[3][1] - qq[0][1]) / sh)
        w2, h2 = sw * k, sh * k
        # 정사각이 아닌 패치는 비율을 지키도록 사각형을 줄인다
        ux = (qq[1] - qq[0]); uy = (qq[3] - qq[0])
        ux = ux / np.linalg.norm(ux); uy = uy / np.linalg.norm(uy)
        o = c - ux * w2 / 2 - uy * h2 / 2
        dst = np.array([o, o + ux * w2, o + ux * w2 + uy * h2, o + uy * h2], np.float32)
        srcq = np.array([[0, 0], [sw, 0], [sw, sh], [0, sh]], np.float32)
        M = cv2.getPerspectiveTransform(srcq, dst)
        arr = np.asarray(flat).astype(np.float32)
        # 미리 곱한 알파로 변형해 가장자리 검은 테두리를 막는다
        pre = arr.copy(); pre[..., :3] *= pre[..., 3:4] / 255
        out = cv2.warpPerspective(pre, M, (W, H), flags=cv2.INTER_LANCZOS4, borderValue=0)
        al = np.clip(out[..., 3:4], 1e-3, 255)
        out[..., :3] = np.where(out[..., 3:4] > 0, out[..., :3] * 255 / al, 0)
        res = Image.fromarray(out.clip(0, 255).astype(np.uint8), 'RGBA')
        bb2 = res.getchannel('A').getbbox()
        res = res.crop(bb2)
        res = res.resize((400, round(400 * res.height / res.width)), Image.LANCZOS)
        save(res, f'{APP}items/{i}-{pose}.webp', format='WEBP', quality=90, method=6)


def sheet(group):
    files = sorted(glob.glob(f'art/밤샘/{group}/원본/*.png'))
    if not files:
        print('그림 없음'); return
    th = 360
    ims = []
    for f in files:
        i = os.path.basename(f)[:-4]
        im = Image.open(f).convert('RGB')
        ims.append((i, im.resize((round(im.width * th / im.height), th), Image.LANCZOS)))
    # 앱 완성본(투명)도 어두운·밝은 바탕에
    made = [p for p in dict.fromkeys(open(LOG, encoding='utf-8').read().split() if os.path.exists(LOG) else [])
            if any(os.path.basename(p).startswith(i) for i, _ in ims) and not p.endswith('-s.webp')]
    rows = [ims]
    for bgc in ((34, 36, 52), (246, 244, 240)):
        row = []
        for p in made:
            if not os.path.exists(p):
                continue
            a = Image.open(p).convert('RGBA')
            a = a.resize((max(1, round(a.width * th / a.height)), th), Image.LANCZOS)
            c = Image.new('RGBA', a.size, bgc + (255,)); c.alpha_composite(a)
            row.append((os.path.basename(p), c.convert('RGB')))
        if row:
            rows.append(row)
    W = max(sum(im.width + 16 for _, im in r) for r in rows) + 16
    H = sum(th + 40 for _ in rows) + 16
    s = Image.new('RGB', (W, H), (128, 128, 128)); d = ImageDraw.Draw(s)
    y = 8
    for r in rows:
        x = 8
        for name, im in r:
            s.paste(im, (x, y + 24)); d.text((x, y + 4), name, fill=(255, 255, 255)); x += im.width + 16
        y += th + 40
    out = f'art/밤샘/{group}/모음판.png'
    if W > 4000:
        s = s.resize((4000, round(H * 4000 / W)), Image.LANCZOS)
    s.save(out); print('모음판', out, s.size)


if __name__ == '__main__':
    kind, ids = sys.argv[1], sys.argv[2:]
    if kind == 'sheet':
        sheet(ids[0]); sys.exit()
    if kind == 'frame-existing':
        frame_from_existing(ids[0], ids[1]); sys.exit()
    for i in ids:
        {'item': lambda i: icon(i, 'items'), 'ui-item': lambda i: icon(i, 'ui'), 'badge': lambda i: icon(i, 'badges'),
         'wide': wide, 'bg': bg, 'poster': poster, 'frame': frame, 'patch': patch}[kind](i)
