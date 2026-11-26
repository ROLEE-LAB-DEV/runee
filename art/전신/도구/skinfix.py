# -*- coding: utf-8 -*-
"""합성본 몸 피부색 바로잡기 후처리 (2줄 소품, 2026-11-25). 합성 때 판 피부 전체를 목 색 차이만큼 밀어(kit_compose shift) 마른 체형 다리가 하얘지고 둥근 체형 다리가 진해지는 문제를 고친다.
  python art/전신/도구/skinfix.py fix <옷 폴더> <키> [id ...]   <폴더>/앱용/<id>-<키>.webp 를 고쳐 <폴더>/앱용-피부고침/ 에 저장(원본은 그대로)
  python art/전신/도구/skinfix.py sheet <옷 폴더> <키> <출력.jpg>   마른·둥근 × 1·3·5단계 × 서기·달리기 전후판(얼굴·다리 ΔE 숫자 표시)
방법: 맨몸 앱 그림(app/.../whole/<id>.webp, 피부 지도 -mask G)에서 '얼굴 대비 몸(머리 아래 피부)' 색 관계를 재고, 합성본의 얼굴 피부에 그 관계를 얹은 값이 몸 피부 목표다.
합성본 몸 피부(지도 G, 머리 아래)를 목표에 Lab 이동(밝기 변화 폭은 지켜 명암 유지)한다. app/ 는 읽기만 한다."""
import sys, os, json
import numpy as np, cv2
from PIL import Image, ImageDraw
W = 'app/assets/character/whole/'


def lab(rgb): return cv2.cvtColor(rgb.astype(np.float32) / 255, cv2.COLOR_RGB2Lab)


def regions(img, mask):
    a = np.asarray(img.convert('RGBA')); al = a[..., 3] > 200
    ys = np.nonzero(al.any(1))[0]; y0, y1 = ys.min(), ys.max(); H = y1 - y0
    sk = (np.asarray(mask.convert('RGB'))[..., 1] > 128) & al
    hd = (np.asarray(mask.convert('RGB'))[..., 0] > 128)
    rows = np.arange(a.shape[0])[:, None]
    face = sk & (rows < y0 + 0.2 * H) & (rows > y0 + 0.02 * H)
    body = sk & (rows > y0 + 0.5 * H)
    return a, face, body, sk, y0, H


def med(a, m):
    if m.sum() < 200: return None
    return np.median(lab(a[..., :3])[m], axis=0)


def targets(i, folder, key):
    base = Image.open(f'{W}{i}.webp'); bm = Image.open(f'{W}{i}-mask.webp')
    ba, bf, bb, _, _, _ = regions(base, bm)
    comp = Image.open(f'{folder}/앱용/{i}-{key}.webp'); cm = Image.open(f'{folder}/앱용/{i}-{key}-mask.webp')
    ca, cf, cb, csk, y0, H = regions(comp, cm)
    clx = np.asarray(Image.open(f'{folder}/앱용/{i}-{key}-cloth.webp').convert('RGB')).astype(int)
    ocl = cv2.dilate(((clx[..., 0] > 30) | (clx[..., 1] > 30) | (clx[..., 2] > 30)).astype(np.uint8), np.ones((7, 7), np.uint8)) > 0
    lbf, lbb, lcf, lcb = med(ba, bf), med(ba, bb), med(ca, cf), med(ca, cb & ~ocl)
    if any(v is None for v in (lbf, lbb, lcf, lcb)): return None
    target = lcf + (lbb - lbf)
    return ca, csk, y0, H, lcb, target, lbb


