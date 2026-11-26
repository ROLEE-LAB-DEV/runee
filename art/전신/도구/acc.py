# -*- coding: utf-8 -*-
"""머리 소품 좌표 방식 (2026-11-25 그림 방 시범). 소품 하나에 그림 2장(서기·달리기 기준 인물)만 그리고, 320장에는 좌표로 늘려 얹는다.
  python art/전신/도구/acc.py prompt <키> <stand|run>          지시문 보기
  python art/전신/도구/acc.py draw <키> [<키> ...]              기준 인물(round-buzz-3-stand/run)에 소품을 씌운 그림 그리기(Codex, 3장씩)
  python art/전신/도구/acc.py extract <키>                     기준 그림과 원본을 견줘 소품 층만 떼기 → 공장/소품/<키>/층-<자세>.png + 기준 좌표
  python art/전신/도구/acc.py place <키> <출력폴더> [id ...]     320장(또는 고른 id)에 얹을 덧그림 <id>-<키>.webp 만들기(앱 틀 크기, 투명 바탕)
  python art/전신/도구/acc.py tint <밝은 키> <새 키> <#색>          밝은 소품 층을 다른 색으로(그림 0장)
  python art/전신/도구/acc.py check <키> [id ...]                자동 검사(뜸·삐짐·눈 가림·틀 밖) → 공장/소품/<키>/자동검사.json
  python art/전신/도구/acc.py sheet <키> <옷키|basic> <출력.jpg> [id ...]   옷 그림 위에 얹어 본 모음
좌표: art/전신/공장/소품/머리좌표.json (head_coords.py). 기준 인물 좌표는 extract가 원본(1024×1536)에서 같은 방식으로 잰다.
늘리기: 가로는 이마 줄 머리 폭(fl~fr), 세로는 꼭대기(top)~얼굴 가장 넓은 줄(cy)을 기준 인물에 맞춰 늘린다(머리숱이 많으면 소품도 그만큼 크다)."""
import sys, os, json, shutil, subprocess, threading, time
import numpy as np, cv2
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

ROOT = 'art/전신/'
F = ROOT + '공장/소품/'
REF = {'stand': 'round-buzz-3-stand', 'run': 'round-buzz-3-run'}
ACC = {
    'cap-cream': 'a warm cream (off-white) six-panel running cap with a mid-depth crown that covers the whole top and the back of the head down to just above the ears, worn straight and snugly (not pushed back), a soft curved brim pointing forward over the forehead, plain with no text or logo',
    'cap-black': 'cap-cream 층을 검정으로 칠해 만든다(acc.py tint)',
    'beanie-ivory': 'a snug ivory ribbed-knit running beanie with a folded cuff, covering the top and back of the head and the tops of the ears, plain with no text or logo',
    'headband-terry': 'a plain warm white terry-cloth sweatband, about 4 cm wide, worn around the forehead and over the hair just above the eyebrows, the same off-white colour in the whole picture, a soft towel texture, no text or logo',
    'visor-lime': 'a plain lemon-yellow running visor (a warm yellow with only a hint of lime, clearly not green): a flat open-top sun visor, a headband that wraps the hair line and a short curved brim pointing forward over the forehead, with the top of the head and hair open and visible, the same lemon-yellow colour in the whole picture, no text or logo',
    'bucket-olive': 'a plain muted olive-green cotton bucket hat with a soft short downturned brim all around, worn straight and snug covering the top and back of the head down to just above the ears, no text or logo',
    'beanie-black': 'a snug matte black ribbed-knit running beanie with a folded cuff, covering the top and back of the head and the tops of the ears, plain with no text or logo',
}
# 소품 색(떼어 낼 때 소품 픽셀을 고르는 데 쓴다, Lab)
COLOR = {'cap-cream': (90, 1, 10),  'cap-black': (20, 0, 0), 'beanie-ivory': (90, 1, 9), 'beanie-black': (20, 0, 0), 'headband-terry': (92, 1, 6), 'visor-lime': (90, -8, 85), 'bucket-olive': (50, -8, 30)}


