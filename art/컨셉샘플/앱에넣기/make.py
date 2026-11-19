# -*- coding: utf-8 -*-
"""셋째 걸음: 후보 그림체를 '앱에 넣어 본 모습'으로 만든다(앱 코드·앱 그림은 건드리지 않는다).

1) 견본 그림에서 캐릭터를 오려 조각/에 둔다
2) 디자인 방 시안 HTML(design/ui/시안/)을 화면/에 복사하면서 캐릭터 그림 경로만 후보 조각으로 바꾼다
3) 헤드리스 크롬으로 캡처(확장 끔, 임시 프로필은 끝나면 지움) → <후보>-홈·몸고르기·지도·인증.png
4) 성장·꾸미기 화면은 파이썬으로 합성
5) 앱에넣기-한눈에.png 와 장면별 모음
쓰는 법: 프로젝트 맨 위에서  python art/컨셉샘플/앱에넣기/make.py
"""
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[3]
HERE = Path(__file__).parent
CS = ROOT / 'art' / '컨셉샘플'
MAT = HERE / '재료'
CUT = HERE / '조각'
SCR = HERE / '화면'
SIAN = ROOT / 'design' / 'ui' / '시안'
sys.path.insert(0, str(ROOT / 'art' / '캐릭터만들기' / '도구'))
from bg import remove_bg_body  # noqa: E402

FB = 'C:/Windows/Fonts/malgunbd.ttf'
CANDS = {
    'S4':  dict(name='한국 이모티콘(어른)', stand=CS / 'S4-어른.png', fat=MAT / 'S4-어른-살찐쪽-신호.png', slim=MAT / 'S4-어른-마른쪽-신호.png', run=CS / 'S4-달리기.png', dress=MAT / 'S4-꾸미기.png'),
    'S25': dict(name='스티커 캐릭터', stand=CS / 'S25-기준.png', fat=CS / 'S25-살찐쪽-신호.png', slim=CS / 'S25-마른쪽-신호.png', run=CS / 'S25-달리기.png', dress=MAT / 'S25-꾸미기.png'),
    'S12': dict(name='사실감 뺀 3D(어른)', stand=CS / 'S12-어른.png', fat=MAT / 'S12-어른-살찐쪽-신호.png', slim=MAT / 'S12-어른-마른쪽-신호.png', run=CS / 'S12-달리기.png', dress=MAT / 'S12-꾸미기.png'),
    'S1':  dict(name='미국 TV 카툰', stand=CS / 'S1-기준.png', fat=CS / 'S1-살찐쪽-신호.png', slim=CS / 'S1-마른쪽-신호.png', run=CS / 'S1-달리기.png', dress=MAT / 'S1-꾸미기.png'),
    'S3':  dict(name='애니 SD(어른)', stand=CS / 'S3-어른.png', fat=MAT / 'S3-어른-살찐쪽-신호.png', slim=MAT / 'S3-어른-마른쪽-신호.png', run=CS / 'S3-달리기.png', dress=MAT / 'S3-꾸미기.png'),
}
SCENES = ['홈', '몸고르기', '성장', '지도', '인증', '꾸미기']


# ---------- 1. 조각 ----------
def split_cut(path, n, i, tag):
    out = CUT / f'{tag}.png'
    if out.exists():
        return Image.open(out)
    im = Image.open(path).convert('RGB')
    w = im.width // n
    tmp = CUT / f'_tmp_{tag}.png'
    im.crop((i * w, 0, (i + 1) * w, im.height)).save(tmp)
    c = remove_bg_body(tmp)
    tmp.unlink()
    c.save(out)
    return c