def fix_one(i, folder, key, out):
    t = targets(i, folder, key)
    if t is None:
        Image.open(f'{folder}/앱용/{i}-{key}.webp').convert('RGBA').save(f'{out}/{i}-{key}.webp', 'WEBP', quality=88, alpha_quality=85, method=6); return 'NOTARGET',
    ca, csk, y0, H, lcb, target, lbb = t
    cl = np.asarray(Image.open(f'{folder}/앱용/{i}-{key}-cloth.webp').convert('RGB')).astype(int)
    clm = ((cl[..., 0] > 30) | (cl[..., 1] > 30) | (cl[..., 2] > 30))
    Lc = lab(ca[..., :3]); tee = clm & (cl[..., 0] > 30)
    skinlike = tee.sum() > 300 and float(np.hypot(np.median(Lc[..., 1][tee]) - lbb[1], np.median(Lc[..., 2][tee]) - lbb[2])) < 28      # 상의가 피부색에 가까운 옷은 경계 보호 띠를 넓힌다
    kw = 21 if skinlike else 7
    onc = cv2.dilate(clm.astype(np.uint8), np.ones((kw, kw), np.uint8)) > 0       # 옷(상의·하의·신발 칠하기 지도) 자리는 피부 고침에서 뺀다
    La = lab(ca[..., :3]); near = (np.hypot(La[..., 1] - lbb[1], La[..., 2] - lbb[2]) < 30) & (np.abs(La[..., 0] - lbb[0]) < 45)      # 피부와 색이 먼 것(주황 띠 같은 옷 무늬)은 뺀다
    csk = csk & ~onc & near
    csk = cv2.morphologyEx(csk.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((11, 11), np.uint8)) > 0       # 그늘진 살갗 조각(구멍) 메우기
    csk = csk & ~onc
    shift = np.clip(target - lcb, [-18, -14, -14], [18, 14, 14])
    rows = np.arange(ca.shape[0])[:, None]
    w = np.clip((rows - (y0 + 0.24 * H)) / (0.08 * H), 0, 1) * csk       # 머리·목 줄 아래만, 서서히
    w = cv2.GaussianBlur(w.astype(np.float32), (3, 3), 0.8)[..., None]
    L = lab(ca[..., :3]) + shift[None, None, :] * w
    rgb = (cv2.cvtColor(np.dstack([np.clip(L[..., 0], 0, 100), L[..., 1], L[..., 2]]).astype(np.float32), cv2.COLOR_Lab2RGB) * 255).clip(0, 255).astype(np.uint8)
    o = np.dstack([rgb, ca[..., 3]])
    # 그림별 되돌리기: 다리 피부 구역의 국소 얼룩(L 고주파 표준편차)이 고치기 전보다 눈에 띄게 커지면 원본을 쓴다
    zone = csk & (rows > y0 + 0.5 * H)
    if zone.sum() > 300:
        def blot(Lx): return float(np.std((Lx - cv2.GaussianBlur(Lx, (0, 0), 6))[zone]))
        b0, b1 = blot(Lc[..., 0]), blot(L[..., 0])
        if b1 > b0 * 1.3 + 0.6:
            Image.fromarray(ca, 'RGBA').save(f'{out}/{i}-{key}.webp', 'WEBP', quality=88, alpha_quality=85, method=6)
            return 'REVERT', round(b0, 2), round(b1, 2)
    Image.fromarray(o, 'RGBA').save(f'{out}/{i}-{key}.webp', 'WEBP', quality=88, alpha_quality=85, method=6)
    return shift.round(1).tolist(), target.round(1).tolist(), lcb.round(1).tolist()


def delta_e(a, b): return float(np.linalg.norm(a - b))


if __name__ == '__main__':
    c, folder, key = sys.argv[1:4]
    if c == 'fix':
        ids = sys.argv[4:] or sorted(f[:-len(f'-{key}.webp')] for f in os.listdir(folder + '/앱용') if f.endswith(f'-{key}.webp'))
        out = folder + '/앱용-피부고침'; os.makedirs(out, exist_ok=True); n = 0; sh = []; rev = []
        for i in ids:
            try:
                r = fix_one(i, folder, key, out)
            except Exception as e: print('실패', i, e); r = None
            if r and r[0] in ('REVERT', 'NOTARGET'): rev.append((i, r[0]))
            elif r: n += 1; sh.append(r[0])
        json.dump(rev, open(out + '/되돌린목록.json', 'w', encoding='utf-8'), ensure_ascii=False)
        print('되돌림', len(rev), [r[0] for r in rev][:6])
        print('고침', n, '/', len(ids), '평균 이동', np.mean(sh, axis=0).round(1).tolist() if sh else None)
    elif c == 'sheet':
        ids = [f'{b}-buzz-{s}-{p}' for b in ('round', 'slim') for s in (1, 3, 5) for p in ('stand', 'run')]
        tiles = []; rows = []
        for i in ids:
            for tag, d in (('전', folder + '/앱용'), ('후', folder + '/앱용-피부고침')):
                im = Image.open(f'{d}/{i}-{key}.webp'); cm = Image.open(f'{folder}/앱용/{i}-{key}-mask.webp')
                a, f, b, _, _, _ = regions(im, cm); lf, lb = med(a, f), med(a, b)
                de = delta_e(lf, lb) if lf is not None and lb is not None else -1
                bg = Image.new('RGBA', im.size, (214, 218, 224, 255)); bg.alpha_composite(im.convert('RGBA')); t = bg.convert('RGB').resize((im.width * 2 // 7, im.height * 2 // 7))
                ImageDraw.Draw(t).text((3, 3), f'{tag} dE{de:.0f}', fill=(0, 0, 0)); tiles.append(t); rows.append((i, tag, round(de, 1)))
        cw = max(t.width for t in tiles); ch = max(t.height for t in tiles)
        cnv = Image.new('RGB', (cw * 12, ch * 2), 'white')
        for k, t in enumerate(tiles):
            q = k // 2; cnv.paste(t, (q * cw, (k % 2) * ch))
        os.makedirs('art/전신/공장/점검', exist_ok=True); cnv.save(sys.argv[4], quality=88)
        import statistics
        for tag in ('전', '후'): print(tag, '얼굴-몸 색차 평균', round(statistics.mean(r[2] for r in rows if r[1] == tag), 1))
