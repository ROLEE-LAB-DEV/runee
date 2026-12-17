# -*- coding: utf-8 -*-
"""닮은 러너 운영자 그림 도구 (2026-12-16 밤, 지시문 briefs/그림-닮은러너-Codex머리그리기.md, 결정 briefs/결정-2026-12-16-닮은러너.md)
사진 한 장 → Codex로 "이용자가 고른 체형의 몸 판 위에" 머리 그리기 → 기존 몸·옷 7벌·9단계·달리기 추가 컷에 합성 → 앱 그림 묶음(.face, design/A18)
(12-16 다듬기, briefs/그림-닮은러너-다듬기.md) 사진을 받는 모델은 Codex 하나다. 운영자(Claude)는 사진을 열지 않는다:
  지시문 p4는 Codex가 사진을 보고 특징을 스스로 정해 그린다(--desc 쓰지 않음). 검수판에는 사진을 넣지 않고, 닮음 판정은 check 단계의 Codex가 한다.

처리 폴더: tools/face/work/<id>/ (git 밖). 운영 순서(프로젝트 맨 위에서, 한 사람 약 4~6분):
  node tools/face/face.mjs pull                                  # work/<id>/photo.jpg + order.json
  python -I art/전신/도구/face_draw.py all <id> [--fresh] [--hair photo|<헤어id>] [--glasses] [--kits all|base,jacket,race,...]
      = shrink(사진을 긴 변 1024 JPEG로) → stylize(그림결 얼굴) → draw(Codex p6, 둥근 몸 4장·마른 몸 2장, 3장 이하씩 포그라운드) → compose(9단계×자세×옷 7벌 + 달리기 추가 컷)
        → sheet(검수판, 사진 없음, 맨 왼쪽은 그림결 얼굴) → check(Codex 닮음·그림결 판정 → check.md, 끝 줄 "통과") → pack(.face).  사진은 지우지 않는다.
  (검수판 work/<id>/sheet.jpg와 check.md를 보고) node tools/face/face.mjs push <id> → drop <id>(사진 지우기) → clean <id>(폴더 통째)
  검수판·check.md만 본다. photo.jpg·photo-1024.jpg는 열지 않는다.
(12-16 낮 두 단계, briefs/그림-닮은러너-두단계.md) 진짜 사진을 바로 넣으면 머리가 실사로 나왔다(지인 시험). 그래서 기본값은 두 단계다:
  stylize = 사진 + 기본 인물 머리 3개(그림결 기준) → Codex가 그 사람을 T5 그림결 얼굴 한 장(face-t5.png, 정면 어깨 위)으로 옮긴다
  draw(p6) = 그 그림결 얼굴을 사진 자리에 넣어 몸 판 위에 머리를 그린다(사진은 이 단계에 보내지 않는다).
             둥근 몸은 L1 두 장을 먼저 그리고, L9를 그릴 때 같은 자세 L1 머리를 셋째 그림으로 붙여 머리 모양을 맞춘다.
(12-18 3차, briefs/그림-닮은러너-3차-결과.md) stylize에 보내는 사진은 soften_photo(긴 변 768, 잔결 누그러뜨림, 흑백 판단)를 거친다.
  STYLIZE_Q에 "사진 상태 무시·세부 수준·부드러운 뼈대·표정 그대로"를 더했다. --hair <헤어id>는 p6에서 얼굴만 그림결 얼굴에서, 머리는 정한 모양으로.
  머리 잘라 내기(head_only_compose.make_head)는 빛 받은 밝은 머리카락까지 머리로 넣는다(여성 달리기 머리 왼쪽이 잘리던 원인).
  all = shrink → stylize → draw → compose → sheet → check → pack. **사진을 지우지 않는다**(검수가 "다시 그리기"면 사진이 있어야 함).
        사진은 push 뒤 face.mjs drop·clean이 지운다. 이 PC 사진만 먼저 지울 때는 wipe를 따로 부른다.
  다시 그리기: all <id> --fresh (그림결 얼굴·머리·합성을 지우고 처음부터. 사진은 그대로)
낱 단계: shrink | stylize | draw | compose | sheet | check | describe | pack | wipe   (모두 <id> 하나를 받는다. 다시 돌리면 이미 있는 머리는 건너뛴다)
시험용:  photo <T5 원본.png> <출력.jpg>   (기존 인물 그림에서 "사진 대신" 쓸 얼굴 사진 꼴을 만든다. 진짜 사진에는 쓰지 않는다)
지시문 갈래(--variant): p6(기본, 두 단계) | p4(사진을 바로 몸 판에, 12-16 지인 시험에서 실사로 나옴) | p5(Codex가 describe로 특징 글을 따로 써서 p3에 넣음) | p3(--desc 사람이 쓴 특징 글, 옛 판) | p1 | p2

order.json: { "person": "<이용자가 고른 기본 인물>", "bodyType": "round"|"slim" } (문지기에서 받은 그대로). 체격(남/여)은 인물 id(f-)로 정한다.
받는 몸(머리를 그릴 몸 판·합성할 몸) = 그 체격·체형의 짧은 머리 인물: round-buzz / f-round-pixie / slim-buzz / f-slim-pixie.
묶음의 그림 이름도 이 인물로 짓는다(앱은 입을 때 이 인물로 바꾸고, 벗으면 돌아간다: design/A18 5장). 그래야 옷 지도·번호표 자리가 틀과 맞는다.
머리 장수: 둥근 몸 L1·L9 × 서기·달리기 = 4장(L1~L4는 L1 머리, L5~L9는 L9 머리), 마른 몸 L5 × 서기·달리기 = 2장(모든 단계). 달리기 추가 컷(run-mid·run2)은 달리기 머리를 쓴다.
Codex: 그림결 옮기기·그리기·특징 글 gpt-6.1-terra medium, 닮음·그림결 판정 gpt-6.3-astra high, 모두 --ephemeral. 몸 판·사진은 긴 변 1024 JPEG(품질 85)로 줄여 붙인다.
"""
import sys, os, json, re, shutil, subprocess, time, argparse
from concurrent.futures import ThreadPoolExecutor
import numpy as np, cv2
from PIL import Image, ImageOps, ImageDraw, ImageFont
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


STUDY = ("BEFORE DRAWING: study the SECOND image closely and decide for yourself the 5 to 7 features that make this person recognizable "
         "(for example face shape, eye shape and eyelids, eyebrow shape, nose, mouth and smile, cheeks, jawline, hairline, hair texture, facial hair, glasses, moles). "
         "Keep every one of them in the new face. Do not write these features or any description of the person in your answer.\n")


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
    if variant == 'p5':      # (12-16 다듬기) p3과 같되 "얼굴 특징 한 줄"을 Codex가 사진을 보고 따로 쓴 글(describe)로 채운다
        return prompt('p3', sex, stage, pose, body, hair, glasses, desc)
    if variant == 'p4':      # (12-16 다듬기) p3에서 "얼굴 특징 한 줄"(Claude가 사진을 보고 쓰던 것)을 빼고, Codex가 사진을 보고 특징을 스스로 정한다
        p = prompt('p3', sex, stage, pose, body, hair, glasses, '')
        return p.replace("LIKENESS:", STUDY + "LIKENESS:")
    if variant == 'p3':      # p1 + 같은 사람 확인 문장과 금지 목록을 더 분명하게
        p = p.replace("SECOND image = a reference photo of a different person.",
                      "SECOND image = a reference photo of a different person (the user who will play with this character; they must recognize themselves).") \
             .replace(STYLE, "AVOID: a generic face, a younger-looking face, a bigger head, a thinner or thicker neck than the FIRST image, a visible seam at the neck, "
                      "changing the body or clothes.\n" + STYLE)
    return p


