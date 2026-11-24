# -*- coding: utf-8 -*-
"""밤샘 화면 그림 Codex 지시문 (화면 그림 방, 2026-11-24 밤). 기준: design/G4-그림결-기준표.md, briefs/그림-밤샘-화면그림.md
python art/밤샘/도구/night.py list | prompt <id>
원본: art/밤샘/<묶음>/원본/<id>.png
"""
import sys

GREEN = 'one flat solid pure chroma-key green color (#00B140)'
BLUE = 'one flat solid pure chroma-key blue color (#0047BB)'
TONE = ('Art style: the same theatrical 3D animated feature film look as the reference pictures: soft rounded forms, matte materials, '
        'gentle soft daylight from the upper left, soft gentle shading, no glossy product-photo reflections, no hard rim light, calm adult taste (not childish).')
SAFE = 'Original design. Absolutely no logos, no brand marks, no text, no letters, no numbers anywhere (unless the subject says a numeral shape).'
ITEM_REF = 'art/전신/아이템/원본/skin-shoes-white.png'
ITEM_REF2 = 'art/전신/아이템/원본/outfit-dawn.png'

# id: (묶음 폴더, 종류, 설명, 배경, 참고 그림 목록, 크기)
J = {}


def add(i, group, kind, desc, bg=GREEN, refs=None, size='1024x1024'):
    J[i] = (group, kind, desc, bg, refs or [], size)


# 1. 아이콘 2장
add('outfit-basic', '1-아이콘', 'item',
    'a running outfit set floating as if worn by an invisible body: a plain light gray short-sleeve raglan functional running T-shirt (no pattern) '
    'and navy running shorts with short side slits. Simple everyday default running clothes', refs=[ITEM_REF2, ITEM_REF])
add('pet-bandana-buddy', '1-아이콘', 'item',
    'one small dog bandana scarf tied in a neat triangle shape, muted dusty plum (#7d5a8c) cotton twill with a thin cream edge stitch and one small cream embroidered '
    'heart-shaped knot mark in the corner, flat smooth fabric folds, a tidy adult running accessory (a keepsake), not cute pastel', refs=['art/전신/아이템/원본/pet-bandana-red.png', ITEM_REF])

# 2. 완주 선물 상자 + 품질 표지 (2차: 제미나이 지적 반영 — 점토 느낌 대신 각진 종이, 표지는 한 벌의 금속 테 배지)
BOX = ('crisp folded paperboard with sharp clean edges and a fine paper grain (not clay, not puffy), warm cream color, '
       'a flat thin coral-orange (#ff7a59) grosgrain ribbon with neatly cut ends. Like a tidy finisher pack handed over after a race. Calm, no glow, no sparkles')
add('gift-box-closed', '2-선물상자', 'item', 'one small square gift box with its lid on, ' + BOX + ', the ribbon crossing over the lid with a small flat neat bow', refs=[ITEM_REF])
add('gift-box-open', '2-선물상자', 'item', 'the same small square gift box opened: the lid (hollow underside visible, same size as the box top) resting tilted against the box side, '
    'the lid is plain with no ribbon on it, the untied ribbon laid flat in a gentle curve beside the box, a little cream tissue paper folded inside, ' + BOX, refs=['art/밤샘/2-선물상자/원본/gift-box-closed.png', ITEM_REF])
PIN = ('one round badge made of satin-matte enamel with a thin brushed metal rim (no gloss, no shine, no sparkle, no gems), crisp clean edges, '
       'muted slightly desaturated color, front view, the same size, rim and symbol style across the set of three. ')
add('gift-q-fine', '2-선물상자', 'badge', PIN + 'muted calm blue enamel (close to #2f7cf6 but softer), brushed silver rim, one small simple cream dot in the center', refs=[ITEM_REF])
add('gift-q-select', '2-선물상자', 'badge', PIN + 'muted warm ochre gold enamel (close to #d4a62a), brushed gold rim, one small simple cream laurel sprig',
    refs=['art/밤샘/2-선물상자/원본/gift-q-fine.png', ITEM_REF])
