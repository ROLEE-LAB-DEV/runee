# -*- coding: utf-8 -*-
# 2차 트렌디 시안 (2026-11-24 디자인 방): python art/아이템기획/도구/sketch2.py run <키> [<키> <키>]   (한 번에 3장 이하)
#   python art/아이템기획/도구/sketch2.py list   → 키 목록
#   바탕: art/전신/원본-32/f-round-bob-<단계>-stand.png (1차 시안판과 같은 사람) → art/아이템기획/시안2/<키>.png (+ .src.txt)
#   소품 단독(acc*)은 바탕 없이 새로 그린다.
#   Codex gpt-6.1-terra medium, --ephemeral. 로그는 art/아이템기획/로그/2차-<키>-log.txt
import sys, os, subprocess, shutil, glob, time, re

FAM = {
 'm': '클린 미니멀·프리미엄 뉴트럴', 'c': '컬러 블로킹·네온 포인트', 'r': '레트로 80·90', 'n': '테크·야간 반사',
 'g': '트레일·고프코어', 's': '크루·스트리트 그래픽', 'd': '대회 날 레이스', 'h': '계절 한정',
}
# 키: (한국어 이름, 영어 착장 설명)
O = {
 # 클린 미니멀
 'm1': ('오트밀 모노톤', "a fitted short-sleeve running tee in oatmeal beige with a fine waffle-knit texture and a tonal ribbed crew neck, "
        "relaxed stone-beige running shorts that end at mid-thigh with a curved side split and thin cream piping along the split, "
        "off-white crew socks, running shoes with a cream knit upper and a warm oat-brown midsole stripe, and a low-profile cream running cap with a tiny tone-on-tone lowercase 'runee' wordmark on the front panel"),
 'm2': ('차콜 세이지', "a fitted long-sleeve running top in charcoal grey with flat-seam panel lines over the shoulders and a slightly longer back hem, "
        "loose sage-green running shorts ending just above the knee with a charcoal waistband, "
        "charcoal ankle socks, running shoes in charcoal with a sage-green midsole, and slim black sport sunglasses with a soft smoke lens worn on the face"),
 'm3': ('모카 세트', "a matching mocha-brown set: a relaxed boxy short-sleeve tee with cream contrast stitching at the shoulders and hem, and matching mocha mid-thigh running shorts with cream contrast stitching, "
        "cream crew socks with one thin mocha stripe, running shoes with a cream upper and a mocha heel panel, and a thin cream stretch headband"),
 'm4': ('올블랙 프리미엄', "an unzipped lightweight matte black packable running jacket with a stand collar and a tiny white lowercase 'runee' wordmark on the left chest, worn over a crisp white crew-neck tee, "
        "relaxed black running joggers tapered at the ankle, black socks, black running shoes with a clean white sole, and a matte black six-panel running cap"),
 # 컬러 블로킹
 'c1': ('코발트 라임', "a cobalt-blue short-sleeve running tee with lime-yellow raglan shoulder panels and thin lime side panels, "
        "navy running shorts ending just above the knee with a lime piping at the hem, white socks, white running shoes with cobalt overlays and a lime heel, and a lime-yellow sun visor"),
 'c2': ('코랄 퍼플', "a soft coral-pink short-sleeve running tee with a wide tangerine-orange diagonal color block from one shoulder to the opposite hip, "
        "deep plum mid-thigh split running shorts, pale pink socks, running shoes with a coral upper fading to tangerine at the heel, and white-framed sport sunglasses"),
 'c3': ('네온 블랙', "a black short-sleeve running tee with neon volt-yellow raglan sleeves and a neon collar trim, "
        "black running shorts ending just above the knee with a neon volt hem band, black socks with a neon cuff, black running shoes with a neon volt midsole, and a neon volt stretch headband"),
 'c4': ('트리컬러 윈드', "a light half-zip windbreaker pullover color-blocked in three horizontal bands: white chest, tomato red middle and sky blue lower band, with a stand collar, "
        "navy running shorts ending just above the knee, white socks, white running shoes with red and sky-blue overlays, and a white running cap"),
 # 레트로 80·90
 'r1': ('80s 링거', "a cream ringer tee with burgundy collar ring and burgundy sleeve rings, "
        "burgundy retro running shorts ending at mid-thigh with a curved side split and white bias binding along the edges, "
        "white tube socks pulled to mid-calf with two burgundy stripes, retro white running shoes with burgundy accents and a gum sole, and a white terry headband"),
 'r2': ('90s 나일론', "a zipped-up color-blocked nylon track jacket in teal, purple and white with a stand collar, "
        "loose matching teal track pants with a white side stripe and elastic ankles, white socks, chunky white and purple running shoes, and small oval sunglasses with a teal tint worn on the face"),
 'r3': ('빈티지 마라톤', "a faded mustard-yellow short-sleeve running tee with one wide brown chevron band across the chest, "
        "chocolate-brown running shorts ending at mid-thigh with cream piping, cream socks with a brown stripe, tan suede-look retro running shoes with a gum sole, and a soft cream cotton bucket hat"),
 'r4': ('Y2K 실버', "a matte pale silver-grey zip-up track top with baby-blue piping along the sleeves, "
        "baby-blue running shorts ending just above the knee with silver-grey side piping, white socks, chunky white running shoes with silver-grey and baby-blue layers, and small rectangular sunglasses with a pale blue tint"),
 # 테크·야간 반사
 'n1': ('그라파이트 헤드램프', "a graphite-grey long-sleeve running top with a reflective dotted pattern drawn as small light silver dots on both shoulders, "
        "black running shorts ending just above the knee with small reflective silver tabs at the hem, black socks, black running shoes with a reflective silver heel panel, and a slim black head torch band with a small round lamp on the forehead"),
 'n2': ('네이비 세이프티', "a deep navy lightweight running vest (sleeveless gilet) with safety-orange zip and safety-orange edge piping, worn over a navy long-sleeve top, "
        "relaxed navy running joggers with a thin safety-orange stripe, navy socks, navy running shoes with a safety-orange midsole, and a small clip-on round light on the vest chest"),
 'n3': ('울트라 바이올렛', "a deep violet long-sleeve running top with wide light-grey reflective bands around both forearms, "
        "black running shorts ending just above the knee over violet calf sleeves with a light-grey reflective band, violet running shoes with a mint-green midsole, and a thin black running beanie"),
 'n4': ('화이트 테크 셸', "an unzipped light-grey-white technical running shell jacket with visible taped seams, a small chest zip pocket and a hood folded down, worn over a black tee, "
        "black running shorts ending just above the knee, black socks, black running shoes with a white sole, and thin black running gloves"),
 # 트레일·고프코어
 'g1': ('올리브 카고', "an olive-green short-sleeve trail running tee with lighter mesh-texture side panels, "
        "khaki trail running shorts ending just above the knee with two flat zip cargo pockets on the thighs, sage-green crew socks, brown trail running shoes with an orange lugged sole, and an olive bucket hat"),
 'g2': ('모스 플리스', "a moss-green fleece half-zip running pullover with a small flat chest pocket and brown zip, "
        "dark brown nylon running shorts ending just above the knee, cream wool-look crew socks pulled up, chunky trail running shoes in brown and cream with a thick lugged sole, and a cream knit beanie"),
 'g3': ('샌드 아노락', "a sand-beige lightweight hooded running anorak with a short front zip, toggle drawcords at the hood and hem and a front kangaroo pocket, hood down, "
        "dark brown running shorts ending just above the knee, tan socks, tan trail running shoes with a dark brown sole, and wrap-around sport sunglasses with an amber lens"),
 'g4': ('테라코타 트레일', "a terracotta short-sleeve trail running tee with a contrast forest-green collar and sleeve hems, "
        "forest-green trail running shorts ending just above the knee with a reflective small tab, forest-green crew socks, terracotta and forest-green trail running shoes, a forest-green running visor and a loose patterned neck gaiter around the neck"),
 # 크루·스트리트 그래픽
 's1': ('웨이브 크루 티', "an oversized black short-sleeve running tee with a large abstract white wave line graphic across the front (no letters), dropped shoulders and sleeves to the elbow, "
        "loose heather-grey running shorts ending just above the knee, white crew socks, white running shoes with black accents, and a black six-panel cap"),
 's2': ('체커 크루', "a relaxed white short-sleeve running tee with black-and-white checkerboard trim on the sleeve hems and collar, "
        "black running shorts ending just above the knee with a black-and-white checkerboard side panel, white crew socks, black running shoes with a white sole, and a black bucket hat"),
 's3': ('메시 저지', "a loose royal-blue mesh-texture running jersey tee with a white V-neck trim and one large abstract white star shape on the front (no letters, no numbers), worn over a thin white long-sleeve layer, "
        "loose black running shorts ending just above the knee with white side piping, white socks, royal-blue running shoes with a white sole, and a white headband"),
 's4': ('파스텔 타이다이', "an oversized pastel tie-dye short-sleeve running tee in lilac, mint and peach swirls, "
        "loose black running shorts ending just above the knee, white crew socks, chunky white running shoes, and small round sunglasses with a peach tint"),
 # 대회 날 레이스
 'd1': ('PB 코랄', "a fluorescent coral race singlet with wide shoulder straps and a high round neckline, worn over a thin white short-sleeve base layer with the white short sleeves showing at the shoulders, "
        "black mid-thigh split race shorts with a coral binding, white low socks, racing shoes with a coral and white upper and a thick white sole, and a white running visor"),
 'd2': ('하프 블루', "an electric-blue short-sleeve race tee with lighter mesh panels down the sides and a white collar trim, "
        "white running shorts ending just above the knee with electric-blue side piping, white socks, white racing shoes with electric-blue accents, white arm sleeves, and wrap-around sport sunglasses with a blue mirror-free tint"),
 'd3': ('풀코스 블랙골드', "a black short-sleeve race tee with thin muted gold pinstripes down the sides and a tiny muted gold lowercase 'runee' wordmark on the chest, "
        "black running shorts ending just above the knee with muted gold piping, black socks, black racing shoes with a muted gold heel and a white sole, and a black running cap"),
 'd4': ('10K 민트', "a mint-green short-sleeve race tee with a navy collar and sleeve hems, "
        "navy running shorts ending just above the knee, navy calf sleeves over white low socks, mint and navy racing shoes, and a navy stretch headband"),
 # 계절 한정
 'h1': ('벚꽃 재킷', "an unzipped pale cherry-blossom pink lightweight running jacket with a scattered tiny white petal print, worn over a white tee, "
        "white running shorts ending just above the knee with pale pink piping, white socks, white running shoes with pale pink overlays, and a white running cap with a pale pink brim"),
 'h2': ('한여름 아쿠아', "a breathable aqua and white horizontal-striped short-sleeve running tee, "
        "coral running shorts ending just above the knee, white low socks, white running shoes with aqua and coral accents, a light white bucket hat and sport sunglasses with an aqua tint"),
 'h3': ('단풍 하프집', "a rust-orange long-sleeve quarter-zip running top with a deep maroon shoulder yoke panel, "
        "charcoal running shorts ending just above the knee, mustard crew socks, brown running shoes with a rust-orange midsole, and maroon running gloves"),
 'h4': ('겨울 아이보리', "an ivory lightly padded running vest (sleeveless gilet) with soft horizontal quilting, worn over a navy long-sleeve top, "
        "relaxed navy running joggers tapered at the ankle, navy socks, navy running shoes with a white sole, an ivory knit running beanie and navy running gloves"),
}
# 계열마다 1벌은 1단계·5단계로도
STAGE_KEYS = ['m1', 'c1', 'r1', 'n1', 'g1', 's1', 'd1', 'h1']
ACC = {
 'acc1': ('머리 소품 4', "four running head accessories arranged in a neat 2x2 grid as separate product renders: a low-profile cream running cap with a tiny tone-on-tone lowercase 'runee' wordmark, "
          "a lime-yellow sun visor, wrap-around sport sunglasses with a smoke lens and black frame, and a white terry headband"),
 'acc2': ('손발·겨울 소품 4', "four running accessories arranged in a neat 2x2 grid as separate product renders: a thin black knit running beanie, a pair of thin navy running gloves, "
          "a pair of white cooling arm sleeves, and three pairs of running crew socks in oatmeal, sage and burgundy-striped white"),
 'acc3': ('신발 배색 4', "the same modern running shoe design shown in four colorways in a neat 2x2 grid, side view: oat cream with brown midsole stripe, cobalt blue with lime heel, "
          "black with a reflective silver heel, and coral with a thick white racing sole"),
 'acc4': ('기타 소품 4', "four running accessories arranged in a neat 2x2 grid as separate product renders: an olive bucket hat, a loose patterned neck gaiter in terracotta and green, "
          "a slim black head torch band with a small round lamp, and a pair of navy compression calf sleeves"),
}

