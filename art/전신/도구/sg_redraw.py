# -*- coding: utf-8 -*-
"""선글라스 렌즈 없던 141장 다시 그리기 (2줄 소품, 2026-11-25)
  python art/전신/도구/sg_redraw.py draw [모델] [강도] [id ...]   원본-32/<id>.png 에 선글라스를 더해 그림(3장씩) → 공장/소품/sunglasses-sport/다시그림/원본/<id>.png
  python art/전신/도구/sg_redraw.py build [id ...]              다시 그린 것과 원본을 견줘 앱 크기 덧그림 <id>-sunglasses-sport.webp(다시그림/앱용)와 자리 json을 만든다. app/ 는 건드리지 않는다
테 모양은 특정 제품과 다르게(둥글고 넓은 일체형이 아니라 위가 평평한 둥근 직사각 두 알)."""
import sys, os, json, shutil, subprocess, threading
import numpy as np, cv2
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from key import key
from glasses_build import fit_params
D = 'art/전신/공장/소품/sunglasses-sport/다시그림/'
OLD = D + '옛베이스/'      # 원본-32에 없는 옛 id(m-*, w-*): 앱 합성 그림(whole)을 초록 바탕에 얹은 그림. 이미 앱 틀 크기라 좌표를 그대로 쓴다
PROMPT = ('Use the image generation tool in EDIT mode on the image {src} and save the result as {out} (create the folder if needed). Draw only this one image.\n'
          'Edit request: add ONLY a pair of sporty sunglasses on the character: two rounded-rectangle lenses with a flat top edge, thin matte black frame, '
          'smoky dark grey-brown tinted lenses that clearly cover both eyes (the lenses must be filled with dark tint, not empty or clear), a slim bridge over the nose and thin arms toward the ears. '
          'The glasses sit naturally on the face at the angle of the head. Keep EVERYTHING else exactly the same: the same face, hair, body, pose, clothes, colors, light, framing, size and the flat chroma green background. '
          'No logos, no text, no numbers, nothing else added.\n'
          'Do not ask questions. In the final answer write the saved path and any visible change outside the glasses, one line each.\n')


def ids_default():
    return json.load(open('art/전신/공장/소품/sunglasses-sport/렌즈없음.json', encoding='utf-8'))


def draw(ids, model, effort):
    exe = shutil.which('codex') or 'codex'
    os.makedirs(D + '원본', exist_ok=True); os.makedirs(D + '로그', exist_ok=True)
    jobs = [i for i in ids if not os.path.exists(D + f'원본/{i}.png')]
    for n in range(0, len(jobs), 3):
        th = []
        for i in jobs[n:n + 3]:
            def one(i=i):
                lb = D + f'로그/{i}'; out = D + f'원본/{i}.png'
                p = PROMPT.format(src=(OLD + f'{i}.png') if os.path.exists(OLD + f'{i}.png') else f'art/전신/원본-32/{i}.png', out=out)
                with open(lb + '-log.txt', 'w', encoding='utf-8') as lf:
                    subprocess.run([exe, 'exec', '--ephemeral', '-m', model, '-c', f'model_reasoning_effort={effort}', '-C', os.getcwd(), '--skip-git-repo-check',
                                    '-s', 'workspace-write', '--color', 'never', '-o', lb + '-답.txt', '-'], input=p.encode('utf-8'), stdout=lf, stderr=subprocess.STDOUT)
                subprocess.run([sys.executable, 'art/전신/도구/pin_output.py', lb + '-log.txt', out], capture_output=True)
            t = threading.Thread(target=one); t.start(); th.append(t)
        for t in th: t.join()
        print('그림', n + len(th), '/', len(jobs), flush=True)