add('gift-q-rare', '2-선물상자', 'badge', PIN + 'muted dusty violet enamel (close to #9b5fc0), brushed gold rim, one small simple flat cream five-pointed rounded star',
    refs=['art/밤샘/2-선물상자/원본/gift-q-fine.png', ITEM_REF])

# 3. 시상대 (2차: 제미나이 지적 — 쿠션·풍선 아치·가랜드 빼고 정면의 단정한 매트 단상)
EMPTY_REF = 'app/assets/ui/empty-no-contest.png'
BG_REF = 'app/assets/ui/bg-home-dawn.jpg'
ARENA_REF = 'app/assets/ui/bg-arena-night.jpg'
PODIUM = ('an empty three-step winners podium seen straight from the front (very slight top view): the tallest middle block, a medium block on the left, '
          'the lowest block on the right, made of crisp matte painted wood with only slightly softened edges (not cushions, not foam, not clay), '
          'warm off-white sides and a thin matte coral-orange (#ff7a59) top surface, plain blank fronts with no numbers, no text, no stars, nobody standing on it')
add('podium-stage', '3-시상대', 'item', 'one ' + PODIUM + '. Like a tidy city running club podium', refs=[ITEM_REF], size='1536x1024')
add('podium-scene-day', '3-시상대', 'scene',
    'An upright picture (1024x1536). Early morning at a quiet city riverside running track: in the lower middle ' + PODIUM + ' (same design as the first reference), '
    'behind it a calm riverside with a far city skyline in soft haze, a few low trees, clear pale morning sky. No balloon arch, no bunting, no flags, no cherry blossoms. '
    'Muted, low-saturation, grown-up colors, low contrast so characters placed on the podium stand out. The upper 40% is calm sky for title text. No people, no animals.',
    refs=['art/밤샘/3-시상대/원본/podium-stage.png', BG_REF], size='1024x1536')
add('podium-scene-night', '3-시상대', 'scene',
    'An upright picture (1024x1536). ' + PODIUM + ' (same design as the first reference) standing on the infield grass of a neighborhood running track at blue-hour evening, '
    'soft symmetric floodlights far behind, a low simple grandstand, deep indigo sky, calm and low contrast with a little warm light on the podium tops. '
    'Upper 40% calm sky for title text. No people, no animals.', refs=['art/밤샘/3-시상대/원본/podium-stage.png', ARENA_REF], size='1024x1536')

# 4. 리그 엠블럼 9 (2차: 제미나이 지적 — 모든 등급 같은 재질·같은 방패 윤곽. 금속 테 + 무광 에나멜, 등급은 테 금속과 바탕색·작은 장식으로만)
LEAGUE = [
    ('league-1', 'matte bronze rim, warm sand-beige enamel', 'a simple footpath line starting at the bottom edge and curving up into the distance', 'nothing else'),
    ('league-2', 'matte bronze rim, muted terracotta enamel', 'a simple street grid: two crossing road lines with one small rounded block in a corner', 'nothing else'),
    ('league-3', 'matte bronze rim, muted sage-olive enamel', 'a park loop path drawn as one smooth closed curve around a small simple oval pond', 'nothing else'),
    ('league-4', 'brushed silver rim, muted steel-blue enamel', 'a riverside path line running beside one calm water line', 'nothing else'),
    ('league-5', 'brushed silver rim, deep slate-navy enamel', 'a clean simple city skyline silhouette', 'one small star at the top'),
    ('league-6', 'brushed silver rim, deep teal enamel', 'a running track oval seen from above', 'one small star at the top'),
    ('league-7', 'champagne gold rim, deep navy enamel', 'a finish line: two short posts with a plain blank banner between them over a straight road', 'two small five-pointed stars at the top'),
    ('league-8', 'champagne gold rim, deep charcoal enamel', 'a mountain ridge with a winding path', 'three small five-pointed stars at the top'),
    ('league-summit', 'champagne gold rim with a second thin inner gold ring, near-black charcoal enamel', 'one mountain summit with a small blank flag on top', 'three small stars at the top and two small laurel leaves at the bottom'),
]
for n, (i, color, sym, deco) in enumerate(LEAGUE):
    refs = [ITEM_REF] if n == 0 else ['art/밤샘/4-리그엠블럼/원본/league-1.png', ITEM_REF]
    add(i, '4-리그엠블럼', 'badge',
        f'one league emblem badge: a simple rounded shield with a raised metal rim and smooth matte hard enamel inside (not clay, not cookie, not glossy plastic). {color}. '
        f'In the middle one simple flat raised symbol in cream or the rim metal: {sym}. Extra decoration: {deco}. Any stars are simple solid five-pointed stars, never four-pointed sparkles. Nothing sticks out of the shield outline. '
        + ('Keep exactly the same shield outline, size, rim thickness, framing and lighting as the first reference emblem; change only colors, symbol and decoration. ' if n else '')
        + 'Front view, calm grown-up sports club look, readable at small size, low saturation', bg=BLUE if 'sage' in color else GREEN, refs=refs)

