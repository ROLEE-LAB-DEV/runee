source art/캐릭터만들기/도구/run_t5.sh
for b in "head:long-straight-glasses face:long-straight-f2 face:long-straight-f3" "acc:long-straight-cap acc:long-straight-headband acc:long-straight-sunglasses" "body2:f-slim-4-stand body2:f-slim-4-run body2:f-slim-4-rest" "body2:slim-4-stand body2:slim-4-run body2:slim-4-rest"; do
  echo "== $(date +%H:%M) $b"; t5run $b
done
echo "끝 $(date +%H:%M)"