def spec_text(key):
    p = ROOT + f'공장/명세/{key}.json'
    if key in ACC: return ACC[key]
    d = json.load(open(p, encoding='utf-8')) if os.path.exists(p) else {}
    return d.get('acc_en') or d.get('icon_en') or d.get('name', key)


def prompt(key, pose):
    src = f'{ROOT}원본-32/{REF[pose]}.png'; out = F + f'{key}/기준-{pose}.png'
    return (f'Use the image generation tool in EDIT mode on the image {src} and save the result as {out} (create the folder if needed). Draw only this one image.\n'
            f'Edit request: Add ONLY {spec_text(key)} on the character\'s head. The accessory sits naturally on the head at the angle of the head; the hair stays visible below it at the sides and back. '
            'Keep the face, the eyes, the ears below the accessory, the body, the clothes, the pose, the size, the position in the frame, the light and the flat chroma green background exactly the same. '
            'Same art style, matte materials, no gloss, no text, no logos, no numbers.\n'
            'Do not ask questions. In the final answer write the saved path and any visible change outside the requested edit, one line each.\n')


def draw(keys, model='gpt-6-luna', effort='low'):
    exe = shutil.which('codex') or 'codex'
    jobs = [(k, p) for k in keys for p in ('stand', 'run') if not os.path.exists(F + f'{k}/기준-{p}.png')]
    for i in range(0, len(jobs), 3):
        th = []
        for k, p in jobs[i:i + 3]:
            os.makedirs(F + f'{k}/로그', exist_ok=True)
            lb = F + f'{k}/로그/기준-{p}'

            def one(k=k, p=p, lb=lb):
                with open(lb + '-log.txt', 'w', encoding='utf-8') as lf:
                    subprocess.run([exe, 'exec', '--ephemeral', '-m', model, '-c', f'model_reasoning_effort={effort}', '-C', os.getcwd(), '--skip-git-repo-check',
                                    '-s', 'workspace-write', '--color', 'never', '-o', lb + '-답.txt', '-'], input=prompt(k, p).encode('utf-8'), stdout=lf, stderr=subprocess.STDOUT)
                subprocess.run([sys.executable, ROOT + '도구/pin_output.py', lb + '-log.txt', F + f'{k}/기준-{p}.png'], capture_output=True)
            t = threading.Thread(target=one); t.start(); th.append(t)
        t0 = time.time(); [t.join() for t in th]; print('그림', jobs[i:i + 3], round(time.time() - t0), '초', flush=True)


def ref_coords(rgba):
    """원본 크기 그림에서 head_coords와 같은 꼴의 좌표"""
    import kit_compose as KC
    from recolor import masks
    hm, sk, _ = masks(rgba)
    a = rgba[..., 3] > 127
    g, _, _, face = KC.face_geom(rgba)
    cx, cy, fw = g['cx'], g['y'], g['w']
    head = ((hm > 0.4) | face) & a
    cols = slice(max(0, int(cx - 0.9 * fw)), int(cx + 0.9 * fw))
    top = int(np.nonzero(head[:, cols].any(1))[0].min())
    fy = (top + cy) / 2
    r = np.nonzero(head[int(fy), :])[0]; r = r[(r > cx - 1.6 * fw) & (r < cx + 1.6 * fw)]
    fc = head[:, max(0, int(cx - 0.35 * fw)):int(cx + 0.5 * fw)]; top_front = int(np.nonzero(fc.any(1))[0].min())
    fm = head[:, max(0, int(cx - 0.65 * fw)):int(cx + 0.5 * fw)]; top_mid = int(np.nonzero(fm.any(1))[0].min())
    return dict(top_mid=float(top_mid), top_front=float(top_front), cx=float(cx), cy=float(cy), face_w=float(fw), top=float(top), fy=float(fy), fl=float(r.min()), fr=float(r.max()))


