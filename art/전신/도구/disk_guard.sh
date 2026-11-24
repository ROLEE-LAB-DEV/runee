# 디스크 지키기: 여유가 10GB 아래로 떨어지면 안경 대기열을 멈춘다(2026-11-23 본기지 지시)
Q=art/전신/안경-32-큐.txt
until grep -q "^끝" "$Q"; do
  free=$(powershell -NoProfile -Command "[int]((Get-PSDrive C).Free/1GB)" | tr -d '\r')
  if [ "$free" -lt 10 ]; then
    powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { \$_.CommandLine -like '*glasses_queue*' } | ForEach-Object { Stop-Process -Id \$_.ProcessId -Force }"
    echo "$(date +%H:%M) 디스크 ${free}GB — 대기열 멈춤"; exit 0
  fi
  sleep 300
done
echo "$(date +%H:%M) 대기열 끝, 지키기 끝"