FIT = 'the hem and waistband follow the curve of the belly and fall naturally, nothing rides up or looks tight'
ARMS = 'Any visible arm is a smooth plain cylindrical shape with soft even shading: no muscle outline, no biceps bulge, no veins. '
TAIL = ('Adult runner, about 4 heads tall, matte opaque functional fabric, no muscle lines, no sweat, no gloss, no see-through fabric, '
        'no logos, text or numbers except where a tiny lowercase runee wordmark is requested. Make the small details (panel lines, piping, stitching, reflective trims, shoe colors) clearly readable even when the image is shrunk. '
        'Same art style, light, camera at chest height, framing, size and flat chroma green background.\n')

def prompt(key):
    base, st = key, 3
    m = re.match(r'^(\w\d)-s([15])$', key)
    if m: base, st = m.group(1), int(m.group(2))
    out = f'art/아이템기획/시안2/{key}.png'
    if key in ACC:
        return out, (f'Use the image generation tool to generate a new image and save it as {out} (create the folder if needed). Draw only this one image.\n'
            f'Draw {ACC[key][1]}. Stylized 3D animated-film look matching soft matte rendering, gentle studio light, clean light warm-grey background, '
            'each item clearly separated with space around it, no people, no real brand logos or brand color combinations, no text except where a tiny lowercase runee wordmark is requested, matte materials, no gloss.\n'
            'Do not ask questions. In the final answer write the saved path, one line.\n')
    src = f'art/전신/원본-32/f-round-bob-{st}-stand.png'
    return out, (f'Use the image generation tool in EDIT mode on the image {src} and save the result as {out} (create the folder if needed). Draw only this one image.\n'
        f'Edit request: Change ONLY the clothes, socks and shoes, and add the listed accessories: {O[base][1]}. On this body {FIT}. ' + ARMS +
        'The outfit sits on the body as it is; keep the body shape, body volume, width, pose, face, hair (except where a hat or band sits) and everything else exactly the same. ' + TAIL +
        'Do not ask questions. In the final answer write the saved path and any visible change outside the requested edit, one line each.\n')

