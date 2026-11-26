# 몸 조합의 인물 id 목록: bash kit_ids.sh <round|slim|f-round|f-slim>
b=$1; for p in $(ls art/전신/레이스/모음표 | sed 's/.jpg//'); do
 case $p in m) bb=round;; w) bb=f-slim;; f-round-*) bb=f-round;; f-slim-*) bb=f-slim;; round-*) bb=round;; slim-*) bb=slim;; esac
 [ "$bb" = "$b" ] && for s in 1 2 3 4 5; do for q in stand run; do echo "$p-$s-$q"; done; done; done
