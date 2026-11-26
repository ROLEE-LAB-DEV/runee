# -*- coding: utf-8 -*-
"""옷·아이콘 공장 (2026-11-25 그림 방). 설명서: art/전신/공장/설명서.md

  python art/전신/도구/factory.py                 줄(공장/줄.txt) 위에서부터 차례로. 끝난 것은 건너뛰고, 멈춘 곳부터 이어 간다
  python art/전신/도구/factory.py <키> [<키> ...]  그 아이템만
  python art/전신/도구/factory.py --상태           줄의 아이템마다 어디까지 했는지
  선택: --판만(판 40장까지만) --모델 <codex 모델> --강도 <low|medium|high> --갈래 <합성 프로세스 수>
        --지시문 <판 id>(그 판의 지시문만 보이고 끝) --처음부터(그 아이템 상태를 지우고 다시; 그림 파일은 남김)
  시험(모델 비교): --시험폴더 <폴더> --판 <판id,판id> --인물수 <판마다 합성할 인물 수>

명세: art/전신/공장/명세/<키>.json (디자인 방 꼴). 옷 = garment_en 칸이 있는 것, 아이콘 = kind가 신발·배색·인증 틀·지도 테마·배지·메달·펫 꾸미기·양말.
      머리 소품은 좌표 방식(acc.py: 기준 그림 2장 → 320장에 늘려 얹기). 가슴 패치·몸 소품은 아직 공장 밖이라 '건너뜀'으로 보고한다.
상태: art/전신/공장/상태/<키>.json, 보고: art/전신/공장/보고.md(끝난 아이템마다 한 줄), 기록: art/전신/공장/기록/<키>.log
지킴이: 메모리 여유 0.7GB 아래면 1분씩 쉬고, 디스크 여유 15GB 아래면 멈춘다. Codex 그림은 한 번에 3장 이하, 포그라운드, --ephemeral, 모델·강도 직접 지정."""
import sys, os, json, time, shutil, subprocess, threading, argparse, ctypes, datetime, re
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import kits

ROOT = 'art/전신/'
F = ROOT + '공장/'
T = ROOT + '도구/'
SETTING = F + '설정.json'
DEFAULT = dict(model='gpt-6-luna', effort='low', redraw_model='gpt-6.1-terra', redraw_effort='low', workers=3, mem_min_gb=0.7, disk_min_gb=15, max_redraw=2, batch=3)
BODIES = ['round', 'slim', 'f-round', 'f-slim']
PLATES = [f'{b}-{s}-{p}' for b in BODIES for s in range(1, 6) for p in ('stand', 'run')]
ICON_KINDS = {'신발', '배색', '인증 틀', '지도 테마', '배지·메달', '펫 꾸미기', '양말'}
OVERLAY_KINDS = {'가슴 패치', '몸 소품'}
ACC_KINDS = {'머리 소품'}      # 좌표 방식 덧그림(acc.py): 그림 2장 + 320장에 늘려 얹기
TINT = {'cap-black': ('cap-cream', '#26262a'), 'beanie-black': ('beanie-ivory', '#26262a')}     # 밝은 소품을 칠해 만드는 것(어두운 소품은 머리카락과 붙어 떼기 어렵다)
# 지시문(옷 설명)에 넣지 않는 말. 명세의 forbidden_words와 함께 본다. 부정문("no muscle outline")은 고정 문장에만 있다
GLOBAL_FORBID = ['slimming', 'cover-up', 'cover up', 'sexy', 'flattering', 'see-through', 'wet', 'shiny', 'gloss', 'kid', 'child',
                 'nike', 'adidas', 'asics', 'hoka', 'new balance', 'puma', 'under armour', 'lululemon', 'salomon', 'on running', 'disney', 'pixar']
PEOPLE = None
NO_COLORMATCH = {'vintage-marathon', 'oat-mono', 'ringer-80s', 'winter-ivory', 'sand-anorak'}      # 피부에 가까운 옷색은 색 맞추기가 허벅지·손목을 물들인다(2026-11-25)


def setting():
    s = dict(DEFAULT)
    if os.path.exists(SETTING): s.update(json.load(open(SETTING, encoding='utf-8')))
    return s


def now(): return datetime.datetime.now().strftime('%m-%d %H:%M')


