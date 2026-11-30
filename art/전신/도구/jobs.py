# -*- coding: utf-8 -*-
"""전신 완성 그림 Codex 프롬프트 (아트 디렉터 방, 2026-11-22). 기준: design/G4-그림결-기준표.md
python art/전신/도구/jobs.py list | prompt <id>
id = <인물>-<단계>-<동작>   예: m-1-stand, w-3-run
인물(PEOPLE)마다: 몸 재료 접두(옛 몸 그림), 얼굴 기준 그림(옛 한 장 완성 그림), 설명.
1단계 서기를 먼저 그려 "닻(anchor)"으로 삼고, 다른 그림은 그 닻을 첫 참고로 넣어 얼굴·머리·옷을 맞춘다.
"""
import sys

ROOT = 'art/전신/'
OUT = ROOT + '원본/'          # 저장 자리 (OUTDIR 환경 변수로 바꿀 수 있다)
import os
OUT = os.environ.get('OUTDIR', OUT)

PEOPLE = {
    # 시범 2명 (2026-11-22)
    'm': dict(body='round', face='art/캐릭터만들기/품질올리기/완성2/원본/round-1-short-up.png',
              who='an ordinary Korean man around 30 with short black hair styled up, a broad straight-shouldered adult male build',
              hair='short black hair styled up'),
    'w': dict(body='f-slim', face='art/캐릭터만들기/품질올리기/완성2/원본/f-slim-1-ponytail.png',
              who='an ordinary Korean woman in her late twenties with a high black ponytail, a softer narrower-shouldered adult female build',
              hair='high black ponytail'),
}

STAGE = {
    'round': {
        1: 'clearly chubby and round: soft round belly, full cheeks, thick soft arms and legs, slightly slouched relaxed posture, cheerful shy smile. Cute and lovable, never a joke.',
        2: 'still clearly chubby: a visibly round soft belly under the T-shirt and soft thick arms and legs, only slightly less round than stage 1 (about 80% of that roundness), posture a little straighter, friendly smile.',
        3: 'a little chubby: a small soft belly still visible under the T-shirt, softer fuller arms and legs than a fit person, upright relaxed posture, healthy color in the cheeks, confident smile.',
        4: 'nearly trim everyday runner: only a hint of softness at the belly, upright light posture, healthy glow, bright smile. Smooth soft limbs, no visible muscle lines.',
        5: 'healthy runner at their best: trim, light and upright, chest open, healthy rosy glow, bright relaxed smile. Smooth arms and legs with NO visible muscle definition, no bodybuilder look, not skinny.',
    },
    'slim': {
        1: 'very thin and lanky: narrow shoulders, thin arms and legs, slightly hunched timid posture, pale complexion, shy smile. Cute and lovable, never a joke.',
        2: 'thin but a little sturdier: posture slightly straighter, a bit more color in the face, friendly smile.',
        3: 'slender with a healthy look: upright relaxed posture, healthy color in the cheeks, confident smile.',
        4: 'slender but clearly sturdier than a thin body: noticeably fuller healthy arms and thighs, slightly broader shoulders, light upright posture with shoulders back, healthy glow, bright smile. Smooth limbs, no visible muscle lines.',
        5: 'healthy runner at their best: a filled-out healthy athletic-casual figure, clearly fuller arms, thighs and calves and broader shoulders than a thin body (not skinny at all), tall upright posture with chest open, healthy rosy glow, bright relaxed smile. Smooth arms and legs with NO visible muscle definition, no bodybuilder look.',
    },
}

TONE = ('Art style: theatrical 3D animated feature film look with natural Korean adult facial features — gentle almond-shaped eyes with natural single or '
        'inner-double eyelids, a softer modest nose, a natural oval face, calm warm expressions; matte natural skin without pores or sweat; soft natural '
        'daylight from the upper left; about 4 heads tall, a slightly big head on a compact adult body. Ordinary neighborhood people, not idols, not resembling any real person. '
        'Clearly an adult (late twenties to thirties), not a child.')
SAFE = ('Original character that does not resemble any existing animated film, cartoon, game or mascot character and does not resemble any real person. '
        'Absolutely no logos, no brand marks, no text, no letters, no numbers anywhere.')
OUTFIT = ('Outfit (keep exactly the same in every picture): plain light gray-white crew-neck T-shirt with no print, navy running shorts, white crew socks, '
          'light gray running shoes with white soles, a small black sports watch on the left wrist. No hat, no glasses, no beard, no headphones.')
