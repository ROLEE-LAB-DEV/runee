# 밤샘 그림 실행 (프로젝트 맨 위에서): bash art/밤샘/도구/run.sh <id> [<id> <id>]   (한 번에 3장 이하, 포그라운드)
export PYTHONIOENCODING=utf-8 PYTHONUTF8=1
[ $# -gt 3 ] && { echo "3장 이하"; exit 1; }
mem=$(powershell -Command "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,2)")
disk=$(powershell -Command "[math]::Round((Get-PSDrive C).Free/1GB,1)")
echo "메모리 ${mem}GB 디스크 ${disk}GB"
awk "BEGIN{exit !($disk<15)}" && { echo "디스크 15GB 아래: 멈춤"; exit 2; }
awk "BEGIN{exit !($mem<0.7)}" && { echo "메모리 0.7GB 아래: 쉬기"; exit 3; }
start=$(date +%s)
for j in "$@"; do
  g=$(python art/밤샘/도구/night.py group "$j"); L="art/밤샘/$g/로그"; O="art/밤샘/$g/원본"; mkdir -p "$L" "$O"
  ( python art/밤샘/도구/night.py prompt "$j" | codex exec --ephemeral -m gpt-6.1-terra -c model_reasoning_effort=medium -C "$PWD" --skip-git-repo-check -s workspace-write --color never -o "$L/$j-답.txt" - > "$L/$j-log.txt" 2>&1
    python art/전신/도구/pin_output.py "$L/$j-log.txt" "$O/$j.png" ) &
done; wait
echo "걸린 시간 $(( $(date +%s)-start ))초"
for j in "$@"; do g=$(python art/밤샘/도구/night.py group "$j"); [ -f "art/밤샘/$g/원본/$j.png" ] && echo "있음 $j" || echo "없음 $j"; done