def make_cuts(c, d):
    split_cut(d['stand'], 2, 1, f'{c}-stand')            # 오른쪽 인물 B
    st = split_cut(d['stand'], 2, 0, f'{c}-standA')      # 왼쪽 인물 A
    for who in ('stand', 'standA'):
        im = Image.open(CUT / f'{c}-{who}.png')
        p = im.crop((0, 0, im.width, int(im.height * 0.42)))
        p.save(CUT / f'{c}-{who}-portrait.png')
    for k in (0, 1, 2):
        split_cut(d['fat'], 3, k, f'{c}-fat{2 * k + 1}')
        split_cut(d['slim'], 3, k, f'{c}-slim{2 * k + 1}')
        split_cut(d['dress'], 3, k, f'{c}-dress{k + 1}')
    out = CUT / f'{c}-run.png'
    if not out.exists():
        remove_bg_body(d['run']).save(out)


# ---------- 2. 화면 HTML ----------
def fix_paths(html):
    html = html.replace('../../../app/', '../../../../app/')
    for f in ('시안.css', 'onboarding.css', 'share-card.css', './시안.js', 'img/'):
        name = f.replace('./', '')
        html = re.sub(r'(href|src)="' + re.escape(f), lambda m: f'{m.group(1)}="../../../../design/ui/시안/{name}', html)
    html = html.replace("from './시안.js'", "from '../../../../design/ui/시안/시안.js'")
    html = re.sub(r'href="(0[0-9a-z\-가-힣]+\.html)"', r'href="#"', html)
    return html


def write_screens(c):
    cut = f'../조각/{c}'
    # 홈
    h = fix_paths((SIAN / '02-홈.html').read_text(encoding='utf-8'))
    h = h.replace('../../../../app/assets/character/preset/p03/stand.png', f'{cut}-stand.png')
    h = h.replace('../../../../app/assets/character/preset/p01/portrait-s.png', f'{cut}-standA-portrait.png')
    h = h.replace('../../../../app/assets/character/preset/p04/portrait-s.png', f'{cut}-stand-portrait.png')
    h = h.replace('../../../../app/assets/character/preset/p06/portrait-s.png', f'{cut}-standA-portrait.png')
    h = h.replace('../../../../app/assets/character/preset/p05/portrait-s.png', f'{cut}-stand-portrait.png')
    h = h.replace('</head>', '<style>.hero__char{object-fit:contain}</style></head>')
    (SCR / f'{c}-홈.html').write_text(h, encoding='utf-8')
    # 몸 고르기: 캐릭터 모듈 대신 정해진 그림
    b = fix_paths((SIAN / '01b-캐릭터만들기-체형.html').read_text(encoding='utf-8'))
    b = re.sub(r'<script type="module">.*?</script>', f'''<script>
  const put = (el, src, h) => {{ el.innerHTML = `<img src="${{src}}" style="height:${{h}}px;width:auto;display:block;margin:0 auto" alt="">`; }};
  const short = matchMedia('(max-height: 800px)').matches;
  put(document.getElementById('big'), '{cut}-fat1.png', short ? 196 : 244);
  put(document.getElementById('pathStart'), '{cut}-fat1.png', 56);
  put(document.getElementById('pathEnd'), '{cut}-fat5.png', 56);
  put(document.querySelector('[data-fig="round"]'), '{cut}-fat1.png', short ? 124 : 146);
  put(document.querySelector('[data-fig="slim"]'), '{cut}-slim1.png', short ? 124 : 146);
  window.__ready = true;
</script>''', b, flags=re.S)
    (SCR / f'{c}-몸고르기.html').write_text(b, encoding='utf-8')
    # 지도(오늘의 훈련): 달리는 캐릭터 높이 96
    m = fix_paths((SIAN / '03-오늘의훈련.html').read_text(encoding='utf-8'))
    m = m.replace('../../../../app/assets/character/preset/p03/run-s.png', f'{cut}-run.png')
    m = m.replace('</head>', '<style>.runner img{height:96px!important;width:auto}</style></head>')
    (SCR / f'{c}-지도.html').write_text(m, encoding='utf-8')
    # 인증(9:16)
    s = fix_paths((SIAN / '공유그림.html').read_text(encoding='utf-8'))
    s = s.replace('../../../../app/assets/character/preset/p03/run-s.png', f'{cut}-run.png')
    s = s.replace('../../../../app/assets/character/preset/p03/portrait-s.png', f'{cut}-stand-portrait.png')
    (SCR / f'{c}-인증.html').write_text(s, encoding='utf-8')


