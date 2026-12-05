# -*- coding: utf-8 -*-
"""3단계 밤 작업 (2026-12-05). 프로젝트 맨 위에서: python -I art/점검/체격별헤어8/도구/night.py <body|glasses> [최대초] [id ...]
- body: 새 18명 × 1~5단계 × 서기·달리기 맨몸 원본. 자리를 넘겨준 인물의 같은 단계·자세 앱 그림을 "고칠 그림"으로,
        새 인물의 1단계 서기 시안을 "머리 기준"으로 붙여 머리만 바꾼다 → 원본/<새id>-<단계>-<자세>.png
- glasses: 원본/<id>.png 에 안경만 더한 그림 → 안경원본/<id>.png (glasses.py와 같은 지시, 원본 그대로 붙임)
- 이미 있는 그림은 건너뛴다(이어 돌리기). 3개씩 함께. 최대초가 지나면 새 일을 시작하지 않는다. 06:45 뒤에도 시작하지 않는다.
- Codex: gpt-6.1-terra medium --ephemeral (전역 지침 표: 그림 작업)
"""
import sys, os, subprocess, time, shutil, re, datetime
from concurrent.futures import ThreadPoolExecutor
from PIL import Image

ROOT = 'art/점검/체격별헤어8'
APP = 'app/assets/character/whole'
TMP = os.path.join(os.environ.get('TEMP', '/tmp'), 'hair8night')
os.makedirs(TMP, exist_ok=True)
for d in ('원본', '안경원본', '로그/밤'):
    os.makedirs(f'{ROOT}/{d}', exist_ok=True)

SLOT = {  # 새 인물 ← 자리를 넘겨준 인물(얼굴·몸·옷·수염 그대로)
    'round-half-bun': 'round-ponytail', 'round-dandy': 'round-bob', 'round-as-perm': 'round-long-straight', 'round-two-block': 'round-wavy-short',
    'slim-half-bun': 'slim-ponytail', 'slim-dandy': 'slim-bob', 'slim-as-perm': 'slim-long-straight', 'slim-two-block': 'slim-wavy-short',
    'round-side-part': 'round-side-part', 'slim-side-part': 'slim-side-part',
    'f-round-top-bun': 'f-round-short-up', 'f-round-braid': 'f-round-side-part', 'f-round-hippie-perm': 'f-round-short-curly', 'f-round-pixie': 'f-round-buzz',
    'f-slim-top-bun': 'f-slim-short-up', 'f-slim-braid': 'f-slim-side-part', 'f-slim-hippie-perm': 'f-slim-short-curly', 'f-slim-pixie': 'f-slim-buzz',
}
HAIR_EN = {
    'dandy': "a Korean dandy cut with a full soft fringe down over the forehead to just above the eyebrows",
    'two-block': "a Korean two-block cut: very short clipped sides, longer top hair swept diagonally into a comma-shaped fringe tip over one eyebrow",
    'as-perm': "a center-parted soft wavy 'as perm' with S-curved curtain bangs and soft waves over the tops of the ears",
    'half-bun': "a men's half-up bun: jaw-length hair, the top half tied into a small bun at the back of the crown, the lower half hanging loose to the jaw",
    'side-part': "a classic neat 7:3 side part with a visible part line, top hair combed smoothly sideways and back, forehead fully open, short neat sides",
    'pixie': "a soft feminine women's short cut with long wispy side-swept bangs, hair tucked behind the ears, short tapered nape",
    'hippie-perm': "a shoulder-length voluminous hippie perm with many small loose curls and see-through curly bangs",
    'top-bun': "a high round top bun on the very top of the head with a few loose wisps, forehead and ears visible, no hair hanging down",
    'braid': "one long thick three-strand braid brought forward over the front of one shoulder, slight side part, small dark hair tie",
}
OLD = {'round-ponytail': 'high ponytail', 'round-bob': 'chin-length bob', 'round-long-straight': 'long straight hair', 'round-wavy-short': 'short wavy hair',
       'f-round-short-up': 'short hair styled up', 'f-round-side-part': 'short side-parted hair', 'f-round-short-curly': 'short curly hair', 'f-round-buzz': 'very short buzz cut',
       'round-side-part': 'side-parted hair with a fringe'}
