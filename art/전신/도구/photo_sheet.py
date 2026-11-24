# -*- coding: utf-8 -*-
# 사진 캐릭터 새 방식(research/48) 얼굴 설계 시트: python art/전신/도구/photo_sheet.py <A|B|C> [photo]
#   photo를 붙이면 사진을 다시 주고 놓친 특징 하나만 고친다(48번 3단계의 보정)
import sys
k = sys.argv[1]; photo = len(sys.argv) > 2
N = 'art/사진시범/새방식/'
out = f'{N}후보{"-사진보정" if photo else ""}/{k}.png'
CARD = ('FEATURE CARD (from a real adult Korean man in his mid-thirties; translate these into the cartoon style, do not draw a realistic face): '
        '(1) SILHOUETTE: a broad high forehead and black hair swept high up and back with a short side part — draw the hair as one big upward sweeping mass that '
        'becomes his logo shape; long slim face. Exaggerate hair volume +20% and face length +10%. '
        '(2) EYES & BROWS: straight thick dark flat eyebrows sitting close above narrow, long, horizontally elongated almond eyes. Brows thick straight strokes, '
        'eyes long horizontally, NOT taller. Brow thickness +15%, eye width +10%. '
        '(3) EXPRESSION HABIT: a calm, confident closed-mouth smile with one mouth corner slightly raised (a short slightly tilted smile line). '
        'Also: a short, slightly angular chin, a long straight nose bridge drawn as one simple plane, ears slightly visible (not exaggerated). '
        'Exaggerate only these appealing features; nothing unflattering.')
LEAD = {
    'A': 'DESIGN PRIORITY: make the SILHOUETTE (high swept hair mass + long slim face + angular chin) the first thing anyone notices.',
    'B': 'DESIGN PRIORITY: make the EYES & BROWS (thick straight brows close over long narrow almond eyes) the first thing anyone notices.',
    'C': 'DESIGN PRIORITY: combine both — the high swept hair silhouette with the long face AND the thick straight brows over long narrow eyes read together at a glance.',
}[k]
refs = (f'FIRST {N}기준판.png = the FACE DESIGN RULE SHEET: six different characters from the same game drawn in the same style. Learn only the drawing rules '
        '(matte smooth skin, simple soft planes, how eyes, brows, noses, mouths, ears and hair masses are drawn, head proportions, light from the upper left). '
        'Do NOT copy any one of these faces. SECOND art/톤샘플/T5-기준.png = art style.')
if photo:
    refs += (' THIRD art/사진시범/사진/얼굴-자름.png = a photo of the person, used ONLY to check the face shape and brow-eye relation; '
             f'FOURTH {N}후보/{k}.png = your previous design to keep, fixing only the one feature that missed. Do not copy photo lighting, skin texture or details.')
sys.stdout.write(
    f'Use the image generation tool to create ONE new landscape image (1536x1024) and save it as {out} (create the folder if needed). Draw only this one image, highest quality.\n'
    f'Reference images in this order: {refs}\n'
    'SUBJECT: a NEW game character head design sheet for one adult man, three heads side by side at the same size: (left) front view with the calm confident smile, '
    '(middle) three-quarter view turned toward the right, (right) three-quarter view toward the right with a light happy running expression (mouth slightly open, '
    'relaxed). Neck and a little gray T-shirt collar visible. Not a passport photo: a relaxed natural glance, slight head tilt allowed.\n'
    f'{CARD}\n{LEAD}\n'
    'STYLE RULES: exactly the same rendering as the rule sheet — matte smooth stylized skin, NO realistic skin texture, NO wrinkles, NO pores, NO photographic shading. '
    'Hair as 5 to 8 big clean sculpted masses, no thin stray strands. Facial features as clean simple planes. Same head proportions as the rule sheet characters '
    '(the head belongs on a body about 4 heads tall). Natural warm medium skin tone, black hair. Clearly an adult in his mid-thirties, appealing and likable, '
    'game-character like, not a realistic portrait.\n'
    'BACKGROUND: one flat solid pure chroma-key green (#00B140). No text, labels, logos or numbers. Original character not resembling any celebrity or existing character.\n'
    'Do not ask questions. In the final answer write the saved path and how many times you redrew, one line each. If saving fails, write the original image path instead.\n')