class Log:
    def __init__(self, key):
        os.makedirs(F + '기록', exist_ok=True); self.f = open(F + f'기록/{key}.log', 'a', encoding='utf-8')
    def __call__(self, *a):
        s = f'[{now()}] ' + ' '.join(str(x) for x in a); print(s, flush=True); self.f.write(s + '\n'); self.f.flush()


# ---------- 지킴이 ----------
class _MS(ctypes.Structure):
    _fields_ = [('dwLength', ctypes.c_ulong), ('dwMemoryLoad', ctypes.c_ulong), ('ullTotalPhys', ctypes.c_ulonglong), ('ullAvailPhys', ctypes.c_ulonglong),
                ('ullTotalPageFile', ctypes.c_ulonglong), ('ullAvailPageFile', ctypes.c_ulonglong), ('ullTotalVirtual', ctypes.c_ulonglong),
                ('ullAvailVirtual', ctypes.c_ulonglong), ('sullAvailExtendedVirtual', ctypes.c_ulonglong)]


def free_mem_gb():
    m = _MS(); m.dwLength = ctypes.sizeof(_MS); ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(m)); return m.ullAvailPhys / 2 ** 30


def free_disk_gb(): return shutil.disk_usage('C:/').free / 2 ** 30


def guard(S, log):
    d = free_disk_gb()
    if d < S['disk_min_gb']:
        log(f'디스크 여유 {d:.1f}GB < {S["disk_min_gb"]}GB → 멈춤. 임시 자료를 지운 뒤 같은 명령으로 다시 시작'); raise SystemExit(2)
    for _ in range(30):
        m = free_mem_gb()
        if m >= S['mem_min_gb']: return
        log(f'메모리 여유 {m:.2f}GB → 1분 쉼'); time.sleep(60)


# ---------- 상태 ----------
def st_path(key): return F + f'상태/{key}.json'


def st_load(key):
    p = st_path(key)
    return json.load(open(p, encoding='utf-8')) if os.path.exists(p) else {'steps': {}, 'redraw': {}, 'times': {}}