BG = ('BACKGROUND: one flat solid pure chroma-key green color (#00B140) filling the whole picture edge to edge. No gradient, no floor line, no shadow on the '
      'ground, no props, no other objects. Do NOT use any green anywhere on the character (no green clothes, no green reflections).')
FRAME = ('FRAMING: portrait 1024x1536, exactly one character, the whole body visible from hair to shoe soles, centered horizontally, top of the hair about '
         '7% below the top edge, shoe soles about 6% above the bottom edge. Camera at chest height, three-quarter front view (body turned about 30 degrees '
         'toward the right side of the picture), the same camera and lens in every picture of this set.')
POSE = {
    'stand': 'POSE: standing relaxed and natural, weight on both feet, arms down loosely at the sides with hands relaxed (not on hips, not waving, not flexing), friendly smile toward the viewer.',
    'run': ('POSE: easy-pace jogging toward the right side of the picture, captured mid-stride: right leg forward with the foot about to land, left leg pushing off '
            'behind, opposite arm swing with bent elbows and loosely closed hands, torso upright and slightly forward, both feet near the same ground line, '
            'face turned in three-quarter view toward the right with a relaxed happy expression. Natural adult running form, light and comfortable, not sprinting, '
            'no flexing.'),
}


def split(i):
    p, st, pose = i.split('-')
    return p, int(st), pose


def prompt(i):
    p, st, pose = split(i)
    P = PEOPLE[p]
    kind = 'slim' if 'slim' in P['body'] else 'round'
    anchor = f'{OUT}{p}-1-stand.png'
    body_ref = f'art/캐릭터만들기/몸/{P["body"]}-{st}-{pose}.png'
    if i == f'{p}-1-stand':
        refs = (f'FIRST {P["face"]} = this exact person: keep the same face, {P["hair"]}, skin tone, smile, body shape and weight, outfit and proportions. '
                f'SECOND art/톤샘플/T5-기준.png = the art style and rendering quality to match.')
    elif pose == 'stand':
        refs = (f'FIRST {anchor} = the same person, face, {P["hair"]}, skin tone, outfit, art style, camera, framing and background to keep exactly. '
                f'SECOND {body_ref} = only the body volume and posture of this body stage. THIRD art/톤샘플/T5-기준.png = art style.')
    else:
        stand = f'{OUT}{p}-{st}-stand.png'
        refs = (f'FIRST {stand} = the same person at the same body stage: keep the face, {P["hair"]}, skin tone, body shape and weight, outfit, art style and '
                f'background exactly. SECOND {body_ref} = rough running pose reference only. THIRD art/톤샘플/T5-달리기.png = art style of a running pose.')
    return (f'Use the image generation tool to create ONE new image (1024x1536 portrait) and save it as {OUT}{i}.png (create the folder if needed). '
            f'Draw only this one image, highest quality. Use these reference images in this order: {refs}\n'
            f'CHARACTER: {P["who"]}. Body stage {st} of 5: {STAGE[kind][st]}\n'
            f'{OUTFIT}\n{POSE[pose]}\n{FRAME}\n{BG}\n'
            'Draw the head and body together as one continuous figure with a natural neck flowing into the T-shirt collar and one consistent skin tone. '
            'Arms and legs are smooth and soft with NO visible muscle definition (no bulging calves, no defined forearms or biceps, no sharp knee lines). '
            'Long hair falls naturally. Clean crisp silhouette edges against the green.\n'
            f'{TONE}\n{SAFE}\n'
            'If the picture shows any logo, text or number, or the background is not flat green, redraw once with the same prompt. Do not ask questions. '
            'In the final answer write the saved path, how many times you redrew, and any visible problem, one line each. If saving fails, write the original image path instead.\n')


IDS = [f'{p}-{s}-{q}' for p in PEOPLE for s in range(1, 6) for q in ('stand', 'run')]



# ── B안 (제미나이 지적 반영 견본, 2026-11-22): 담백한 미소, 요즘 러닝복, 부드러운 빛, 1단계 배를 덜 과장 ──
OUTFIT_B = ('Outfit: a slim-fit heather light-gray technical running T-shirt with subtle raglan seams and no print, navy running shorts with a short split hem, '
            'white low ankle running socks (barely visible above the shoes), modern light gray running shoes with white soles, a small black sports watch on the left wrist. '
            'No hat, no glasses, no beard, no headphones.')
FACE_B = ('EXPRESSION: a relaxed, calm, content adult smile with the mouth closed or only slightly parted (no wide-open laughing mouth), eyes looking at the viewer. '
          'LIGHT: soft even daylight from the upper left, gentle shading, no strong white rim light, skin and white clothes not overexposed.')