# ── (12-16 낮) 두 단계: 첫 단계 "그림결로 옮기기" 지시문 ──
STYLIZE_Q = ("Use the image generation tool to create ONE new image (1024x1024 square). Draw only this one image, highest quality.\n"
    "Attached images in order:\n"
    "FIRST image = the ART STYLE reference: three original characters of our game, drawn as head-and-shoulders close-ups. They are NOT the person; use them only for the art style.\n"
    "SECOND image = a photo of a real person (the user who will play with this character; they must recognize themselves).\n"
    "TASK: draw THIS PERSON as a new character of our game, in exactly the art style of the FIRST image: a theatrical 3D animated feature film look, "
    "simple clean rounded shapes, smooth matte skin with soft even shading, no pores, no skin texture, no sweat, no wrinkles, no photographic detail, "
    "slightly simplified and stylized facial features exactly like the characters in the FIRST image, soft natural daylight from the upper left. "
    "It must look like a frame from the same animated film as the FIRST image, NOT like a photo, NOT like a realistic 3D render, NOT like a painted portrait.\n"
    # (12-17 3차) 고해상도·흑백·강한 조명의 사진은 세부가 많이 남아 실사 느낌이 났다(남성), 작고 부드러운 사진은 더 캐릭터 같았다(여성). 사진 상태를 따라가지 않게 한다
    "PHOTO CONDITIONS DO NOT MATTER: the photo may be large and sharp, black-and-white, retouched, lit by hard studio light, or small and soft. Ignore all of that. "
    "Take only the SHAPES from the photo (face shape, features, hairstyle, expression). Never copy its lighting, contrast, hard shadows, skin texture, pores, stubble texture, "
    "individual hair strands, sharpness or color treatment. Every user, whatever the photo, must come out at the SAME level of detail and simplicity as the FIRST image.\n"
    "DETAIL LEVEL: exactly as simple as the characters in the FIRST image: hair as a few large smooth clumps with soft highlights, never single strands; "
    "eyes, nose and lips drawn with the same few simple shapes as in the FIRST image; facial hair, if any, as a soft flat shadow shape without texture.\n"
    "SOFT SHAPES like the FIRST image: no sharp cheekbones, no folds or lines from the nose to the mouth, no lines under the eyes, softly rounded cheeks with a light natural blush, "
    "a soft rounded nose tip, eyes drawn the way the FIRST image draws them (clear dark irises with a small highlight). Keep the person's face outline (long, round, square or narrow), "
    "eye shape and eyelids so they are still recognizable.\n"
    "{GRAY}"
    # (12-16 시험) 눈을 조금 크게·코 단순하게·얼굴 길이 지키기 문장을 더한 2판도 견줬으나 두 번째 눈이 1판을 골라 넣지 않았다(결과 문서 참고)
    "BEFORE DRAWING: study the SECOND image and decide for yourself the 5 to 7 features that make this person recognizable "
    "(for example face shape, jawline, eye shape and eyelids, eye spacing, eyebrow shape and thickness, nose, mouth and smile, cheeks, hairline, skin tone, facial hair, glasses, moles). "
    "Keep every one of them, translated into the simple style. Do not write these features or any description of the person in your answer.\n"
    "HAIR: copy the hairstyle from the SECOND image (shape, length, part, fringe, volume, how it is tied) and its natural hair color, drawn in the simple style of the FIRST image.\n"
    "GLASSES: keep glasses only if the SECOND image clearly shows them.\n"
    "Clearly an adult in the late twenties to thirties, never childlike: adult face, no big baby eyes.\n"
    "FRAMING: head and shoulders only, facing straight to the viewer, centered, the top of the hair well inside the picture with space above it, "
    "plain simple round-neck gray T-shirt.\n"
    # (12-17 3차) "slight closed-mouth smile"로 고정하니 사진의 환한 웃음이 줄었다(여성)
    "EXPRESSION: copy the expression of the SECOND image as it is. If the person smiles broadly, draw the same broad smile: the same mouth shape and opening, "
    "the teeth if they show (one clean simple white shape), the raised round cheeks and the smiling crescent-shaped eyes. If the smile is small, keep it small. "
    "Do not tone the smile down. Keep it a natural, warm adult smile with smooth skin, no wrinkles or lines around the eyes and mouth.\n"
    "BACKGROUND: one flat plain light gray color (#E6E6E2) filling the whole picture. No pattern, no gradient, no props.\n"
    "Original character only: do not copy any existing animated film, cartoon, game or mascot character, and do not make the person look like any celebrity. "
    "No logos, no text, no letters, no numbers.\n"
    "Do not ask questions. Do not run shell commands. In the final answer write the saved image path, one line.\n")
GRAY_Q = ("The photo is black-and-white: give the person a natural warm Korean adult skin tone and a natural dark hair color (black or dark brown, "
          "as dark as it looks in the photo), like the characters in the FIRST image.\n")
STYLE_PEOPLE = {'m': ['round-two-block', 'slim-side-part', 'slim-short-curly'], 'f': ['f-slim-bob', 'f-round-ponytail', 'f-slim-wavy-short']}


def head_tile(name, S=340):
    """앱 그림(전신)에서 머리·어깨를 잘라 밝은 회색 바탕 정사각형으로"""
    im = Image.open(APP + name + '.webp').convert('RGBA'); a = np.asarray(im)[..., 3]
    ys, xs = np.nonzero(a > 128); top = ys.min(); h = ys.max() - top
    cx = int(np.median(xs[(ys > top + .05 * h) & (ys < top + .12 * h)]))
    pad = h; bg = Image.new('RGBA', (im.width + 2 * pad, im.height + 2 * pad), (230, 230, 226, 255)); bg.alpha_composite(im, (pad, pad)); cx += pad; top += pad      # 틀 밖도 바탕색
    return bg.crop((cx - int(.16 * h), top - int(.02 * h), cx + int(.16 * h), top + int(.30 * h))).convert('RGB').resize((S, S), Image.LANCZOS)


def style_ref(sex, dst):
    """그림결 기준: 같은 체격 기본 인물 머리 3개를 가로로 붙인 한 장(긴 변 1024 JPEG)"""
    tiles = [head_tile(n + '-L5-stand') for n in STYLE_PEOPLE[sex]]
    sh = Image.new('RGB', (340 * 3, 340), (230, 230, 226))
    for i, t in enumerate(tiles): sh.paste(t, (i * 340, 0))
    to_jpg(sh, dst)
    return dst


P6_SECOND = ("SECOND image = a drawn portrait of the person who must get this head (the user; they must recognize themselves). It is ALREADY drawn in the correct art style. "
             "Copy its face and hair as drawn: the same face shape, eyes, eyebrows, nose, mouth, skin tone, the same facial expression and smile (mouth shape, teeth if shown, eye smile) "
             "and the same hairstyle, hair shape, volume and hair color. "
             "Do NOT make it more realistic or more detailed; keep the same simple, smooth, matte animated look.\n")
HEADROOM = ("HEADROOM: the whole head and all of the hair stay inside the picture with clear green space above the top of the hair; nothing touches or crosses the top edge.\n")
P6_THIRD = ("THIRD image = the same character already drawn on its stage-1 body in the same pose. The new head must have EXACTLY the same hairstyle as in the THIRD image "
            "(same hair shape, length, part, fringe, volume and hair color) and the same face; only the cheeks and jaw are a little slimmer to match this leaner body.\n")


