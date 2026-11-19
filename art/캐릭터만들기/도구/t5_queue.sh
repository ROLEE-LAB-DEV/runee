# 남은 T5 작업을 3장씩 차례로 실행 (이미 새로 그린 것은 건너뜀. 기준: 보관-E결/parts.json보다 새 파일)
# 쓰는 법(프로젝트 맨 위): bash art/캐릭터만들기/도구/t5_queue.sh [접두 ...]   예) body: head: face: acc: preset: item:
source art/캐릭터만들기/도구/run_t5.sh
mapfile -t todo < <(python art/캐릭터만들기/도구/t5_jobs.py todo "$@" | tr -d '\r')
echo "남은 작업 ${#todo[@]}개"
i=0
while [ $i -lt ${#todo[@]} ]; do
  batch=("${todo[@]:$i:3}")
  echo "== $(date +%H:%M) ${batch[*]}"
  t5run "${batch[@]}"
  i=$((i+3))
done
echo "끝 $(date +%H:%M)"