ROUND1_B = ('chubby and round but natural: a soft round belly under the T-shirt that does not hide the shorts, soft full arms and legs, relaxed posture. '
            'Warm and likeable, never exaggerated or a joke.')


def promptB(i):
    p, st, pose = split(i)
    P = PEOPLE[p]
    kind = 'slim' if 'slim' in P['body'] else 'round'
    src = f'art/전신/시범-2026-11-22/원본/{i}.png'
    body = ROUND1_B if (kind == 'round' and st == 1) else STAGE[kind][st]
    if pose == 'run':   # 달리기: 옷·얼굴·빛은 같은 단계의 B안 서기, 자세는 A안 달리기
        refs = (f'FIRST {OUT}{p}-{st}-stand.png = the same person at the same body stage: keep the face, hairstyle, skin tone, body shape, outfit, expression, '
                f'lighting and flat green background exactly. SECOND {src} = the running pose, camera and framing to keep. THIRD art/톤샘플/T5-달리기.png = art style.')
    else:
        refs = (f'FIRST {src} = the same person, hairstyle, body stage, pose, camera, framing and flat green background to keep. '
                f'SECOND art/톤샘플/T5-기준.png = art style.')
    return (f'Use the image generation tool to create ONE new image (1024x1536 portrait) and save it as {OUT}{i}.png (create the folder if needed). '
            f'Draw only this one image, highest quality. Reference images in this order: {refs}\n'
            f'Change only: the outfit, the expression and the lighting as described below{", and make the belly a little less exaggerated" if (kind == "round" and st == 1) else ""}.\n'
            f'CHARACTER: {P["who"]}. Body stage {st} of 5: {body}\n{OUTFIT_B}\n{FACE_B}\n{POSE[pose].replace("friendly smile toward the viewer.", "")}\n{FRAME}\n{BG}\n'
            'Arms and legs are smooth and soft with NO visible muscle definition. Head and body drawn together as one continuous figure. Clean crisp silhouette edges.\n'
            f'{TONE}\n{SAFE}\n'
            'If the picture shows any logo, text or number, or the background is not flat green, redraw once with the same prompt. Do not ask questions. '
            'In the final answer write the saved path, how many times you redrew, and any visible problem, one line each. If saving fails, write the original image path instead.\n')


# ── 인물 32명 (2026-11-23 본기지: 헤어 8 × 몸 모양 2 × 체형 2, 얼굴 3종·수염은 인물에 나눠, 검정 머리·보통 피부·안경 없음, B안) ──
#   id = <''|'f-'><round|slim>-<헤어>   예: round-short-up(= 시범 m), f-slim-ponytail(= 시범 w)
#   그림: art/전신/원본-32/<id>-<단계>-<stand|run>.png. 실행: VARIANT=P OUTDIR=art/전신/원본-32/ (run.sh의 jrun)
HAIR_DESC = {
    'short-up': 'short black hair styled up', 'side-part': 'neat short black hair with a side part',
    'short-curly': 'short curly black hair', 'buzz': 'very short black buzz cut',
    'ponytail': 'a high black ponytail', 'bob': 'a black chin-length bob',
    'long-straight': 'long straight black hair past the shoulders', 'wavy-short': 'short wavy black hair',
}
HAIRS = list(HAIR_DESC)
FACE_DESC = {
    'f1': 'a round soft friendly face with gentle eyes',
    'f2': 'a soft oval face with gentle crescent-shaped smiling eyes',
    'f3': 'a clear defined face with slightly sharper eyes and straight eyebrows',
}
P32 = {}
for _k, (_pre, _t, _h) in enumerate([(p, t, h) for t in ('round', 'slim') for p in ('', 'f-') for h in HAIRS]):
    _id = f'{_pre}{_t}-{_h}'
    _face = ['f1', 'f2', 'f3'][_k % 3]
    _beard = _pre == '' and _h in ('short-up', 'side-part', 'short-curly', 'buzz') and (_k % 2 == 1)   # 남성형 짧은 머리 절반에 짧은 수염
    P32[_id] = dict(pre=_pre, body=_t, hair=_h, face=_face, beard=_beard,
                    ref=f'art/캐릭터만들기/품질올리기/완성2/원본/{_pre}{_t}-1-{_h}.png')
P32_DONE = {'round-short-up': 'm', 'f-slim-ponytail': 'w'}   # 시범 2명은 B안 그림을 그대로 쓴다
OUT32 = 'art/전신/원본-32/'


