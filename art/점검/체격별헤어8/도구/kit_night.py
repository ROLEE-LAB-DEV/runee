# -*- coding: utf-8 -*-
"""새 18명 × 옷 6벌 합성 밤 작업 (2026-12-05). 프로젝트 맨 위에서:
python -I art/점검/체격별헤어8/도구/kit_night.py [예산초=540] [--지금] [--상태]
- 차례: (가) 가르마 2명(round·slim-side-part) × 6벌 → (나) 나머지 16명 × 출시 3벌 → (다) 나머지 16명 × 재킷·레이스·하프집.
- 한 묶음 = 같은 옷 5장, kit_new.py 하나로. 3묶음을 함께(동시 3개 이하). 다 된 것(zone 지도가 있는 것)은 건너뛴다(이어 돌리기).
- 지킴: 디스크 여유 20GB 아래면 멈춤, 메모리 여유 0.8GB 아래면 30초씩 기다림, 예산초가 지나면 새 묶음을 시작하지 않음.
  시간: 01:00~06:45에만 새 묶음을 시작한다(--지금 이면 시간 제한 없음). Codex 그림은 부르지 않는다(합성만, 업로드 없음).
- 한 옷의 180장이 다 되면 마무리(출시 3벌: 피부 고침 → 밑창·양말 지도, 차콜·올블랙은 옷 색 편차 재기)를 한 번 돌린다.
- 기록: art/점검/체격별헤어8/로그/옷/<날짜>.log"""
import sys, os, re, time, json, shutil, subprocess, datetime, ctypes
from concurrent.futures import ThreadPoolExecutor

ROOT = 'art/점검/체격별헤어8/'
TOOL = ROOT + '도구/kit_new.py'
LOGD = ROOT + '로그/옷/'; os.makedirs(LOGD, exist_ok=True)
PEOPLE = ['round-side-part', 'slim-side-part',
          'round-half-bun', 'round-dandy', 'round-as-perm', 'round-two-block', 'slim-half-bun', 'slim-dandy', 'slim-as-perm', 'slim-two-block',
          'f-round-top-bun', 'f-round-braid', 'f-round-hippie-perm', 'f-round-pixie', 'f-slim-top-bun', 'f-slim-braid', 'f-slim-hippie-perm', 'f-slim-pixie']
REL = ['winter-ivory', 'charcoal-sage', 'all-black']
OTH = ['jacket', 'race', 'halfzip']
DIR = {'winter-ivory': '겨울아이보리', 'charcoal-sage': '차콜세이지', 'all-black': '올블랙', 'jacket': '재킷', 'race': '레이스', 'halfzip': '하프집'}
IDS = lambda p: [f'{p}-{s}-{q}' for s in range(1, 6) for q in ('stand', 'run')]


def out_zone(kit, i): return f'art/전신/{DIR[kit]}/앱용/{i}-{kit}-zone.webp'


def jobs():
    order = [(k, p) for k in REL + OTH for p in PEOPLE[:2]] + [(k, p) for p in PEOPLE[2:] for k in REL] + [(k, p) for p in PEOPLE[2:] for k in OTH]
    out = []
    for k, p in order:
        todo = [i for i in IDS(p) if not os.path.exists(out_zone(k, i))]
        for n in range(0, len(todo), 5): out.append((k, todo[n:n + 5]))
    return out


def free_mem_gb():
    class M(ctypes.Structure):
        _fields_ = [('dwLength', ctypes.c_ulong), ('dwMemoryLoad', ctypes.c_ulong), ('ullTotalPhys', ctypes.c_ulonglong), ('ullAvailPhys', ctypes.c_ulonglong),
                    ('ullTotalPageFile', ctypes.c_ulonglong), ('ullAvailPageFile', ctypes.c_ulonglong), ('ullTotalVirtual', ctypes.c_ulonglong),
                    ('ullAvailVirtual', ctypes.c_ulonglong), ('ullAvailExtendedVirtual', ctypes.c_ulonglong)]
    m = M(); m.dwLength = ctypes.sizeof(M); ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(m))
    return m.ullAvailPhys / 2 ** 30


def free_disk_gb(): return shutil.disk_usage('C:/').free / 2 ** 30


