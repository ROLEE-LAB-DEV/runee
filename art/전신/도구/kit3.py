# -*- coding: utf-8 -*-
# 옷 한 벌 판·대조 지시문 (2026-11-24): python art/전신/도구/kit3.py <race|halfzip> <plate|ctrl> <id> [출력폴더]
#   plate: id = <몸조합>-<단계>-<자세>  (바탕 art/전신/원본-32/<몸조합>-buzz-...png)  → <폴더>/판원본/<id>.png
#   ctrl : id = <인물>-<단계>-<자세>    (바탕 = 그 인물의 기존 전신 그림)            → <폴더>/대조/<id>.png  (한 번에 입힌 대조군)
import sys
kit, mode, i = sys.argv[1], sys.argv[2], sys.argv[3]
DIR = sys.argv[4] if len(sys.argv) >= 5 else {'race': 'art/전신/싱글렛시범/', 'halfzip': 'art/전신/하프집/', 'wind': 'art/전신/바람막이/', 'vest': 'art/전신/베스트/', 'hoodie': 'art/전신/후디/'}[kit]
pid, st, pose = i.rsplit('-', 2)
if mode == 'plate':
    src = f'art/전신/원본-32/{pid}-buzz-{st}-{pose}.png'; out = f'{DIR}판원본/{i}.png'; body = pid
else:
    src = (f'art/전신/시범-2026-11-22/원본-B/{pid}-{st}-{pose}.png' if pid in ('m', 'w') else f'art/전신/원본-32/{pid}-{st}-{pose}.png')
    out = f'{DIR}대조/{i}.png'; body = 'f-slim' if pid == 'w' else 'round' if pid == 'm' else next(b for b in ('f-round', 'f-slim', 'round', 'slim') if pid.startswith(b + '-'))
ROUND = 'the hem and waistband follow the curve of the belly and fall naturally, nothing rides up or looks tight'
SLIM = 'the straps, shoulder line and sleeve ends sit properly on the narrow frame'
FIT = ROUND if 'round' in body else SLIM
ARMS = ('The bare arms and shoulders must be smooth plain cylindrical shapes with soft even shading: no muscle outline, no deltoid line, no biceps bulge, no muscle shading masses, no veins, no flexed look; '
        'the arms keep the same thickness as the arms in the source picture below the sleeve, relaxed arm texture identical to the source picture. ') if kit in ('race', 'vest') else ''
if kit in ('race', 'vest') and 'round' in body:
    ARMS += ('Soft, plump, rounded arms: the shoulder and the upper arm flow together as ONE continuous soft rounded mass, with no muscle boundary shading, no separate shoulder bump, no bicep peak, no crease lines between shoulder and arm. ')
GARMENT = {
 'race': ('a royal blue lightweight race-day running singlet with wide shoulder straps and a modest round neckline (matte opaque performance fabric, thin white trim at the armholes and hem, no deep armholes), '
          'and navy split running shorts with a lined side slit at mid-thigh length; keep the socks and shoes'),
 'wind': ('a thin, light, loose-fitting spring running windbreaker in teal blue (peacock blue) with a relaxed roomy cut whose hem falls just below the hips, '
          'the front zipper pulled down halfway to mid-chest so the stand-up collar opens into a small V that shows a dark navy inner crew-neck tee (no bare chest), the collar still sits around the neck, '
          'the hood is folded down flat on the upper back behind the collar (it does not rise above the shoulders), long sleeves with soft elastic cuffs gathered at the wrists, thin light grey zipper line, matte opaque nylon-like fabric with a few soft loose folds, '
          'and black running shorts at mid-thigh length; keep the socks and shoes'),
 'vest': ('two clearly visible layers: a dark navy short-sleeve running tee, and over it a light lavender-violet lightweight padded running vest '
          '(sleeveless, softly quilted with a few wide horizontal channels, a stand-up collar zipped all the way up so the collar softly covers the neck under the chin, it does not cover the mouth or chin, '
          'two zipped hand pockets at the waist, ONE thin silver-grey reflective band across the chest, the vest hem falls to the top of the hips, '
          'the navy tee sleeves stay visible at the shoulders and upper arms), and black running shorts at mid-thigh length; keep the socks and shoes'),
 'hoodie': ('a light powder blue (pale sky blue) thin technical running hoodie, relaxed roomy fit with the hem falling over the hips, the hood is down and clearly visible as a soft rounded roll lying on the upper back behind the neck '
          '(its top edge stays below the ears and does not rise above the back of the head), the neck is covered by the hood opening, a large front kangaroo pocket, ribbed cuffs and hem in the same color, no drawstrings, matte opaque fabric, '
          'and full-length black running tights down to the ankles; keep the socks and shoes'),
 'halfzip': ('a long-sleeve half-zip running top in deep burgundy red with an integrated neck-warmer collar folded down loosely around the neck under the chin (it does not cover the mouth or nose), '
             'a short front zipper at the chest with a thin white zipper line, matte opaque fabric, and full-length slim charcoal-navy running tights down to the ankles; keep the socks and shoes'),
}[kit]
sys.stdout.write(
    f'Use the image generation tool in EDIT mode on the image {src} and save the result as {out} (create the folder if needed). Draw only this one image.\n'
    f'Edit request: Change ONLY the clothes to {GARMENT}. On this body {FIT}. ' + ARMS +
    f' The clothes sit on the body as it is; keep the body shape, body volume, width, pose, head, face, hair and everything else exactly the same. '
    'Adult runner, about 4 heads tall, matte opaque functional fabric, no muscle lines, no sweat, no gloss, no see-through fabric, no logos, text or numbers. '
    'Same art style, light, camera at chest height, framing, size and flat chroma green background.\n'
    'Do not ask questions. In the final answer write the saved path and any visible change outside the requested edit, one line each.\n')
