# 장비 아이콘 남은 것을 3장씩: bash art/전신/도구/equip_queue.sh
cd "$(dirname "$0")/../../.."
export PYTHONIOENCODING=utf-8 PYTHONUTF8=1
source art/전신/도구/run.sh
ids=$(python art/전신/도구/items.py list-equip | tr -d "\015")
todo=(); for j in $ids; do [ -f "art/전신/아이템/원본/$j.png" ] || todo+=("$j"); done
echo "남은 것 ${#todo[@]}개"
for ((k=0; k<${#todo[@]}; k+=3)); do irun "${todo[@]:k:3}"; done
echo 끝
