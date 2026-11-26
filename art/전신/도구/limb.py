# -*- coding: utf-8 -*-
"""몸 소품(장갑·팔토시 등) 덧그림 시범 (2줄 소품, 2026-11-25). 몸 그림 한 장마다 Codex로 소품을 입힌 그림을 그리고, 원본과 견줘 바뀐 곳만 앱 틀(720x1080) 크기의 투명 덧그림으로 떼어 낸다.
  python art/전신/도구/limb.py draw <키> [id ...]     원본-32/<id>.png → 공장/소품/<키>/원본/<id>.png (3장씩, luna low)
  python art/전신/도구/limb.py build <키> [id ...]    덧그림 공장/소품/<키>/앱용/<id>-<키>.webp (앱 틀과 같은 크기, 0,0에 얹는다)
  python art/전신/도구/limb.py sheet <키> <옷키> <출력.jpg> <id ...>   옷 완성 그림 위에 얹어 본 모음"""
import sys, os, shutil, subprocess, threading
import numpy as np, cv2
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from key import key, FW, FH
from glasses_build import fit_params
F = 'art/전신/공장/소품/'
TXT = {
    'gloves-navy': 'thin matte navy-blue running gloves on both hands, covering the hands and the wrists with the shape of the fingers kept natural and smooth',
    'arm-sleeves-white': 'plain matte white thin running arm sleeves on both forearms, from just above the wrist up to below the elbow sleeve or to the upper arm, smooth fabric, the hands stay bare',
    'calf-sleeves-navy': 'plain matte navy-blue calf compression sleeves on both lower legs from the ankle to below the knee, the shoes and socks stay visible',
    'neck-gaiter': 'a plain matte heather-grey neck gaiter worn around the neck below the chin',
}
BOX = {'gloves-navy': (0.0, 1.0), 'arm-sleeves-white': (0.0, 1.0), 'calf-sleeves-navy': (0.0, 1.0), 'neck-gaiter': (0.0, 1.0)}


def prompt(k, i):
    return (f'Use the image generation tool in EDIT mode on the image art/전신/원본-32/{i}.png and save the result as {F}{k}/원본/{i}.png (create the folder if needed). Draw only this one image.\n'
            f'Edit request: add ONLY {TXT[k]}. Keep EVERYTHING else exactly the same: the face, hair, body shape, pose, clothes, shoes, colors, light, framing, size and the flat chroma green background. '
            'Smooth plain cylindrical arms, no muscle lines. No logos, no text, no numbers, nothing else added.\n'
            'Do not ask questions. In the final answer write the saved path and any visible change outside the requested edit, one line each.\n')


def draw(k, ids, model='gpt-6-luna', effort='low'):
    exe = shutil.which('codex') or 'codex'; os.makedirs(F + f'{k}/원본', exist_ok=True); os.makedirs(F + f'{k}/로그', exist_ok=True)
    jobs = [i for i in ids if not os.path.exists(F + f'{k}/원본/{i}.png')]
    for n in range(0, len(jobs), 3):
        th = []
        for i in jobs[n:n + 3]:
            def one(i=i):
                lb = F + f'{k}/로그/{i}'
                with open(lb + '-log.txt', 'w', encoding='utf-8') as lf:
                    subprocess.run([exe, 'exec', '--ephemeral', '-m', model, '-c', f'model_reasoning_effort={effort}', '-C', os.getcwd(), '--skip-git-repo-check', '-s', 'workspace-write', '--color', 'never', '-o', lb + '-답.txt', '-'],
                                   input=prompt(k, i).encode('utf-8'), stdout=lf, stderr=subprocess.STDOUT)
                subprocess.run([sys.executable, 'art/전신/도구/pin_output.py', lb + '-log.txt', F + f'{k}/원본/{i}.png'], capture_output=True)
            t = threading.Thread(target=one); t.start(); th.append(t)
        for t in th: t.join()
        print('그림', n + len(th), '/', len(jobs), flush=True)


