# -*- coding: utf-8 -*-
# 65 인증샷 설계서의 배치 그림. 실행: python draw.py <저장소 경로> <출력 폴더>
import sys, math, os
from PIL import Image, ImageDraw, ImageFont, ImageFilter

REPO, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
W, H = 1080, 1920
SANS = os.path.join(REPO, 'app/assets/fonts/NotoSansKR-runee.ttf')
SERIF = os.path.join(REPO, 'app/assets/fonts/NotoSerifKR-600-runee.ttf')
CH = os.path.join(REPO, 'app/assets/character')
PHOTO = os.path.join(REPO, 'briefs/개발-인증공유-시안-그림/견본사진')
INK, WHITE, TEAL = (28, 31, 36), (250, 248, 243), (31, 148, 140)
PAPER, NAVY = (241, 236, 226), (20, 27, 42)


def font(size, weight='Bold', serif=False):
    f = ImageFont.truetype(SERIF if serif else SANS, int(size))
    if not serif:
        try:
            f.set_variation_by_name(weight)
        except Exception:
            pass
    return f


def text(d, xy, s, size, fill, weight='Bold', anchor='ls', serif=False, spacing=0):
    f = font(size, weight, serif)
    if spacing:
        x, y = xy
        for ch in s:
            d.text((x, y), ch, font=f, fill=fill, anchor=anchor)
            x += d.textlength(ch, font=f) + spacing
        return x - xy[0]
    d.text(xy, s, font=f, fill=fill, anchor=anchor)
    return d.textlength(s, font=f)


def sprite(name, height, flip=False, sil=None):
    im = Image.open(os.path.join(CH, name)).convert('RGBA')
    im = im.crop(im.getbbox())
    w = round(im.width * height / im.height)
    im = im.resize((w, int(height)), Image.LANCZOS)
    if flip:
        im = im.transpose(Image.FLIP_LEFT_RIGHT)
    if sil:
        a = im.getchannel('A')
        im = Image.new('RGBA', im.size, sil + (255,))
        im.putalpha(a)
    return im


def paste_foot(img, sp, foot_x, foot_y, shadow=True):
    """발끝(아래 가운데)을 foot_x, foot_y에 맞춰 붙인다."""
    if shadow:
        sh = Image.new('RGBA', img.size, (0, 0, 0, 0))
        ImageDraw.Draw(sh).ellipse([foot_x - sp.width * .42, foot_y - 9, foot_x + sp.width * .42, foot_y + 11], fill=(0, 0, 0, 60))
        img.alpha_composite(sh.filter(ImageFilter.GaussianBlur(7)))
    img.alpha_composite(sp, (int(foot_x - sp.width / 2), int(foot_y - sp.height)))


# 오늘 길(가린 뒤 남은 모양). 0~1 좌표. 강변을 따라 휘는 길.
ROUTE = [(0.02, 0.18), (0.10, 0.10), (0.20, 0.07), (0.31, 0.12), (0.40, 0.24), (0.47, 0.40), (0.55, 0.55),
         (0.64, 0.66), (0.74, 0.72), (0.84, 0.74), (0.92, 0.80), (0.98, 0.92)]
LOOP = [(0.5 + 0.42 * math.cos(t / 20 * 2 * math.pi + 2.2), 0.5 + 0.36 * math.sin(t / 20 * 2 * math.pi + 2.2)) for t in range(18)]


def smooth(pts, n=10):
    out = []
    for i in range(len(pts) - 1):
        p0 = pts[max(i - 1, 0)]; p1 = pts[i]; p2 = pts[i + 1]; p3 = pts[min(i + 2, len(pts) - 1)]
        for k in range(n):
            t = k / n
            out.append(tuple(0.5 * ((2 * p1[j]) + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t * t + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t ** 3) for j in (0, 1)))
    out.append(pts[-1])
    return out