def extract(key):
    from key import key as keyfn
    for pose in ('stand', 'run'):
        src = np.asarray(keyfn(Image.open(f'{ROOT}원본-32/{REF[pose]}.png'))).astype(np.float32)
        ed_im = Image.open(F + f'{key}/기준-{pose}.png')
        if ed_im.size != (src.shape[1], src.shape[0]): ed_im = ed_im.resize((src.shape[1], src.shape[0]), Image.LANCZOS)
        ed = np.asarray(keyfn(ed_im)).astype(np.float32)
        c = ref_coords(src.astype(np.uint8))
        la = cv2.cvtColor(src[..., :3] / 255, cv2.COLOR_RGB2Lab); lb = cv2.cvtColor(ed[..., :3] / 255, cv2.COLOR_RGB2Lab)
        diff = np.linalg.norm(la - lb, axis=-1)
        t = COLOR.get(key)
        near = np.ones(diff.shape, bool) if t is None else (np.hypot(lb[..., 1] - t[1], lb[..., 2] - t[2]) < (30 if key == 'visor-lime' else 14)) & (np.abs(lb[..., 0] - t[0]) < (45 if key == 'visor-lime' else 28))
        box = np.zeros(diff.shape, bool)
        y0 = int(c['top'] - 0.8 * c['face_w']); y1 = int(c['cy'] + 0.1 * c['face_w'])
        box[max(0, y0):y1, max(0, int(c['fl'] - 0.5 * c['face_w'])):int(c['fr'] + 0.6 * c['face_w'])] = True
        m = ((diff > 14) & near & box & (ed[..., 3] > 127)) | (box & (ed[..., 3] > 127) & (src[..., 3] < 60))     # 바뀐 소품색 + 원래 바탕이던 곳에 새로 생긴 것
        m = cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
        m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
        n, lab, st, _ = cv2.connectedComponentsWithStats(m, 8)
        if n < 2: raise SystemExit(f'{key} {pose}: 소품을 못 찾음')
        big = 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA])); m = lab == big
        import cloth as CL
        m = CL.fill_holes(m) & (ed[..., 3] > 60)
        alpha = cv2.GaussianBlur(m.astype(np.float32), (3, 3), 0.8)
        layer = np.dstack([ed[..., :3], alpha * 255]).clip(0, 255).astype(np.uint8)
        Image.fromarray(layer, 'RGBA').save(F + f'{key}/층-{pose}.png')
        json.dump(c, open(F + f'{key}/기준좌표-{pose}.json', 'w'), indent=0)
        print(key, pose, '소품 픽셀', int(m.sum()))


def place_one(key, i, C):
    pose = 'run' if i.endswith('-run') else 'stand'
    layer = Image.open(F + f'{key}/층-{pose}.png'); rc = json.load(open(F + f'{key}/기준좌표-{pose}.json'))
    t = C[i]
    # 얼굴 폭으로 크기를 잡고, 머리숱(폭·높이)만큼은 정해진 범위 안에서만 더 늘린다. 묶은 머리·긴 머리 뒤쪽은 재지 않는다(앞머리 쪽 꼭대기, 앞쪽 끝 fr 기준)
    s = t['face_w'] / rc['face_w']
    sx = float(np.clip((t['fr'] - t['fl']) / (rc['fr'] - rc['fl']), 0.95 * s, 1.25 * s))
    sy = float(np.clip((t['cy'] - t['top_mid']) / (rc['cy'] - rc['top_mid']), 0.9 * s, 1.35 * s))
    M = np.float32([[sx, 0, t['fr'] - sx * rc['fr']], [0, sy, t['cy'] - sy * rc['cy']]])     # 기준 인물의 (앞쪽 끝, 얼굴 줄) → 대상의 같은 점
    W, H = t['size']
    arr = np.asarray(layer).astype(np.float32); arr[..., :3] *= arr[..., 3:4] / 255
    out = cv2.warpAffine(arr, M, (W, H), flags=cv2.INTER_AREA, borderValue=(0, 0, 0, 0))
    out[..., :3] = out[..., :3] / np.maximum(out[..., 3:4] / 255, 1e-6)
    return Image.fromarray(out.clip(0, 255).astype(np.uint8), 'RGBA')