def st_save(key, st):
    os.makedirs(F + '상태', exist_ok=True); json.dump(st, open(st_path(key), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)


# ---------- 명세 ----------
def kind_of(spec):
    if spec.get('garment_en'): return '옷'
    if spec.get('kind') in ICON_KINDS or str(spec.get('images', '')).startswith('아이콘'): return '아이콘'
    if spec.get('kind') in ACC_KINDS: return '소품'
    if spec.get('kind') in OVERLAY_KINDS: return '덧그림'
    return '모름'


def forbid_check(spec, text):
    words = [w for w in (spec.get('forbidden_words') or []) if len(w) <= 20 and '·' not in w] + GLOBAL_FORBID
    low = text.lower()
    return [w for w in words if re.search(r'(?<![a-z])' + re.escape(w.lower()) + r'(?![a-z])', low)]


def plate_prompt(spec, pid, out):
    body, st, pose = pid.rsplit('-', 2)
    src = f'{ROOT}원본-32/{body}-buzz-{st}-{pose}.png'
    fit = spec.get('fit_round_en') if 'round' in body else spec.get('fit_slim_en')
    fit = fit or ('the hem and waistband follow the curve of the belly and fall naturally, nothing rides up or looks tight' if 'round' in body
                  else 'the shoulder line and sleeve ends sit properly on the narrow frame')
    arms = ('Any visible bare arms and shoulders must be smooth plain cylindrical shapes with soft even shading: no muscle outline, no deltoid line, no biceps bulge, '
            'no muscle shading masses, no veins, no flexed look; the arms keep the same thickness as in the source picture. ')
    if 'round' in body:
        arms += 'Soft, plump, rounded arms: the shoulder and the upper arm flow together as one continuous soft rounded mass. '
    neck = (' The collar or hood covers the neck under the chin; it does not cover the mouth or chin.' if kits.NECK.get(spec.get('neck', 'collar')) == 'collar'
            else ' The neckline is a modest round neck; the neck skin stays visible above it.')
    return (f'Use the image generation tool in EDIT mode on the image {src} and save the result as {out} (create the folder if needed). Draw only this one image.\n'
            f'Edit request: Change ONLY the clothes to {spec["garment_en"]}.{neck} On this body {fit}. ' + arms +
            ' The clothes sit on the body as it is; keep the body shape, body volume, width, pose, head, face, hair, socks, shoes and everything else exactly the same. '
            'Adult runner, about 4 heads tall, matte opaque functional fabric, no muscle lines, no sweat, no gloss, no see-through fabric, no logos, text or numbers. '
            'Same art style, light, camera at chest height, three-quarter view, framing, size and flat chroma green background.\n'
            + os.environ.get('PLATE_EXTRA', '') +
            'Do not ask questions. In the final answer write the saved path and any visible change outside the requested edit, one line each.\n')


KIND_HINT = {   # 명세에 icon_en이 없을 때 종류별로 무엇을 그릴지 영어로 붙인다(이름만 주면 아이 운동화처럼 나옴, 2026-11-25)
    '신발': 'one sleek modern adult performance running shoe (low profile, cushioned running sole, thin flat laces), side three-quarter view, colors',
    '양말': 'one pair of adult crew-length running socks shown flat side by side, colors',
    '배색': 'a running outfit set floating as if worn by an invisible adult body, recolored, colors',
    '인증 틀': 'a small upright phone-story-shaped photo frame card (9:16) whose border has this theme, the inside left plain, no text',
    '지도 테마': 'a small square map tile showing a simple stylized neighborhood street map in this color theme, no text',
    '배지·메달': 'one round enamel badge or medal emblem with this motif, no text or numbers',
    '펫 꾸미기': 'one small dog or cat accessory (collar, harness or vest) shown alone, no animal',
}


def icon_prompt(spec, out):
    subj = spec.get('icon_en') or f'{KIND_HINT.get(spec.get("kind"), "one game item")}: {spec.get("name", spec["key"])} — {spec.get("silhouette", "")}' 
    green = 'one flat solid pure chroma-key green color (#00B140)'
    return (f'Use the image generation tool to create ONE new square image (1024x1024) and save it as {out} (create the folder if needed). Draw only this one image, highest quality. '
            'Reference image: art/톤샘플/T5-기준.png = the art style, materials and light to match (match only the look, do not draw the people).\n'
            f'SUBJECT: {subj}. A game item icon: exactly one object, three-quarter front view, centered, filling about 70% of the picture.\n'
            f'BACKGROUND: {green} filling the whole picture edge to edge. No pedestal, no floor, no ground shadow, no props. Do not use the background color anywhere on the object.\n'
            'Art style: the same theatrical 3D animated feature film look as the reference picture: soft rounded forms, matte materials, gentle soft daylight from the upper left, no glossy reflections.\n'
            'Original design. Absolutely no logos, no brand marks, no text, no letters, no numbers anywhere.\n'
            'Do not ask questions. In the final answer write the saved path and any visible problem, one line each.\n')


# ---------- Codex 그림 (한 번에 3장 이하) ----------
def codex_draw(jobs, S, log, redraw=False):
    """jobs: [(prompt, out_png, logbase)] — 3장씩 나란히, 끝날 때까지 기다린다. 결과: {out: 걸린초 또는 None}"""
    exe = shutil.which('codex') or shutil.which('codex.cmd') or 'codex'
    model, effort = (S['redraw_model'], S['redraw_effort']) if redraw else (S['model'], S['effort'])     # 다시 그릴 때는 한 단계 위 모델
    res = {}
    for i in range(0, len(jobs), S['batch']):
        guard(S, log)
        part = jobs[i:i + S['batch']]; t0 = time.time()

        def one(job):
            prompt, out, lb = job; os.makedirs(os.path.dirname(out), exist_ok=True); os.makedirs(os.path.dirname(lb), exist_ok=True)
            t1 = time.time()
            with open(lb + '-log.txt', 'w', encoding='utf-8') as lf:
                subprocess.run([exe, 'exec', '--ephemeral', '-m', model, '-c', f'model_reasoning_effort={effort}', '-C', os.getcwd(),
                                '--skip-git-repo-check', '-s', 'workspace-write', '--color', 'never', '-o', lb + '-답.txt', '-'],
                               input=prompt.encode('utf-8'), stdout=lf, stderr=subprocess.STDOUT)
            subprocess.run([sys.executable, T + 'pin_output.py', lb + '-log.txt', out], capture_output=True)
            res[out] = round(time.time() - t1) if os.path.exists(out) else None
        th = [threading.Thread(target=one, args=(j,)) for j in part]
        [t.start() for t in th]; [t.join() for t in th]
        log(f'그림 {i + len(part)}/{len(jobs)} {model} {effort} ({round(time.time() - t0)}초, 메모리 {free_mem_gb():.1f}GB, 디스크 {free_disk_gb():.0f}GB)')
    return res


# ---------- 판 검사 ----------
def plate_check(png, pid):
    """판 하나의 자동 검사(합성 전). 돌려줌: 실패 까닭 목록(빈 목록 = 통과)"""
    from key import key as keyfn
    import kit_compose as KC
    body, st, pose = pid.rsplit('-', 2)
    src = f'{ROOT}원본-32/{body}-buzz-{st}-{pose}.png'
    if not os.path.exists(png): return ['그림 없음']
    try:
        s_im = Image.open(src)
        if s_im.mode == 'RGBA':      # 원본-32에 투명 바탕 RGBA가 하나(f-slim-buzz-3-run) 섞여 있다: 초록 바탕에 얹어 같은 방식으로 지운다(2026-11-25)
            g_ = Image.new('RGBA', s_im.size, (0, 177, 64, 255)); g_.alpha_composite(s_im); s_im = g_.convert('RGB')
        A = np.asarray(keyfn(Image.open(png))); B = np.asarray(keyfn(s_im))
    except Exception as e:
        return [f'열기 실패 {e}']
    why = []
    a, b = A[..., 3] > 127, B[..., 3] > 127
    if a.shape != b.shape:
        a = np.asarray(Image.fromarray(a.astype(np.uint8) * 255).resize((b.shape[1], b.shape[0]))) > 127
    if a[0].mean() + a[-1].mean() + a[:, 0].mean() + a[:, -1].mean() > 0.02: why.append('바탕이 가장자리까지 안 지워짐(초록 바탕 아님)')
    import cv2
    n, lab, stt, _ = cv2.connectedComponentsWithStats(a.astype(np.uint8), 8)
    big = [k for k in range(1, n) if stt[k, cv2.CC_STAT_AREA] > a.sum() * 0.03]
    if len(big) != 1: why.append(f'사람 덩어리 {len(big)}개')

    def prof(m):
        ys = np.nonzero(m.any(1))[0]; t, bt = ys.min(), ys.max(); H = bt - t
        band = lambda f0, f1: np.mean([m[y].sum() for y in range(int(t + H * f0), int(t + H * f1))]) / H
        return H, band(0.40, 0.55), band(0.80, 0.92)
    Ha, ta, la = prof(a); Hb, tb, lb = prof(b)
    if not 0.94 <= Ha / Hb <= 1.06: why.append(f'키 비 {Ha / Hb:.2f}')
    if not 0.85 <= la / lb <= 1.35: why.append(f'다리 폭 비 {la / lb:.2f}')
    if not 0.88 <= ta / tb <= 1.45: why.append(f'몸통 폭 비 {ta / tb:.2f}')
    try:
        ga = KC.face_geom(A)[0]; gb = KC.face_geom(B)[0]
        r = (ga['w'] / ga['H']) / (gb['w'] / gb['H'])
        if not 0.88 <= r <= 1.12: why.append(f'얼굴 크기 비 {r:.2f}')
    except Exception:
        pass      # 얼굴 크기 검사는 못 하면 건너뛴다(붉은 주황 옷이 피부로 잡혀 얼굴을 못 찾는 일이 있음, 2026-11-25 maple-zip)
    return why


def body_of(pid):
    if pid == 'm': return 'round'
    if pid == 'w': return 'f-slim'
    for b in ('f-round', 'f-slim', 'round', 'slim'):
        if pid.startswith(b + '-'): return b


def people():
    global PEOPLE
    if PEOPLE is None:
        PEOPLE = sorted(f[:-4] for f in os.listdir(ROOT + '레이스/모음표') if f.endswith('.jpg'))
    return PEOPLE


def ids_for_plates(plates, per=None):
    out = []
    for pl in plates:
        b, s, q = pl.rsplit('-', 2)
        ps = [p for p in people() if body_of(p) == b]
        out += [f'{p}-{s}-{q}' for p in (ps[:per] if per else ps)]
    return out


def run_tool(args, env=None, log=None):
    r = subprocess.run([sys.executable] + args, capture_output=True, text=True, encoding='utf-8', errors='replace', env=env)
    if r.returncode != 0 and log: log('도구 오류', args[0], r.stderr[-800:])
    return r


def compose(key, ids, S, log, env):
    """합성 — 이미 된 것(zone이 판보다 새것)은 건너뛴다. 여러 갈래로 나눠 돌린다"""
    C = kits.cfg(key); A = C['dir'] + '앱용/'
    todo = []
    for i in ids:
        p, s, q = i.rsplit('-', 2); pl = C['dir'] + f'판원본/{body_of(p)}-{s}-{q}.png'; z = A + f'{i}-{key}-zone.webp'
        if not (os.path.exists(z) and os.path.getmtime(z) > os.path.getmtime(pl)): todo.append(i)
    if not todo: return
    guard(S, log); n = max(1, min(S['workers'], len(todo)))
    parts = [todo[k::n] for k in range(n)]; t0 = time.time()
    procs = [subprocess.Popen([sys.executable, T + 'kit_batch.py', key] + pt, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, env=env) for pt in parts]
    for p in procs:
        _, err = p.communicate()
        if p.returncode != 0: log('합성 오류', err.decode('utf-8', 'replace')[-800:])
    log(f'합성 {len(todo)}장 ({round(time.time() - t0)}초)')


def composite_fails(key):
    """자동 점검 결과를 판별로 모아 실패 판 고르기: 같은 판을 쓰는 인물 중 3명 이상이 회색띠·초록·몸동일·깃관통 기준을 넘으면 그 판 실패"""
    C = kits.cfg(key); p = C['dir'] + '점검/자동점검.json'
    if not os.path.exists(p): return {}
    d = json.load(open(p, encoding='utf-8')); bad = {}
    for i, r in d.items():
        pid, s, q = i.rsplit('-', 2); pl = f'{body_of(pid)}-{s}-{q}'
        if r['회색띠'] > 150 or r['초록'] > 200 or r['몸동일'] < 0.6 or r['깃관통'] > 10: bad.setdefault(pl, []).append(i)
    return {pl: v for pl, v in bad.items() if len(v) >= 3}


# ---------- 한 벌 ----------
def run_outfit(key, spec, S, log, a):
    C = kits.cfg(key); D = C['dir']; t_start = time.time()
    test = bool(a.시험폴더)
    skey = key + ('@시험-' + os.path.basename(a.시험폴더.rstrip('/')) if test else '')      # 시험은 상태를 따로 둔다
    st = st_load(skey); steps = st['steps']
    env = dict(os.environ, PYTHONUTF8='1', PYTHONIOENCODING='utf-8')
    if test: env['KIT_DIR'] = a.시험폴더
    plates = a.판.split(',') if a.판 else PLATES
    bad_words = forbid_check(spec, spec['garment_en'])
    if bad_words: log(f'멈춤: 옷 설명(garment_en)에 쓰지 않는 말 {bad_words}. 명세를 디자인 방에 돌려보낸다'); return 'stop'
    os.makedirs(D + '판원본', exist_ok=True); os.makedirs(D + '로그', exist_ok=True); os.makedirs(D + '점검', exist_ok=True)
    # 1) 판
    if steps.get('plates') != 'done' or test:
        jobs = [(plate_prompt(spec, pl, D + f'판원본/{pl}.png'), D + f'판원본/{pl}.png', D + f'로그/plate-{pl}') for pl in plates if not os.path.exists(D + f'판원본/{pl}.png')]
        log(f'{key}: 판 {len(plates) - len(jobs)}/{len(plates)} 있음, {len(jobs)}장 그림 ({S["model"]} {S["effort"]})')
        tm = codex_draw(jobs, S, log); st['times'].update({os.path.basename(k): v for k, v in tm.items()})
        for rnd in range(S['max_redraw'] + 1):
            fails = {pl: plate_check(D + f'판원본/{pl}.png', pl) for pl in plates}
            fails = {k: v for k, v in fails.items() if v}
            st['plate_check'] = fails; st_save(skey, st)
            if not fails: break
            log(f'판 검사 실패 {len(fails)}: ' + '; '.join(f'{k} {v}' for k, v in fails.items()))
            if rnd == S['max_redraw']: log('다시 그리기 한도. 실패 판은 사람이 본다(설명서 "실패 유형")'); break
            os.makedirs(D + '판원본-실패', exist_ok=True)
            for pl in fails:
                st['redraw'][pl] = st['redraw'].get(pl, 0) + 1
                if os.path.exists(D + f'판원본/{pl}.png'): shutil.move(D + f'판원본/{pl}.png', D + f'판원본-실패/{pl}-{st["redraw"][pl]}.png')
            codex_draw([(plate_prompt(spec, pl, D + f'판원본/{pl}.png'), D + f'판원본/{pl}.png', D + f'로그/plate-{pl}-r{st["redraw"][pl]}') for pl in fails], S, log, redraw=True)
        if all(os.path.exists(D + f'판원본/{pl}.png') for pl in plates): steps['plates'] = 'done'
        st_save(skey, st)
    if a.판만 or spec.get('plates_only'):
        log(f'{key}: 판까지만(--판만)'); return 'plates'
    # 2) 합성 3) 자동 점검 4) 실패 판 다시 그리기(합성 결과 기준)
    ids = ids_for_plates(plates, a.인물수)
    for rnd in range(S['max_redraw'] + 1):
        compose(key, ids, S, log, env)
        run_tool([T + 'kit_check.py', key] + ids, env, log)
        bad = composite_fails(key)
        st['composite_fail'] = bad; st_save(skey, st)
        if not bad or rnd == S['max_redraw']: break
        log(f'합성 점검 실패 판 {list(bad)} → 다시 그림')
        os.makedirs(D + '판원본-실패', exist_ok=True)
        for pl in bad:
            st['redraw'][pl] = st['redraw'].get(pl, 0) + 1
            shutil.move(D + f'판원본/{pl}.png', D + f'판원본-실패/{pl}-c{st["redraw"][pl]}.png')
        codex_draw([(plate_prompt(spec, pl, D + f'판원본/{pl}.png'), D + f'판원본/{pl}.png', D + f'로그/plate-{pl}-c{st["redraw"][pl]}') for pl in bad], S, log, redraw=True)
    steps['compose'] = 'done'; st_save(skey, st)
    if not test and key not in NO_COLORMATCH: run_tool([T + 'kit_colormatch.py', 'apply', key], env, log)      # 옷 색 맞추기: 판 색 편차(단계마다 다른 색)를 합성 그림에서 맞춤(2026-11-25)
    if not test: run_tool([T + 'skinfix.py', 'fix', D.rstrip('/'), key], env, log)      # 몸 피부색 바로잡기(마른 다리 하얌·둥근 다리 진함, 2줄 도구, 결과는 앱용-피부고침/)
    if test:
        log(f'{key}: 시험 끝 ({round(time.time() - t_start)}초)'); return 'test'
    # 5) 모음표·점검판 6) 안경 7) 용량 안 A 8) 자료
    run_tool([T + 'kit_sheet.py', key], env, log); run_tool([T + 'kit_heads.py', key], env, log); run_tool([T + 'kit_glasses.py', key], env, log)
    run_tool([T + 'kit_shoes.py', 'sole', key], env, log); run_tool([T + 'kit_shoes.py', 'socks', key], env, log)     # 코디: 밑창(zone B)·양말(mask B) 지도
    if steps.get('sizeA') != 'done':
        r = run_tool([T + 'size_apply.py', D + '앱용', D + '앱용', key], env, log); log(r.stdout.strip()[-200:])
        steps['sizeA'] = 'done'; st_save(skey, st)
    r = run_tool([T + 'kit_build.py', key], env, log); log(r.stdout.strip()[-200:])
    if spec.get('outfit'):
        co = dict(spec['outfit']); bc = spec.get('base_colors', {})
        co.setdefault('shoes_hex', bc.get('shoes')); co.setdefault('maps', {'sole': 'zone B', 'socks': 'mask B'})
        json.dump(co, open(D + f'앱용/{key}-코디.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    steps['build'] = 'done'
    # 보고
    chk = json.load(open(D + '점검/자동점검.json', encoding='utf-8')) if os.path.exists(D + '점검/자동점검.json') else {}
    size = sum(os.path.getsize(D + '앱용/' + f) for f in os.listdir(D + '앱용')) / 1e6
    mean = lambda k: round(float(np.mean([r[k] for r in chk.values()])), 3) if chk else '-'
    line = (f'| {now()} | {key} | {spec.get("name", "")} | 옷 | 판 {len(plates)} · 다시 그림 {sum(st["redraw"].values())} · 합성 {len(chk)} | '
            f'목틈 {mean("목틈")} · 몸동일 {mean("몸동일")} · 실패 판 {len(st.get("composite_fail", {})) + len(st.get("plate_check", {}))} | {size:.1f}MB | {round((time.time() - t_start) / 60)}분 | {D}모음표/ |')
    report(line); steps['report'] = 'done'; st_save(skey, st); log('끝', key)
    return 'done'


def run_icon(key, spec, S, log, a):
    st = st_load(key); D = F + f'아이콘/{key}/'; os.makedirs(D + '로그', exist_ok=True); t0 = time.time()
    text = spec.get('icon_en') or spec.get('name', '')
    if forbid_check(spec, text): log('멈춤: 쓰지 않는 말', forbid_check(spec, text)); return 'stop'
    from key import fit_item, key as keyfn
    for rnd in range(S['max_redraw'] + 1):
        png = D + f'원본/{key}.png'
        if not os.path.exists(png): codex_draw([(icon_prompt(spec, png), png, D + f'로그/icon-{rnd}')], S, log, redraw=rnd > 0)
        why = []
        if not os.path.exists(png): why.append('그림 없음')
        else:
            im = fit_item(keyfn(Image.open(png))); al = np.asarray(im)[..., 3]
            if im.size != (384, 384): why.append('크기')
            if al[:4].mean() + al[-4:].mean() + al[:, :4].mean() + al[:, -4:].mean() > 8: why.append('바탕이 투명하지 않음')
            fill = (al > 127).mean()
            if not 0.15 <= fill <= 0.85: why.append(f'차지 비율 {fill:.2f}')
            if not why:
                im.save(D + f'{key}.webp', 'WEBP', quality=85, alpha_quality=80, method=6)
                im.resize((192, 192), Image.LANCZOS).save(D + f'{key}-s.webp', 'WEBP', quality=80, method=6)
        if not why: break
        log('아이콘 검사 실패', why)
        if os.path.exists(png): os.makedirs(D + '실패', exist_ok=True); shutil.move(png, D + f'실패/{key}-{rnd}.png')
        st['redraw'][key] = st['redraw'].get(key, 0) + 1
    ok = os.path.exists(D + f'{key}.webp')
    report(f'| {now()} | {key} | {spec.get("name", "")} | 아이콘 | 그림 1 · 다시 그림 {st["redraw"].get(key, 0)} | {"통과" if ok else "실패 — 사람이 봄"} | - | {round((time.time() - t0) / 60)}분 | {D} |')
    st['steps']['report'] = 'done' if ok else 'fail'; st_save(key, st); return 'done' if ok else 'stop'


def run_acc(key, spec, S, log, a):
    """머리 소품: 기준 인물(round-buzz-3 서기·달리기)에 씌운 그림 2장 → 소품 층 떼기 → 320장 좌표로 얹기 → 자동 검사 → 모음표 → 보고"""
    import acc
    st = st_load(key); t0 = time.time(); D = acc.F + key + '/'
    if forbid_check(spec, acc.spec_text(key)): log('멈춤: 쓰지 않는 말'); return 'stop'
    src_key, hexcol = (spec.get('tint_of'), spec.get('tint_hex')) if spec.get('tint_of') else TINT.get(key, (None, None))
    if not os.path.exists(D + '층-stand.png'):
        if src_key:
            if not os.path.exists(acc.F + src_key + '/층-stand.png'): log(f'멈춤: {src_key}(칠할 밑 소품)를 먼저 만든다'); return 'stop'
            acc.tint(src_key, key, hexcol)
        else:
            for rnd in range(S['max_redraw'] + 1):
                mdl, eff = (S['redraw_model'], S['redraw_effort']) if rnd else (S['model'], S['effort'])
                acc.draw([key], mdl, eff)
                try:
                    acc.extract(key); break
                except SystemExit as e:
                    log('소품 떼기 실패', e)
                    for p in ('stand', 'run'):
                        if os.path.exists(D + f'기준-{p}.png'): os.makedirs(D + '실패', exist_ok=True); shutil.move(D + f'기준-{p}.png', D + f'실패/기준-{p}-{rnd}.png')
            if not os.path.exists(D + '층-stand.png'): log('멈춤: 소품을 못 뗌 — 사람이 본다'); return 'stop'
    C = json.load(open(acc.F + '머리좌표.json'))
    out = D + '앱용/'; os.makedirs(out, exist_ok=True)
    res = {}
    for i in sorted(C):
        ov = acc.place_one(key, i, C); ov.save(f'{out}{i}-{key}.webp', 'WEBP', quality=85, alpha_quality=80, method=6)
        res[i] = acc.check_one(key, i, C, ov)
    json.dump(res, open(D + '자동검사.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    bad = {i: acc.judge(r) for i, r in res.items() if acc.judge(r)}
    run_tool([T + 'acc.py', 'sheets', key, 'basic'], dict(os.environ, PYTHONUTF8='1'), log)
    size = sum(os.path.getsize(out + f) for f in os.listdir(out)) / 1e6
    report(f'| {now()} | {key} | {spec.get("name", "")} | 소품 | 그림 {0 if src_key else 2} · 얹기 320 | 의심 {len(bad)} | {size:.1f}MB | {round((time.time() - t0) / 60)}분 | {D}모음표/ |')
    st['steps']['report'] = 'done'; st['bad'] = bad; st_save(key, st); log('끝', key, '의심', len(bad))
    return 'done'


def report(line):
    p = F + '보고.md'
    if not os.path.exists(p):
        open(p, 'w', encoding='utf-8').write('# 공장 보고 (끝난 아이템마다 한 줄, factory.py가 쓴다)\n\n| 시각 | 키 | 이름 | 종류 | 그림 | 점검 | 용량(안 A) | 걸린 시간 | 볼 곳 |\n|---|---|---|---|---|---|---|---|---|\n')
    open(p, 'a', encoding='utf-8').write(line + '\n')


def queue():
    if not os.path.exists(F + '줄.txt'): return []
    out = []
    for ln in open(F + '줄.txt', encoding='utf-8'):
        ln = ln.split('#', 1)[0].strip()
        if ln: out.append(ln.split()[0])
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('keys', nargs='*'); ap.add_argument('--판만', action='store_true'); ap.add_argument('--모델'); ap.add_argument('--강도')
    ap.add_argument('--갈래', type=int); ap.add_argument('--상태', action='store_true'); ap.add_argument('--지시문'); ap.add_argument('--처음부터', action='store_true')
    ap.add_argument('--시험폴더'); ap.add_argument('--판'); ap.add_argument('--인물수', type=int)
    a = ap.parse_args()
    S = setting()
    if a.모델: S['model'] = a.모델
    if a.강도: S['effort'] = a.강도
    if a.갈래: S['workers'] = a.갈래
    if a.시험폴더: os.environ['KIT_DIR'] = a.시험폴더
    keys = a.keys or queue()
    if a.상태:
        for k in keys:
            st = st_load(k); sp = kits.load_spec(k)
            print(k, kind_of(sp) if sp else '명세 없음', st['steps'], '다시 그림', sum(st['redraw'].values()))
        return
    for k in keys:
        spec = kits.load_spec(k)
        log = Log(k)
        if spec is None: log(f'건너뜀: 명세 없음 {kits.SPEC_DIR}{k}.json'); continue
        if a.지시문:
            print(plate_prompt(spec, a.지시문, kits.cfg(k)['dir'] + f'판원본/{a.지시문}.png')); return
        if a.처음부터 and os.path.exists(st_path(k)): os.remove(st_path(k))
        if st_load(k)['steps'].get('report') == 'done' and not a.시험폴더: log(f'{k}: 이미 끝남(보고.md)'); continue
        kd = kind_of(spec)
        if kd == '옷': r = run_outfit(k, spec, S, log, a)
        elif kd == '아이콘': r = run_icon(k, spec, S, log, a)
        elif kd == '소품': r = run_acc(k, spec, S, log, a)
        else:
            log(f'건너뜀: {k} 종류 "{spec.get("kind")}"는 아직 공장 밖(320장 덧그림)')
            report(f'| {now()} | {k} | {spec.get("name", "")} | {spec.get("kind")} | - | 건너뜀(덧그림 종류, 공장 밖) | - | - | - |'); continue
        if r == 'stop': log('멈춤 — 설명서의 "멈췄을 때"를 본다'); break


if __name__ == '__main__':
    main()
