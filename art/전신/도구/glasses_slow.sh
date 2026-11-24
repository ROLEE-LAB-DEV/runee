# 안경 덧그림 원본을 한 줄로, 메모리·디스크를 보며 (2026-11-23 본기지 지시)
#   한 장마다: 디스크 여유 10GB 아래면 멈춤, 메모리 여유 1.5GB 아래면 5분 기다림. 디스크 15GB 넘으면 두 장씩.
cd "$(dirname "$0")/../../.."
export PYTHONIOENCODING=utf-8 PYTHONUTF8=1
S=art/전신/원본-32; O=art/전신/안경-32; L="$O/로그"; mkdir -p "$O" "$L"
one(){
  j=$1
  python art/전신/도구/glasses.py "$j" "$S" "$O" | codex exec --ephemeral -m gpt-6.1-terra -c model_reasoning_effort=medium -C "$PWD" --skip-git-repo-check -s workspace-write --color never -o "$L/$j-답.txt" - > "$L/$j-log.txt" 2>&1
  python art/전신/도구/pin_output.py "$L/$j-log.txt" "$O/$j.png" > /dev/null
  echo "$(date +%H:%M) $j $([ -f "$O/$j.png" ] && echo 있음 || echo 없음)"
}
todo=(); for f in $(ls "$S" | grep '\.png$' | tr -d "\015"); do j=${f%.png}; [ -f "$O/$j.png" ] || todo+=("$j"); done
echo "남은 것 ${#todo[@]}개"
k=0
while [ $k -lt ${#todo[@]} ]; do
  read disk mem < <(powershell -NoProfile -Command "\"{0} {1}\" -f [int]((Get-PSDrive C).Free/1GB), [math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,1)" | tr -d '\r')
  if [ "$disk" -lt 10 ]; then echo "$(date +%H:%M) 디스크 ${disk}GB — 멈춤"; exit 0; fi
  if awk "BEGIN{exit !($mem < 1.5)}"; then echo "$(date +%H:%M) 메모리 ${mem}GB — 기다림"; sleep 300; continue; fi
  if [ "$disk" -ge 15 ] && [ $((k+1)) -lt ${#todo[@]} ]; then one "${todo[k]}" & one "${todo[k+1]}" & wait; k=$((k+2))
  else one "${todo[k]}"; k=$((k+1)); fi
done
echo 끝