# 5. 빈 화면 일러스트 (기존 empty-no-contest·empty-rest-day 결: 작은 둥근 디오라마)
EMPTY_REFS = [EMPTY_REF, 'app/assets/ui/empty-rest-day.png']
EMPTY = {
    'empty-no-runs': 'a small round diorama: a doorway mat with a pair of coral running shoes neatly placed, laces loose, ready to go, a small folded map beside them with one dotted route line, a calm morning feeling of "the first run is waiting"',
    'empty-growth': 'a small round diorama: a short garden path of five round stepping stones leading forward, the first stone has a tiny sprout, the rest are blank and clean, a small wooden signpost with a blank sign, hopeful and calm',
    'empty-goals': 'a small round diorama: a small wooden wall shelf with empty hooks and one empty shoe cubby, a soft folded towel, tidy and waiting to be filled',
    'empty-wardrobe': 'a small round diorama: a small clothes rack with three empty wooden hangers and a little round mirror leaning beside it, tidy and bright',
    'empty-medals': 'a small round diorama: a small cork board on a stand with three empty brass pins where medals will hang, a coral ribbon loosely draped, calm',
}
for i, d in EMPTY.items():
    add(i, '5-빈화면', 'item', d + '. Same size, angle, round grassy-and-earth base and soft colors as the references, wider than tall. '
        'Avoid bright green on the object edges; use sage and olive tones for grass', bg=BLUE, refs=EMPTY_REFS, size='1536x1024')

# 6. 무대 배경 후보 (세로, 대비 낮게, 가운데는 캐릭터 자리)
STAGE = ('An upright mobile app background picture (1024x1536) with no people and no animals. The lower-middle area is an open, simple, softly lit ground '
         'where a character will be placed, kept plain and uncluttered. Low contrast and slightly soft focus in the distance so a character in front stands out clearly. ')
add('bg-stage-river-dawn', '6-배경', 'scene', STAGE + 'Style A "dawn riverside": a quiet riverside running path at early dawn in a Korean city neighborhood, '
    'pale peach and lavender sky, calm water, low apartment buildings and a bridge far away in soft haze, a few low trees. Pastel, airy.', refs=[BG_REF], size='1024x1536')
add('bg-stage-alley-dusk', '6-배경', 'scene', STAGE + 'Style B "evening alley": a quiet neighborhood side street at early evening after work, warm streetlights just turning on, '
    'low brick and plaster houses, a small corner cafe with blank sign, potted plants, a soft navy-to-apricot sky. Warm, cozy, muted.', refs=[BG_REF], size='1024x1536')
add('bg-moment-growth', '6-배경', 'scene', STAGE + 'Same look as style A dawn riverside but the sun is just rising behind the bridge, a soft warm glow and gentle light rays, '
    'a feeling of quiet progress. Calm, not dramatic.', refs=[BG_REF], size='1024x1536')
