# 옷 28벌을 같은 인물로 나란히 세운 비교판 (2026-11-26 본기지 종합 검토용)
#   python art/아이템기획/종합검토/lineup.py
# 결과: 종합검토/나란히-<인물>-<단계>-<자세>.jpg, 종합검토/카드크기.jpg
import os, sys, json, io
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
BODY = os.path.join(ROOT, 'art', '전신')
OUT = os.path.dirname(os.path.abspath(__file__))
FONT = 'C:/Windows/Fonts/malgunbd.ttf'

# (번호, 키, 폴더, 이름, A10 점수 또는 '-')
KITS = [
    ('basic', None, '기본 반팔', 27), ('jacket', '재킷', '높은 깃 재킷', 34), ('race', '레이스', '레이스 킷', 31),
    ('halfzip', '하프집', '넥워머 하프집', 36), ('wind', '바람막이', '봄 바람막이(옛)', 36), ('vest', '베스트', '러닝 베스트', 41),
    ('hoodie', '후디', '러닝 후디', 41),
    ('winter-ivory', '겨울아이보리', '겨울 아이보리', 96), ('wave-crew', '웨이브크루-무늬', '웨이브 크루 티', 86),
    ('charcoal-sage', '차콜세이지', '차콜 세이지', 86), ('all-black', '올블랙', '올블랙 프리미엄', 84),
    ('sand-anorak', '샌드아노락', '샌드 아노락', 81), ('blackgold-race', '블랙골드', '풀코스 블랙골드', 81),
    ('oat-mono', '오트밀', '오트밀 모노톤', 79), ('ringer-80s', '링거', '80s 링거', 77), ('moss-fleece', '모스플리스', '모스 플리스', 74),
    ('maple-zip', '단풍하프집', '단풍 하프집', 74), ('white-shell', '테크셸', '화이트 테크 셸', 69), ('pb-coral', 'PB코랄', 'PB 코랄', 69),
    ('cobalt-lime', '코발트라임', '코발트 라임', 66), ('mocha-set', '모카세트', '모카 세트', 64), ('cherry-jacket', '벚꽃재킷', '벚꽃 재킷', 60),
    ('vintage-marathon', '빈티지마라톤', '빈티지 마라톤', 57), ('terracotta-trail', '테라코타', '테라코타 트레일', 51),
    ('neon-black', '네온블랙', '네온 블랙', 49), ('half-blue', '하프블루', '하프 블루', 49), ('wind2', '바람막이', '봄 바람막이(새)', 47),
    ('coral-plum', '코랄퍼플', '코랄 퍼플', 47),
]


def find(key, folder, pid):
    if folder is None:
        p = os.path.join(BODY, '원본-32', pid + '.png')
        return p if os.path.exists(p) else None
    for sub in ('앱용-피부고침', '앱용'):
        p = os.path.join(BODY, folder, sub, f'{pid}-{key}.webp')
        if os.path.exists(p):
            return p
    return None


def cut_green(im):
    """원본-32는 초록 바탕이라 대충 걷어 낸다(비교판 용도)."""
    im = im.convert('RGBA')
    px = im.load()
    w, h = im.size
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if g > 120 and g > r * 1.5 and g > b * 1.5:
                px[x, y] = (r, g, b, 0)
    return im


def cell(key, folder, name, score, pid, ch, num):
    cw = int(ch * 0.58)
    c = Image.new('RGB', (cw, ch + 46), (222, 226, 232))
    p = find(key, folder, pid)
    d = ImageDraw.Draw(c)
    if p:
        im = Image.open(p)
        im = cut_green(im) if folder is None else im.convert('RGBA')
        bb = im.getbbox()
        if bb:
            im = im.crop(bb)
        s = min((cw - 8) / im.width, (ch - 8) / im.height)
        im = im.resize((max(1, int(im.width * s)), max(1, int(im.height * s))), Image.LANCZOS)
        c.paste(im, ((cw - im.width) // 2, ch - im.height - 2), im)
    else:
        d.text((8, ch // 2), '그림 없음', fill=(160, 0, 0), font=ImageFont.truetype(FONT, 16))
    f = ImageFont.truetype(FONT, 15)
    d.rectangle([0, ch, cw, ch + 46], fill=(40, 44, 54))
    d.text((6, ch + 3), f'{num}. {name}', fill=(255, 255, 255), font=f)
    d.text((6, ch + 24), f'{key} · A10 {score}', fill=(190, 200, 215), font=ImageFont.truetype(FONT, 12))
    return c


def board(pid, ch=430, cols=7, out=None):
    cells = [cell(k, fo, n, s, pid, ch, i + 1) for i, (k, fo, n, s) in enumerate(KITS)]
    cw, chh = cells[0].size
    rows = (len(cells) + cols - 1) // cols
    b = Image.new('RGB', (cols * cw + (cols + 1) * 6, rows * chh + (rows + 1) * 6), (255, 255, 255))
    for i, c in enumerate(cells):
        b.paste(c, (6 + (i % cols) * (cw + 6), 6 + (i // cols) * (chh + 6)))
    out = out or os.path.join(OUT, f'나란히-{pid}.jpg')
    b.save(out, quality=88)
    print(out, b.size)


def cards(pid, out):
    """인증 카드·옷장 목록 크기(높이 110px)로 줄여 한 줄에 14벌씩."""
    ch = 110
    ims = []
    for i, (k, fo, n, s) in enumerate(KITS):
        p = find(k, fo, pid)
        c = Image.new('RGB', (72, ch + 16), (222, 226, 232))
        if p:
            im = Image.open(p)
            im = cut_green(im) if fo is None else im.convert('RGBA')
            bb = im.getbbox()
            im = im.crop(bb) if bb else im
            sc = min(68 / im.width, (ch - 4) / im.height)
            im = im.resize((max(1, int(im.width * sc)), max(1, int(im.height * sc))), Image.LANCZOS)
            c.paste(im, ((72 - im.width) // 2, ch - im.height), im)
        ImageDraw.Draw(c).text((3, ch + 1), str(i + 1), fill=(40, 44, 54), font=ImageFont.truetype(FONT, 11))
        ims.append(c)
    cols = 14
    rows = (len(ims) + cols - 1) // cols
    b = Image.new('RGB', (cols * 76 + 4, rows * (ch + 20) + 4), (255, 255, 255))
    for i, c in enumerate(ims):
        b.paste(c, (4 + (i % cols) * 76, 4 + (i // cols) * (ch + 20)))
    b.save(out, quality=92)
    print(out, b.size)


if __name__ == '__main__':
    for pid in ('f-round-bob-3-stand', 'f-round-bob-3-run', 'slim-short-up-5-stand', 'round-buzz-1-stand', 'f-slim-long-straight-2-run'):
        board(pid)
    cards('f-round-bob-3-stand', os.path.join(OUT, '카드크기.jpg'))
