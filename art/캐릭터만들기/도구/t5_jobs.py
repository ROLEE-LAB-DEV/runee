# -*- coding: utf-8 -*-
"""T5 "우리 동네 러너" 결로 앱 그림을 다시 그리는 Codex 작업 목록 (2026-11-19 캐릭터 방).

python art/캐릭터만들기/도구/t5_jobs.py prompt <작업id>   → 그 작업 한 장의 지시(공통 규칙 포함)를 출력
python art/캐릭터만들기/도구/t5_jobs.py list [접두]       → 작업 id 목록
python art/캐릭터만들기/도구/t5_jobs.py out <작업id>      → 저장 경로
python art/캐릭터만들기/도구/t5_jobs.py doc               → briefs/codex-T5-목록.md 다시 쓰기
작업 id: body:<몸id>, head:<머리id>, face:<헤어>-f2|f3, acc:<헤어>-cap|headband|sunglasses, preset:<p01>-<stand|run|portrait>, item:<아이템id>
"""
import sys, re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
A = 'art/캐릭터만들기'
OLD = f'{A}/보관-E결'
T5 = 'art/톤샘플/T5-기준.png'
T5_ROUND = 'art/톤샘플/T5-살찐쪽.png'
T5_SLIM = 'art/톤샘플/T5-마른쪽.png'
T5_RUN = 'art/톤샘플/T5-달리기.png'

COMMON = (ROOT / 'briefs' / 'codex-T5-공통.md').read_text(encoding='utf-8')
TONE = re.search(r'## \[TONE\]\n(.+?)\n', COMMON).group(1)
SAFE = re.search(r'## \[SAFE\]\n(.+?)\n', COMMON).group(1)
NOMUSCLE = ("The arms are firm but softly rounded with smooth simple surfaces: no visible arm muscles, no biceps bulge, no muscle definition lines, "
            "no flexing pose, no raised clenched fist; the legs are smooth and rounded, not muscular. "
            "Health shows through upright posture, open relaxed shoulders, a rosy healthy complexion and a bright smile.")
HAIRS = ['short-up', 'side-part', 'short-curly', 'buzz', 'ponytail', 'bob', 'long-straight', 'wavy-short']
MALE = {'short-up', 'side-part', 'short-curly', 'buzz'}
HAIR_DESC = {
    'short-up': 'short black hair styled up at the front', 'side-part': 'neat short black hair with a side part',
    'short-curly': 'short curly black hair', 'buzz': 'a very short black buzz cut',
    'ponytail': 'long black hair tied in a high ponytail', 'bob': 'a chin-length black bob with soft bangs',
    'long-straight': 'long straight black hair', 'wavy-short': 'short wavy black hair'}
POSE_NAME = {'stand': 'standing', 'run': 'running', 'rest': 'rest-day standing pose with a water bottle'}


def body_jobs():
    out = {}
    for build in ('', 'f-'):
        for t in ('round', 'slim'):
            for s in range(1, 6):
                for p in ('stand', 'run', 'rest'):
                    out[f'body:{build}{t}-{s}-{p}'] = None
    return out


def jobs():
    j = list(body_jobs())
    for h in HAIRS:
        j.append(f'head:{h}')
    for h in HAIRS:
        j.append(f'head:{h}-glasses')
    for h in sorted(MALE):
        j.append(f'head:{h}-stubble')
    j.append('head:short-up-glasses-stubble')
    for h in HAIRS:
        j += [f'face:{h}-f2', f'face:{h}-f3']
    for h in HAIRS:
        j += [f'acc:{h}-cap', f'acc:{h}-headband', f'acc:{h}-sunglasses']
    for b in ('f-slim', 'slim', 'f-round', 'round'):
        for st in (4, 5):
            j += [f'body2:{b}-{st}-{p}' for p in ('stand', 'run', 'rest')]
    j.append('hairfix:long-straight')
    for p in ('p01', 'p02', 'p03', 'p04', 'p05', 'p06'):
        j += [f'preset:{p}-{x}' for x in ('stand', 'run', 'portrait')]
    import json
    for k in json.loads((ROOT / A / '도구' / 'items.json').read_text(encoding='utf-8')):
        j.append(f'item:{k}')
    return j


