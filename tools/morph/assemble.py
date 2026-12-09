"""build.py가 인물마다 남긴 rows/*.json을 모아 검사.csv를 쓰고, levels.json에 실제 값(actual)을 채운다.

실행: python tools/morph/assemble.py [--rows art/몸9단계/rows] [--csv art/몸9단계/검사.csv]
검사 열: first_flags(처음 계산에서 걸린 이유), action(계산·당김·대체), seq_flag(L1→L9 면적이 한 방향이 아닌 곳), leak_flag(겹 그림 번짐).
"""
import os, sys, json, glob, csv, argparse
sys.path.insert(0, os.path.dirname(__file__))
import morphlib as M

TOL = 0.004


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--rows', default=os.path.join(M.OUT, 'rows'))
    ap.add_argument('--csv', default=os.path.join(M.OUT, '검사.csv'))
    ap.add_argument('--no-levels', action='store_true')
    args = ap.parse_args()
    rows, glasses = [], {}
    for fp in sorted(glob.glob(os.path.join(args.rows, '*.json'))):
        d = json.load(open(fp, encoding='utf-8'))
        rows += d['rows']
        glasses.update(d['glasses'])
    # L1→L9 면적 순서(묶음별)
    groups = {}
    for r in rows:
        groups.setdefault((r['person'], r['pose'], r['kit']), []).append(r)
    for k, rs in groups.items():
        rs.sort(key=lambda r: r['L'])
        a0, a9 = rs[0]['area'], rs[-1]['area']
        sign = 1 if a9 > a0 else -1
        for i, r in enumerate(rs):
            r['seq_flag'] = ''
            if i and (r['area'] - rs[i - 1]['area']) * sign < -TOL * a0:
                r['seq_flag'] = '앞단계보다 역행'
            r['change_pct'] = round((r['area'] - a0) / a0 * 100 * sign, 2)
    cols = ['person', 'pose', 'kit', 'L', 'a', 'b', 't_plan', 'used_a', 'used_b', 't_used', 'action', 'first_flags', 'seq_flag', 'leak_flag',
            'area', 'area_a', 'area_b', 'change_pct', 'transl', 'transl_base', 'leak_mask', 'leak_zone', 'leak_cloth', 'leak_base_max']
    rows.sort(key=lambda r: (r['person'], r['pose'], r['kit'], r['L']))
    with open(args.csv, 'w', encoding='utf-8-sig', newline='') as f:
        w = csv.DictWriter(f, fieldnames=cols, extrasaction='ignore')
        w.writeheader()
        w.writerows(rows)
    print('rows', len(rows), '->', args.csv)
    # 요약
    n = len(rows)
    acts = {}
    for r in rows:
        key = r['action'].split('(')[0].split('x')[0]
        acts[key] = acts.get(key, 0) + 1
    print('action', acts)
    print('first_flags 걸린 행', sum(1 for r in rows if r['first_flags']), '/', n)
    print('seq_flag', sum(1 for r in rows if r['seq_flag']), 'leak_flag', sum(1 for r in rows if r['leak_flag']))
    if args.no_levels:
        return
    lp = os.path.join(M.OUT, 'levels.json')
    data = json.load(open(lp, encoding='utf-8'))
    for p, rec in data['persons'].items():
        for plan_name, pose in (('stand', 'stand'), ('run', 'run')):
            rs = groups.get((p, pose, 'default'))
            if not rs:
                continue
            for lv, r in zip(rec['plans'][plan_name]['levels'], rs):
                lv['t_used'] = r['t_used']
                lv['a_used'] = r['used_a']
                lv['b_used'] = r['used_b']
                lv['action'] = r['action']
                lv['actual_change_pct'] = r['change_pct']
        rec['substituted'] = [
            {'pose': r['pose'], 'kit': r['kit'], 'L': r['L'], 'action': r['action'], 'flags': r['first_flags']}
            for r in rows if r['person'] == p and r['action'] not in ('계산', '기준그대로')]
    json.dump(data, open(lp, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    json.dump(glasses, open(os.path.join(M.OUT, 'glasses-sprites.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('levels.json 갱신, glasses-sprites.json')


if __name__ == '__main__':
    main()