add('bg-moment-pet', '6-배경', 'scene', STAGE + 'Same look as style A but a cozy small neighborhood park corner at dawn with a bench, a water bowl and soft morning light, '
    'a warm place to meet a dog or cat friend. Parks in sage and beige tones.', refs=[BG_REF], size='1024x1536')
add('bg-moment-medal', '6-배경', 'scene', STAGE + 'Same look as style A but a calm finish area by the river: a blank cloth finish arch far behind, soft bunting flags, '
    'gentle golden morning light. Celebratory but calm.', refs=[BG_REF, 'app/assets/ui/poster-autumn-river.jpg'], size='1024x1536')

# 7. 인증 틀 (가운데 창은 마젠타로 채우고 나중에 투명으로)
FRAME = ('A photo frame overlay picture: a decorative border around the edges only, about 9% of the picture width thick on each side. '
         'The whole inside window is filled with one flat solid pure magenta color (#FF00FF), a rounded rectangle, with nothing drawn on it. '
         'Do not use magenta or pink-purple anywhere in the border. ')
for shape, size in (('story', '1024x1536'), ('square', '1024x1024')):
    add(f'frame-cloud-{shape}', '7-인증틀', 'scene', FRAME + 'Border: soft fluffy matte white clouds on a pale sky-blue edge, calm and airy.',
        refs=['art/전신/아이템/원본/frame-cloud.png', 'app/assets/ui/frame-dawn.webp'], size=size)
    add(f'frame-cherry-{shape}', '7-인증틀', 'scene', FRAME + 'Border: soft cherry blossom branches with pale pink (not magenta) petals on a cream edge, a few petals drifting, calm.',
        refs=['art/전신/아이템/원본/frame-cherry-s.png', 'app/assets/ui/frame-dawn.webp'], size=size)
add('frame-dawn-square', '7-인증틀', 'scene', FRAME + 'Border: exactly the same design, colors and decorations as the reference dawn frame, adapted to a square.',
    refs=['app/assets/ui/frame-dawn.webp'], size='1024x1024')

# 8. 가슴 패치 (정면 납작하게 그리고, 서기·달리기는 번호표 모양대로 코드로 기울인다)
PATCH = 'one embroidered fabric patch, straight front view, flat (no perspective), soft stitched edge, matte thread texture, '
PATCHES = {
    'patch-crew-wave': 'round patch, navy background with two cream wave lines and a small coral sun',
    'patch-crew-mountain': 'shield-shaped patch, cream background with a simple slate-blue mountain and a coral path',
    'patch-crew-bolt': 'rounded hexagon patch, coral background with a simple cream running shoe silhouette',
    'patch-finish-5k': 'round patch, sky-blue background with a large cream numeral 5 and a small checkered strip under it (only the numeral 5, no letters)',
    'patch-finish-10k': 'round patch, coral background with a large cream numeral 10 and a small checkered strip under it (only the numeral 10, no letters)',
    'patch-finish-half': 'round patch, deep navy background with a cream running road that curves halfway around the patch ending at a small checkered finish strip, a small gold star above, no numbers, no letters',
    'patch-race-day': 'shield-shaped patch, deep navy with gold edge stitching, a small cream laurel and one gold star, a race-day keepsake',
}
for i, d in PATCHES.items():
    add(i, '8-패치', 'badge', PATCH + d, refs=[ITEM_REF])

# 9. 대회 포스터 6 + 메달 6
POSTER = ('An upright event poster illustration (1024x1536) with no text at all: the upper third is calm open sky for the app to place the title. '
          'No people, no animals, no real place names, no brand marks. Match only the rendering style of the reference poster; do NOT copy its autumn trees, season or layout. ')
