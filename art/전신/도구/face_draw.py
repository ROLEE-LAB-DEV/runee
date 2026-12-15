# -*- coding: utf-8 -*-
"""닮은 러너 운영자 그림 도구 (2026-12-16 밤, 지시문 briefs/그림-닮은러너-Codex머리그리기.md, 결정 briefs/결정-2026-12-16-닮은러너.md)
사진 한 장 → Codex로 "이용자가 고른 체형의 몸 판 위에" 머리 그리기 → 기존 몸·옷·9단계에 합성 → 앱 그림 묶음(.face, design/A18)

처리 폴더: tools/face/work/<id>/ (git 밖). 운영 순서(프로젝트 맨 위에서, 한 사람 약 10~15분):
  node tools/face/face.mjs pull                                  # work/<id>/photo.jpg + order.json
  python -I art/전신/도구/face_draw.py all <id> [--hair photo|<헤어id>] [--glasses] [--desc "얼굴 특징 한 줄"] [--kits base,jacket,race|all]
      = shrink(사진을 긴 변 1024 JPEG로) → draw(Codex, 둥근 몸 4장·마른 몸 2장, 3장씩 포그라운드) → compose(9단계×자세×옷) → sheet(검수판) → pack(.face)
      → 사진 지우기(photo.jpg와 줄인 사본). 문지기의 사진은 node tools/face/face.mjs drop <id> 로 지운다
  (검수판 work/<id>/sheet.jpg를 눈으로 보고) node tools/face/face.mjs push <id> → drop <id> → clean <id>
낱 단계: shrink | draw | compose | sheet | pack | wipe   (모두 <id> 하나를 받는다. 다시 돌리면 이미 있는 머리는 건너뛴다)
시험용:  photo <T5 원본.png> <출력.jpg>   (기존 인물 그림에서 "사진 대신" 쓸 얼굴 사진 꼴을 만든다. 진짜 사진에는 쓰지 않는다)

order.json: { "person": "<이용자가 고른 기본 인물>", "bodyType": "round"|"slim" } (문지기에서 받은 그대로). 체격(남/여)은 인물 id(f-)로 정한다.
받는 몸(머리를 그릴 몸 판·합성할 몸) = 그 체격·체형의 짧은 머리 인물: round-buzz / f-round-pixie / slim-buzz / f-slim-pixie.
묶음의 그림 이름도 이 인물로 짓는다(앱은 입을 때 이 인물로 바꾸고, 벗으면 돌아간다: design/A18 5장). 그래야 옷 지도·번호표 자리가 틀과 맞는다.
머리 장수: 둥근 몸 L1·L9 × 서기·달리기 = 4장(L1~L4는 L1 머리, L5~L9는 L9 머리), 마른 몸 L5 × 서기·달리기 = 2장(모든 단계).
Codex: gpt-6.1-terra medium --ephemeral (전역 지침 표: 그림 작업). 몸 판·사진은 긴 변 1024 JPEG(품질 85)로 줄여 붙인다.
"""
import sys, os, json, re, shutil, subprocess, time, argparse
from concurrent.futures import ThreadPoolExecutor
import numpy as np, cv2
from PIL import Image, ImageOps
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import head_only_compose as HC
import face_compose as FC
from key import key
from recolor import masks

APP = 'app/assets/character/whole/'
NECK = 0.62      # 머리 그림에 남길 턱 아래 목 길이(얼굴폭 비율). 같은 몸 판 위에 그렸으므로 길게 떼어 옛 목 자리를 채운다
WORK = os.environ.get('RUNEE_FACE_WORK', 'tools/face/work')
TMP = os.path.join(os.environ.get('TEMP', '/tmp'), 'facedraw')
RECEIVER = {('round', 'm'): 'round-buzz', ('round', 'f'): 'f-round-pixie', ('slim', 'm'): 'slim-buzz', ('slim', 'f'): 'f-slim-pixie'}
PLATES = {'round': [(1, 'stand'), (1, 'run'), (9, 'stand'), (9, 'run')], 'slim': [(5, 'stand'), (5, 'run')]}
KITS = {'base': ('', 'bare'), 'jacket': ('-jacket', 'collar'), 'race': ('-race', 'bare'), 'halfzip': ('-halfzip', 'collar'),
        'winter-ivory': ('-winter-ivory', 'bare'), 'charcoal-sage': ('-charcoal-sage', 'bare'), 'all-black': ('-all-black', 'bare')}