def run(keys):
    os.makedirs('art/아이템기획/시안2', exist_ok=True)
    codex = shutil.which('codex.cmd') or shutil.which('codex')
    procs = []
    t0 = time.time()
    for k in keys:
        out, p = prompt(k)
        open(f'art/아이템기획/시안2/{k}.src.txt', 'w', encoding='utf-8').write(p)
        log = open(f'art/아이템기획/로그/2차-{k}-log.txt', 'w', encoding='utf-8')
        cmd = [codex, 'exec', '--ephemeral', '-m', 'gpt-6.1-terra', '-c', 'model_reasoning_effort=medium',
               '--sandbox', 'workspace-write', '-o', f'art/아이템기획/로그/2차-{k}-답.txt', '-']
        pr = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=log, stderr=subprocess.STDOUT)
        pr.stdin.write(p.encode('utf-8')); pr.stdin.close()
        procs.append((k, out, pr)); time.sleep(3)
    for k, out, pr in procs:
        try: pr.wait(timeout=560 - (time.time() - t0))
        except subprocess.TimeoutExpired: pr.kill(); print(k, '시간 초과')
        if not os.path.exists(out) or os.path.getmtime(out) < t0:
            txt = open(f'art/아이템기획/로그/2차-{k}-log.txt', encoding='utf-8', errors='ignore').read()
            cand = [c for c in re.findall(r'[A-Za-z]:\\[^\s"\']*generated_images\\[^\s"\']+\.png', txt) if os.path.exists(c)]
            if cand: shutil.copy(cand[-1], out); print(k, '복사함', cand[-1])
        print(k, 'OK' if os.path.exists(out) and os.path.getmtime(out) >= t0 else '없음', round(time.time() - t0))

if __name__ == '__main__':
    if sys.argv[1] == 'list':
        for k, v in O.items(): print(k, FAM[k[0]], v[0])
        for k, v in ACC.items(): print(k, v[0])
    elif sys.argv[1] == 'prompt': print(prompt(sys.argv[2])[1])
    else: run(sys.argv[2:5])