POSTERS = {  # 2차: 참고 포스터의 가을 단풍을 따라 하지 않게 계절을 정한다
    'poster-start-cup': 'EARLY SPRING morning: a simple start line painted on a riverside path, a plain blank cloth start arch, a few cones, young light-green leaves on slim trees, pale blue sky',
    'poster-hill-cup': 'EARLY SUMMER afternoon: a gentle hill road winding up through a quiet low-rise neighborhood toward a small lookout pavilion, fresh deep-green trees',
    'poster-long-cup': 'MIDSUMMER golden hour: a long straight riverside road disappearing into the distance under a wide sky with tall white clouds, a row of full green trees',
    'poster-pet-cup': 'LATE SPRING morning in a neighborhood park: a running loop with a plain blank cloth arch, a few dog water bowls and leash hooks by the start, lilac and white flowers (no animals drawn)',
    'poster-sunrise': 'WINTER New Year dawn: the sun rising over a calm river, bare leafless trees with a little frost, a plain blank cloth finish arch, deep blue to warm orange sky, quiet and cold',
    'poster-cherry': 'SPRING: a riverside path lined only with pale pink cherry blossom trees in full bloom (no autumn colors), petals drifting, a plain blank cloth finish arch, soft spring light',
}
for i, d in POSTERS.items():
    add(i, '9-포스터메달', 'scene', POSTER + d, refs=['app/assets/ui/poster-autumn-river.jpg'], size='1024x1536')
MEDAL = 'one finisher medal with a short ribbon on top, straight front view, matte metal and fabric, no letters, no numbers, '
MEDALS = {
    'medal-start-cup': 'round bronze-gold medal with a simple start line and arch relief, coral and cream striped ribbon',
    'medal-hill-cup': 'round silver medal with a hill and winding path relief, slate blue ribbon',
    'medal-long-cup': 'round gold medal with a long road to the horizon relief, navy ribbon',
    'medal-pet-cup': 'round warm gold medal with a small paw print relief, sky-blue ribbon',
    'medal-sunrise': 'round gold medal with a rising sun over water relief, deep blue and orange ribbon',
    'medal-cherry': 'round soft gold medal with a cherry blossom relief, pale pink and cream ribbon',
}
for i, d in MEDALS.items():
    add(i, '9-포스터메달', 'badge', MEDAL + d, refs=['app/assets/badges/medal-first-win.webp', ITEM_REF])

# 10. 미니맵 테마 아이콘 3 (상점 그림: 폰 인증 카드 모양의 작은 판)
THEME = ('a small upright map card (9:16) with a thin plain cream card edge (no thick border, no stitching, no phone shape), three-quarter front view, '
         'showing a calm simple top-down city map with flat low-detail blocks (no little houses, no lamps, no fountains, no pins), '
         'no green anywhere (parks in beige), and one smooth route line with no glow: ')
add('theme-dawn', '10-지도테마', 'item', THEME + 'dawn palette: pale peach streets, lavender blocks, soft blue river, coral route line', refs=['art/전신/아이템/원본/frame-night-s.png'])
add('theme-sunset', '10-지도테마', 'item', THEME + 'sunset palette: warm apricot streets, dusty rose blocks, deep orange river reflection, golden route line', refs=['art/전신/아이템/원본/frame-night-s.png'])
add('theme-snow', '10-지도테마', 'item', THEME + 'winter snow palette: white snowy streets, pale icy blue blocks, slate river, coral route line', refs=['art/전신/아이템/원본/frame-night-s.png'])

