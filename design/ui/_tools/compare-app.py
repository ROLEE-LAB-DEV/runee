# 시안과 실제 앱 캡처를 나란히 놓는다 → design/ui/실제앱/비교-*.png
# 실행: python design/ui/_tools/compare-app.py   (캡처: 시안/캡처/, 실제앱/캡처/390/)
import os
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
MOCK = os.path.join(ROOT, 'design', 'ui', '시안', '캡처')
APP = os.path.join(ROOT, 'design', 'ui', '실제앱', '캡처', '390')
OUT = os.path.join(ROOT, 'design', 'ui', '실제앱')
FB = r'C:\Windows\Fonts\malgunbd.ttf'
BG, INK = (236, 228, 220), (27, 29, 46)

SETS = {
    '처음설정': [('시안 1a 외관', MOCK, '01a-캐릭터만들기-외관'), ('실제 02 헤어', APP, '02-처음설정-헤어'), ('시안 1b 체형', MOCK, '01b-캐릭터만들기-체형'), ('실제 05 체형', APP, '05-처음설정-체형'), ('실제 01 소개', APP, '01-처음설정-소개')],
    '홈': [('시안 2 홈', MOCK, '02-홈'), ('실제 10 처음', APP, '10-홈-처음'), ('실제 60 몇 주', APP, '60-홈-몇주')],
    '훈련-성장': [('시안 3 훈련', MOCK, '03-오늘의훈련'), ('실제 22 지도', APP, '22-달리기-지도'), ('시안 4 성장 순간', MOCK, '04-성장순간'), ('실제 24 성장 반영', APP, '24-달리기-성장반영')],
    '인증': [('시안 5 인증', MOCK, '05-미니맵인증'), ('실제 25 인증', APP, '25-인증-만들기'), ('실제 26 미리보기', APP, '26-인증-아래'), ('시안 공유 9:16', MOCK, '공유그림-9x16')],
    '대결': [('시안 6a 출전', MOCK, '06a-대결-출전'), ('실제 42 출전', APP, '42-대결-출전'), ('시안 6b 관전', MOCK, '06b-대결-관전'), ('실제 44 관전', APP, '44-대결-관전'), ('시안 6c 결과', MOCK, '06c-대결-결과'), ('실제 45 결과', APP, '45-대결-결과')],
    '캐릭터': [('시안 7a 꾸미기', MOCK, '07a-꾸미기'), ('실제 32 꾸미기', APP, '32-캐릭터-꾸미기'), ('실제 30 성장', APP, '30-캐릭터-성장'), ('실제 63 몇 주', APP, '63-꾸미기-몇주')],
    '대회': [('시안 8a 대회', MOCK, '08a-대회'), ('실제 40 대회', APP, '40-대회-목록'), ('시안 8b 기록 대회', MOCK, '08b-기록대회'), ('실제 41 기록 대회', APP, '41-대회-기록대회')],
}


def phone(path, w=320, h=692):
    im = Image.open(path).convert('RGB')
    im = im.resize((w, round(im.height * w / im.width)), Image.LANCZOS).crop((0, 0, w, h))
    m = Image.new('L', im.size, 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, im.width - 1, im.height - 1), radius=28, fill=255)
    out = Image.new('RGBA', im.size)
    out.paste(im, (0, 0), m)
    return out


for key, items in SETS.items():
    pw, ph, gx = 320, 692, 34
    W = len(items) * (pw + gx) + gx
    H = 110 + ph + 40
    c = Image.new('RGBA', (W, H), BG + (255,))
    d = ImageDraw.Draw(c)
    d.text((gx, 26), f'시안 ↔ 실제 앱 · {key}', font=ImageFont.truetype(FB, 34), fill=INK)
    for i, (label, base, name) in enumerate(items):
        x = gx + i * (pw + gx)
        p = os.path.join(base, name + '.png')
        col = (230, 90, 50) if label.startswith('시안') else (60, 64, 100)
        d.text((x + 2, 76), label, font=ImageFont.truetype(FB, 20), fill=col)
        if not os.path.exists(p):
            d.text((x, 120), '캡처 없음', font=ImageFont.truetype(FB, 20), fill=INK)
            continue
        ph_img = phone(p, pw, ph if not name.startswith('공유') else round(pw * 16 / 9))
        sh = Image.new('RGBA', (pw + 40, ph_img.height + 40), (0, 0, 0, 0))
        ImageDraw.Draw(sh).rounded_rectangle((20, 26, pw + 20, ph_img.height + 20), radius=28, fill=(80, 45, 20, 45))
        c.alpha_composite(sh.filter(ImageFilter.GaussianBlur(10)), (x - 20, 110 - 20))
        c.alpha_composite(ph_img, (x, 110))
    c.convert('RGB').save(os.path.join(OUT, f'비교-{key}.png'), optimize=True)
    print('ok', key)