LIGHT_ITEMS = {'shoes-1', 'acc-cap'}   # 흰 물건: 크림 배경이면 배경 지우기에서 구멍이 나서 청록 배경으로 다시 그림
PRESET_SRC = {'p01': '01-여성20대', 'p02': '02-남성30대', 'p03': '03-여성30대', 'p04': '04-남성40대', 'p05': '05-여성50대', 'p06': '06-남성20대'}
PRESET_POSE = {'stand': 'a', 'run': 'b', 'portrait': 'c'}
ITEM_KO = {
    'shoes-1': '신발-1', 'shoes-2': '신발-2', 'shoes-3': '신발-3', 'shoes-4': '신발-4', 'shoes-5': '신발-5',
    'top-1': '상의-1', 'top-2': '상의-2', 'top-3': '상의-3', 'top-4': '상의-4', 'top-5': '상의-5',
    'acc-belt': '액세서리-러닝벨트', 'acc-cap': '액세서리-모자', 'acc-sunglasses': '액세서리-선글라스', 'acc-watch': '액세서리-시계', 'acc-headband': '액세서리-헤어밴드',
    'medal-5k': '훈장-5km', 'medal-10k': '훈장-10km', 'medal-half': '훈장-하프', 'medal-full': '훈장-풀', 'medal-100days': '훈장-100일', 'medal-win': '훈장-우승',
    'tattoo-wing': '문신-날개', 'tattoo-wave': '문신-물결', 'tattoo-bolt': '문신-번개', 'tattoo-mountain': '문신-산',
    'pet-dog': '펫-강아지', 'pet-cat': '펫-고양이', 'pet-rabbit': '펫-토끼', 'pet-bird': '펫-작은새', 'pet-turtle': '펫-거북이', 'pet-creature': '펫-상상속생물'}


def head_path(h):
    if h.endswith(('-glasses', '-stubble', '-glasses-stubble')) or h in HAIRS:
        return f'{A}/머리/{h}.png'