# ===== 2차 지시(briefs/그림-밤샘-화면그림2.md) =====
# 11. 배색 러닝복 6 + 신발 배색 4 (hex는 결과 문서의 Lab 표와 같은 값)
OUTFITS2 = {
    'outfit-river-mint': ('soft mint (#8fd6c3)', 'off-white (#f2f4f0)', 'deep slate-navy (#2d3e50)', 'soft mint (#8fd6c3)'),
    'outfit-cherry-pink': ('pale cherry-blossom pink (#f3b9c4)', 'warm ivory (#fbf3ee)', 'muted dusk-blue gray (#4a4f6a)', 'pale cherry-blossom pink (#f3b9c4)'),
    'outfit-maple': ('warm maple orange (#e07b3c)', 'light oat beige (#f3e2c7)', 'charcoal gray (#3b3b3f)', 'warm maple orange (#e07b3c)'),
    'outfit-dawn-slate': ('soft blue-slate gray (#7d93a8)', 'light mist gray (#d9dee4)', 'deep ink slate (#2b3440)', 'light mist gray (#c9d3dc)'),
    'outfit-forest': ('muted forest green (#4f7a5a)', 'pale sage (#dfe6d8)', 'dark pine charcoal (#2f3a33)', 'soft moss (#a8c49a)'),
    'outfit-city-mono': ('near-black charcoal (#2b2b2e)', 'clean light gray-white (#f2f2f2)', 'deep black-charcoal (#1f1f22)', 'clean light gray-white (#f2f2f2)'),
}
for i, (body, sh, bottom, hem) in OUTFITS2.items():
    add(i, '11-배색', 'item',
        f'a running outfit set floating as if worn by an invisible body: a short-sleeve raglan running T-shirt with a {body} body and {sh} shoulders and sleeves '
        f'(color block at the chest line), and {bottom} running shorts with a {hem} hem trim band. Plain, no stripes, no pattern',
        bg=BLUE if i in ('outfit-forest', 'outfit-river-mint') else GREEN,
        refs=['art/전신/아이템/원본/outfit-dawn.png', ITEM_REF])
SHOES2 = {
    'skin-shoes-lavender': 'soft lavender (#b9a7d9) knit upper with light gray details and a white cushioned sole',
    'skin-shoes-olive': 'muted olive (#7b8a5a) knit upper with cream details and an off-white sole',
    'skin-shoes-clay': 'clay red (#c4553a) knit upper with dark gray laces and a cream sole',
    'skin-shoes-stone': 'stone blue-gray (#8a98a8) knit upper with white details and a light gray sole',
}
for i, d in SHOES2.items():
    add(i, '11-배색', 'item', 'one modern running shoe, ' + d + '. Plain, no stripes, no logo',
        bg=BLUE if i == 'skin-shoes-olive' else GREEN, refs=[ITEM_REF, 'art/전신/아이템/원본/skin-shoes-black.png'])

# 12. 인증 틀 새 테마 3 (스토리·정사각 그리고 피드는 스토리에서) + 상점 아이콘
FR2 = {
    'frame-night-river': 'Border: a calm night riverside: deep navy edge with a soft glowing city skyline and the lights of a long bridge reflected along the bottom, tiny warm window lights along the sides, calm, not neon',
    'frame-first-snow': 'Border: first snow: a soft pale gray-blue edge with gentle snow drifts along the bottom, a few bare branches with a little snow in two corners, small soft snowflakes, quiet',
    'frame-autumn-leaves': 'Border: autumn leaves: a warm cream edge with maple and ginkgo leaves in orange, red-brown and yellow gathered in two corners and a few falling leaves, calm',
}
for i, d in FR2.items():
    for shape, size in (('story', '1024x1536'), ('square', '1024x1024')):
        add(f'{i}-{shape}', '12-인증틀2', 'scene', FRAME + d + '.', refs=['art/밤샘/7-인증틀/원본/frame-cloud-story.png'], size=size)
    add(f'{i}-icon', '12-인증틀2', 'item',
        'a small upright phone-story-shaped photo frame card (9:16), same look as the reference card, ' + d.replace('Border:', 'its border shows') +
        ', the inside showing a simple soft city map pattern in cream, pale blue and light gray (no green anywhere) with one orange route line',
        refs=['art/전신/아이템/원본/frame-cloud.png'])

# 13. 계절 이벤트 카드 6 (가로, 사람 없음)
EVENT = ('A wide event card illustration (1536x1024) with no people, no animals unless stated, no text, no real place names, no brand marks. '
         'The left 40% is calm and simple (room for the app to place a title). Calm grown-up mood, low contrast, same rendering style as the reference. ')
