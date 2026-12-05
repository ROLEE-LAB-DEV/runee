# -*- coding: utf-8 -*-
"""옷 합성에 필요한 옛 파일만 구글 드라이브 보관 묶음에서 되살린다 (2026-12-05 옷 차례).
프로젝트 맨 위에서: python -I art/점검/체격별헤어8/도구/kit_restore.py <묶음번호> <정규식> [<정규식> ...]
 - 묶음 안 이름(art/전신 기준, 예: 겨울아이보리/판원본/round-1-run.png)이 정규식 하나에 맞으면 art/전신/<같은 이름>으로 푼다.
 - 이미 있는 파일은 건너뛴다. 보관 묶음은 읽기만 한다.
"""
import sys, os, re, zipfile

BASE = 'G:/내 드라이브/PC 보관함/runee 옷 합성 그림 (2026-11~12)/'
DST = 'art/전신/'


def main():
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    b = sys.argv[1].zfill(2); pats = [re.compile(p) for p in sys.argv[2:]]
    z = zipfile.ZipFile(f'{BASE}묶음{b}/runee-전신-묶음{b}.zip')
    n = skip = 0
    for info in z.infolist():
        name = info.filename.replace('\\', '/')
        if name.startswith('art/전신/'): name = name[len('art/전신/'):]
        if info.is_dir() or not any(p.search(name) for p in pats): continue
        out = DST + name
        if os.path.exists(out): skip += 1; continue
        os.makedirs(os.path.dirname(out), exist_ok=True)
        with z.open(info) as src, open(out + '.tmp', 'wb') as f:
            while True:
                buf = src.read(1 << 20)
                if not buf: break
                f.write(buf)
        os.replace(out + '.tmp', out); n += 1
    print(f'묶음{b}: 풀어냄 {n}, 이미 있음 {skip}')


if __name__ == '__main__':
    main()