def spec(jid):
    kind, name = jid.split(':', 1)
    if kind == 'body':
        female = name.startswith('f-')
        t, s, p = name[2:].split('-') if female else name.split('-')
        s = int(s)
        refs = [f'{OLD}/몸/{name}.png', T5, T5_ROUND if t == 'round' else T5_SLIM]
        out = f'{A}/몸/{name}.png'
        txt = ("Redraw the FIRST reference image as a new picture with exactly the same composition: the same single full-body character, "
               "the same pose, the same arm, hand, leg and foot positions, the same body build and the same degree of roundness or slimness, "
               "the same head size and head position, the same camera framing, figure size and margins, the feet at the same place near the bottom, "
               "the same image size (vertical 2:3, 1024x1536). "
               "Keep exactly the same outfit and colors as the first reference: a plain white crew-neck short-sleeve T-shirt, navy running shorts, "
               "white crew socks, plain light gray running shoes, a black sport watch"
               + (", and the same plain light-blue translucent water bottle in the hand" if p == 'rest' else '') + ". "
               "Change ONLY the art style and the face to match the SECOND and THIRD reference images: " + TONE + " "
               "The face: the same short black hair as in the first reference, a natural Korean adult face with gentle almond-shaped eyes, "
               "no glasses, a calm warm smile, no stubble. "
               "Use the second and third reference images only for the art style, the skin, the lighting and the facial features; "
               "ignore their clothes, caps and poses. ")
        if female:
            txt += "The body stays an adult woman's body exactly as in the first reference, modest and natural, never sexualized. "
        if s >= 4:
            txt += NOMUSCLE + " "
        if t == 'round' and s <= 2:
            txt += "The T-shirt is long and loose and fully covers the gently rounded belly; drawn with warmth and affection, cozy and likable, never as a joke. "
        txt += "No sweat drops, no wrinkles, no skin pores. Plain flat seamless pastel cream background (#F8E4D2), no floor line, only a very faint contact shadow. " + SAFE
        return out, refs, txt
    if kind == 'body2':   # 2차(본기지 검수): 4·5단계 근육 결 없애기. 새 T5 2·3단계 몸을 고쳐 그려 팔다리 모양을 붙잡는다
        female = name.startswith('f-')
        t, s_, p = (name[2:] if female else name).split('-')
        s_ = int(s_)
        base = (('f-' if female else '') + f'{t}-{3 if (t == "round" and s_ >= 4) else 2}-{p}')   # 살찐 쪽 3단계(3차)는 2단계를 고친다
        refs = [f'{A}/몸/{base}.png']
        out = f'{A}/몸/{name}.png'
        smooth = ("Arms and legs are smooth, soft, simple rounded cylinders with no muscle definition at all: no muscle lines, no muscle separation, "
                  "no biceps, no bulging shoulders or deltoids, no defined calves or thighs, no flexing, no clenched raised fist. ")
        if t == 'slim':
            body = ("Keep the body just as slender as in the reference: the thighs, hips, arms and shoulders stay exactly as wide as now, the body does NOT get bigger. "
                    "Show the healthier stage ONLY through a more upright confident posture with open shoulders and a lifted chest, a rosier healthy complexion and a brighter smile. ")
        elif s_ == 3:
            body = "Make the body a little less round than now: a slightly smaller soft belly and slightly slimmer soft arms and legs, still a cozy, round-ish, comfortable build, not athletic. "
        elif s_ == 4:
            body = "Make the body a little less round than now: a smaller soft belly, still soft, sturdy and comfortable, not athletic. "
        else:
            body = ("Make the body clearly less round than now: a sturdy, solid everyday build with only a small gentle belly curve, like an ordinary healthy neighbor, "
                    "NOT an athlete's body and not muscular; healthy through upright posture, a rosy complexion and a bright smile. ")
        txt = ("Edit this exact image. Keep the same character, face, hair, art style, matte skin, lighting, the same white crew-neck T-shirt, navy running shorts, "
               "white socks, gray shoes, black watch" + (", the same light-blue water bottle" if p == 'rest' else '') + ", the same pose with the same arm, hand, leg and foot positions, "
               "the same camera framing, figure size, feet position, background and image size. "
               f"Change ONLY the body build to growth stage {s_} of 5 in a running game: " + body + smooth
               + ("The body stays an adult woman's body, modest and natural, never sexualized. " if female else '')
               + "Drawn with warmth and affection. No sweat, no wrinkles. " + SAFE)
        return out, refs, txt
    if kind == 'hairfix':   # 2차: 긴 생머리 머리끝이 목 높이에서 수평으로 잘린 것 고치기
        out = f'{A}/머리/{name}.png'
        refs = [f'{A}/머리/{name}.png']
        txt = ("Edit this exact image. Change ONLY the ends of the long straight hair: instead of being cut off flat at the bottom, the hair continues downward "
               "on both sides of the neck, past the bottom of the neck stub, and ends at shoulder length with naturally tapered, soft, slightly uneven rounded tips "
               "that are fully visible against the plain background. There are no shoulders and no body: only the head, the short neck stub and the hair hanging "
               "down beside and slightly below the neck stub. Keep everything else exactly the same: the same face, expression, hairline, parting, hair color, "
               "head angle, head size and position, neck and flat neck cut, art style, lighting, background and image size. " + SAFE)
        return out, refs, txt
    if kind == 'head':
        base = name.split('-glasses')[0].split('-stubble')[0]
        out = f'{A}/머리/{name}.png'
        if name in HAIRS:
            refs = [f'{OLD}/머리/{name}.png', T5]
            sex = 'man' if name in MALE else 'woman'
            txt = ("Redraw the FIRST reference image as a new picture with exactly the same composition: the same single head with a short neck stub "
                   "and nothing below the neck, the same hairstyle shape, volume, length and parting (" + HAIR_DESC[name] + "), the same head angle, "
                   "the same head size and position in the frame, the same neck and the same flat neck cut, the same framing, background and image size "
                   "(vertical 2:3, 1024x1536). Change ONLY the art style and the facial features to match the SECOND reference image: " + TONE + " "
                   f"The face: an adult Korean {sex} in their thirties with a natural oval face, gentle almond-shaped eyes with natural single or inner-double eyelids, "
                   "a softer modest nose, adult eyebrows and a defined jaw, the same big bright open-mouthed friendly smile as the first reference. "
                   "No glasses, no stubble, no earrings other than those in the first reference. Use the second reference only for the art style and facial features; "
                   "ignore its caps, sunglasses and clothes. No sweat, no wrinkles, no skin pores, no freckles. "
                   "Plain flat seamless pastel cream background (#F8E4D2). " + SAFE)
            return out, refs, txt
        refs = [f'{A}/머리/{base}.png']
        adds = []
        if 'glasses' in name:
            adds.append("thin round silver metal-frame glasses with clear lenses worn naturally over the eyes")
        if 'stubble' in name:
            adds.append("a clearly visible short, neat, closely trimmed beard covering the whole jaw line, the chin and the upper lip, drawn as one smooth even dark gray-brown shadow shape (clearly darker than the skin) without hair-strand texture, adult and tidy")
        txt = ("Edit this exact image. Add ONLY " + ' and '.join(adds) + ". Keep everything else exactly the same: the same face, expression, hair, "
               "head angle, head size, neck and neck cut, art style, lighting, framing, background and image size. " + SAFE)
        return out, refs, txt
    if kind == 'face':
        h, f = name.rsplit('-', 1)
        out = f'{A}/머리/얼굴/{name}.png'
        refs = [f'{A}/머리/{h}.png']
        feat = ("soft crescent-shaped smiling eyes that curve upward like happy arcs, soft straight eyebrows, a small rounded nose and a warm closed-mouth smile with slightly lifted cheeks"
                if f == 'f2' else
                "slightly larger, bright, clear almond-shaped eyes with visible irises, clearly arched expressive eyebrows and a confident wide grin showing a few upper teeth")
        txt = ("Edit this exact image. Change ONLY the facial features to give a different impression: " + feat + ". "
               "Keep natural Korean adult features and exactly the same art style. Keep everything else exactly the same: the same hair, hairline, head shape and outline, "
               "ears, skin, head angle, head size, neck and neck cut, lighting, framing, background and image size. The person must still clearly read as an adult. " + SAFE)
        return out, refs, txt
    if kind == 'acc':
        h, a = name.rsplit('-', 1)
        out = f'{A}/머리/액세서리/{name}.png'
        refs = [f'{A}/머리/{h}.png']
        what = {'cap': "a plain white soft running cap with a short curved brim, worn naturally on the head and facing the same direction as the face",
                'headband': "a plain navy-blue stretchy sports headband worn across the forehead above the eyebrows and around the hair",
                'sunglasses': "a pair of sporty wraparound sunglasses with orange mirrored lenses and a thin black frame, worn naturally over the eyes"}[a]
        txt = ("Edit this exact image. Add ONLY " + what + ". Keep everything else exactly the same: the same face, expression, hair that stays visible, "
               "head angle, head size, neck and neck cut, art style, lighting, framing, background and image size. Plain original design without any logo, text, letters, numbers or emblem. " + SAFE)
        return out, refs, txt
    if kind == 'preset':
        p, pose = name.split('-')
        src = f'art/견본세트/{PRESET_SRC[p]}-{PRESET_POSE[pose]}.png'
        out = f'{A}/완성/{p}-{pose}.png'
        refs = [src, T5_RUN if pose == 'run' else T5]
        txt = ("Redraw the FIRST reference image as a new picture with exactly the same composition: the same single character with the same age, hairstyle, "
               "headwear, eyewear, outfit and outfit colors, shoes, watch and accessories, the same pose, the same camera framing and the same image size (vertical 2:3). "
               "Change ONLY the art style and the facial features to match the SECOND reference image: " + TONE + " "
               "Keep the outfit colors as in the first reference (do not mute them). Natural Korean adult facial features matching the stated age, a warm bright expression. "
               "Ordinary soft arms and legs, no visible muscle bulges. No sweat drops, no wrinkles beyond gentle age-appropriate smile lines, no skin pores. "
               "Use the second reference only for the art style and facial features; ignore its people, clothes and poses. "
               "Plain flat seamless pastel cream background (#F8E4D2), only a very faint contact shadow. " + SAFE)
        return out, refs, txt
    if kind == 'item':
        ko = ITEM_KO[name]
        out = f'{A}/아이템/{ko}.png'
        refs = [f'art/아이템/{ko}.png', T5]
        if name.startswith('tattoo'):
            txt = ("Redraw the FIRST reference image as a new picture with exactly the same design, shape, line style, colors, composition, framing and image size: "
                   "a simple temporary-tattoo style line motif on a plain background. Make the lines clean, smooth and friendly to match the calm, soft, "
                   "everyday look of the SECOND reference image. Use the second reference only for the mood; do not draw any person. " + SAFE)
        else:
            what = 'animal companion' if name.startswith('pet') else 'object'
            txt = ("Redraw the FIRST reference image as a new picture with exactly the same " + what + ", the same design, shape, parts, proportions and the same main colors, "
                   "the same view angle, composition, framing and image size, as a single isolated game item icon. "
                   "Change ONLY the rendering to match the art style of the SECOND reference image: theatrical 3D animated look with soft natural daylight, "
                   "matte smooth surfaces without glossy highlights, simplified clean materials that are still clearly well made. Keep the main colors exactly as in the first reference "
                   "(do not mute or change them) so the item looks the same at a glance. "
                   + ("A cute, gentle, friendly expression, soft simple fur or feathers without fine strand texture. " if name.startswith('pet') else '')
                   + "Use the second reference only for the rendering style; do not draw any person or clothing from it. "
                   + ("Place the item on a plain flat seamless solid medium teal-green background (#2F8F83) with no shadow, so the white parts stand out clearly. " if name in LIGHT_ITEMS else '')
                   + SAFE)
        return out, refs, txt
    raise KeyError(jid)