def route(img, box, color, width, pts=ROUTE, dot=TEAL, fade=True, keep_ratio=False):
    x0, y0, x1, y1 = box
    sp = smooth(pts)
    P = [(x0 + p[0] * (x1 - x0), y0 + p[1] * (y1 - y0)) for p in sp]
    lay = Image.new('RGBA', img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(lay)
    n = len(P)
    for i in range(n - 1):
        a = 255
        if fade and i < n * 0.08:
            a = int(255 * (i / (n * 0.08)))
        d.line([P[i], P[i + 1]], fill=color + (a,), width=width)
        d.ellipse([P[i + 1][0] - width / 2, P[i + 1][1] - width / 2, P[i + 1][0] + width / 2, P[i + 1][1] + width / 2], fill=color + (a,))
    ex, ey = P[-1]
    if dot:
        r = width * 1.5
        d.ellipse([ex - r, ey - r, ex + r, ey + r], fill=dot + (255,))
    img.alpha_composite(lay)
    return ex, ey


def cover(path, size):
    im = Image.open(path).convert('RGB')
    r = max(size[0] / im.width, size[1] / im.height)
    im = im.resize((math.ceil(im.width * r), math.ceil(im.height * r)), Image.LANCZOS)
    l, t = (im.width - size[0]) // 2, (im.height - size[1]) // 2
    return im.crop((l, t, l + size[0], t + size[1])).convert('RGBA')


def lockup(img, x, y, color, wpx=475, dist='5.01', unit='km', sub='30:12', line3='11.27 금 · 12번째 러닝',
           runner='whole/w-3-run.webp', pet='pet/pet-corgi-adult-run-1.webp', pts=ROUTE, show_runner=True, sil=None, backing=0):
    """러니 락업: 길 선 위의 작은 러너 + 거리 + 시간·페이스 + 날짜·n번째 + runee. 왼쪽 정렬."""
    if backing:
        lay = Image.new('RGBA', img.size, (0, 0, 0, 0))
        ImageDraw.Draw(lay).rounded_rectangle([x - 40, y + 150, x + wpx + 30, y + 500], 60, fill=(0, 0, 0, backing))
        img.alpha_composite(lay.filter(ImageFilter.GaussianBlur(60)))
    d = ImageDraw.Draw(img)
    strip_h = 173
    if show_runner:
        ex, ey = route(img, (x + 6, y + 70, x + wpx - 90, y + strip_h - 8), color, 7, pts=pts)
        if pet:
            paste_foot(img, sprite(pet, 58, sil=sil), ex - 96, ey + 2, shadow=False)
        paste_foot(img, sprite(runner, strip_h, sil=sil), ex + 8, ey + 6, shadow=False)
        yy = y + strip_h + 28
    else:
        ex, ey = route(img, (x + 6, y + 10, x + wpx - 60, y + 80), color, 7, pts=pts)
        yy = y + 110
    w = text(d, (x, yy + 118), dist, 150, color, 'Black', spacing=-3)
    text(d, (x + w + 14, yy + 118), unit, 46, color, 'Bold')
    text(d, (x, yy + 178), sub, 42, color, 'Bold')
    text(d, (x, yy + 228), line3, 31, color, 'Medium')
    text(d, (x, yy + 270), 'runee', 25, color[:3] + (170,), 'Bold')
    return yy + 280


def guides(img):
    """안전 구역 안내선(그림 설명용)."""
    d = ImageDraw.Draw(img)
    for frac, lab in ((.14, '14% 위는 비움'), (.65, '65% 꼭 읽힐 글은 여기까지'), (.80, '80% 아래는 가려져도 되는 그림만')):
        y = int(H * frac)
        for x in range(0, W, 28):
            d.line([(x, y), (x + 14, y)], fill=(255, 80, 80, 255), width=3)
        text(d, (W - 20, y - 8), lab, 24, (255, 80, 80), 'Medium', anchor='rs')


def save(img, name, size=(720, 1280)):
    im = img.convert('RGB').resize(size, Image.LANCZOS)
    im.save(os.path.join(OUT, name), optimize=True)
    return im


def bg(color):
    return Image.new('RGBA', (W, H), color + (255,))


# ---------- 판 1. 사진 락업 ----------
def t1(photo='photo-1.jpg', color=WHITE, pos=(76, 290), **kw):
    img = cover(os.path.join(PHOTO, photo), (W, H))
    lockup(img, pos[0], pos[1], color, **kw)
    return img


# ---------- 판 2. 지나감 ----------
def t2(bgc=NAVY, fg=WHITE, sil=None, title='금요일 퇴근런 5k', dist='5.01', runner='whole/w-3-run.webp', runner_h=.34, pts=ROUTE,
       sub='30:12', date='11.27 금 · 12번째 러닝', pet='pet/pet-corgi-adult-run-1.webp', runner2=None, unit='km'):
    img = bg(bgc)
    d = ImageDraw.Draw(img)
    text(d, (76, int(H * .178)), title, 56, fg, 'Bold')
    text(d, (76, int(H * .206)), date, 34, fg[:3] + (190,), 'Medium')
    text(d, (W - 76, int(H * .171)), 'runee', 28, fg[:3] + (170,), 'Bold', anchor='rs')
    # 큰 거리 숫자: 글자 높이 약 14%H
    fs = 280  # 두 자리 거리(10.09)도 같은 키로 들어가는 크기
    w = text(d, (70, int(H * .385)), dist, fs, fg, 'Black', spacing=-8)
    text(d, (70 + w + 16, int(H * .385)), unit, 70, fg, 'Bold')
    text(d, (76, int(H * .428)), sub, 54, fg, 'Bold')
    if pts is None:
        ex, ey = int(W * .66), int(H * .76)
    else:
        ex, ey = route(img, (int(W * .08), int(H * .64), int(W * .70), int(H * .775)), fg, 11, pts=pts)
    fy = ey + 8
    if pet:
        paste_foot(img, sprite(pet, H * .095, sil=sil), ex - 250, fy)
    if runner2:
        paste_foot(img, sprite(runner2, H * runner_h * 1.02, sil=sil), ex - 215, fy)
    paste_foot(img, sprite(runner, H * runner_h, sil=sil), ex + 20, fy)
    return img


# ---------- 판 3. 길 (두 색 전면 지도) ----------
def twotone_map(base, road, water):
    img = bg(base)
    d = ImageDraw.Draw(img)
    # 강(위 오른쪽에서 가운데로 흐르는 띠)
    d.polygon([(0, 560), (300, 470), (620, 600), (1080, 1010), (1080, 1330), (700, 960), (420, 760), (0, 800)], fill=water)
    # 길 그물(한 단계 다른 색)
    import random
    rnd = random.Random(7)
    for i in range(-6, 26):
        x = i * 96 + rnd.randint(-10, 10)
        d.line([(x, 0), (x + 620, H)], fill=road, width=rnd.choice([5, 5, 9]))
    for j in range(-4, 22):
        y = j * 118 + rnd.randint(-12, 12)
        d.line([(0, y + 300), (W, y - 40)], fill=road, width=rnd.choice([5, 5, 11]))
    d.polygon([(0, 560), (300, 470), (620, 600), (1080, 1010), (1080, 1330), (700, 960), (420, 760), (0, 800)], fill=water)
    # 다리
    d.line([(520, 520), (760, 1060)], fill=road, width=13)
    return img


def t3(dark=False, runner='whole/w-3-run.webp', sil=None, pet=True):
    if dark:
        base, road, water, fg = (22, 29, 44), (38, 47, 66), (16, 21, 33), WHITE
    else:
        base, road, water, fg = (240, 235, 225), (224, 217, 204), (214, 221, 219), INK
    img = twotone_map(base, road, water)
    d = ImageDraw.Draw(img)
    x, y = 76, int(H * .15)
    w = text(d, (x, y + 150), '5.01', 190, fg, 'Black', spacing=-4)
    text(d, (x + w + 14, y + 150), 'km', 54, fg, 'Bold')
    text(d, (x, y + 212), '30:12', 42, fg, 'Bold')
    text(d, (x, y + 262), '11.27 금 · 금요일 퇴근런', 31, fg, 'Medium')
    text(d, (x, y + 303), 'runee', 25, fg[:3] + (170,), 'Bold')
    ex, ey = route(img, (int(W * .10), int(H * .40), int(W * .86), int(H * .72)), fg, 13)
    if pet:
        paste_foot(img, sprite('pet/pet-corgi-adult-run-1.webp', H * .045, sil=sil), ex - 150, ey + 4)
    paste_foot(img, sprite(runner, H * .14, sil=sil), ex + 40, ey + 6)
    text(d, (W - 76, int(H * .775)), '© OpenMapTiles © OpenStreetMap contributors', 21, fg[:3] + (150,), 'Medium', anchor='rs')
    return img


# ---------- 판 4. 증명 (4:5) ----------
def t4():
    w, h = 1080, 1350
    img = Image.new('RGBA', (w, h), PAPER + (255,))
    d = ImageDraw.Draw(img)
    text(d, (76, 170), '2026.11.27 (금)', 72, INK, 'Black')
    text(d, (76, 235), '저녁 7:42 출발', 40, INK[:3] + (200,), 'Bold')
    text(d, (76, 320), '거리', 30, INK[:3] + (170,), 'Medium')
    ww = text(d, (72, 560), '5.01', 270, INK, 'Black', spacing=-6)
    text(d, (72 + ww + 16, 560), 'km', 72, INK, 'Bold')
    for i, (lab, val) in enumerate((('시간', '30:12'), ('평균 페이스', "6'02\"/km"))):
        x = 76 + i * 470
        text(d, (x, 650), lab, 30, INK[:3] + (170,), 'Medium')
        text(d, (x, 750), val, 92, INK, 'Black')
    box = (76, 820, w - 76, 1190)
    m = twotone_map((233, 227, 215), (217, 209, 195), (207, 215, 213)).crop((0, 480, 928, 850))
    mask = Image.new('L', m.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, m.width, m.height], 18, fill=255)
    img.paste(m, (box[0], box[1]), mask)
    route(img, (box[0] + 90, box[1] + 50, box[2] - 110, box[3] - 60), INK, 10)
    text(d, (box[2] - 16, box[3] - 14), '© OpenMapTiles © OpenStreetMap contributors', 19, INK[:3] + (150,), 'Medium', anchor='rs')
    text(d, (76, 1262), '출발·도착 구간은 가렸어요', 27, INK[:3] + (180,), 'Medium')
    text(d, (w - 76, 1262), 'runee', 28, INK[:3] + (190,), 'Bold', anchor='rs')
    return img