def build(k, ids):
    out = F + f'{k}/앱용/'; os.makedirs(out, exist_ok=True); rep = {}
    for i in ids:
        gp = F + f'{k}/원본/{i}.png'
        if not os.path.exists(gp): rep[i] = '그림 없음'; continue
        base = np.asarray(key(Image.open(f'art/전신/원본-32/{i}.png')))
        gim = Image.open(gp)
        if gim.size != (base.shape[1], base.shape[0]): gim = gim.resize((base.shape[1], base.shape[0]), Image.LANCZOS)
        gl = np.asarray(key(gim)).astype(np.float32)
        a = base[..., 3]
        d = np.abs(base[..., :3].astype(int) - gl[..., :3].astype(int)).sum(-1)
        ch = ((d > 70) & (a > 100) & (gl[..., 3] > 100)).astype(np.uint8)
        ch = cv2.morphologyEx(ch, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)); ch = cv2.morphologyEx(ch, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
        n, lab, st, _ = cv2.connectedComponentsWithStats(ch, 8)
        keep = np.zeros_like(ch)
        for q in range(1, n):
            if st[q, cv2.CC_STAT_AREA] > 250: keep[lab == q] = 1
        if keep.sum() < 500: rep[i] = '바뀐 곳 거의 없음'; continue
        al = cv2.GaussianBlur(keep.astype(np.float32), (3, 3), 0.8) * (a / 255.0)
        layer = np.dstack([gl[..., :3], al * 255]).clip(0, 255).astype(np.uint8)
        x0, y0, s, pad, oy = fit_params(a, 'run' if i.endswith('-run') else 'stand')
        # key()가 돌려준 그림은 잘라 맞추기 전 크기이므로 앱 틀로 같은 방식으로 옮긴다
        M = np.float32([[s, 0, pad - x0 * s], [0, s, oy - y0 * s]])
        ys_, xs_ = np.nonzero(a > 24); Wd = round((xs_.max() + 1 - xs_.min()) * s) + 2 * pad
        L = cv2.warpAffine(layer, M, (Wd, FH), flags=cv2.INTER_AREA if s < 1 else cv2.INTER_CUBIC, borderValue=(0, 0, 0, 0))
        Image.fromarray(L, 'RGBA').save(f'{out}{i}-{k}.webp', 'WEBP', quality=90, alpha_quality=85, method=6)
        rep[i] = int(keep.sum())
    print(rep); return rep


W = 'app/assets/character/whole/'


def src_of(i, stage_pose):
    import re
    m = re.match(r'^(f-)?(round|slim)-(.+)-([1-5])-(stand|run)$', i)
    return None if not m else f'{m.group(1) or ""}{m.group(2)}-buzz-{m.group(4)}-{m.group(5)}'


def src_ids():
    return [f'{f}{b}-buzz-{s}-{p}' for f in ('', 'f-') for b in ('round', 'slim') for s in range(1, 6) for p in ('stand', 'run')]


def spread(k):
    """그린 40장(성별×체형×단계×자세, buzz 머리)의 덧그림을 같은 몸 분류의 모든 머리 인물에 옮긴다. 아래 몸(머리 아래) 모양을 맞춰 어긋남을 재서 옮긴다 → 앱용/<id>-<k>.webp"""
    out = F + f'{k}/앱용/'; n = 0; bad = []
    for f in sorted(os.listdir(W)):
        if not f.endswith('.webp') or '-' not in f: continue
        i = f[:-5]; sid = src_of(i, None)
        if not sid or not os.path.exists(f'{out}{sid}-{k}.webp'): continue
        if i == sid: continue
        L = Image.open(f'{out}{sid}-{k}.webp').convert('RGBA'); T = Image.open(W + f).convert('RGBA'); S = Image.open(f'{W}{sid}.webp').convert('RGBA')
        ta = np.asarray(T)[..., 3].astype(np.float32); sa = np.asarray(S)[..., 3].astype(np.float32)
        H = T.height; y0 = int(H * 0.42)
        # 몸 가운데부터 아래만 쓴다(머리·긴 머리 제외), 두 그림을 같은 크기 판에 얹어 어긋남을 잰다
        Wd = max(T.width, S.width); A = np.zeros((H, Wd), np.float32); B = np.zeros((H, Wd), np.float32)
        A[:, :S.width] = sa; B[:, :T.width] = ta; A[:y0] = 0; B[:y0] = 0
        (dx, dy), _ = cv2.phaseCorrelate(A, B)
        dx, dy = float(np.clip(dx, -40, 40)), float(np.clip(dy, -20, 20))
        Lc = np.zeros((H, Wd, 4), np.uint8); Lc[:, :L.width] = np.asarray(L)
        M = np.float32([[1, 0, dx], [0, 1, dy]]); Ls = cv2.warpAffine(Lc, M, (Wd, H), flags=cv2.INTER_LINEAR, borderValue=(0, 0, 0, 0))[:, :T.width]
        Ls[..., 3] = (Ls[..., 3].astype(np.float32) * (ta / 255.0)).astype(np.uint8)
        Image.fromarray(Ls, 'RGBA').save(f'{out}{i}-{k}.webp', 'WEBP', quality=90, alpha_quality=85, method=6); n += 1
        if abs(dx) >= 40 or abs(dy) >= 20: bad.append(i)
    print('옮김', n, '어긋남 큼', len(bad), bad[:8])


def sheet(k, kit, outp, ids):
    ts = []
    for i in ids:
        b = Image.open(f'art/전신/{kit}/앱용/{i}-{kit if "-" not in kit else kit}.webp') if False else None
    return


if __name__ == '__main__':
    c, k = sys.argv[1], sys.argv[2]; ids = sys.argv[3:]
    if c == 'draw': draw(k, ids)
    elif c == 'build': build(k, ids)
    elif c == 'spread': spread(k)
    elif c == 'srcids': print(' '.join(src_ids()))