def tint(src_key, dst_key, hexcol):
    """밝은 소품 층을 다른 색으로(모양·결은 그대로): 어두운 색이 머리카락과 붙어 떼기 어려운 소품(검정 비니·캡)은 이 길로 만든다"""
    tl = cv2.cvtColor(np.array([[[int(hexcol[i:i + 2], 16) for i in (1, 3, 5)]]], np.uint8).astype(np.float32) / 255, cv2.COLOR_RGB2Lab)[0, 0]
    os.makedirs(F + dst_key, exist_ok=True)
    for pose in ('stand', 'run'):
        a = np.asarray(Image.open(F + f'{src_key}/층-{pose}.png').convert('RGBA')).astype(np.float32)
        lab = cv2.cvtColor(a[..., :3] / 255, cv2.COLOR_RGB2Lab); m = a[..., 3] > 127
        Lm, Am, Bm = [float(np.median(lab[..., k][m])) for k in range(3)]
        k = 0.55 if tl[0] < 40 else 1.0        # 어두운 색은 명암 폭을 줄여야 검정이 회색으로 뜨지 않는다
        L = np.clip(tl[0] + (lab[..., 0] - Lm) * k, 0, 100); A = tl[1] + (lab[..., 1] - Am) * 0.3; B = tl[2] + (lab[..., 2] - Bm) * 0.3
        rgb = np.clip(cv2.cvtColor(np.dstack([L, A, B]).astype(np.float32), cv2.COLOR_Lab2RGB), 0, 1) * 255
        Image.fromarray(np.dstack([rgb, a[..., 3]]).astype(np.uint8), 'RGBA').save(F + f'{dst_key}/층-{pose}.png')
        shutil.copy(F + f'{src_key}/기준좌표-{pose}.json', F + f'{dst_key}/기준좌표-{pose}.json')
    open(F + f'{dst_key}/만든법.txt', 'w', encoding='utf-8').write(f'{src_key} 층을 {hexcol}로 칠함(acc.py tint)')
    print('색 바꿈', src_key, '→', dst_key, hexcol)


def check_one(key, i, C, ov=None):
    """자동 검사: 뜸(소품 아랫선 바로 밑이 머리·얼굴인 열의 비율, 0.7 이상이어야), 삐짐(소품 위로 튀어나온 머리카락 / 소품 넓이), 눈 가림(눈 줄 아래 얼굴을 덮은 비율), 틀 밖"""
    ov = np.asarray((ov or place_one(key, i, C)))[..., 3] > 127
    base = 'app/assets/character/whole/'
    a = np.asarray(Image.open(f'{base}{i}.webp').convert('RGBA'))[..., 3] > 127
    mk = np.asarray(Image.open(f'{base}{i}-mask.webp').convert('RGB'))
    head = a & ((mk[..., 0] > 100) | (mk[..., 1] > 127)); skin = mk[..., 1] > 127
    c = C[i]; r = {}
    ys, xs = np.nonzero(ov)
    if not len(xs): return dict(없음=1)
    r['틀밖'] = int(xs.min() <= 0 or xs.max() >= ov.shape[1] - 1 or ys.min() <= 0)
    cols = np.unique(xs); ok = 0
    for x in cols:
        yb = np.nonzero(ov[:, x])[0].max()
        ok += head[min(ov.shape[0] - 1, yb + 2):yb + 6, x].any()
    r['붙음'] = round(ok / len(cols), 2)
    above = head & ~ov; above[int(ys.min()) + int(0.25 * (ys.max() - ys.min())):] = False      # 소품 위쪽 1/4 높이보다 위
    above[:, :int(xs.min() + 0.3 * (xs.max() - xs.min()))] = False; above[:, xs.max():] = False     # 뒤쪽 30%(묶은 머리·뒷머리)는 세지 않는다
    r['삐짐'] = round(float(above.sum()) / ov.sum(), 3)
    eye = np.zeros_like(ov); eye[int(c['cy'] - 0.22 * c['face_w']):] = True
    r['눈가림'] = round(float((ov & skin & eye).sum()) / ov.sum(), 3)
    return r


def judge(r):
    return [k for k, bad in (('틀밖', r.get('틀밖', 0)), ('뜸', r.get('붙음', 1) < 0.7), ('삐짐', r.get('삐짐', 0) > 0.06), ('눈가림', r.get('눈가림', 0) > 0.03), ('없음', r.get('없음', 0))) if bad]