def prompt6(sex, stage, pose, body, hair='photo', glasses=False, third=False):
    """p6 = p3에서 "사진" 자리를 그림결 얼굴(face-t5.png)로 바꾼 것. STUDY는 넣지 않는다(이미 그림이라 그대로 옮긴다)"""
    p = prompt('p3', sex, stage, pose, body, hair, glasses, '')
    p = p.replace("SECOND image = a reference photo of a different person (the user who will play with this character; they must recognize themselves). Use it only for the face and the hair.\n", P6_SECOND)
    p = p.replace("must clearly look like the person in the SECOND image", "must clearly be the same person as the drawn portrait in the SECOND image")
    p = p.replace("translated into the art style of the FIRST image.", "keeping the art style of the FIRST image.")
    p = p.replace("Keep EVERYTHING below the chin", HEADROOM + "Keep EVERYTHING below the chin")
    if hair not in (None, 'photo'):      # (12-17 3차) 앱 기본 머리로 그리기: 그림결 얼굴에서는 얼굴만 가져오고 머리는 정한 모양으로
        p = p.replace("Copy its face and hair as drawn:", "Copy its face as drawn:")
        p = p.replace("and the same hairstyle, hair shape, volume and hair color. ", "and the same hair color. Do NOT copy its hairstyle; the hairstyle is given below. ")
        p = p.replace("give the character the face and hair of the person in the SECOND image.", "give the character the face of the person in the SECOND image with the hairstyle given below.")
        p = p.replace(", natural black hair.", ", in the same hair color as the SECOND image.")
    if third:
        p = p.replace("CHANGE ONLY THE HEAD", P6_THIRD + "CHANGE ONLY THE HEAD")
    p = p.replace("AVOID: a generic face,", "AVOID: a photographic or realistic face, skin texture, a generic face,")
    return p


def soften_photo(src, dst, side=768):
    """(12-17 3차) 그림결 옮기기에 보낼 사진을 고르게 만든다: 긴 변 768로 줄이고 가장자리는 살린 채 잔결(피부 결·수염 결·머리 올)을 누그러뜨린다.
    고해상도 스튜디오 사진과 작은 폰 사진이 비슷한 세부로 들어가게 한다. 흑백 여부(색 채도 평균)를 돌려준다. 사진 내용은 찍지 않는다"""
    im = ImageOps.exif_transpose(Image.open(src)).convert('RGB'); im.thumbnail((side, side), Image.LANCZOS)
    a = np.asarray(im)
    lab = cv2.cvtColor(a, cv2.COLOR_RGB2LAB).astype(np.float32)
    gray = float(np.hypot(lab[..., 1] - 128, lab[..., 2] - 128).mean()) < 4.0
    a = cv2.bilateralFilter(a, 7, 35, 7)
    Image.fromarray(a).save(dst, quality=85)
    return gray


def stylize(d):
    """첫 단계: 사진 → 그림결 얼굴 한 장 face-t5.png. 이미 있으면 건너뛴다"""
    out = os.path.join(d, 'face-t5.png')
    if os.path.exists(out): return out
    o, sex, body, rcv = order_of(d)
    photo = os.path.join(d, 'photo-1024.jpg')
    if not os.path.exists(photo): raise SystemExit('먼저 shrink 를 돌려 주세요(사진을 긴 변 1024 JPEG로 줄임).')
    os.makedirs(TMP, exist_ok=True); os.makedirs(os.path.join(d, 'log'), exist_ok=True); base = os.path.basename(os.path.normpath(d))
    tp = os.path.join(TMP, base + '-photo.jpg'); gray = soften_photo(photo, tp); sr = style_ref(sex, os.path.join(TMP, base + '-style.jpg'))
    t0 = time.time()
    if gray: say('흑백 사진: 피부색·머리색 문장을 더해요')
    msg = run_codex(STYLIZE_Q.replace('{GRAY}', GRAY_Q if gray else ''), [winpath(sr), winpath(tp)], os.path.join(d, 'log', 'stylize.txt'), out)
    os.remove(tp); os.remove(sr)
    say('그림결 얼굴', round(time.time() - t0), '초', msg)
    if not os.path.exists(out): raise SystemExit('그림결 얼굴을 못 받았어요(log/stylize.txt).')
    return out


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


