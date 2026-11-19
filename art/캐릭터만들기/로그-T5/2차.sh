source art/캐릭터만들기/도구/run_t5.sh
for b in f-slim-5 slim-5 f-round-5 f-round-4 round-4 round-5; do
  echo "== $(date +%H:%M) $b"
  t5run body2:$b-stand body2:$b-run body2:$b-rest
done
echo "끝 $(date +%H:%M)"