def main():
    cmd = sys.argv[1]
    if cmd == 'tint': tint(sys.argv[2], sys.argv[3], sys.argv[4]); return
    if cmd == 'prompt': print(prompt(sys.argv[2], sys.argv[3])); return
    if cmd == 'draw': draw(sys.argv[2:]); return
    if cmd == 'extract': extract(sys.argv[2]); return
    C = json.load(open(F + '머리좌표.json'))
    if cmd == 'place':
        key, out = sys.argv[2], sys.argv[3]; os.makedirs(out, exist_ok=True)
        ids = sys.argv[4:] or sorted(C)
        for i in ids: place_one(key, i, C).save(f'{out}/{i}-{key}.webp', 'WEBP', quality=85, alpha_quality=80, method=6)
        print('덧그림', len(ids)); return
    if cmd == 'check':
        key = sys.argv[2]; ids = sys.argv[3:] or sorted(C); res = {}
        for i in ids: res[i] = check_one(key, i, C)
        json.dump(res, open(F + f'{key}/자동검사.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
        bad = {i: judge(r) for i, r in res.items() if judge(r)}
        for f in ('붙음', '삐짐', '눈가림'): print(f, '평균', round(float(np.mean([r.get(f, 0) for r in res.values()])), 3))
        print(key, '검사', len(res), '의심', len(bad), list(bad.items())[:8]); return
    if cmd == 'sheets':      # 인물별 모음(1~5단계 서기·달리기, 옷 위에) → 공장/소품/<키>/모음표/<인물>.jpg
        key, kit = sys.argv[2], sys.argv[3]
        import kits
        A = 'app/assets/character/whole/' if kit == 'basic' else kits.cfg(kit)['dir'] + '앱용/'
        O = F + f'{key}/모음표/'; os.makedirs(O, exist_ok=True)
        people = sorted({i.rsplit('-', 2)[0] for i in C})
        for p in people:
            rows = []
            for q in ('stand', 'run'):
                ims = []
                for s in range(1, 6):
                    i = f'{p}-{s}-{q}'; b = Image.open(f'{A}{i}.webp' if kit == 'basic' else f'{A}{i}-{kit}.webp').convert('RGBA'); b.alpha_composite(place_one(key, i, C))
                    ims.append(b.resize((b.width // 2, b.height // 2), Image.LANCZOS))
                rows.append(ims)
            cw = [max(rows[0][k].width, rows[1][k].width) for k in range(5)]; h = rows[0][0].height
            sh = Image.new('RGBA', (sum(cw), h * 2), (214, 218, 224, 255))
            for r_, ims in enumerate(rows):
                x = 0
                for k, im in enumerate(ims): sh.alpha_composite(im, (x + (cw[k] - im.width) // 2, r_ * h)); x += cw[k]
            sh.convert('RGB').save(f'{O}{p}.jpg', quality=84)
        print('모음표', len(people)); return
    if cmd == 'sheet':
        key, kit, out = sys.argv[2], sys.argv[3], sys.argv[4]
        ids = sys.argv[5:]
        import kits
        tiles = []
        for i in ids:
            base = Image.open(f'app/assets/character/whole/{i}.webp' if kit == 'basic' else f'{kits.cfg(kit)["dir"]}앱용/{i}-{kit}.webp').convert('RGBA')
            o = base.copy(); o.alpha_composite(place_one(key, i, C))
            for im in (base, o):
                bg = Image.new('RGBA', im.size, (214, 218, 224, 255)); bg.alpha_composite(im)
                c = C[i]; y0 = max(0, int(c['top'] - 60))
                tiles.append(bg.convert('RGB').crop((0, y0, im.width, y0 + 420)))
        h = 420; W_ = sum(t.width for t in tiles); cv = Image.new('RGB', (W_, h), 'white'); x = 0
        for t in tiles: cv.paste(t, (x, 0)); x += t.width
        cv.save(out, quality=88); print('모음', out)


if __name__ == '__main__':
    main()
