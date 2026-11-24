# 인물 30명 전신 그림 대기열 (2026-11-23). 프로젝트 맨 위에서: bash art/전신/도구/queue32.sh <줄 번호 0..N-1> <줄 수 N> [인물 수 제한]
#   인물을 줄 수로 나눠 한 줄이 인물 하나씩 1단계 서기(닻) → 2~5단계 서기 → 1~5단계 달리기 순서로 한 장씩 그린다.
#   N줄을 동시에 띄우면 Codex가 N개 함께 돈다(메모리 여유를 보고 2~3줄).
#   이미 있는 그림은 건너뛴다. 답변에 Codex 원본 경로가 있으면 그 원본으로 덮어쓴다(동시 실행에서 다른 그림이 저장되는 일을 막으려고).
cd "$(dirname "$0")/../../.."
export PYTHONIOENCODING=utf-8 PYTHONUTF8=1 VARIANT=P
O=art/전신/원본-32/; L=art/전신/원본-32/로그; mkdir -p "$O" "$L"
lane=$1; n=$2; lim=${3:-99}
people=$(python -c "
import sys; sys.path.insert(0,'art/전신/도구'); import jobs
ps=[p for p in jobs.P32 if p not in jobs.P32_DONE]
print('\n'.join(ps[int('$lane')::int('$n')][:int('$lim')]))" | tr -d "\015")
for p in $people; do
  for j in $p-1-stand $p-2-stand $p-3-stand $p-4-stand $p-5-stand $p-1-run $p-2-run $p-3-run $p-4-run $p-5-run; do
    [ -f "$O$j.png" ] && continue
    t0=$(date +%s)
    python art/전신/도구/jobs.py prompt "$j" | codex exec --ephemeral -m gpt-6.1-terra -c model_reasoning_effort=medium -C "$PWD" --skip-git-repo-check -s workspace-write --color never -o "$L/$j-답.txt" - > "$L/$j-log.txt" 2>&1
    python art/전신/도구/pin_output.py "$L/$j-log.txt" "$O$j.png"; python - "$L/$j-답.txt" /dev/null <<'EOF'
import sys, re, os, shutil
t = open(sys.argv[1], encoding='utf-8', errors='ignore').read() if os.path.exists(sys.argv[1]) else ''
m = re.findall(r'generated_images\W+([0-9a-f-]+)\W+(exec-[0-9a-f-]+\.png)', t)
if m:
    src = os.path.join(os.path.expanduser('~'), '.codex', 'generated_images', m[-1][0], m[-1][1])
    if os.path.exists(src): shutil.copy(src, sys.argv[2])
EOF
    echo "$(date +%H:%M) $j $([ -f "$O$j.png" ] && echo 있음 || echo 없음) $(( $(date +%s)-t0 ))초"
  done
done
echo "줄 $lane 끝"
