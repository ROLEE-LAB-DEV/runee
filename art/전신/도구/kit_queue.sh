# 새 옷 몸 판 차례 그리기 (2026-11-24): bash art/전신/도구/kit_queue.sh <wind|vest|hoodie> <최대 차례 수>
# 없는 판만 3장씩 그린다(포그라운드). 메모리 여유 0.7GB 아래면 1분 쉬고, 디스크 여유 15GB 아래면 멈춘다.
export PYTHONIOENCODING=utf-8 PYTHONUTF8=1
kit=$1; maxb=${2:-3}
case $kit in wind) D=art/전신/바람막이/;; vest) D=art/전신/베스트/;; hoodie) D=art/전신/후디/;; esac
L=${D}로그; O=${D}판원본; mkdir -p "$L" "$O"
todo=(); for b in round slim f-round f-slim; do for s in 1 2 3 4 5; do for p in stand run; do [ -f "$O/$b-$s-$p.png" ] || todo+=("$b-$s-$p"); done; done; done
echo "남은 판 ${#todo[@]}"
n=0
while [ ${#todo[@]} -gt 0 ] && [ $n -lt $maxb ]; do
  disk=$(powershell -NoProfile -Command "[int]((Get-PSDrive C).Free/1GB)"); [ "$disk" -lt 15 ] && { echo "디스크 ${disk}GB, 멈춤"; exit 1; }
  for t in 1 2 3 4 5; do mem=$(powershell -NoProfile -Command "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,2)"); awk "BEGIN{exit !($mem<0.7)}" && { echo "메모리 ${mem}GB, 쉼"; sleep 60; } || break; done
  batch=("${todo[@]:0:3}"); todo=("${todo[@]:3}"); start=$(date +%s)
  for j in "${batch[@]}"; do
    ( python art/전신/도구/kit3.py $kit plate $j $D | codex exec --ephemeral -m gpt-6.1-terra -c model_reasoning_effort=medium -C "$PWD" --skip-git-repo-check -s workspace-write --color never -o "$L/plate-$j-답.txt" - > "$L/plate-$j-log.txt" 2>&1
      python art/전신/도구/pin_output.py "$L/plate-$j-log.txt" "$O/$j.png" ) &
  done; wait
  echo "차례 $((n+1)): ${batch[*]} $(( $(date +%s)-start ))초 (디스크 ${disk}GB 메모리 ${mem}GB)"; n=$((n+1))
done
left=0; for b in round slim f-round f-slim; do for s in 1 2 3 4 5; do for p in stand run; do [ -f "$O/$b-$s-$p.png" ] || left=$((left+1)); done; done; done; echo "남음 $left"
