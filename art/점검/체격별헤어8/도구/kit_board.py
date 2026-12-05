# -*- coding: utf-8 -*-
"""옷 시험 견줌판 (2026-12-05 옷 차례). 프로젝트 맨 위에서:
python -I art/점검/체격별헤어8/도구/kit_board.py <옷키> <옷폴더> <그림폴더> <인물> <출력.png> [옛인물]
 줄 = 1~5단계 × 서기·달리기. 칸 = 옛 옷 그림(git HEAD의 앱 그림, 옛인물) | 새 옷 그림(<옷폴더>/<그림폴더>) | 새 인물 기본 옷(앱).
 옛 그림은 git에서 읽기만 한다(작업 폴더에 쓰지 않음)."""
import sys, io, subprocess
from PIL import Image, ImageDraw, ImageFont

FONT = 'C:/Windows/Fonts/malgunbd.ttf'
APP = 'app/assets/character/whole/'


def git_img(path):
    r = subprocess.run(['git', 'show', f'HEAD:{path}'], capture_output=True)
    return Image.open(io.BytesIO(r.stdout)).convert('RGBA') if r.returncode == 0 else None


def main():
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    kit, kdir, sub, pid, out = sys.argv[1:6]; old = sys.argv[6] if len(sys.argv) > 6 else pid
    H = 360; f = ImageFont.truetype(FONT, 18)
    cols = [f'옛 {old}', f'새 {pid} ({sub})', f'새 {pid} 기본 옷']
    cells = []
    for st in range(1, 6):
        for pose in ('stand', 'run'):
            a = git_img(f'{APP}{old}-{st}-{pose}-{kit}.webp')
            try: b = Image.open(f'art/전신/{kdir}/{sub}/{pid}-{st}-{pose}-{kit}.webp').convert('RGBA')
            except FileNotFoundError: b = None
            c = Image.open(f'{APP}{pid}-{st}-{pose}.webp').convert('RGBA')
            cells.append((f'{st}단계 {"서기" if pose == "stand" else "달리기"}', [a, b, c]))
    W = 260
    board = Image.new('RGB', (110 + W * 3 * 2, 40 + (H + 10) * 5), (236, 233, 226))
    d = ImageDraw.Draw(board)
    for k in range(2):
        for j, t in enumerate(cols): d.text((110 + k * W * 3 + j * W + 6, 8), t, font=f, fill=(40, 40, 40))
    for n, (label, ims) in enumerate(cells):
        r, k = n // 2, n % 2
        y = 40 + r * (H + 10)
        if k == 0: d.text((8, y + H // 2), f'{r + 1}단계', font=f, fill=(40, 40, 40))
        for j, im in enumerate(ims):
            x = 110 + k * W * 3 + j * W
            if im is None: d.text((x + 20, y + H // 2), '없음', font=f, fill=(160, 40, 40)); continue
            s = H / im.height; im = im.resize((max(1, round(im.width * s)), H), Image.LANCZOS)
            if im.width > W - 6: im = im.resize((W - 6, round(im.height * (W - 6) / im.width)), Image.LANCZOS)
            board.paste(im, (x + (W - im.width) // 2, y + H - im.height), im)
    board.save(out)
    print('저장', out)


if __name__ == '__main__':
    main()