REF_ID = {'round-short-up': 'm', 'f-slim-ponytail': 'w'}
CODEX = [shutil.which('codex') or 'codex', 'exec', '-m', 'gpt-6.1-terra', '-c', 'model_reasoning_effort=medium', '--ephemeral', '--skip-git-repo-check']


def hair_of(nid):
    return re.sub(r'^(f-)?(round|slim)-', '', nid)


def winpath(p):
    return subprocess.run(['cygpath', '-w', p], capture_output=True, text=True).stdout.strip() if shutil.which('cygpath') else os.path.abspath(p)


def green_jpg(src_webp, dst):
    im = Image.open(src_webp).convert('RGBA')
    W, H = 1024, 1536
    s = (H * 0.87) / im.height
    im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
    bg = Image.new('RGBA', (W, H), (0, 177, 64, 255))
    bg.alpha_composite(im, ((W - im.width) // 2, H - round(H * 0.06) - im.height))
    bg = bg.convert('RGB'); bg.thumbnail((1024, 1024)); bg.save(dst, quality=85)


def small_jpg(src_png, dst):
    im = Image.open(src_png).convert('RGB'); im.thumbnail((1024, 1024)); im.save(dst, quality=85)


def body_prompt(nid, st, pose):
    who = 'woman' if nid.startswith('f-') else 'man'
    slot = SLOT[nid]; old = slot.split('-', 1)[1] if not slot.startswith('f-') else slot.split('-', 2)[2]
    return (
        "Use the image generation tool in EDIT mode to create ONE new image (1024x1536 portrait). Draw only this one image, highest quality.\n"
        f"Attached images in order:\nFIRST image = the picture to edit: a Korean adult {who} (late twenties to early thirties) at body stage {st} of 5, "
        f"{'standing' if pose == 'stand' else 'jogging'}. Keep EVERYTHING in it exactly the same: the same face, facial hair if any, expression, skin tone, "
        "body shape and body size, posture and pose, arm and leg positions, outfit and its colors, shoes, watch, camera angle, framing, lighting, art style "
        "and the flat chroma-key green background.\n"
        "SECOND image = the SAME person with the NEW hairstyle (body stage 1, standing). Use it only for the hairstyle: copy its hair shape, length, volume, "
        "part, fringe and how it is tied exactly.\n"
        f"CHANGE ONLY THE HAIRSTYLE of the FIRST image: remove the old hairstyle ({old.replace('-', ' ')}) completely, with no trace of its shape or length, "
        f"and give the person the hairstyle from the SECOND image: {HAIR_EN[hair_of(nid)]}. Natural black hair. "
        + ("While jogging, the hair moves only slightly and naturally; it keeps the same style. " if pose == 'run' else '') +
        "Do not change the body stage: the body must stay exactly as in the FIRST image, not as in the SECOND.\n"
        "FRAMING: portrait 1024x1536, exactly one character, the whole body visible from the top of the hair to the shoe soles, centered horizontally, "
        "top of the hair about 7% below the top edge, shoe soles about 6% above the bottom edge.\n"
        "BACKGROUND: one flat solid pure chroma-key green color (#00B140) filling the whole picture edge to edge. No gradient, no floor line, no shadow on the ground, "
        "no props. No green on the character, no green hair tie.\n"
        "Art style: theatrical 3D animated feature film look with natural Korean adult facial features, matte natural skin without pores or sweat, soft natural "
        "daylight from the upper left, about 4 heads tall. Clearly an adult. Arms and legs smooth with no visible muscle definition.\n"
        "Original character that does not resemble any existing animated film, cartoon, game or mascot character or any real person. Absolutely no logos, "
        "no brand marks, no text, no letters, no numbers anywhere.\n"
        "Do not ask questions. Do not run shell commands. In the final answer write the saved image path and any visible problem, one line each.\n")


GL_PROMPT = (
    "Use the image generation tool in EDIT mode on the attached image to create ONE new image (1024x1536 portrait). Draw only this one image.\n"
    "Edit request: add ONLY a pair of simple thin dark-brown rectangular eyeglasses with clear lenses, sitting naturally on the nose and ears, fitting the face. "
    "Keep EVERYTHING else exactly the same as the input image: the same face, expression, hair, body, pose, clothes, colors, lighting, framing, size and the flat "
    "green background. Do not redraw or restyle anything else. No sunglasses, no tinted lenses. No logos, text or numbers.\n"
    "Do not ask questions. Do not run shell commands. In the final answer write the saved image path and any visible change outside the glasses, one line each.\n")


def run_codex(prompt, images, log, out):
    with open(log, 'w', encoding='utf-8') as f:
        subprocess.run(CODEX + ['--image=' + ','.join(images)], input=prompt.encode('utf-8'), stdout=f, stderr=subprocess.STDOUT)
    r = subprocess.run([sys.executable, '-I', 'art/전신/도구/pin_output.py', log, out], capture_output=True, text=True, encoding='utf-8', errors='ignore')
    return r.stdout.strip()


def body_job(j):
    nid, st, pose = j
    i = f'{nid}-{st}-{pose}'
    slot = SLOT[nid]; sid = REF_ID.get(slot, slot)
    a = os.path.join(TMP, f'{i}-a.jpg'); b = os.path.join(TMP, f'{nid}-hair.jpg')
    green_jpg(f'{APP}/{sid}-{st}-{pose}.webp', a)
    if not os.path.exists(b): small_jpg(f'{ROOT}/원본/{nid}-1-stand.png', b)
    msg = run_codex(body_prompt(nid, st, pose), [winpath(a), winpath(b)], f'{ROOT}/로그/밤/{i}.txt', f'{ROOT}/원본/{i}.png')
    os.remove(a)
    return i, msg


def glasses_job(i):
    src = os.path.join(TMP, f'{i}-base.png'); shutil.copy(f'{ROOT}/원본/{i}.png', src)
    msg = run_codex(GL_PROMPT, [winpath(src)], f'{ROOT}/로그/밤/gl-{i}.txt', f'{ROOT}/안경원본/{i}.png')
    os.remove(src)
    return i, msg


def main():
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    mode = sys.argv[1]; budget = int(sys.argv[2]) if len(sys.argv) > 2 else 540; only = sys.argv[3:]
    t0 = time.time()
    if mode == 'body':
        jobs = [(n, s, p) for n in SLOT for s in range(1, 6) for p in ('stand', 'run') if not (s == 1 and p == 'stand')]
        jobs = [j for j in jobs if not os.path.exists(f'{ROOT}/원본/{j[0]}-{j[1]}-{j[2]}.png')]
        if only: jobs = [j for j in jobs if f'{j[0]}-{j[1]}-{j[2]}' in only]
        fn = body_job
    else:
        ids = sorted(f[:-4] for f in os.listdir(f'{ROOT}/원본') if f.endswith('.png'))
        jobs = [i for i in ids if not os.path.exists(f'{ROOT}/안경원본/{i}.png')]
        if only: jobs = [j for j in jobs if j in only]
        fn = glasses_job
    print('남은 일', len(jobs), flush=True)
    done = 0
    with ThreadPoolExecutor(3) as ex:
        while jobs:
            now = datetime.datetime.now()
            if time.time() - t0 > budget or (now.hour == 6 and now.minute >= 45) or 7 <= now.hour < 12:
                break
            batch, jobs = jobs[:3], jobs[3:]
            for i, msg in ex.map(fn, batch):
                print(i, '|', msg, flush=True); done += 1
    print('이번에 함', done, '남음', len(jobs), flush=True)


if __name__ == '__main__':
    main()