# ---------- 판 5. 투명 락업 스티커 ----------
def checker(size, a=(205, 205, 205), b=(236, 236, 236), cell=40):
    img = Image.new('RGBA', size, b + (255,))
    d = ImageDraw.Draw(img)
    for y in range(0, size[1], cell):
        for x in range(0, size[0], cell):
            if (x // cell + y // cell) % 2 == 0:
                d.rectangle([x, y, x + cell, y + cell], fill=a)
    return img


def t5():
    img = checker((W, 1350), (70, 74, 82), (92, 96, 104))
    lockup(img, 70, 110, WHITE)
    lockup(img, 580, 110, WHITE, show_runner=False, line3='11.27 금')
    light = checker((W, 610))
    lockup(light, 70, 40, INK)
    lockup(light, 580, 40, INK, sil=INK, pet=None, line3='11.27 금 · 퇴근런')
    img.alpha_composite(light, (0, 740))
    d = ImageDraw.Draw(img)
    text(d, (70, 690), '흰 글씨 벌 (어두운 사진·영상 위)  /  오른쪽: 러너 없이', 27, (235, 235, 235), 'Medium')
    text(d, (70, 1335), '먹 글씨 벌 (밝은 사진 위)  /  오른쪽: 실루엣', 27, INK, 'Medium')
    return img


# ---------- 나중 판 ----------
def t7_week():
    img = bg(PAPER)
    d = ImageDraw.Draw(img)
    fg = INK
    text(d, (76, int(H * .178)), '11월 넷째 주', 56, fg, 'Bold')
    text(d, (76, int(H * .206)), '세 번 달림 · 4주째', 34, fg[:3] + (190,), 'Medium')
    text(d, (W - 76, int(H * .171)), 'runee', 28, fg[:3] + (170,), 'Bold', anchor='rs')
    w = text(d, (70, int(H * .385)), '16.4', 330, fg, 'Black', spacing=-8)
    text(d, (70 + w + 16, int(H * .385)), 'km', 70, fg, 'Bold')
    days = '월화수목금토일'
    ran = {1, 3, 4}
    for i, ch in enumerate(days):
        cx = 98 + i * 60
        cy = int(H * .43)
        if i in ran:
            d.ellipse([cx - 22, cy - 22, cx + 22, cy + 22], fill=TEAL)
        text(d, (cx, cy + 62), ch, 28, fg[:3] + (170,), 'Medium', anchor='ms')
    ex, ey = route(img, (int(W * .08), int(H * .64), int(W * .70), int(H * .775)), fg, 11, pts=LOOP)
    paste_foot(img, sprite('pet/pet-corgi-adult-run-1.webp', H * .095), ex - 250, ey + 8)
    paste_foot(img, sprite('whole/w-3-run.webp', H * .34), ex + 20, ey + 8)
    return img


def t8_then_now():
    img = bg(PAPER)
    d = ImageDraw.Draw(img)
    text(d, (76, int(H * .178)), '러니에서 30번째 러닝', 56, INK, 'Bold')
    text(d, (76, int(H * .206)), '9월 첫 러닝 → 11.27 금', 34, INK[:3] + (190,), 'Medium')
    text(d, (W - 76, int(H * .171)), 'runee', 28, INK[:3] + (170,), 'Bold', anchor='rs')
    fy = int(H * .66)
    d.line([(76, fy + 6), (W - 76, fy + 6)], fill=INK, width=6)
    paste_foot(img, sprite('whole/w-1-run.webp', H * .28), int(W * .30), fy)
    paste_foot(img, sprite('whole/w-3-run.webp', H * .28), int(W * .70), fy)
    text(d, (int(W * .30), fy - H * .30), '2.1 km', 84, INK[:3] + (150,), 'Black', anchor='ms')
    text(d, (int(W * .70), fy - H * .30), '5.01 km', 84, INK, 'Black', anchor='ms')
    text(d, (int(W * .30), fy + 70), '1번째', 34, INK[:3] + (190,), 'Bold', anchor='ms')
    text(d, (int(W * .70), fy + 70), '30번째', 34, INK, 'Bold', anchor='ms')
    return img


def t9_race():
    img = cover(os.path.join(PHOTO, 'photo-2.jpg'), (W, H))
    d = ImageDraw.Draw(img)
    x, y = 76, int(H * .16)
    text(d, (x, y + 40), '2027 서울 봄 10K', 46, WHITE, 'Bold')
    route(img, (x + 6, y + 80, x + 420, y + 170), WHITE, 7, pts=LOOP)
    w = text(d, (x, y + 320), '58:41', 150, WHITE, 'Black', spacing=-3)
    text(d, (x, y + 380), '10.02 km · 5\'51"/km', 42, WHITE, 'Bold')
    text(d, (x, y + 430), '4.11 일 · 40번째 러닝', 31, WHITE, 'Medium')
    text(d, (x, y + 472), 'runee', 25, WHITE[:3] + (190,), 'Bold')
    return img


def t11_month():
    img = bg(PAPER)
    d = ImageDraw.Draw(img)
    text(d, (76, int(H * .178)), '11월의 길', 56, INK, 'Bold')
    text(d, (76, int(H * .206)), '열두 번 · 61.3 km', 34, INK[:3] + (190,), 'Medium')
    text(d, (W - 76, int(H * .171)), 'runee', 28, INK[:3] + (170,), 'Bold', anchor='rs')
    import random
    rnd = random.Random(3)
    for r in range(4):
        for c in range(3):
            x0 = 90 + c * 310; y0 = int(H * .25) + r * 215
            pts = ROUTE if rnd.random() < .5 else LOOP
            if rnd.random() < .5:
                pts = [(1 - p[0], p[1]) for p in pts]
            route(img, (x0, y0, x0 + 230, y0 + 150), INK, 6, pts=pts, dot=TEAL if (r, c) == (3, 2) else None, fade=False)
    paste_foot(img, sprite('whole/w-3-run.webp', H * .14), 930, int(H * .25) + 3 * 215 + 150)
    return img


def sheet(items, name, cols=None, th=640, cap_h=110, title=None):
    cols = cols or len(items)
    ims = [(Image.open(os.path.join(OUT, f)).convert('RGB'), cap) for f, cap in items]
    cells = []
    for im, cap in ims:
        w = round(im.width * th / im.height)
        cells.append((im.resize((w, th), Image.LANCZOS), cap))
    rows = [cells[i:i + cols] for i in range(0, len(cells), cols)]
    gap = 36
    width = max(sum(c[0].width for c in row) + gap * (len(row) + 1) for row in rows)
    top = 90 if title else 20
    out = Image.new('RGB', (width, top + len(rows) * (th + cap_h + gap)), (238, 238, 234))
    d = ImageDraw.Draw(out)
    if title:
        text(d, (gap, 62), title, 40, INK, 'Bold')
    y = top
    for row in rows:
        x = gap
        for im, cap in row:
            out.paste(im, (x, y))
            for k, line in enumerate(cap.split('\n')):
                text(d, (x, y + th + 34 + k * 32), line, 24 if k else 27, INK if k == 0 else (90, 90, 90), 'Bold' if k == 0 else 'Medium')
            x += im.width + gap
        y += th + cap_h + gap
    out.save(os.path.join(OUT, name), optimize=True)


if __name__ == '__main__':
    P6 = "6'02\"/km"
    save(t1(backing=70), '01-사진락업-노을.png')
    save(t1('photo-2.jpg', WHITE, (300, 290), wpx=440, pts=LOOP, pet=None, dist='3.01', sub='20:04', line3='11.27 금 · 4번째 러닝'), '01-사진락업-신발사진.png')
    save(t1('photo-3.jpg', WHITE, (76, 290), dist='10.09', sub='59:31', line3='11.27 금 · 31번째 러닝'), '01-사진락업-밤길.png')
    g = t1(backing=70); guides(g); save(g, '01-사진락업-안전구역.png')
    save(t2(), '02-지나감-밤.png')
    save(t2(PAPER, INK), '02-지나감-낮.png')
    save(t2(NAVY, WHITE, sil=WHITE, pet=None), '02-지나감-실루엣.png')
    save(t2(NAVY, WHITE, runner_h=.14, pet=None), '02-지나감-작게.png')
    save(t2(PAPER, INK, runner='whole/m-3-run.webp', dist='10.09', sub='59:31 · ' + P6.replace('6', '5', 1).replace('02', '54'), title='토요일 아침 10k', date='11.28 토 · 31번째 러닝', pet=None), '02-지나감-남성-10k.png')
    save(t2(NAVY, WHITE, dist='680', unit='m', sub='4:00', title='금요일 저녁', date='11.27 금 · 2번째 러닝', pts=None, pet=None), '02-지나감-짧은길.png')
    g = t2(); guides(g); save(g, '02-지나감-안전구역.png')
    save(t3(), '03-길-낮.png')
    save(t3(True, pet=False), '03-길-밤.png')
    save(t4(), '04-증명-4x5.png', (720, 900))
    save(t5(), '05-투명락업스티커.png', (720, 900))
    save(t7_week(), '07-한주.png')
    save(t8_then_now(), '08-전과지금.png')
    save(t9_race(), '09-대회.png')
    save(t2(NAVY, WHITE, title='토요일 아침 같이 10k', date='11.28 토 · 민수와', dist='10.09', sub='59:31', pet=None, runner2='whole/m-3-run.webp', runner_h=.30), '10-둘이.png')
    save(t11_month(), '11-한달의길.png')
    sheet([('01-사진락업-노을.png', '1 사진 락업\n사진 고른 날의 기본'), ('02-지나감-밤.png', '2 지나감\n사진 없는 날의 첫 시안'), ('03-길-낮.png', '3 길\n길 모양이 자랑인 날'), ('04-증명-4x5.png', '4 기록 크게 (4:5)\n단톡·챌린지에 내는 한 장'), ('05-투명락업스티커.png', '5 투명 락업 스티커\n내 사진·영상 위에 얹기')], '00-견줌판-출시전-다섯.png', title='출시 전에 만들 다섯 가지 (배치 그림)')
    sheet([('02-지나감-밤.png', '크게 (키 34%)\n시험할 첫 시안'), ('02-지나감-작게.png', '보통 (키 14%)\n시험할 비교안'), ('02-지나감-실루엣.png', '실루엣\n한 번 톡'), ('02-지나감-낮.png', '낮 바탕\n'), ('02-지나감-남성-10k.png', '남성 러너 · 10k\n펫 끔, 페이스 켬'), ('02-지나감-짧은길.png', '680 m\n길이 다 가려진 날: 선 없음')], '00-견줌판-지나감-변주.png', title='판 2 지나감: 러너 세기와 변주')
    sheet([('07-한주.png', '6 한 주\n출시 뒤'), ('08-전과지금.png', '7 전과 지금\n출시 뒤'), ('09-대회.png', '8 대회\n출시 뒤'), ('10-둘이.png', '9 둘이·크루\n출시 뒤'), ('11-한달의길.png', '10 한 달의 길\n출시 뒤')], '00-견줌판-나중-다섯.png', title='같은 뼈대에 얹는 나중 판')
    print('ok')