CODEX = [shutil.which('codex') or 'codex', 'exec', '-m', 'gpt-6.1-terra', '-c', 'model_reasoning_effort=medium', '--ephemeral', '--skip-git-repo-check']
HAIR_EN = {   # "기본 헤어"를 고를 때 머리 모양 설명(체격별헤어8 night.py 문구 + 옛 머리)
    'dandy': "a Korean dandy cut with a full soft fringe down over the forehead to just above the eyebrows",
    'two-block': "a Korean two-block cut: very short clipped sides, longer top hair swept diagonally into a comma-shaped fringe tip over one eyebrow",
    'as-perm': "a center-parted soft wavy 'as perm' with S-curved curtain bangs and soft waves over the tops of the ears",
    'half-bun': "a men's half-up bun: jaw-length hair, the top half tied into a small bun at the back of the crown, the lower half hanging loose to the jaw",
    'side-part': "a classic neat 7:3 side part with a visible part line, top hair combed smoothly sideways and back, forehead fully open, short neat sides",
    'short-up': "short hair with the front styled up and back off the forehead, short neat sides",
    'short-curly': "short tight curly hair on top with short sides",
    'buzz': "a very short even buzz cut",
    'pixie': "a soft feminine women's short cut with long wispy side-swept bangs, hair tucked behind the ears, short tapered nape",
    'hippie-perm': "a shoulder-length voluminous hippie perm with many small loose curls and see-through curly bangs",
    'top-bun': "a high round top bun on the very top of the head with a few loose wisps, forehead and ears visible, no hair hanging down",
    'braid': "one long thick three-strand braid brought forward over the front of one shoulder, slight side part, small dark hair tie",
    'ponytail': "a high ponytail tied at the back of the crown, forehead mostly open",
    'bob': "a chin-length straight bob with soft side-swept bangs",
    'long-straight': "long straight hair past the shoulders with a soft middle part",
    'wavy-short': "short soft wavy hair to the jaw",
}


def say(*a):
    print(*a, flush=True)


def winpath(p):
    return subprocess.run(['cygpath', '-w', p], capture_output=True, text=True).stdout.strip() if shutil.which('cygpath') else os.path.abspath(p)


def to_jpg(im, dst, side=1024):
    im = im.convert('RGB'); im.thumbnail((side, side), Image.LANCZOS); im.save(dst, quality=85)