def in_window(now):
    return (1 <= now.hour < 6) or (now.hour == 6 and now.minute < 45)


LOGF = None


def log(*a):
    line = datetime.datetime.now().strftime('%H:%M:%S ') + ' '.join(str(x) for x in a)
    print(line, flush=True)
    with open(LOGF, 'a', encoding='utf-8') as f: f.write(line + '\n')


def run_batch(job):
    kit, ids = job
    env = dict(os.environ, PYTHONUTF8='1', PYTHONIOENCODING='utf-8')
    r = subprocess.run([sys.executable, TOOL, kit] + ids, capture_output=True, text=True, encoding='utf-8', errors='replace', env=env)
    bad = [l for l in r.stdout.splitlines() if l.startswith('실패')]
    if r.returncode not in (0, 1): bad.append('도구 오류 ' + r.stderr[-300:].replace('\n', ' '))
    return kit, ids, bad


def post(kit):
    """한 옷의 새 180장이 다 됐을 때 한 번: 출시 3벌 피부 고침·밑창·양말 지도. 차콜·올블랙은 옷 색 편차만 잰다(고침은 낮에 보고 정함)"""
    mark = LOGD + f'post-{kit}.done'
    if os.path.exists(mark) or kit not in REL: return
    if not all(os.path.exists(out_zone(kit, i)) for p in PEOPLE for i in IDS(p)): return
    ids = [i for p in PEOPLE for i in IDS(p)]; D = f'art/전신/{DIR[kit]}'
    env = dict(os.environ, PYTHONUTF8='1', PYTHONIOENCODING='utf-8')
    for args in (['art/전신/도구/skinfix.py', 'fix', D, kit] + ids, ['art/전신/도구/kit_shoes.py', 'sole', kit] + ids, ['art/전신/도구/kit_shoes.py', 'socks', kit] + ids):
        r = subprocess.run([sys.executable] + args, capture_output=True, text=True, encoding='utf-8', errors='replace', env=env)
        log('마무리', kit, os.path.basename(args[0]), args[1], '끝' if r.returncode == 0 else '오류 ' + r.stderr[-300:].replace('\n', ' '), r.stdout.strip()[-120:].replace('\n', ' '))
    open(mark, 'w').write(datetime.datetime.now().isoformat())


def status():
    for k in REL + OTH:
        n = sum(os.path.exists(out_zone(k, i)) for p in PEOPLE for i in IDS(p))
        print(f'{k:14s} {n:3d}/180', '마무리 끝' if os.path.exists(LOGD + f'post-{k}.done') else '')


def main():
    global LOGF
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    if '--상태' in sys.argv: status(); return
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    budget = int(args[0]) if args else 540; anytime = '--지금' in sys.argv
    LOGF = LOGD + datetime.date.today().isoformat() + '.log'
    t0 = time.time(); todo = jobs(); done = fails = 0
    log('시작', '남은 묶음', len(todo), '디스크', round(free_disk_gb(), 1), 'GB 메모리', round(free_mem_gb(), 1), 'GB')
    stop = ''
    with ThreadPoolExecutor(3) as ex:
        running = set()
        while todo or running:
            while todo and len(running) < 3 and not stop:
                now = datetime.datetime.now()
                if time.time() - t0 > budget: stop = '예산 끝'; break
                if not anytime and not in_window(now): stop = '시간 밖(01:00~06:45)'; break
                if free_disk_gb() < 20: stop = '디스크 여유 20GB 아래'; break
                if free_mem_gb() < 0.8: log('메모리 여유 적음, 30초 쉼'); time.sleep(30); continue
                running.add(ex.submit(run_batch, todo.pop(0)))
            if not running: break
            fin = [f for f in running if f.done()]
            if not fin: time.sleep(2); continue
            for f in fin:
                running.discard(f); kit, ids, bad = f.result()
                done += len(ids) - len(bad); fails += len(bad)
                log(kit, ids[0], '…', ids[-1], f'{len(ids) - len(bad)}/{len(ids)}', *bad)
                post(kit)
    for k in REL: post(k)
    log('멈춤' if stop else '끝', stop, '이번에', done, '실패', fails, '남은 묶음', len(jobs()), f'{round(time.time() - t0)}초')


if __name__ == '__main__':
    main()
