# -*- coding: utf-8 -*-
"""달리기 동작 두 방식 견주기 GIF (2026-11-19 게임·캐릭터 방).

python art/캐릭터만들기/도구/motion_gif.py   → art/캐릭터만들기/동작시험/비교-96.gif, 비교-130.gif, 비교-240.gif
  왼쪽 = 방식 ① 움직임 컷 8장, 오른쪽 = 방식 ② 조각 움직이기(한 장을 관절별로 잘라 코드로 돌림)
  위 줄 = 지도 위(인증), 아래 줄 = 경주 화면(옆에서 보기, 배경이 흐름)
조립은 app/character/assemble.js와 같은 계산(색 바꾸기 없음, 기본 색)을 파이썬으로 옮긴 것이다.
"""
import json, math
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[3]
AS = ROOT / 'app' / 'assets' / 'character'
OUT = ROOT / 'art' / '캐릭터만들기' / '동작시험'
P = json.loads((ROOT / 'app' / 'character' / 'parts.json').read_text(encoding='utf-8'))
HAIR = 'short-up'
FACE_TARGET, HEAD_FIX, NECK_SINK, PAD_TOP, PAD_SIDE = 158, 0.9, 0.012, 0.2, 0.16
SX, SY = 0.98, 1.01      # round 3단계 보조 표현