def on_green(rgba, dst):
    """앱 그림(투명, 높이 1080)을 1024×1536 초록 판 가운데·발 아래 맞춤(몸 높이 87%)으로 → 긴 변 1024 JPEG"""
    im = Image.fromarray(rgba, 'RGBA') if isinstance(rgba, np.ndarray) else rgba.convert('RGBA')
    W, H = 1024, 1536
    s = (H * 0.87) / im.height
    im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
    bg = Image.new('RGBA', (W, H), (0, 177, 64, 255))
    bg.alpha_composite(im, ((W - im.width) // 2, H - round(H * 0.06) - im.height))
    to_jpg(bg, dst)


def headless(name):
    """받는 몸 앱 그림에서 머리(머리카락 + 턱 위 얼굴)를 지운 판(지시문 갈래 2)"""
    body = np.asarray(Image.open(APP + name + '.webp').convert('RGBA')).copy(); bm = np.asarray(Image.open(APP + name + '-mask.webp').convert('RGB'))
    g, f, c = HC.body_geom(body, bm)
    rr = np.arange(body.shape[0])[:, None]
    rem = ((bm[..., 0] > 50) & (rr < c + 0.8 * g['w'])) | (f & (rr < c + 2))
    rem = cv2.dilate(HC.CL.fill_holes(cv2.morphologyEx(rem.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8)) > 0).astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
    body[..., 3] = np.where(rem & (rr < c + 0.8 * g['w']), 0, body[..., 3])
    return body


# ───────────────────────── 지시문 ─────────────────────────
STYLE = ("Art style: exactly the art style of the FIRST image: theatrical 3D animated feature film look with natural Korean adult facial features, matte natural skin "
         "without pores, sweat or wrinkles, soft natural daylight from the upper left, about 4 heads tall. Clearly an adult in the late twenties to thirties, "
         "never childlike: adult proportions, adult face, no oversized head, no big baby eyes.\n"
         "The result must be an original character in this art style; do not copy any existing animated film, cartoon, game or mascot character. "
         "Absolutely no logos, no brand marks, no text, no letters, no numbers anywhere.\n"
         "FRAMING: portrait 1024x1536, exactly one character, the whole body visible from the top of the hair to the shoe soles, at exactly the same place and size "
         "as in the FIRST image.\n"
         "BACKGROUND: one flat solid pure chroma-key green color (#00B140) filling the whole picture edge to edge, as in the FIRST image. No gradient, no floor line, "
         "no shadow on the ground. No green on the character.\n"
         "Do not ask questions. Do not run shell commands. In the final answer write the saved image path and any visible problem, one line each.\n")


def hair_line(hair, pose):
    run = " While jogging, the hair moves only slightly and naturally; it keeps the same style." if pose == 'run' else ''
    if hair in (None, 'photo'):
        return ("HAIR: copy the hairstyle from the SECOND image (shape, length, part, fringe, volume, how it is tied) and its natural hair color. "
                "Long hair may fall naturally over the shoulders." + run + "\n")
    return f"HAIR: do NOT use the hairstyle of the SECOND image. Give the person {HAIR_EN.get(hair, hair)}, natural black hair.{run}\n"


def prompt(variant, sex, stage, pose, body, hair=None, glasses=False, desc=''):
    who = 'woman' if sex == 'f' else 'man'
    shape = {'round': 'a soft, round, plump build', 'slim': 'a lean, slim build'}[body]
    full = f"stage {stage} of 9 (" + ('heaviest' if stage == 1 and body == 'round' else 'lightest' if stage == 9 else 'middle') + ")"
    gl = ("GLASSES: the person wears a pair of simple thin dark-brown rectangular eyeglasses with clear lenses, sitting naturally on the nose and ears. "
          "No sunglasses, no tinted lenses.\n") if glasses else "No glasses unless the SECOND image clearly shows glasses.\n"
    fullness = ("FACE FULLNESS: match the face to this body: " + ("on this plump body the cheeks, jaw and chin are softly fuller and rounder, "
                if body == 'round' and stage <= 4 else "on this lean body the cheeks and jaw are slimmer, ") +
                "but every feature of the person (eye shape, eyebrows, nose, mouth, face shape, skin tone) stays recognizable as the same person.\n")
    likeness = ("LIKENESS: the new face must clearly look like the person in the SECOND image: copy the face shape, eye shape and eye spacing, eyelids, eyebrow "
                "shape and thickness, nose, mouth and lips, jawline, skin tone and any facial hair, translated into the art style of the FIRST image.\n")
    if desc:
        likeness += f"Notes on this person's face: {desc}\n"
    pose_w = 'standing' if pose == 'stand' else 'jogging'
    if variant == 'p2':      # 머리를 지운 판 위에 그리기
        return ("Use the image generation tool in EDIT mode to create ONE new image (1024x1536 portrait). Draw only this one image, highest quality.\n"
                f"Attached images in order:\nFIRST image = a Korean adult {who}'s body with {shape}, body {full}, {pose_w}, with the HEAD MISSING "
                "(the area above the neck is empty green). Keep EVERYTHING in it exactly the same: the body shape and size, neck, posture and pose, arm and leg positions, "
                "outfit and its colors, shoes, watch, camera angle, framing, lighting and the flat chroma-key green background.\n"
                "SECOND image = a reference photo of the person. Use it only for the face and the hair.\n"
                f"ADD ONLY THE HEAD: draw this person's head on the neck of the FIRST image, facing the same way as the body, with a natural size for an adult "
                f"about 4 heads tall (the head is about one quarter of the total body height), joined smoothly to the neck.\n"
                + likeness + fullness + hair_line(hair, pose) + gl + STYLE)
    # p1·p3: 몸 판 그대로 두고 머리만 바꿔 그리기
    keep = ("Keep EVERYTHING below the chin exactly the same: the body shape and size, neck thickness, posture and pose, arm and leg positions, outfit and its "
            "colors, shoes, watch, camera angle, framing, lighting and the flat chroma-key green background.\n")
    size = ("HEAD SIZE AND PLACE: the new head has exactly the same size, position, tilt and facing direction as the head in the FIRST image, sitting on the same neck. "
            "Do not make the head bigger.\n")
    p = ("Use the image generation tool in EDIT mode to create ONE new image (1024x1536 portrait). Draw only this one image, highest quality.\n"
         f"Attached images in order:\nFIRST image = the picture to edit: a Korean adult {who} with {shape}, body {full}, {pose_w}. " + keep +
         "SECOND image = a reference photo of a different person. Use it only for the face and the hair.\n"
         "CHANGE ONLY THE HEAD of the FIRST image: remove its face and hairstyle completely, with no trace of the old short hair, and give the character "
         "the face and hair of the person in the SECOND image.\n" + size + likeness + fullness + hair_line(hair, pose) + gl + STYLE)
    if variant == 'p3':      # p1 + 같은 사람 확인 문장과 금지 목록을 더 분명하게
        p = p.replace("SECOND image = a reference photo of a different person.",
                      "SECOND image = a reference photo of a different person (the user who will play with this character; they must recognize themselves).") \
             .replace(STYLE, "AVOID: a generic face, a younger-looking face, a bigger head, a thinner or thicker neck than the FIRST image, a visible seam at the neck, "
                      "changing the body or clothes.\n" + STYLE)
    return p


# ───────────────────────── Codex 실행 ─────────────────────────
def run_codex(text, images, log, out):
    with open(log, 'w', encoding='utf-8') as f:
        subprocess.run(CODEX + ['--image=' + ','.join(images)], input=text.encode('utf-8'), stdout=f, stderr=subprocess.STDOUT)
    r = subprocess.run([sys.executable, '-I', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'pin_output.py'), log, out],
                       capture_output=True, text=True, encoding='utf-8', errors='ignore')
    return r.stdout.strip()


def order_of(d):
    o = json.load(open(os.path.join(d, 'order.json'), encoding='utf-8'))
    sex = 'f' if o['person'].startswith('f-') else 'm'
    body = o.get('bodyType') or ('round' if '-round-' in '-' + o['person'] + '-' else 'slim')
    return o, sex, body, RECEIVER[(body, sex)]


def draw(d, variant='p1', hair='photo', glasses=False, desc='', only=None):
    """머리 그리기: raw/<L>-<자세>.png (초록 바탕 전신). 이미 있으면 건너뛴다. 3장씩 함께(포그라운드)"""
    o, sex, body, rcv = order_of(d)
    os.makedirs(os.path.join(d, 'raw'), exist_ok=True); os.makedirs(os.path.join(d, 'log'), exist_ok=True); os.makedirs(TMP, exist_ok=True)
    photo = os.path.join(d, 'photo-1024.jpg')
    if not os.path.exists(photo): raise SystemExit('먼저 shrink 를 돌려 주세요(사진을 긴 변 1024 JPEG로 줄임).')
    tp = os.path.join(TMP, os.path.basename(os.path.normpath(d)) + '-photo.jpg'); shutil.copy(photo, tp)
    jobs = [(L, pose) for L, pose in PLATES[body] if (not only or f'L{L}-{pose}' in only) and not os.path.exists(os.path.join(d, 'raw', f'L{L}-{pose}.png'))]

    def job(j):
        L, pose = j
        name = f'{rcv}-L{L}-{pose}'
        a = os.path.join(TMP, f'{os.path.basename(os.path.normpath(d))}-{name}.jpg')
        on_green(headless(name) if variant == 'p2' else Image.open(APP + name + '.webp'), a)
        t0 = time.time()
        msg = run_codex(prompt(variant, sex, L, pose, body, hair, glasses, desc), [winpath(a), winpath(tp)],
                        os.path.join(d, 'log', f'L{L}-{pose}.txt'), os.path.join(d, 'raw', f'L{L}-{pose}.png'))
        os.remove(a)
        return f'L{L}-{pose}', round(time.time() - t0), msg

    t0 = time.time(); res = []
    with ThreadPoolExecutor(3) as ex:
        for i in range(0, len(jobs), 3):
            for r in ex.map(job, jobs[i:i + 3]):
                say('그림', *r); res.append(r)
    os.remove(tp)
    meta = dict(variant=variant, hair=hair, glasses=glasses, desc=desc, receiver=rcv, body=body, sex=sex)
    log = os.path.join(d, 'draw.json'); old = json.load(open(log, encoding='utf-8')) if os.path.exists(log) else {'runs': []}
    old['runs'].append(dict(meta, at=time.strftime('%Y-%m-%d %H:%M'), seconds=round(time.time() - t0), calls=[list(r[:2]) for r in res]))
    json.dump(old, open(log, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    return res


# ───────────────────────── 합성 ─────────────────────────
def head_for(body, L, pose):
    if body == 'round': return f'L{1 if L <= 4 else 9}-{pose}'
    return f'L5-{pose}'


def frame_back(comp, hmask, info, W):
    """place()가 좌우를 넓혀 자른 그림을 받는 몸의 원래 틀(가로 W)로 되돌린다. 틀 밖으로 나간 머리카락 픽셀 수도 센다"""
    x_off = info['x_off']; H_ = comp.shape[0]
    out = np.zeros((H_, W, 4), np.uint8); mk = np.zeros((H_, W, 3), np.uint8)
    sx0 = max(0, -x_off); dx0 = max(0, x_off); w = min(comp.shape[1] - sx0, W - dx0)
    out[:, dx0:dx0 + w] = comp[:, sx0:sx0 + w]; mk[:, dx0:dx0 + w] = hmask[:, sx0:sx0 + w]
    lost = int((comp[..., 3] > 60).sum() - (out[..., 3] > 60).sum())
    return out, mk, lost


def compose(d, kits=('base', 'jacket', 'race')):
    o, sex, body, rcv = order_of(d)
    hd = os.path.join(d, 'head'); od = os.path.join(d, 'out', 'whole'); os.makedirs(hd, exist_ok=True); os.makedirs(od, exist_ok=True)
    heads = {}
    for L, pose in PLATES[body]:
        k = f'L{L}-{pose}'; raw = os.path.join(d, 'raw', k + '.png')
        if not os.path.exists(raw): raise SystemExit(f'머리 그림이 없어요: {raw} (draw 먼저)')
        HC.save_head(*HC.make_head(raw, neck=NECK), os.path.join(hd, k + '.png'))
        heads[k] = HC.load_head(os.path.join(hd, k + '.png'))
    # (머리 크기 이어 주기) 둥근 몸은 L1~L4에 L1 머리, L5~L9에 L9 머리를 쓴다. 그대로 두면 L4→L5에서 얼굴 폭이 약 15% 줄었다(12-16 시험).
    # 단계마다 "새 얼굴 폭 / 받는 몸 원래 얼굴 폭"을 재서, 양끝(L1·L9) 값을 잇는 직선이 되도록 배율을 곱한다(0.85~1.15 안).
    def ratio(L, pose):
        b0 = f'{rcv}-L{L}-{pose}'
        bi = np.asarray(Image.open(APP + b0 + '.webp').convert('RGBA')); bmk = np.asarray(Image.open(APP + b0 + '-mask.webp').convert('RGB'))
        g, f, c = HC.body_geom(bi, bmk); hi = heads[head_for(body, L, pose)][4]
        ys = np.nonzero(bi[..., 3] > 128)[0]
        return ((ys.max() - g['y']) / hi['ref_body']) * hi['w'] / g['w']
    mul = {}
    for pose in ('stand', 'run'):
        rs = {L: ratio(L, pose) for L in range(1, 10)}
        for L in range(1, 10):
            tgt = rs[1] + (rs[9] - rs[1]) * (L - 1) / 8 if body == 'round' else rs[L]
            mul[(L, pose)] = float(np.clip(tgt / rs[L], 0.85, 1.15))
    stats = {}
    for L in range(1, 10):
        for pose in ('stand', 'run'):
            b0 = f'{rcv}-L{L}-{pose}'
            ref = (np.asarray(Image.open(APP + b0 + '.webp').convert('RGBA')), np.asarray(Image.open(APP + b0 + '-mask.webp').convert('RGB')))
            rc = np.asarray(Image.open(APP + b0 + '-cloth.webp').convert('RGB'))[..., 0].astype(np.float32) / 255      # 기본 반팔 옷 지도: 어깨·가슴은 옛 목이 아니다
            for kit in kits:
                sfx, mode = KITS[kit]
                bn = b0 + sfx
                if not os.path.exists(APP + bn + '.webp'): continue
                body_im = ref[0] if not sfx else np.asarray(Image.open(APP + bn + '.webp').convert('RGBA'))
                bm = ref[1] if not sfx else np.asarray(Image.open(APP + bn + '-mask.webp').convert('RGB'))
                cl = np.asarray(Image.open(APP + bn + '-cloth.webp').convert('RGB'))[..., 0].astype(np.float32) / 255 if os.path.exists(APP + bn + '-cloth.webp') else None
                comp, hmask, info = FC.place(heads[head_for(body, L, pose)], body_im, bm, mode, ref=ref, scale='body', cloth=cl, ref_cloth=rc, scale_mul=mul[(L, pose)])
                comp, hmask, lost = frame_back(comp, hmask, info, body_im.shape[1])
                info['hair_lost_px'] = lost; info['scale_mul'] = round(mul[(L, pose)], 3)
                im = Image.fromarray(comp, 'RGBA')
                im.save(os.path.join(od, bn + '.webp'), quality=90, method=4)
                Image.fromarray(hmask, 'RGB').save(os.path.join(od, bn + '-mask.webp'), lossless=True, quality=10, method=1)
                if not sfx and os.path.exists(APP + bn + '-s.webp'):
                    im.resize(Image.open(APP + bn + '-s.webp').size, Image.LANCZOS).save(os.path.join(od, bn + '-s.webp'), quality=88, method=4)
                stats[bn] = info
    json.dump(stats, open(os.path.join(d, 'compose.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    say('합성', len(stats), '장 →', od)
    return stats


# ───────────────────────── 검수판 ─────────────────────────
def sheet(d, kits=('base', 'jacket', 'race'), photo=None, out=None):
    """[입력 얼굴 | 9단계 서기·달리기 × 옷] + 아래 줄 인증 카드 크기(몸 높이 120·60px)"""
    o, sex, body, rcv = order_of(d)
    od = os.path.join(d, 'out', 'whole')
    cell = 300; rows = []
    ph = photo or os.path.join(d, 'photo-1024.jpg')
    face = Image.open(ph).convert('RGB') if os.path.exists(ph) else Image.new('RGB', (cell, cell), (200, 200, 200))
    face.thumbnail((cell, cell))
    for kit in kits:
        sfx = KITS[kit][0]
        for pose in ('stand', 'run'):
            row = Image.new('RGB', (cell * 10, cell), (236, 236, 232)); row.paste(face, (0, 0))
            for L in range(1, 10):
                p = os.path.join(od, f'{rcv}-L{L}-{pose}{sfx}.webp')
                if not os.path.exists(p): continue
                im = Image.open(p).convert('RGBA'); im.thumbnail((cell, cell - 6), Image.LANCZOS)
                bg = Image.new('RGBA', (cell, cell), (236, 236, 232, 255)); bg.alpha_composite(im, ((cell - im.width) // 2, cell - im.height))
                row.paste(bg.convert('RGB'), (cell * L, 0))
            rows.append(row)
    small = Image.new('RGB', (cell * 10, 140), (255, 255, 255))
    x = 10
    for h in (120, 60):
        for L in (1, 5, 9):
            for pose in ('stand', 'run'):
                p = os.path.join(od, f'{rcv}-L{L}-{pose}.webp')
                if not os.path.exists(p): continue
                im = Image.open(p).convert('RGBA'); s = h / im.height; im = im.resize((max(1, round(im.width * s)), h), Image.LANCZOS)
                bg = Image.new('RGBA', (im.width, h), (255, 255, 255, 255)); bg.alpha_composite(im); small.paste(bg.convert('RGB'), (x, 135 - h)); x += im.width + 8
        x += 30
    W = cell * 10; H = cell * len(rows) + 140
    sh = Image.new('RGB', (W, H), (255, 255, 255))
    for i, r in enumerate(rows): sh.paste(r, (0, i * cell))
    sh.paste(small, (0, cell * len(rows)))
    out = out or os.path.join(d, 'sheet.jpg')
    sh.save(out, quality=88)
    say('검수판', out)
    return out


# ───────────────────────── 사진 다루기·묶음 ─────────────────────────
def shrink(d):
    src = os.path.join(d, 'photo.jpg')
    im = ImageOps.exif_transpose(Image.open(src))
    to_jpg(im, os.path.join(d, 'photo-1024.jpg'))
    say('사진 줄임', os.path.join(d, 'photo-1024.jpg'))


def wipe(d):
    """이 PC의 사진(원본·줄인 사본)과 임시 사본 지우기. 문지기 쪽은 face.mjs drop"""
    for n in ('photo.jpg', 'photo-1024.jpg'):
        p = os.path.join(d, n)
        if os.path.exists(p): os.remove(p); say('지움', p)
    if os.path.isdir(TMP):
        for n in os.listdir(TMP):
            if n.startswith(os.path.basename(os.path.normpath(d)) + '-'): os.remove(os.path.join(TMP, n))


def pack(d, face_id=None):
    """tools/face/face.mjs 의 pack을 부른다(out/ 아래 webp를 묶음으로). 처리 폴더 이름이 사진 id(64자)가 아닌 시험 폴더도 묶을 수 있게 직접 부른다"""
    o, sex, body, rcv = order_of(d)
    od = os.path.abspath(d).replace('\\', '/')
    js = ("import {readFile,readdir,writeFile} from 'node:fs/promises';import {join,relative} from 'node:path';import {createHash,randomBytes} from 'node:crypto';"
          "import {makeFacePack,readFacePack} from './app/character/face-pack.js';import {PEOPLE} from './app/character/whole-data.js';"
          "const d=process.argv[1],person=process.argv[2],bt=process.argv[3],fid=process.argv[4];"
          "async function walk(x){const o=[];for(const e of await readdir(x,{withFileTypes:true})){const p=join(x,e.name);if(e.isDirectory())o.push(...await walk(p));else o.push(p)}return o}"
          "const out=join(d,'out');const files=[];for(const p of await walk(out)){if(!p.endsWith('.webp'))continue;files.push({n:relative(out,p).replace(/\\\\/g,'/'),bytes:new Uint8Array(await readFile(p))})}"
          "const sha=async b=>createHash('sha256').update(b).digest('hex');const v=randomBytes(4).toString('hex');"
          "const bytes=await makeFacePack(fid,v,{person,bodyType:bt,made:new Date().toISOString().slice(0,10)},files,sha);"
          "const chk=readFacePack(bytes,PEOPLE);if(!chk.ok){console.error('묶음 검사에 걸림: '+chk.reason);process.exit(1)}"
          "await writeFile(join(d,fid+'.face'),bytes);console.log(JSON.stringify({file:join(d,fid+'.face'),faceId:fid,files:files.length,bytes:bytes.length}))")
    fid = face_id or ('f' + os.urandom(5).hex())
    r = subprocess.run(['node', '--input-type=module', '-e', js, od, rcv, body, fid], capture_output=True, text=True, encoding='utf-8')
    if r.returncode: raise SystemExit(r.stderr)
    say('묶음', r.stdout.strip()); return json.loads(r.stdout)


def make_photo(src_png, dst):
    """시험용: T5 인물 원본(초록 바탕)에서 머리·어깨만 잘라 밝은 벽 바탕의 "셀카" 꼴 JPEG로"""
    rgba = np.asarray(key(HC.open_src(src_png))).copy()
    hm, sk, _ = masks(rgba)
    g, f = HC.face_from_skin(sk > 0.5, rgba[..., 3]); cd = HC.chin_y(f, g); w = g['w']
    ys = np.nonzero(rgba[..., 3] > 128)[0]
    y0 = max(0, int(ys.min() - 0.25 * w)); y1 = min(rgba.shape[0], int(cd + 0.9 * w))
    side = y1 - y0; x0 = int(g['cx'] - side / 2)
    im = Image.fromarray(rgba, 'RGBA'); bg = Image.new('RGBA', im.size, (226, 221, 212, 255)); bg.alpha_composite(im)
    crop = bg.crop((x0, y0, x0 + side, y1)).convert('RGB').resize((768, 768), Image.LANCZOS)
    crop.save(dst, quality=85); say('사진 대신', dst)


def main():
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('cmd'); ap.add_argument('args', nargs='*')
    ap.add_argument('--variant', default='p1'); ap.add_argument('--hair', default='photo'); ap.add_argument('--glasses', action='store_true')
    ap.add_argument('--desc', default=''); ap.add_argument('--kits', default='base,jacket,race'); ap.add_argument('--only', default='')
    ap.add_argument('--face-id', default=None)
    a = ap.parse_args()
    kits = list(KITS) if a.kits == 'all' else a.kits.split(',')
    if a.cmd == 'photo': return make_photo(*a.args)
    d = a.args[0] if os.path.isdir(a.args[0]) else os.path.join(WORK, a.args[0])
    only = [x for x in a.only.split(',') if x]
    if a.cmd == 'shrink': shrink(d)
    elif a.cmd == 'draw': draw(d, a.variant, a.hair, a.glasses, a.desc, only)
    elif a.cmd == 'compose': compose(d, kits)
    elif a.cmd == 'sheet': sheet(d, kits)
    elif a.cmd == 'pack': pack(d, a.face_id)
    elif a.cmd == 'wipe': wipe(d)
    elif a.cmd == 'all':
        t0 = time.time()
        if os.path.exists(os.path.join(d, 'photo.jpg')): shrink(d)
        draw(d, a.variant, a.hair, a.glasses, a.desc); compose(d, kits); sheet(d, kits); pack(d, a.face_id); wipe(d)
        say(f'끝 {round(time.time() - t0)}초. 검수판을 보고 괜찮으면 node tools/face/face.mjs push <id> → drop <id> → clean <id>')
    else:
        raise SystemExit(__doc__)


if __name__ == '__main__':
    main()