# ---------- 3. 캡처 ----------
CHROME = r'C:/Program Files/Google/Chrome/Application/chrome.exe'
FLAGS = ['--disable-extensions', '--disable-component-update', '--disable-background-networking', '--disable-default-apps',
         '--disable-sync', '--no-first-run', '--no-default-browser-check', '--headless=new', '--disable-gpu', '--hide-scrollbars']


def capture(url, out, w, h, scale):
    prof = HERE / '_chrome_profile'
    prof.mkdir(exist_ok=True)
    tmp = prof / 'tmp'; tmp.mkdir(exist_ok=True)
    env = dict(__import__('os').environ, TEMP=str(tmp), TMP=str(tmp))
    cmd = [CHROME, *FLAGS, f'--user-data-dir={prof}', f'--window-size={w},{h}', f'--force-device-scale-factor={scale}',
           '--virtual-time-budget=5000', f'--screenshot={out}', url]
    subprocess.run(cmd, env=env, timeout=90, capture_output=True)


# ---------- 4. 합성 화면 ----------
def phone(title, sub):
    W, H = 780, 1688
    im = Image.new('RGB', (W, H))
    top, bot = (255, 246, 236), (255, 226, 206)
    d = ImageDraw.Draw(im)
    for y in range(H):
        t = y / H
        d.line([(0, y), (W, y)], fill=tuple(int(top[i] + (bot[i] - top[i]) * t) for i in range(3)))
    d.text((48, 120), title, fill=(43, 36, 32), font=ImageFont.truetype(FB, 52))
    d.text((48, 196), sub, fill=(122, 109, 99), font=ImageFont.truetype(FB, 28))
    return im, d


def put(canvas, im, cx, bottom, h):
    t = im.resize((max(1, round(im.width * h / im.height)), h), Image.LANCZOS)
    canvas.paste(t, (int(cx - t.width / 2), int(bottom - t.height)), t)


def growth(c):
    im, d = phone('외형 단계', '달린 기록에 따라 캐릭터의 모습이 조금씩 달라져요')
    f = ImageFont.truetype(FB, 30)
    for r, kind in enumerate(('fat', 'slim')):
        y0 = 300 + r * 660
        d.rounded_rectangle((32, y0, 748, y0 + 620), 36, fill=(255, 255, 255))
        for k, st in enumerate((1, 3, 5)):
            cx = 32 + 120 + k * 238
            put(im, Image.open(CUT / f'{c}-{kind}{st}.png'), cx, y0 + 540, 470)
            d.rounded_rectangle((cx - 56, y0 + 556, cx + 56, y0 + 600), 22, fill=(255, 122, 69) if st == 5 else (240, 232, 222))
            d.text((cx - 36, y0 + 560), f'{st}단계', fill=(255, 255, 255) if st == 5 else (90, 80, 70), font=f)
    im.save(HERE / f'{c}-성장.png')


def dress(c):
    im, d = phone('꾸미기', '모자 · 다른 색 티셔츠 · 다른 신발을 입혀 봤어요')
    f = ImageFont.truetype(FB, 28)
    items = [('모자', 'acc-cap-s.png'), ('하늘색 티셔츠', 'top-2-s.png'), ('주황 러닝화', 'shoes-3-s.png')]
    d.rounded_rectangle((32, 300, 748, 1300), 36, fill=(255, 255, 255))
    for k, (label, icon) in enumerate(items):
        cx = 32 + 120 + k * 238
        put(im, Image.open(CUT / f'{c}-dress{k + 1}.png'), cx, 1120, 760)
        ic = Image.open(ROOT / 'app' / 'assets' / 'items' / icon).convert('RGBA').resize((96, 96))
        d.rounded_rectangle((cx - 60, 1150, cx + 60, 1270), 24, fill=(255, 243, 230), outline=(255, 122, 69), width=3)
        im.paste(ic, (cx - 48, 1162), ic)
        tw = d.textlength(label, font=f)
        d.text((cx - tw / 2, 1300 + 16), label, fill=(60, 50, 40), font=f)
    im.save(HERE / f'{c}-꾸미기.png')