def draw(d, variant='p4', hair='photo', glasses=False, desc='', only=None):
    """머리 그리기: raw/<L>-<자세>.png (초록 바탕 전신). 이미 있으면 건너뛴다. 3장씩 함께(포그라운드)"""
    o, sex, body, rcv = order_of(d)
    os.makedirs(os.path.join(d, 'raw'), exist_ok=True); os.makedirs(os.path.join(d, 'log'), exist_ok=True); os.makedirs(TMP, exist_ok=True)
    if variant == 'p6':      # 두 단계: 사진 대신 그림결 얼굴을 넣는다(사진은 이 단계에 보내지 않는다)
        face = os.path.join(d, 'face-t5.png')
        if not os.path.exists(face): raise SystemExit('먼저 stylize 를 돌려 주세요(그림결 얼굴 face-t5.png).')
        tp = os.path.join(TMP, os.path.basename(os.path.normpath(d)) + '-face.jpg'); to_jpg(Image.open(face), tp)
    else:
        photo = os.path.join(d, 'photo-1024.jpg')
        if not os.path.exists(photo): raise SystemExit('먼저 shrink 를 돌려 주세요(사진을 긴 변 1024 JPEG로 줄임).')
        tp = os.path.join(TMP, os.path.basename(os.path.normpath(d)) + '-photo.jpg'); shutil.copy(photo, tp)
    if variant == 'p5': desc = describe(d)
    jobs = [(L, pose) for L, pose in PLATES[body] if (not only or f'L{L}-{pose}' in only) and not os.path.exists(os.path.join(d, 'raw', f'L{L}-{pose}.png'))]

    def job(j):
        L, pose = j
        name = f'{rcv}-L{L}-{pose}'
        a = os.path.join(TMP, f'{os.path.basename(os.path.normpath(d))}-{name}.jpg')
        on_green(headless(name) if variant == 'p2' else Image.open(APP + name + '.webp'), a)
        t0 = time.time(); imgs = [winpath(a), winpath(tp)]; third = None
        if variant == 'p6' and body == 'round' and L == 9 and os.path.exists(os.path.join(d, 'raw', f'L1-{pose}.png')):
            third = os.path.join(TMP, f'{os.path.basename(os.path.normpath(d))}-L1-{pose}-ref.jpg'); to_jpg(Image.open(os.path.join(d, 'raw', f'L1-{pose}.png')), third)
            imgs.append(winpath(third))
        text = prompt6(sex, L, pose, body, hair, glasses, bool(third)) if variant == 'p6' else prompt(variant, sex, L, pose, body, hair, glasses, desc)
        msg = run_codex(text, imgs, os.path.join(d, 'log', f'L{L}-{pose}.txt'), os.path.join(d, 'raw', f'L{L}-{pose}.png'))
        os.remove(a)
        if third: os.remove(third)
        return f'L{L}-{pose}', round(time.time() - t0), msg

    t0 = time.time(); res = []
    # p6 둥근 몸: L1 두 장을 먼저 그리고, 그 머리를 붙여 L9 두 장을 그린다(머리 모양 맞추기). 그 밖에는 3장씩
    groups = ([[j for j in jobs if j[0] == 1], [j for j in jobs if j[0] != 1]] if variant == 'p6' and body == 'round'
              else [jobs[i:i + 3] for i in range(0, len(jobs), 3)])
    with ThreadPoolExecutor(3) as ex:
        for grp in groups:
            for r in ex.map(job, grp):
                say('그림', *r); res.append(r)
    os.remove(tp)
    meta = dict(variant=variant, hair=hair, glasses=glasses, desc=('(desc.txt)' if variant == 'p5' else desc), receiver=rcv, body=body, sex=sex)
    log = os.path.join(d, 'draw.json'); old = json.load(open(log, encoding='utf-8')) if os.path.exists(log) else {'runs': []}
    old['runs'].append(dict(meta, at=time.strftime('%Y-%m-%d %H:%M'), seconds=round(time.time() - t0), calls=[list(r[:2]) for r in res]))
    json.dump(old, open(log, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    return res


# ───────────────────────── 합성 ─────────────────────────
RUN_EXTRA = ('run-mid', 'run2')      # 달리기 추가 컷(기본 옷만 있음, design/A18 4장). 머리는 첫 달리기(run) 머리를 쓴다


def head_for(body, L, pose):
    pose = 'run' if pose in RUN_EXTRA else pose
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
    poses = ('stand', 'run') + tuple(p for p in RUN_EXTRA if os.path.exists(APP + f'{rcv}-L1-{p}.webp'))
    for pose in poses:
        rs = {L: ratio(L, pose) for L in range(1, 10)}
        for L in range(1, 10):
            tgt = rs[1] + (rs[9] - rs[1]) * (L - 1) / 8 if body == 'round' else rs[L]
            mul[(L, pose)] = float(np.clip(tgt / rs[L], 0.85, 1.15))
    stats = {}
    for L in range(1, 10):
        for pose in poses:
            b0 = f'{rcv}-L{L}-{pose}'
            ref = (np.asarray(Image.open(APP + b0 + '.webp').convert('RGBA')), np.asarray(Image.open(APP + b0 + '-mask.webp').convert('RGB')))
            rc = np.asarray(Image.open(APP + b0 + '-cloth.webp').convert('RGB'))[..., 0].astype(np.float32) / 255      # 기본 반팔 옷 지도: 어깨·가슴은 옛 목이 아니다
            for kit in (kits if pose in ('stand', 'run') else ['base']):
                sfx, mode = KITS[kit]
                bn = b0 + sfx
                if not os.path.exists(APP + bn + '.webp'): continue
                body_im = ref[0] if not sfx else np.asarray(Image.open(APP + bn + '.webp').convert('RGBA'))
                bm = ref[1] if not sfx else np.asarray(Image.open(APP + bn + '-mask.webp').convert('RGB'))
                cl = np.asarray(Image.open(APP + bn + '-cloth.webp').convert('RGB'))[..., 0].astype(np.float32) / 255 if os.path.exists(APP + bn + '-cloth.webp') else None
                same = ref[0].shape[:2] == body_im.shape[:2]      # (12-16 지인 시험) 옷 그림 틀 크기가 기본 그림과 다른 인물이 있다(slim-buzz 일부): 그때는 기본 그림 기준 없이 그 옷 그림만으로 얼굴 자리를 읽는다
                if not same: stats.setdefault('_ref_skipped', []).append(bn)
                comp, hmask, info = FC.place(heads[head_for(body, L, pose)], body_im, bm, mode, ref=ref if same else None, scale='body', cloth=cl, ref_cloth=rc if same else None, scale_mul=mul[(L, pose)])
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


# ───────────────────────── 머리 미리보기 (12-18 섞은 안) ─────────────────────────
# 고르기 화면용: 그림결 얼굴(face-t5.png) 하나로 머리 6종을 머리·어깨만 그린 미리보기. Codex 그림 한 장(2×3 격자)을 칸마다 잘라 preview/<머리>.jpg.
# 온전한 판(몸·9단계·옷)은 고른 머리로 all <id> --hair <머리>를 따로 돌린다.
PREVIEW_HAIRS = {'m': ['two-block', 'dandy', 'side-part', 'short-curly', 'as-perm', 'half-bun'],
                 'f': ['bob', 'ponytail', 'wavy-short', 'long-straight', 'top-bun', 'braid']}
PREVIEW_Q = ("Use the image generation tool to create ONE new image (1536x1024 landscape). Draw only this one image, highest quality.\n"
             "The attached image is a drawn portrait of one person (a character of our game, already in the correct art style).\n"
             "TASK: a 3-column by 2-row grid of six equal square panels separated by thin white gaps. Every panel shows THE SAME PERSON as the attached portrait, "
             "head and shoulders, facing the viewer, centered, at the same size and position in every panel: the same face, the same eyes, nose, mouth, "
             "the same facial expression and smile, the same skin tone, the same plain gray T-shirt, the same hair color as the attached portrait. "
             "ONLY THE HAIRSTYLE changes from panel to panel, in this order (left to right, top row first):\n{LIST}"
             "Keep the art style of the attached portrait exactly: theatrical 3D animated feature film look, simple smooth matte shapes, no photographic detail. "
             "The whole hair stays inside each panel with space above it. Each panel has the same flat plain light gray background (#E6E6E2).\n"
             "Clearly an adult in the late twenties to thirties. Original character only. No logos, no text, no letters, no numbers, no labels in the picture.\n"
             "Do not ask questions. Do not run shell commands. In the final answer write the saved image path, one line.\n")


def preview(d, hairs=None):
    """머리 6종 미리보기(한 장 그려 여섯 칸으로 자름) → preview/<머리>.jpg, preview/grid.png. 이미 있으면 건너뛴다"""
    o, sex, body, rcv = order_of(d); pd = os.path.join(d, 'preview'); os.makedirs(pd, exist_ok=True); os.makedirs(os.path.join(d, 'log'), exist_ok=True)
    hairs = (hairs or PREVIEW_HAIRS[sex])[:6]
    grid = os.path.join(pd, 'grid.png')
    if not os.path.exists(grid):
        face = os.path.join(d, 'face-t5.png')
        if not os.path.exists(face): raise SystemExit('먼저 stylize 를 돌려 주세요(그림결 얼굴 face-t5.png).')
        os.makedirs(TMP, exist_ok=True); tp = os.path.join(TMP, os.path.basename(os.path.normpath(d)) + '-pv.jpg'); to_jpg(Image.open(face), tp)
        lst = ''.join(f"{i + 1}. {HAIR_EN.get(h, h)}\n" for i, h in enumerate(hairs))
        t0 = time.time(); msg = run_codex(PREVIEW_Q.replace('{LIST}', lst), [winpath(tp)], os.path.join(d, 'log', 'preview.txt'), grid); os.remove(tp)
        say('머리 미리보기', round(time.time() - t0), '초', msg)
    if not os.path.exists(grid): raise SystemExit('미리보기 그림을 못 받았어요(log/preview.txt).')
    im = Image.open(grid).convert('RGB'); a = np.asarray(im).astype(int)
    # 칸 나누기: 흰 틈(밝고 색 없는 줄)을 찾고, 못 찾으면 똑같이 3×2로 나눈다
    white = (a.min(-1) > 235)
    def cuts(frac, n):
        idx = np.nonzero(frac > 0.9)[0]; L_ = len(frac); out = []
        for k in range(1, n):
            c = L_ * k / n; near = idx[np.abs(idx - c) < L_ * 0.06]
            out.append(int(near.mean()) if len(near) else int(c))
        return [0] + out + [L_]
    xs = cuts(white.mean(0), 3); ys = cuts(white.mean(1), 2)
    files = []
    for r in range(2):
        for c in range(3):
            h = hairs[r * 3 + c]; cell = im.crop((xs[c] + 6, ys[r] + 6, xs[c + 1] - 6, ys[r + 1] - 6))
            side = min(cell.size); cell = cell.crop(((cell.width - side) // 2, (cell.height - side) // 2, (cell.width + side) // 2, (cell.height + side) // 2)).resize((384, 384), Image.LANCZOS)
            f_ = os.path.join(pd, h + '.jpg'); cell.save(f_, quality=86); files.append(f_)
    json.dump({'hairs': hairs, 'grid': [xs, ys]}, open(os.path.join(pd, 'preview.json'), 'w', encoding='utf-8'))
    say('미리보기 칸', len(files), '장 →', pd)
    return files


# ───────────────────────── 안경 층 (12-18 섞은 안) ─────────────────────────
# 앱은 안경을 그림마다 덧그림(<id>-glasses.webp)을 자리 상자 [x, y, w, h](높이 1080 좌표)에 얹어 끼웠다 뺐다 한다.
# 닮은 러너: 머리 그림 판(raw/<L>-<자세>.png)마다 Codex "안경만 더하기"(EDIT) → 바뀐 곳(안경)만 떼어 → 합성 때 머리를 옮긴 변환(compose.json M)으로
# 합성 그림마다 옮겨 놓는다. 자리 상자는 out/glasses.json에 모아 pack이 face.json "glasses"에 싣는다. 받는 몸의 상자는 얼굴이 달라 쓰지 않는다.
GLASSES_Q = ("Use the image generation tool in EDIT mode to create ONE new image (1024x1536 portrait) from the attached image. Draw only this one image.\n"
             "Edit request: add ONLY a pair of simple thin dark-brown rectangular eyeglasses with clear lenses, sitting naturally on the nose and ears, fitting the face. "
             "Keep EVERYTHING else exactly the same as the input image: the same face, expression, hair, body, pose, clothes, colors, lighting, framing, size and the flat green background. "
             "Do not redraw or restyle anything else. No sunglasses, no tinted lenses. No logos, text or numbers.\n"
             "Do not ask questions. Do not run shell commands. In the final answer write the saved image path and any visible change outside the glasses, one line each.\n")


def glasses_draw(d):
    """머리 그림 판마다 안경 낀 판 raw-g/<k>.png (Codex EDIT, 원본 PNG를 그대로 붙인다: 픽셀을 맞춰야 해서 줄이지 않음). 있으면 건너뛴다"""
    o, sex, body, rcv = order_of(d); gd = os.path.join(d, 'raw-g'); os.makedirs(gd, exist_ok=True); os.makedirs(os.path.join(d, 'log'), exist_ok=True)
    jobs = [f'L{L}-{p}' for L, p in PLATES[body] if not os.path.exists(os.path.join(gd, f'L{L}-{p}.png'))]

    def job(k):
        t0 = time.time(); msg = run_codex(GLASSES_Q, [winpath(os.path.join(d, 'raw', k + '.png'))], os.path.join(d, 'log', f'glasses-{k}.txt'), os.path.join(gd, k + '.png'))
        return k, round(time.time() - t0), msg
    with ThreadPoolExecutor(3) as ex:
        for grp in [jobs[i:i + 3] for i in range(0, len(jobs), 3)]:
            for r in ex.map(job, grp): say('안경 그림', *r)


def glasses_patch(d, k):
    """raw/<k>.png 와 raw-g/<k>.png 를 견줘 안경 조각(RGBA)과 머리 그림 좌표의 왼쪽 위 자리를 돌려준다"""
    base = np.asarray(key(HC.open_src(os.path.join(d, 'raw', k + '.png'))))
    gim = HC.open_src(os.path.join(d, 'raw-g', k + '.png'))
    if gim.size != (base.shape[1], base.shape[0]): gim = gim.resize((base.shape[1], base.shape[0]), Image.LANCZOS)
    gl = np.asarray(key(gim))
    hm, sk, _ = masks(base); g, f = HC.face_from_skin(sk > 0.5, base[..., 3]); cd = HC.chin_y(f, g); w = g['w']
    dd = np.abs(base[..., :3].astype(int) - gl[..., :3].astype(int)).sum(-1)
    rr = np.arange(base.shape[0])[:, None]; xx = np.arange(base.shape[1])[None, :]
    zone = (rr > g['y'] - 0.75 * w) & (rr < g['y'] + 0.45 * w) & (np.abs(xx - g['cx']) < 0.95 * w)      # 눈 둘레(안경 자리)만 본다
    # 안경테는 3픽셀 남짓으로 얇아서 잡음 지우기(열기)를 하면 사라진다(12-18 1차). 대신 덩어리마다 "원래보다 어두워졌나"로 고른다(다시 그려진 귀·머리카락은 빠진다)
    ch = ((dd > 60) & (base[..., 3] > 128) & zone).astype(np.uint8)
    n, lab, st, _ = cv2.connectedComponentsWithStats(ch, 8)
    if n < 2: return None
    Lb = lab_f(base)[..., 0]; Lg = lab_f(gl)[..., 0]
    keep = [i for i in range(1, n) if st[i, cv2.CC_STAT_AREA] > 12 and float((Lg - Lb)[lab == i].mean()) < -8]
    if not keep: return None
    # 가장 큰 덩어리 = 앞테. 다리(옆)는 그 높이 안에 있는 것만, 렌즈 안쪽(속눈썹이 다시 그려진 곳)·위쪽(눈썹)·아래(머리카락 끝)는 뺀다
    big = max(keep, key=lambda i: st[i, cv2.CC_STAT_AREA])
    fy0, fh = st[big, cv2.CC_STAT_TOP], st[big, cv2.CC_STAT_HEIGHT]
    hole = HC.CL.fill_holes(lab == big) & ~(lab == big)
    def ok(i):
        if i == big: return True
        cy = st[i, cv2.CC_STAT_TOP] + st[i, cv2.CC_STAT_HEIGHT] / 2
        return fy0 + 0.05 * fh <= cy <= fy0 + 0.8 * fh and (hole & (lab == i)).sum() < 0.5 * st[i, cv2.CC_STAT_AREA]
    keep = [i for i in keep if ok(i)]
    m = np.isin(lab, keep) & ~hole & ~(Lb < 40)      # 원래 어두운 곳(눈·속눈썹·머리카락)은 빼다: 다시 그려진 눈이 안경 층에 겹쳐 남았다
    m &= (Lg - Lb < -12) & (Lg < 62)      # 픽셀마다도 '테처럼 어두워진 곳'만(다시 그려진 눈꺼풀·눈썹 가장자리는 덜 어두워진다)
    m = cv2.dilate(m.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0      # 테 둘레 부드러운 가장자리
    a = cv2.GaussianBlur(m.astype(np.float32), (0, 0), 1.5) * (gl[..., 3] / 255.0)
    ys, xs = np.nonzero(a > 0.02)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    patch = gl[y0:y1, x0:x1].copy(); patch[..., 3] = np.clip(a[y0:y1, x0:x1] * 255, 0, 255).astype(np.uint8)
    hinfo = json.load(open(os.path.join(d, 'head', k + '.json'), encoding='utf-8'))
    ox, oy = g['cx'] - hinfo['cx'], g['y'] - hinfo['y']      # 머리 그림(잘라 낸 것)의 왼쪽 위 = 판 좌표 (ox, oy)
    return patch, (x0 - ox, y0 - oy), int(m.sum())


def glasses_layers(d):
    """합성 그림마다 <id>-glasses.webp(자리 상자 크기)와 out/glasses.json 상자. compose 뒤에 부른다"""
    o, sex, body, rcv = order_of(d); od = os.path.join(d, 'out', 'whole')
    if not os.path.isdir(os.path.join(d, 'raw-g')): return {}
    cj = json.load(open(os.path.join(d, 'compose.json'), encoding='utf-8'))
    patches = {}
    for L, p in PLATES[body]:
        k = f'L{L}-{p}'
        if os.path.exists(os.path.join(d, 'raw-g', k + '.png')): patches[k] = glasses_patch(d, k)
    boxes = {}
    for bn, info in cj.items():
        if not isinstance(info, dict) or 'M' not in info: continue
        m_ = re.match(r'.*-L(\d)-(stand|run-mid|run2|run)', bn)
        if not m_: continue
        pk = patches.get(head_for(body, int(m_.group(1)), m_.group(2)))
        if not pk: continue
        patch, (px, py), _ = pk
        M = np.array(info['M'], np.float64); s = M[0, 0]
        tx = M[0, 2] + s * px - info['pad_x']; ty = M[1, 2] + s * py      # 합성 그림 좌표 = 넓힌 판 좌표 − pad_x
        Wd, Hd = max(1, round(patch.shape[1] * s)), max(1, round(patch.shape[0] * s))
        img = Image.fromarray(patch, 'RGBA').resize((Wd, Hd), Image.LANCZOS)
        img.save(os.path.join(od, bn + '-glasses.webp'), 'WEBP', quality=92)
        boxes[bn] = [round(float(tx), 1), round(float(ty), 1), Wd, Hd]
    json.dump(boxes, open(os.path.join(d, 'out', 'glasses.json'), 'w', encoding='utf-8'), separators=(',', ':'))
    say('안경 층', len(boxes), '장')
    return boxes


# ───────────────────────── 머리색 (12-18 섞은 안) ─────────────────────────
# 앱 tint.js(tintCanvas)와 같은 셈. 앱은 그림마다 머리 Lab 가운데 값(STATS)을 기준으로 머리색을 옮긴다.
# 닮은 러너는 머리색이 받는 몸(짧은 검은 머리)과 달라서, 받는 몸의 값을 쓰면 색이 너무 밝거나 어둡게 간다 → 묶음 그림마다 값을 재서 face.json "stats"에 싣는다.
HAIR_T = {'black': None, 'brown': (34, 1.35, 12, 20), 'ash': (40, 1.4, 6, 13), 'gray': (46, 2.1, 0, 2)}


def lab_f(rgb):
    return cv2.cvtColor(rgb[..., :3].astype(np.float32) / 255, cv2.COLOR_RGB2Lab)


def hair_stats(im, mk):
    """그림(RGBA)과 지도(R 머리)에서 머리 Lab 가운데 값 [L, a, b] (recolor.build_app과 같은 셈)"""
    m = (mk[..., 0] / 255 > 0.5) & (im[..., 3] > 128)
    if not m.any(): return [15, 4, 3]
    lab = lab_f(im)
    return [round(float(np.median(lab[..., c][m])), 2) for c in range(3)]


def tint(im, mk, hair, stats):
    """tint.js tintCanvas의 머리 부분과 같은 셈(피부는 칠하지 않음)"""
    t = HAIR_T[hair]
    if not t: return im
    out = im.copy(); lab = lab_f(im); L, A, B = lab[..., 0], lab[..., 1], lab[..., 2]
    wh = mk[..., 0].astype(np.float32) / 255 * (im[..., 3] > 0)
    wh = np.where(L <= 45, wh, np.where(L >= 70, 0, wh * (70 - L) / 25))
    Lm, Am, Bm = stats; tL, g, ta, tb = t
    Lt = tL + (L - Lm) * g; Lt = np.where(Lt > 74, 74 + (Lt - 74) * 0.3, Lt)
    L2 = L * (1 - wh) + Lt * wh; A2 = A * (1 - wh) + (ta + (A - Am) * 0.4) * wh; B2 = B * (1 - wh) + (tb + (B - Bm) * 0.4) * wh
    rgb = cv2.cvtColor(np.dstack([np.clip(L2, 0, 100), A2, B2]).astype(np.float32), cv2.COLOR_Lab2RGB)
    out[..., :3] = np.clip(rgb * 255 + 0.5, 0, 255).astype(np.uint8)
    return out


def stats_all(d):
    """묶음 그림마다 머리 가운데 값 → out/stats.json (pack이 face.json "stats"에 싣는다). 키는 앱 그림 id(<인물>-L<n>-<자세>[-옷])"""
    od = os.path.join(d, 'out', 'whole'); st = {}
    for n in sorted(os.listdir(od)):
        if not n.endswith('.webp') or n.endswith(('-s.webp', '-mask.webp', '-glasses.webp')): continue
        mp = os.path.join(od, n[:-5] + '-mask.webp')
        if not os.path.exists(mp): continue
        st[n[:-5]] = hair_stats(np.asarray(Image.open(os.path.join(od, n)).convert('RGBA')), np.asarray(Image.open(mp).convert('RGB')))
    json.dump(st, open(os.path.join(d, 'out', 'stats.json'), 'w', encoding='utf-8'), separators=(',', ':'))
    say('머리 가운데 값', len(st), '장')
    return st


def tint_sheet(d, out=None, ids=None):
    """머리색 4색 견본: 줄마다 그림 하나, 칸 = 검정(그대로) · 갈색 · 애쉬 브라운 · 희끗희끗. 위 줄은 앱이 지금 쓰는 받는 몸 값, 아래 줄은 묶음 그림 값"""
    import importlib, re as _re
    o, sex, body, rcv = order_of(d); od = os.path.join(d, 'out', 'whole')
    wd = open('app/character/whole-data.js', encoding='utf-8').read()
    STATS = json.loads(wd.split('export const STATS = ', 1)[1].split(';\n', 1)[0])
    ids = ids or [f'{rcv}-L{L}-{p}' for L, p in ((1, 'stand'), (9, 'run'))]
    font = ImageFont.truetype('C:/Windows/Fonts/malgun.ttf', 20); C = 260; rows = []
    for i in ids:
        im = np.asarray(Image.open(os.path.join(od, i + '.webp')).convert('RGBA')); mk = np.asarray(Image.open(os.path.join(od, i + '-mask.webp')).convert('RGB'))
        a = im[..., 3]; ys, xs = np.nonzero(a > 128); top = ys.min(); h = ys.max() - top; cx = int(np.median(xs[(ys > top + .05 * h) & (ys < top + .12 * h)]))
        box = (cx - int(.17 * h), max(0, top - 8), cx + int(.17 * h), top + int(.34 * h))
        base_key = _re.sub(r'-(jacket|race|halfzip|winter-ivory|charcoal-sage|all-black)$', '', i)
        for lab_, stv in (('앱 지금(받는 몸 값)', STATS.get(base_key, [15, 4, 3])), ('묶음 그림 값', hair_stats(im, mk))):
            row = Image.new('RGB', (230 + 4 * (C + 6), C + 30), (255, 255, 255)); dr = ImageDraw.Draw(row)
            dr.multiline_text((8, 20), f'{i}\n{lab_}\nL {stv[0]:.0f} a {stv[1]:.0f} b {stv[2]:.0f}', fill=(30, 30, 30), font=font, spacing=4)
            for k, hc in enumerate(('black', 'brown', 'ash', 'gray')):
                t_ = Image.fromarray(tint(im, mk, hc, stv), 'RGBA').crop(box); bg = Image.new('RGBA', t_.size, (236, 236, 232, 255)); bg.alpha_composite(t_)
                bg = bg.convert('RGB'); bg.thumbnail((C, C)); row.paste(bg, (230 + k * (C + 6), 0))
                dr.text((230 + k * (C + 6) + 4, C + 4), {'black': '검정(그대로)', 'brown': '갈색', 'ash': '애쉬 브라운', 'gray': '희끗희끗'}[hc], fill=(90, 90, 90), font=font)
            rows.append(row)
    sh = Image.new('RGB', (rows[0].width, sum(r.height for r in rows)), (255, 255, 255)); y = 0
    for r in rows: sh.paste(r, (0, y)); y += r.height
    out = out or os.path.join(d, 'tint.jpg'); sh.save(out, quality=86); say('머리색 견본', out)
    return out


# ───────────────────────── 검수판 ─────────────────────────
def sheet(d, kits=('base', 'jacket', 'race'), photo=None, out=None):
    """[입력 얼굴 | 9단계 서기·달리기 × 옷] + 아래 줄 인증 카드 크기(몸 높이 120·60px)"""
    o, sex, body, rcv = order_of(d)
    od = os.path.join(d, 'out', 'whole')
    cell = 300; rows = []
    # 이용자 사진은 검수판에 넣지 않는다(운영자인 Claude가 사진을 보지 않게. 닮음 판정은 check 단계의 Codex가 한다).
    # photo는 시험용 그림 얼굴(진짜 사진 아님)을 견줄 때만 준다.
    face = None
    if not photo and os.path.exists(os.path.join(d, 'face-t5.png')): photo = os.path.join(d, 'face-t5.png')      # 그림결 얼굴(사진 아님)
    if photo and os.path.exists(photo):
        face = Image.open(photo).convert('RGB'); face.thumbnail((cell, cell))
    for kit, pose in [(k, p) for k in kits for p in ('stand', 'run')] + [('base', p) for p in RUN_EXTRA]:
        sfx = KITS[kit][0]
        row = Image.new('RGB', (cell * 10, cell), (236, 236, 232))
        if face: row.paste(face, (0, 0))
        else: ImageDraw.Draw(row).text((12, cell // 2 - 10), f'{kit}\n{pose}', fill=(60, 60, 60), font=ImageFont.load_default(size=28))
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


DESC_Q = """Do not run shell commands. Do not ask questions. The attached image is a photo of a person who will get a cartoon game character that looks like them.
Write ONE line in English (at most 45 words) listing only the visible features an artist needs for likeness: face shape, jaw and chin, eye shape and eyelids, eyebrow shape and thickness,
nose, mouth and smile, cheeks, skin tone, hair (length, part, fringe, texture, how it is tied, color), facial hair, glasses, moles.
Do not mention age, gender, ethnicity, name, emotions or anything about identity. Output only that one line."""


def describe(d):
    """얼굴 특징 한 줄을 Codex가 사진을 보고 쓴다(사진을 보는 모델은 Codex 하나). 글은 처리 폴더 desc.txt에만 두고 화면에 찍지 않는다(운영자도 읽지 않는다)"""
    photo = os.path.join(d, 'photo-1024.jpg'); out = os.path.join(d, 'desc.txt')
    if os.path.exists(out): return open(out, encoding='utf-8').read().strip()
    os.makedirs(TMP, exist_ok=True); tp = os.path.join(TMP, os.path.basename(os.path.normpath(d)) + '-desc.jpg'); shutil.copy(photo, tp)
    os.makedirs(os.path.join(d, 'log'), exist_ok=True); t0 = time.time()
    with open(os.path.join(d, 'log', 'describe.txt'), 'w', encoding='utf-8') as f:
        subprocess.run(DESC_CODEX + ['-o', out, '--image=' + winpath(tp)], input=DESC_Q.encode('utf-8'), stdout=f, stderr=subprocess.STDOUT)
    os.remove(tp)
    txt = open(out, encoding='utf-8').read().strip().splitlines()[0][:400] if os.path.exists(out) else ''
    open(out, 'w', encoding='utf-8').write(txt)
    say(f'특징 글 {round(time.time() - t0)}초, {len(txt.split())}낱말 (내용은 desc.txt, 찍지 않음)')
    return txt


# ───────────────────────── Codex 닮음 검수 ─────────────────────────
DESC_CODEX = [shutil.which('codex') or 'codex', 'exec', '-m', 'gpt-6.1-terra', '-c', 'model_reasoning_effort=medium', '--ephemeral', '--skip-git-repo-check']
# 닮음 판정: 12-16 시험에서 terra medium(7초)은 같은 그림을 '성인 아님·닮음 중'으로, astra high는 '성인·닮음 상'으로 봐서 흔들렸다 → 그림 검수 상한인 astra high
CHECK_CODEX = [shutil.which('codex') or 'codex', 'exec', '-m', 'gpt-6.3-astra', '-c', 'model_reasoning_effort=high', '--ephemeral', '--skip-git-repo-check']
CHECK_Q = """You are checking a drawn game character against a photo. Do not run shell commands. Do not ask questions.
FIRST image = a photo of a user. SECOND image = the character made for that user: top row = face close-ups at body stage 1, 5 and 9 (standing) and 5 (running); bottom row = the same character at small phone size.
THIRD image = three other characters of the same game: the ART STYLE the character must match (3D animated film look, simple smooth shapes, matte skin, no photographic detail).
Answer in Korean, exactly in this form and nothing else (one line each):
닮음: 상|중|하   (would the user recognize themselves at once? 상 = at once, 중 = after a moment, 하 = no)
그림결: 상|중|하   (same art style as the THIRD image? 상 = same style, 중 = a bit more realistic or detailed but fits, 하 = looks like a photo or realistic render and stands out)
작은 크기 닮음: 상|중|하
성인으로 보임: 예|아니오
단계 사이 같은 사람: 예|아니오
고칠 점: <the most important problem in one short line, or 없음>
Never describe the person's face, body, age, gender or ethnicity. Never write anything that could identify them."""


def check_sheet(d, out):
    """닮음 검수용 그림 한 장(사진은 넣지 않는다): 얼굴 확대 4칸 + 폰 크기 줄. 긴 변 1024 JPEG"""
    o, sex, body, rcv = order_of(d)
    od = os.path.join(d, 'out', 'whole'); S = 256; tiles = []
    for L, pose in ((1, 'stand'), (5, 'stand'), (9, 'stand'), (5, 'run')):
        im = Image.open(os.path.join(od, f'{rcv}-L{L}-{pose}.webp')).convert('RGBA'); a = np.asarray(im)[..., 3]
        ys, xs = np.nonzero(a > 128); top = ys.min(); h = ys.max() - top
        cx = int(np.median(xs[(ys > top + .05 * h) & (ys < top + .12 * h)]))
        bg = Image.new('RGBA', im.size, (236, 236, 232, 255)); bg.alpha_composite(im)
        tiles.append(bg.crop((cx - int(.13 * h), top, cx + int(.13 * h), top + int(.26 * h))).convert('RGB').resize((S, S), Image.LANCZOS))
    sh = Image.new('RGB', (S * 4, S + 140), (255, 255, 255))
    for i, t in enumerate(tiles): sh.paste(t, (i * S, 0))
    x = 10
    for L in (1, 5, 9):
        for pose in ('stand', 'run'):
            im = Image.open(os.path.join(od, f'{rcv}-L{L}-{pose}.webp')).convert('RGBA'); s_ = 120 / im.height
            im = im.resize((max(1, round(im.width * s_)), 120), Image.LANCZOS); bg = Image.new('RGBA', im.size, (255, 255, 255, 255)); bg.alpha_composite(im)
            sh.paste(bg.convert('RGB'), (x, S + 10)); x += im.width + 8
    to_jpg(sh, out)


def check(d):
    """사진을 보는 닮음 판정은 Codex(같은 OpenAI)만 한다. 결과 check.md(등급 몇 줄, 얼굴 설명 없음)를 운영자가 읽는다"""
    photo = os.path.join(d, 'photo-1024.jpg')
    if not os.path.exists(photo): raise SystemExit('사진(photo-1024.jpg)이 없어 닮음 검수를 못 해요(wipe 전에 돌린다).')
    os.makedirs(TMP, exist_ok=True); base = os.path.basename(os.path.normpath(d))
    cs = os.path.join(TMP, base + '-check.jpg'); tp = os.path.join(TMP, base + '-photo.jpg'); check_sheet(d, cs); shutil.copy(photo, tp)
    o, sex, body, rcv = order_of(d); sr = style_ref(sex, os.path.join(TMP, base + '-style.jpg'))
    out = os.path.join(d, 'check.md'); t0 = time.time()
    with open(os.path.join(d, 'log', 'check.txt') if os.path.isdir(os.path.join(d, 'log')) else os.devnull, 'w', encoding='utf-8') as f:
        subprocess.run(CHECK_CODEX + ['-o', out, '--image=' + ','.join([winpath(tp), winpath(cs), winpath(sr)])], input=CHECK_Q.encode('utf-8'), stdout=f, stderr=subprocess.STDOUT)
    os.remove(tp); os.remove(cs); os.remove(sr)
    txt = open(out, encoding='utf-8').read().strip() if os.path.exists(out) else '(답 없음)'
    # 통과: 닮음·그림결이 "하"가 아니고 성인으로 보일 때만(하면 한 번 다시 그리기: all <id> --fresh)
    def val(k):
        m = re.search(k + r'\s*:\s*(\S+)', txt); return m.group(1) if m else '?'
    ok = val('닮음') in ('상', '중') and val('그림결') in ('상', '중') and val('성인으로 보임') == '예'
    txt += '\n통과: ' + ('예' if ok else '아니오 (닮음·그림결 하 또는 성인 아님 → all <id> --fresh 로 한 번 다시)')
    open(out, 'w', encoding='utf-8').write(txt + '\n')
    say(f'닮음 검수 {round(time.time() - t0)}초\n' + txt)
    return txt


# ───────────────────────── 사진 다루기·묶음 ─────────────────────────
def shrink(d):
    src = os.path.join(d, 'photo.jpg')
    im = ImageOps.exif_transpose(Image.open(src))
    to_jpg(im, os.path.join(d, 'photo-1024.jpg'))
    say('사진 줄임', os.path.join(d, 'photo-1024.jpg'))


def wipe(d):
    """이 PC의 사진(원본·줄인 사본)과 임시 사본 지우기. 문지기 쪽은 face.mjs drop"""
    for n in ('photo.jpg', 'photo-1024.jpg', 'desc.txt'):      # 특징 글도 사진에서 나온 것이라 함께 지운다
        p = os.path.join(d, n)
        if os.path.exists(p): os.remove(p); say('지움', p)
    lg = os.path.join(d, 'log', 'describe.txt')      # 특징 글이 Codex 출력으로 남는 기록
    if os.path.exists(lg): os.remove(lg); say('지움', lg)
    if os.path.isdir(TMP):
        for n in os.listdir(TMP):
            if n.startswith(os.path.basename(os.path.normpath(d)) + '-'): os.remove(os.path.join(TMP, n))


def fresh(d):
    """다시 그리기 준비: 그림결 얼굴·머리·합성·묶음을 지운다(사진·order.json은 그대로)"""
    for n in ('face-t5.png', 'face-t5.src.txt', 'check.md', 'compose.json', 'sheet.jpg'):
        p = os.path.join(d, n)
        if os.path.exists(p): os.remove(p)
    for n in ('raw', 'raw-g', 'head', 'out'):
        shutil.rmtree(os.path.join(d, n), ignore_errors=True)
    for n in os.listdir(d):
        if n.endswith('.face'): os.remove(os.path.join(d, n))
    say('다시 그리기 준비: 그림을 지웠어요(사진은 그대로)')


def pack(d, face_id=None):
    """tools/face/face.mjs 의 pack을 부른다(out/ 아래 webp를 묶음으로). 처리 폴더 이름이 사진 id(64자)가 아닌 시험 폴더도 묶을 수 있게 직접 부른다"""
    o, sex, body, rcv = order_of(d)
    od = os.path.abspath(d).replace('\\', '/')
    js = ("import {readFileSync} from 'node:fs';import {readFile,readdir,writeFile} from 'node:fs/promises';import {join,relative} from 'node:path';import {createHash,randomBytes} from 'node:crypto';"
          "import {makeFacePack,readFacePack} from './app/character/face-pack.js';import {PEOPLE} from './app/character/whole-data.js';"
          "const d=process.argv[1],person=process.argv[2],bt=process.argv[3],fid=process.argv[4],extra=process.argv[5]?JSON.parse(readFileSync(process.argv[5],'utf8')):{};"
          "async function walk(x){const o=[];for(const e of await readdir(x,{withFileTypes:true})){const p=join(x,e.name);if(e.isDirectory())o.push(...await walk(p));else o.push(p)}return o}"
          "const out=join(d,'out');const files=[];for(const p of await walk(out)){if(!p.endsWith('.webp'))continue;files.push({n:relative(out,p).replace(/\\\\/g,'/'),bytes:new Uint8Array(await readFile(p))})}"
          "const sha=async b=>createHash('sha256').update(b).digest('hex');const v=randomBytes(4).toString('hex');"
          "const bytes=await makeFacePack(fid,v,{person,bodyType:bt,made:new Date().toISOString().slice(0,10),...extra},files,sha);"
          "const chk=readFacePack(bytes,PEOPLE);if(!chk.ok){console.error('묶음 검사에 걸림: '+chk.reason);process.exit(1)}"
          "await writeFile(join(d,fid+'.face'),bytes);console.log(JSON.stringify({file:join(d,fid+'.face'),faceId:fid,files:files.length,bytes:bytes.length}))")
    fid = face_id or ('f' + os.urandom(5).hex())
    # (12-18 섞은 안) face.json에 그림마다 머리 가운데 값(stats, 머리색 칠하기 기준)·안경 자리(glasses)·그린 머리(hair)를 싣는다. 지금 앱은 읽지 않고 넘어간다
    extra = {}
    for k, fn in (('stats', 'stats.json'), ('glasses', 'glasses.json')):
        p_ = os.path.join(d, 'out', fn)
        if os.path.exists(p_): extra[k] = json.load(open(p_, encoding='utf-8'))
    dj = os.path.join(d, 'draw.json')
    if os.path.exists(dj): extra['hair'] = json.load(open(dj, encoding='utf-8'))['runs'][-1].get('hair', 'photo')
    os.makedirs(TMP, exist_ok=True); ef = os.path.join(TMP, os.path.basename(os.path.normpath(d)) + '-extra.json')
    with open(ef, 'w', encoding='utf-8') as f_: json.dump(extra, f_)
    r = subprocess.run(['node', '--input-type=module', '-e', js, od, rcv, body, fid, ef], capture_output=True, text=True, encoding='utf-8')
    os.remove(ef)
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
    ap.add_argument('--variant', default='p6'); ap.add_argument('--hair', default='photo'); ap.add_argument('--glasses', action='store_true')
    ap.add_argument('--desc', default=''); ap.add_argument('--kits', default='all'); ap.add_argument('--only', default='')
    ap.add_argument('--face-id', default=None); ap.add_argument('--fresh', action='store_true'); ap.add_argument('--no-glasses-layer', action='store_true'); ap.add_argument('--hairs', default='')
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
    elif a.cmd == 'check': check(d)
    elif a.cmd == 'describe': describe(d)
    elif a.cmd == 'stylize': stylize(d)
    elif a.cmd == 'wipe': wipe(d)
    elif a.cmd == 'stats': stats_all(d)
    elif a.cmd == 'glasses': glasses_draw(d); glasses_layers(d)
    elif a.cmd == 'layers': glasses_layers(d); stats_all(d)
    elif a.cmd == 'preview': preview(d, [x for x in a.hairs.split(',') if x] or None)
    elif a.cmd == 'tint': tint_sheet(d)
    elif a.cmd == 'all':
        t0 = time.time()
        if a.fresh: fresh(d)
        if os.path.exists(os.path.join(d, 'photo.jpg')): shrink(d)
        if a.variant == 'p6': stylize(d)
        draw(d, a.variant, a.hair, a.glasses, a.desc); compose(d, kits)
        if not a.no_glasses_layer: glasses_draw(d); glasses_layers(d)      # (12-18 섞은 안) 앱에서 끼웠다 뺐다 하는 안경 층
        stats_all(d); sheet(d, kits)
        if os.path.exists(os.path.join(d, 'photo-1024.jpg')): check(d)
        else: say('사진이 없어 닮음 판정은 건너뜀(그림결 얼굴만으로 그린 다른 머리 판)')
        pack(d, a.face_id)
        # (12-16 낮) 사진은 여기서 지우지 않는다: 검수가 "다시 그리기"면 사진이 있어야 한다. push 뒤 drop·clean(또는 wipe)이 지운다
        say(f'끝 {round(time.time() - t0)}초. 검수판·check.md를 보고 통과면 node tools/face/face.mjs push <id> → drop <id> → clean <id>'
            f' (통과 아니오면 all <id> --fresh 로 한 번 다시)')
    else:
        raise SystemExit(__doc__)


if __name__ == '__main__':
    main()