def build(ids):
    out = D + '앱용/'; os.makedirs(out, exist_ok=True)
    boxes = json.load(open(D + '자리.json')) if os.path.exists(D + '자리.json') else {}
    bad = []
    for i in ids:
        gp = D + f'원본/{i}.png'
        if not os.path.exists(gp): bad.append((i, '그림 없음')); continue
        old = os.path.exists(OLD + f'{i}.png')
        base = np.asarray(key(Image.open(OLD + f'{i}.png' if old else f'art/전신/원본-32/{i}.png')))
        gim = Image.open(gp)
        if old and abs(gim.width / gim.height - base.shape[1] / base.shape[0]) > 0.003:       # Codex가 옆에 여백을 붙인 경우 가운데를 같은 비율로 자른다
            nw = round(gim.height * base.shape[1] / base.shape[0]); l0 = (gim.width - nw) // 2; gim = gim.crop((l0, 0, l0 + nw, gim.height))
        if gim.size != (base.shape[1], base.shape[0]): gim = gim.resize((base.shape[1], base.shape[0]), Image.LANCZOS)
        gl = np.asarray(key(gim)); a = base[..., 3]
        ys, xs = np.nonzero(a > 24); top, H = ys.min(), ys.max() - ys.min()
        d = np.abs(base[..., :3].astype(int) - gl[..., :3].astype(int)).sum(-1)
        ae = cv2.erode((a > 128).astype(np.uint8), np.ones((15, 15), np.uint8)) > 0 if old else (a > 128)      # 옛 그림은 가장자리 번짐 차이를 빼려고 안쪽만 본다
        ch = (d > 90) & ae; ch[top + int(H * 0.32):] = False
        ch = cv2.morphologyEx(ch.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
        n, lab, st, _ = cv2.connectedComponentsWithStats(ch, 8)
        if n < 2: bad.append((i, '못 찾음')); continue
        big = 1 + np.argsort(-st[1:, cv2.CC_STAT_AREA])[:4]; m = np.isin(lab, big)
        yy, xx = np.nonzero(m)
        bx0, by0, bx1, by1 = xx.min(), yy.min(), xx.max() + 1, yy.max() + 1
        mx, my = int((bx1 - bx0) * 0.25) + 6, int((by1 - by0) * 0.6) + 6
        bx0, by0, bx1, by1 = max(0, bx0 - mx), max(0, by0 - my), min(base.shape[1], bx1 + mx), min(base.shape[0], by1 + my)
        patch = gl[by0:by1, bx0:bx1].astype(np.float32); h, w = patch.shape[:2]
        fe = np.zeros((h, w), np.float32); e = max(4, min(h, w) // 6); fe[e:h - e, e:w - e] = 1; fe = cv2.GaussianBlur(fe, (0, 0), e / 2)
        patch[..., 3] = patch[..., 3] * np.minimum(fe, base[by0:by1, bx0:bx1, 3] / 255.0)
        x0, y0, k, pad, oy = (0, 0, 1.0, 0, 0) if old else fit_params(a, 'run' if i.endswith('-run') else 'stand')
        ax, ay = (bx0 - x0) * k + pad, (by0 - y0) * k + oy
        aw, ah = w * k, h * k
        img = Image.fromarray(np.clip(patch, 0, 255).astype(np.uint8), 'RGBA').resize((max(1, round(aw)), max(1, round(ah))), Image.LANCZOS)
        img.save(f'{out}{i}-sunglasses-sport.webp', 'WEBP', quality=90, alpha_quality=85, method=6)
        boxes[i] = [round(ax, 1), round(ay, 1), round(aw, 1), round(ah, 1)]
        # 렌즈가 칠해졌나: 안경 조각 가운데 어두운 넓이
        dk = ((gl[by0:by1, bx0:bx1, :3].astype(int).sum(-1) < 330) & (m[by0:by1, bx0:bx1])).sum()
        if dk < 400: bad.append((i, f'어두운 넓이 {dk}'))
    json.dump(boxes, open(D + '자리.json', 'w'), separators=(',', ':'))
    json.dump(bad, open(D + '의심.json', 'w'), ensure_ascii=False)
    print('만듦', len(ids), '의심', len(bad), bad[:6])


if __name__ == '__main__':
    c = sys.argv[1]
    if c == 'draw':
        a = sys.argv[2:]; mdl = a[0] if a else 'gpt-6-luna'; eff = a[1] if len(a) > 1 else 'low'; ids = a[2:] or ids_default()
        draw(ids, mdl, eff)
    elif c == 'build': build(sys.argv[2:] or ids_default())


def amber(ids=None, tint=(200, 112, 22)):
    """호박 렌즈: 다시 그린 조각(앱 크기)을 앱 기본 그림과 견줘 달라진 곳 가운데 테(아주 어두움)가 아닌 렌즈 자리만 호박색으로 → 공장/소품/sunglasses-amber/다시그림/앱용"""
    B = json.load(open(D + '자리.json')); out = 'art/전신/공장/소품/sunglasses-amber/다시그림/앱용/'; os.makedirs(out, exist_ok=True)
    ids = ids or sorted(B)
    for i in ids:
        ap = D + f'앱용/{i}-sunglasses-sport.webp'
        if not os.path.exists(ap): continue
        g = np.asarray(Image.open(ap).convert('RGBA')).astype(np.float32); h, w = g.shape[:2]
        x, y = int(round(B[i][0])), int(round(B[i][1]))
        base = np.asarray(Image.open(f'app/assets/character/whole/{i}.webp').convert('RGBA')).astype(np.float32)[y:y + h, x:x + w, :3]
        if base.shape[:2] != (h, w): base = np.pad(base, ((0, h - base.shape[0]), (0, w - base.shape[1]), (0, 0)), mode='edge')
        d = np.abs(g[..., :3] - base).sum(-1); lum = g[..., :3].mean(-1)
        chg = ((d > 90) & (lum > 34) & (lum < 130) & (g[..., 3] > 100)).astype(np.uint8)
        chg = cv2.morphologyEx(chg, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
        m = cv2.GaussianBlur(chg.astype(np.float32), (3, 3), 0.8)[..., None] * 0.85
        sh = np.clip(lum / 62, 0.55, 1.25)[..., None]
        g[..., :3] = g[..., :3] * (1 - m) + np.array(tint, np.float32) * sh * m
        Image.fromarray(np.clip(g, 0, 255).astype(np.uint8), 'RGBA').save(f'{out}{i}-sunglasses-amber.webp', 'WEBP', quality=90, alpha_quality=85, method=6)
    print('호박', len(ids))


if __name__ == '__main__' and sys.argv[1] == 'amber': amber(sys.argv[2:] or None)