EVENTS = {
    'event-first-weekend': 'Saturday morning at a quiet apartment entrance: a pair of coral running shoes on the step, a water bottle and earphones on a bench, soft early sunlight',
    'event-cherry-week': 'a riverside running path under pale pink cherry blossom trees in full bloom, petals drifting, soft spring morning',
    'event-weekday-run': 'a city riverside path in the evening after work in early summer with full green trees, the city lights starting to glow, a calm navy-to-apricot sky, a bench with a folded jacket',
    'event-pet-two-weeks': 'a neighborhood park path at morning with a dog water bowl and a leash hung on a bench, fresh green trees and white and lilac late-spring flowers (no animals drawn)',
    'event-together-two-weeks': 'two water bottles and two pairs of running shoes side by side on a riverside bench at golden early-summer morning light under green trees, a feeling of running together',
    'event-longest-day': 'the longest day of summer: a riverside path in a long warm sunset glow, tall trees in full green, the sun low over the water',
}
for i, d in EVENTS.items():
    no_cherry = '' if i == 'event-cherry-week' else ' No cherry blossoms, no pink flowering trees.'
    refs = ['app/assets/ui/poster-cherry.jpg', BG_REF] if i == 'event-cherry-week' else [BG_REF]
    add(i, '13-이벤트', 'scene', EVENT + d + '.' + no_cherry, refs=refs, size='1536x1024')

# 14. 달린 날 도장 3 (작게 24~32px로도 읽히게 아주 단순하게)
STAMP = ('one small round seal badge, very simple and bold so it reads at tiny size, straight front view, smooth matte enamel with a thin rim, '
         'one single simple raised symbol, no letters, no numbers. ')
add('stamp-ran', '14-도장', 'badge', STAMP + 'coral-orange (#ff7a59) seal, cream rim, symbol: one simple cream shoe print (sole outline)', refs=['app/assets/ui/gift-q-fine.webp', ITEM_REF])
add('stamp-week-goal', '14-도장', 'badge', STAMP + 'coral-orange (#ff7a59) seal, thin warm gold rim, symbol: one simple cream checkmark inside a small ring', refs=['art/밤샘/14-도장/원본/stamp-ran.png', ITEM_REF])
add('stamp-special', '14-도장', 'badge', STAMP + 'warm gold (#d4a62a) seal, cream rim, symbol: one simple cream five-pointed star', refs=['art/밤샘/14-도장/원본/stamp-ran.png', ITEM_REF])


def prompt(i):
    group, kind, desc, bg, refs, size = J[i]
    out = f'art/밤샘/{group}/원본/{i}.png'
    rs = ' '.join(f'{["FIRST", "SECOND", "THIRD"][n]} {r}' for n, r in enumerate(refs))
    head = (f'Use the image generation tool to create ONE new image ({size}) and save it as {out} (create the folder if needed). '
            'Draw only this one image, highest quality. ')
    if refs:
        head += f'Reference images in this order: {rs} = the exact art style, materials, light and framing to match (match only the look). \n'
    if kind in ('item', 'badge'):
        view = 'three-quarter front view' if kind == 'item' else 'straight front view'
        body = (f'SUBJECT: {desc}. A game icon: exactly one object, {view}, centered, filling about 70% of the picture.\n'
                f'BACKGROUND: {bg} filling the whole picture edge to edge. No pedestal, no floor, no ground shadow, no props, no other objects. '
                'Do not use the background color anywhere on the object.\n')
    else:  # scene: 배경까지 그린 완성 그림
        body = f'SUBJECT: {desc}\n'
    return (head + body + f'{TONE}\n{SAFE}\n'
            'If the picture shows any logo, text or unwanted number, or the background is not as asked, redraw once with the same prompt. Do not ask questions. '
            'In the final answer write the saved path, how many times you redrew, and any visible problem, one line each. If saving fails, write the original image path instead.\n')


if __name__ == '__main__':
    if sys.argv[1] == 'list':
        g = sys.argv[2] if len(sys.argv) > 2 else None
        print('\n'.join(i for i, v in J.items() if not g or v[0].startswith(g)))
    elif sys.argv[1] == 'group':
        print(J[sys.argv[2]][0])
    else:
        sys.stdout.write(prompt(sys.argv[2]))
