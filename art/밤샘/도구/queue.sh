# 차례 실행: bash art/밤샘/도구/queue.sh "<id id id>" "<id id>" ... (한 줄씩 차례로, 메모리 부족이면 5분 쉬고 다시, 디스크 부족이면 멈춤)
for batch in "$@"; do
  while true; do
    bash art/밤샘/도구/run.sh $batch; rc=$?
    [ $rc -eq 3 ] && { echo "쉼 5분"; timeout 300 tail -f /dev/null; continue; }
    [ $rc -eq 2 ] && { echo "디스크 멈춤"; exit 2; }
    break
  done
done
echo "줄 모두 끝"