# ---------- 5. 모음 ----------
def sheets():
    f = ImageFont.truetype(FB, 30)
    cw, chh = 300, 560
    rows = list(CANDS)
    sh = Image.new('RGB', (230 + len(SCENES) * (cw + 10), 60 + len(rows) * (chh + 14)), 'white')
    d = ImageDraw.Draw(sh)
    for j, sc in enumerate(SCENES):
        d.text((230 + j * (cw + 10) + 10, 14), sc, fill='black', font=f)
    for i, c in enumerate(rows):
        y = 60 + i * (chh + 14)
        d.text((10, y + chh // 2 - 40), c, fill='black', font=ImageFont.truetype(FB, 40))
        d.text((10, y + chh // 2 + 10), CANDS[c]['name'], fill=(90, 80, 70), font=ImageFont.truetype(FB, 22))
        for j, sc in enumerate(SCENES):
            p = HERE / f'{c}-{sc}.png'
            if p.exists():
                t = Image.open(p).convert('RGB'); t.thumbnail((cw, chh), Image.LANCZOS)
                sh.paste(t, (230 + j * (cw + 10) + (cw - t.width) // 2, y + (chh - t.height) // 2))
    sh.save(CS / '앱에넣기-한눈에.png')
    for sc in SCENES:
        s2 = Image.new('RGB', (len(rows) * (cw + 10) + 10, chh + 70), 'white'); d2 = ImageDraw.Draw(s2)
        for i, c in enumerate(rows):
            p = HERE / f'{c}-{sc}.png'
            d2.text((10 + i * (cw + 10), 10), f'{c} {CANDS[c]["name"]}', fill='black', font=ImageFont.truetype(FB, 22))
            if p.exists():
                t = Image.open(p).convert('RGB'); t.thumbnail((cw, chh), Image.LANCZOS)
                s2.paste(t, (10 + i * (cw + 10), 50))
        s2.save(CS / f'앱에넣기-{sc}.png')


if __name__ == '__main__':
    for p in (CUT, SCR):
        p.mkdir(exist_ok=True)
    only = sys.argv[1:] or list(CANDS)
    for c in only:
        make_cuts(c, CANDS[c]); write_screens(c); growth(c); dress(c); print('조각·화면', c)
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8805'], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        time.sleep(1.5)
        base = 'http://localhost:8805/art/%EC%BB%A8%EC%85%89%EC%83%98%ED%94%8C/%EC%95%B1%EC%97%90%EB%84%A3%EA%B8%B0/%ED%99%94%EB%A9%B4/'
        from urllib.parse import quote
        for c in only:
            for sc in ('홈', '몸고르기', '지도'):
                # 헤드리스 크롬은 창 폭을 390보다 넓게 잡으므로 폭 390의 틀(iframe)에 넣어 찍고 잘라 낸다
                wrap = SCR / f'_wrap-{c}-{sc}.html'
                wrap.write_text(f'<!doctype html><html><body style="margin:0;background:#fff"><iframe src="{quote(c + "-" + sc + ".html")}" style="border:0;width:390px;height:844px;display:block"></iframe></body></html>', encoding='utf-8')
                out = HERE / f'{c}-{sc}.png'
                capture(base + quote(wrap.name), str(out), 640, 844, 2)
                Image.open(out).crop((0, 0, 780, 1688)).save(out)
                wrap.unlink()
            capture(base + quote(f'{c}-인증.html'), str(HERE / f'{c}-인증.png'), 270, 480, 4)
            print('캡처', c)
    finally:
        srv.terminate()
        shutil.rmtree(HERE / '_chrome_profile', ignore_errors=True)
    sheets()
    print('끝')