def assemble(bid):
    B, H = P['bodies'][bid], P['heads'][HAIR]
    body = Image.open(AS / 'body' / f'{bid}.webp').convert('RGBA')
    head = Image.open(AS / 'head' / f'{HAIR}.webp').convert('RGBA')
    hm = np.asarray(Image.open(AS / 'head' / f'{HAIR}-mask.webp').convert('RGB'))[..., 0]
    W, Hh = B['w'], B['h']
    padT, padS = round(Hh * PAD_TOP), round(W * PAD_SIDE)
    out = Image.new('RGBA', (W + padS * 2, Hh + padT))
    cx = B['collar'][0]
    tx = lambda x: padS + cx + (x - cx) * SX
    ty = lambda y: padT + Hh - (Hh - y) * SY
    bw, bh = round(W * SX), round(Hh * SY)
    out.alpha_composite(body.resize((bw, bh), Image.LANCZOS), (round(tx(0)), round(ty(0))))
    s = FACE_TARGET / H['faceW'] * HEAD_FIX
    hx, hy = tx(cx) - H['neck'][0] * s, ty(B['collar'][1]) + Hh * NECK_SINK - H['neck'][1] * s
    hs = head.resize((round(H['w'] * s), round(H['h'] * s)), Image.LANCZOS)
    out.alpha_composite(hs, (round(hx), round(hy)))
    col = Image.open(AS / 'body' / f'{bid}-collar.webp').convert('RGBA')
    cp = B['collarPart']
    out.alpha_composite(col.resize((max(1, round(col.width * SX)), max(1, round(col.height * SY))), Image.LANCZOS), (round(tx(cp['x'])), round(ty(cp['y']))))
    hair = head.copy(); a = np.asarray(hair).copy(); a[..., 3] = (a[..., 3].astype(int) * hm // 255).astype(np.uint8)
    out.alpha_composite(Image.fromarray(a).resize(hs.size, Image.LANCZOS), (round(hx), round(hy)))
    return out


# ---------- 방식 ②: 조각 움직이기 ----------
# 뼈(조립 그림 좌표, round-3-run 기준): 이름 → (관절, 끝, 부모, 그리는 순서)
def bones_for(img):
    padS = round(601 * PAD_SIDE); padT = 180
    o = lambda x, y: (x + padS, y + padT)
    return {
        'arm_b_up': (o(215, 300), o(160, 400), None, 0), 'arm_b_lo': (o(160, 400), o(150, 470), 'arm_b_up', 1),
        'leg_b_up': (o(250, 560), o(205, 650), None, 2), 'leg_b_lo': (o(205, 650), o(40, 720), 'leg_b_up', 3),
        'torso': (o(300, 300), o(300, 560), None, 4),
        'leg_f_up': (o(330, 560), o(420, 690), None, 5), 'leg_f_lo': (o(420, 690), o(520, 840), 'leg_f_up', 6),
        'arm_f_up': (o(390, 330), o(420, 405), None, 7), 'arm_f_lo': (o(420, 405), o(510, 415), 'arm_f_up', 8),
    }


def seg_dist(px, py, a, b):
    ax, ay = a; bx, by = b
    vx, vy = bx - ax, by - ay
    t = np.clip(((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy), 0, 1)
    return np.hypot(px - (ax + t * vx), py - (ay + t * vy))


def puppet_frames(img, n=8):
    a = np.asarray(img)
    h, w = a.shape[:2]
    bones = bones_for(img)
    yy, xx = np.mgrid[0:h, 0:w]
    names = list(bones)
    d = np.stack([seg_dist(xx, yy, bones[k][0], bones[k][1]) for k in names])
    d[names.index('torso')] *= 0.75                      # 몸통·머리 쪽으로 조금 더 넓게
    head_zone = yy < bones['torso'][0][1]
    own = np.argmin(d, 0)
    own[head_zone & (np.abs(xx - bones['torso'][0][0]) < 150)] = names.index('torso')
    # 옷(흰 상의·남색 반바지)은 몸통에 붙인다: 천이 찢어져 보이지 않게(조각 방식의 흔한 처리)
    rgb = a[..., :3].astype(int); mx, mn = rgb.max(2), rgb.min(2)
    cloth = (a[..., 3] > 100) & (((mn > 175) & (mx - mn < 40)) | ((rgb[..., 2] > rgb[..., 0] + 15) & (rgb.mean(2) < 110)))
    cloth &= (yy < bones['leg_f_up'][0][1] + 70) & (np.abs(xx - bones['torso'][0][0]) < 150)
    own[cloth] = names.index('torso')
    pieces = {}
    for i, k in enumerate(names):
        m = (own == i)
        m = np.asarray(Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5))) > 0   # 이음새가 벌어지지 않게 조금 겹친다
        p = a.copy(); p[..., 3] = p[..., 3] * m
        pieces[k] = Image.fromarray(p)
    frames = []
    for f in range(n):
        t = f / n * 2 * math.pi
        ang = {   # 도(degree). 앞다리·뒷다리, 팔은 반대로
            'leg_f_up': 28 * math.sin(t) - 8, 'leg_f_lo': 22 * max(0, -math.sin(t + .6)) + 6,
            'leg_b_up': -28 * math.sin(t) - 8, 'leg_b_lo': 22 * max(0, math.sin(t + .6)) + 6,
            'arm_f_up': -24 * math.sin(t), 'arm_f_lo': 0, 'arm_b_up': 24 * math.sin(t), 'arm_b_lo': 0, 'torso': 0}
        bob = -abs(math.sin(t)) * 14
        canvas = Image.new('RGBA', (w, h))
        world = {}
        for k in sorted(names, key=lambda k: bones[k][3]):
            j, e, parent, _ = bones[k]
            # 부모의 회전을 이어받는다
            rot = ang[k] + (ang[parent] if parent else 0)
            jx, jy = j
            if parent:
                pj = bones[parent][0]; pr = math.radians(ang[parent])
                dx, dy = jx - pj[0], jy - pj[1]
                jx = pj[0] + dx * math.cos(pr) - dy * math.sin(pr); jy = pj[1] + dx * math.sin(pr) + dy * math.cos(pr)
            # 조각을 원래 관절 기준으로 돌린 뒤 새 관절 위치로
            piece = pieces[k].rotate(-rot, center=j, resample=Image.BICUBIC)
            canvas.alpha_composite(piece, (round(jx - j[0]), round(jy - j[1] + bob)))
        frames.append(canvas)
    return frames


