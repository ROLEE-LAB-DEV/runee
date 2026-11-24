# 안경 덧그림 원본 대기열: bash art/전신/도구/glasses_queue.sh <원본 폴더> <안경 원본 폴더> [동시 수, 기본 2]
#   원본 폴더의 모든 <id>.png에 대해 "안경만 더하기"를 한 장씩. 이미 있으면 건너뛴다. 답변의 Codex 원본 경로로 덮어써 섞임을 막는다.
cd "$(dirname "$0")/../../.."
export PYTHONIOENCODING=utf-8 PYTHONUTF8=1
S=$1; O=$2; N=${3:-2}; L="$O/로그"; mkdir -p "$O" "$L"
one(){
  j=$1; [ -f "$O/$j.png" ] && return
  python art/전신/도구/glasses.py "$j" "$S" "$O" | codex exec --ephemeral -m gpt-6.1-terra -c model_reasoning_effort=medium -C "$PWD" --skip-git-repo-check -s workspace-write --color never -o "$L/$j-답.txt" - > "$L/$j-log.txt" 2>&1
  python art/전신/도구/pin_output.py "$L/$j-log.txt" "$O/$j.png"; python - "$L/$j-답.txt" /dev/null <<'EOF'
import sys, re, os, shutil
t = open(sys.argv[1], encoding='utf-8', errors='ignore').read() if os.path.exists(sys.argv[1]) else ''
m = re.findall(r'generated_images\W+([0-9a-f-]+)\W+(exec-[0-9a-f-]+\.png)', t)
if m:
    src = os.path.join(os.path.expanduser('~'), '.codex', 'generated_images', m[-1][0], m[-1][1])
    if os.path.exists(src): shutil.copy(src, sys.argv[2])
EOF
  echo "$(date +%H:%M) $j $([ -f "$O/$j.png" ] && echo 있음 || echo 없음)"
}
ids=$(ls "$S" | grep '\.png$' | sed 's/\.png$//' | tr -d "\015")
set -- $ids
while [ $# -gt 0 ]; do
  for k in $(seq 1 $N); do [ $# -gt 0 ] && { one "$1" & shift; }; done
  wait
done
echo 끝