def prompt(jid):
    out, refs, txt = spec(jid)
    rules = COMMON.split('## [TONE]')[0]
    return (rules + "\n---\n이번 실행에서 그릴 그림 한 장:\n"
            f"- 저장 경로: `{out}`\n- 참고 이미지(이 순서로 넣는다): " + ', '.join(f'`{r}`' for r in refs) + "\n"
            f"- 프롬프트(그대로 쓴다): {txt}\n")


if __name__ == '__main__':
    cmd = sys.argv[1]
    if cmd == 'prompt':
        print(prompt(sys.argv[2]))
    elif cmd == 'out':
        print(spec(sys.argv[2])[0])
    elif cmd == 'todo':   # 아직 새로 그리지 않은 작업 (기준: 보관-E결/parts.json보다 새 파일이면 끝난 것)
        mark = (ROOT / OLD / 'parts.json').stat().st_mtime
        pres = sys.argv[2:] or ['']
        for j in jobs():
            if not any(j.startswith(x) for x in pres): continue
            o = ROOT / spec(j)[0]
            if not (o.exists() and o.stat().st_mtime > mark): print(j)
    elif cmd == 'list':
        pre = sys.argv[2] if len(sys.argv) > 2 else ''
        print('\n'.join(j for j in jobs() if j.startswith(pre)))
    elif cmd == 'doc':
        lines = ['# Codex T5 앱 그림 작업 목록 (도구 `art/캐릭터만들기/도구/t5_jobs.py doc`가 만든다. 손으로 고치지 않는다)', '',
                 '공통 규칙·[TONE]·[SAFE]: `briefs/codex-T5-공통.md`. 한 실행에 그림 한 장.', '']
        for j in jobs():
            o, r, t = spec(j)
            lines.append(f'- **{j}** → `{o}` — 참고: ' + ', '.join(f'`{x}`' for x in r) + f'\n  {t}')
        (ROOT / 'briefs' / 'codex-T5-목록.md').write_text('\n'.join(lines) + '\n', encoding='utf-8')
        print(len(jobs()), '개')