# ---------- 배경 ----------
def map_bg(w, h, k):
    bg = Image.new('RGB', (w, h), (236, 231, 214))
    d = ImageDraw.Draw(bg)
    for i in range(-2, 6):
        d.line([(i * w // 4 - k % (w // 4), 0), (i * w // 4 + w // 3 - k % (w // 4), h)], fill=(255, 255, 255), width=max(3, h // 20))
    d.rectangle([w * .55, h * .1, w * .9, h * .35], fill=(196, 222, 176))
    d.line([(0, h * .78), (w, h * .62)], fill=(255, 122, 69), width=max(3, h // 22))
    return bg


def race_bg(w, h, k):
    bg = Image.new('RGB', (w, h), (255, 220, 190))
    d = ImageDraw.Draw(bg)
    for i in range(-1, 4):   # 먼 언덕
        x = i * w * .6 - (k * .3) % (w * .6)
        d.ellipse([x, h * .45, x + w * .7, h * 1.1], fill=(178, 205, 170))
    for i in range(-1, 8):   # 가로수
        x = i * w * .3 - (k * .7) % (w * .3)
        d.rectangle([x + w * .06, h * .5, x + w * .075, h * .78], fill=(140, 100, 70))
        d.ellipse([x + w * .02, h * .38, x + w * .12, h * .58], fill=(110, 170, 110))
    d.rectangle([0, h * .8, w, h], fill=(206, 170, 130))
    for i in range(-1, 12):  # 길 금
        x = i * w * .15 - (k * 1.6) % (w * .15)
        d.line([(x, h * .9), (x + w * .06, h * .9)], fill=(240, 220, 190), width=max(2, h // 60))
    return bg


def fit(f, hgt):
    bb = f.getbbox()
    return f.resize((max(1, round(f.width * hgt / f.height)), hgt), Image.LANCZOS)


def make(hgt, A, B, dogA, dogB):
    cw, ch = int(hgt * 1.9), int(hgt * 1.35)
    frames = []
    for i in range(16):
        canvas = Image.new('RGB', (cw * 2 + 6, ch * 2 + 6), (40, 40, 40))
        for col, (seq, dogs) in enumerate(((A, dogA), (B, dogB))):
            for row, bgf in enumerate((map_bg, race_bg)):
                bg = bgf(cw, ch, i * hgt * .09)
                f = seq[i % len(seq)]
                y0 = int(ch * .92) - f.height if row else int(ch * .8) - f.height
                dg = dogs[i % len(dogs)]
                bg.paste(dg, (int(cw * .12), y0 + f.height - dg.height), dg)
                bg.paste(f, (int(cw * .38), y0), f)
                canvas.paste(bg, (col * (cw + 6), row * (ch + 6)))
        frames.append(canvas)
    path = OUT / f'비교-{hgt}.gif'
    frames[0].save(path, save_all=True, append_images=frames[1:], duration=85, loop=0, optimize=True)
    return path


def dog_puppet(img, n=8):
    """강아지 ②: 한 장을 몸통·앞다리·뒷다리로 나눠 다리를 앞뒤로 흔들고 몸을 튕긴다."""
    w, h = img.size
    a = np.asarray(img)
    legs_y = int(h * .7)
    out = []
    for f in range(n):
        t = f / n * 2 * math.pi
        c = Image.new('RGBA', (w, h + 10))
        top = a.copy(); top[legs_y:, :, 3] = 0
        fr = a.copy(); fr[:legs_y, :, 3] = 0; fr[:, : w // 2, 3] = 0
        bk = a.copy(); bk[:legs_y, :, 3] = 0; bk[:, w // 2:, 3] = 0
        bob = round(abs(math.sin(t)) * 6)
        for part, ang, cx in ((bk, -25 * math.sin(t), w * .3), (fr, 25 * math.sin(t), w * .7)):
            c.alpha_composite(Image.fromarray(part).rotate(ang, center=(cx, legs_y), resample=Image.BICUBIC), (0, 10 - bob))
        c.alpha_composite(Image.fromarray(top), (0, 10 - bob))
        out.append(c)
    return out


def main():
    A_full = [assemble(f'round-3-run@{i}') for i in range(1, 9)]
    base = assemble('round-3-run')
    B_full = puppet_frames(base)
    dogA_full = [Image.open(AS / 'pet' / f'pet-dog-adult-run-{i}.webp').convert('RGBA') for i in range(1, 9)]
    dog = Image.open(ROOT / 'app' / 'assets' / 'items' / 'pet-dog.png').convert('RGBA')
    dog = dog.transpose(Image.FLIP_LEFT_RIGHT) if False else dog
    dogB_full = dog_puppet(dog.crop(dog.getbbox()))
    sizes = []
    for hgt in (96, 130, 240):
        A = [fit(f, hgt) for f in A_full]; B = [fit(f, hgt) for f in B_full]
        dh = round(hgt * .34)
        dA = [fit(f, dh) for f in dogA_full]; dB = [fit(f, dh) for f in dogB_full]
        p = make(hgt, A, B, dA, dB); sizes.append((p.name, p.stat().st_size))
    # 조각 나누기 확인용 한 장
    strip = Image.new('RGBA', (base.width * 4, base.height), (120, 160, 140, 255))
    for i, f in enumerate(B_full[::2]): strip.alpha_composite(f, (i * base.width, 0))
    strip.convert('RGB').resize((strip.width // 3, strip.height // 3)).save(OUT / '방식2-컷.png')
    print(sizes)


if __name__ == '__main__':
    main()