def prompt32(i):
    pid, st, pose = i.rsplit('-', 2)
    st = int(st); P = P32[pid]
    kind = P['body']
    build = ('a broad straight-shouldered adult male build' if P['pre'] == '' else 'a softer narrower-shouldered adult female build')
    who = (f'an ordinary Korean adult (late twenties to early thirties) with {build}, {HAIR_DESC[P["hair"]]}, {FACE_DESC[P["face"]]}'
           + (', short neatly trimmed stubble on the jaw' if P['beard'] else (', clean-shaven' if P['pre'] == '' else '')) + '.')
    style_ref = 'art/전신/시범-2026-11-22/원본-B/' + ('m' if kind == 'round' else 'w') + f'-{st}-{pose}.png'
    # 2026-11-29: 마른 남성형 1단계가 여성 시범(w)을 "그대로 맞춰라" 참고로 받아 여성형 몸이 됐다(briefs/그림-마른남성-점검-결과.md).
    #   마른 남성형 1단계는 다시 그린 남성 몸(slim-short-up 1단계)을 참고로 쓴다.
    if P['pre'] == '' and kind == 'slim' and st == 1:
        style_ref = f'art/전신/원본-32/slim-short-up-1-{pose}.png'
    anchor = f'{OUT32}{pid}-1-stand.png'
    # 몸 부피 기준: 시범과 같은 몸(몸 모양1·둥근 = m, 몸 모양2·마른 = w)이면 B안 시범 그림, 아니면 옛 몸 그림(같은 몸 모양·체형·단계)
    same = (P['pre'] == '' and kind == 'round') or (P['pre'] == 'f-' and kind == 'slim')
    body_ref = style_ref if same else f'art/캐릭터만들기/몸/{P["pre"]}{kind}-{st}-{pose}.png'
    body_line = (f'SECOND {body_ref} = the BODY to match exactly: the same body volume, belly, arm and leg thickness and posture of body stage {st} '
                 '(do not copy its face or hair). ')
    if st == 1 and pose == 'stand':
        refs = (f'FIRST {P["ref"]} = this person: keep the face shape and hairstyle. ' + body_line +
                f'THIRD {style_ref} = the outfit, expression style, lighting, camera, framing and flat green background to match exactly.')
    elif pose == 'stand':
        refs = (f'FIRST {anchor} = the same person: keep the face, hairstyle, skin tone, outfit, art style, camera, framing and background exactly, '
                'but NOT the body size. ' + body_line + f'THIRD {style_ref} = art style of this body stage.')
    else:
        refs = (f'FIRST {OUT32}{pid}-{st}-stand.png = the same person at the same body stage: keep the face, hairstyle, skin tone, body shape, outfit, '
                f'expression, lighting and flat green background exactly. SECOND {style_ref} = the running pose, camera and framing to match. '
                'THIRD art/톤샘플/T5-달리기.png = art style.')
    return (f'Use the image generation tool to create ONE new image (1024x1536 portrait) and save it as {OUT32}{i}.png (create the folder if needed). '
            f'Draw only this one image, highest quality. Use these reference images in this order: {refs}\n'
            f'CHARACTER: {who} Body stage {st} of 5: {(ROUND1_B if (kind == "round" and st == 1) else STAGE[kind][st])}\n'
            f'{OUTFIT_B.replace("no beard, ", "") if P["beard"] else OUTFIT_B}\n{FACE_B}\n{POSE[pose].replace("friendly smile toward the viewer.", "")}\n{FRAME}\n{BG}\n'
            'Arms and legs are smooth and soft with NO visible muscle definition. Head and body drawn together as one continuous figure. '
            'Long hair falls naturally. Clean crisp silhouette edges.\n'
            f'{TONE}\n{SAFE}\n'
            'If the picture shows any logo, text or number, or the background is not flat green, redraw once with the same prompt. Do not ask questions. '
            'In the final answer write the saved path, how many times you redrew, and any visible problem, one line each. If saving fails, write the original image path instead.\n')


IDS32 = [f'{p}-{s}-{q}' for p in P32 if p not in P32_DONE for s in range(1, 6) for q in ('stand', 'run')]


if __name__ == '__main__':
    if sys.argv[1] == 'list':
        print('\n'.join(IDS))
    elif sys.argv[1] == 'list32':
        print('\n'.join(IDS32))
    else:
        sys.stdout.write({'B': promptB, 'P': prompt32}.get(os.environ.get('VARIANT'), prompt)(sys.argv[2]))


