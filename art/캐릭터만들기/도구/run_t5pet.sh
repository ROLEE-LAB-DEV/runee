# T5 펫 다시 그리기 Codex 실행 (프로젝트 맨 위에서): source art/캐릭터만들기/도구/run_t5pet.sh; petrun dog-adult-plain dog-young-plain ...
# 한 번에 3장 이하. gpt-6.1-terra medium(-p write). 저장 못 한 그림은 답에 적힌 원본 경로에서 복사한다.
export PYTHONIOENCODING=utf-8 PYTHONUTF8=1
petrun(){
  L=art/캐릭터만들기/품질올리기/펫2/로그; mkdir -p "$L" art/캐릭터만들기/품질올리기/펫2/원본; start=$(date +%s)
  for j in "$@"; do
    ( python art/캐릭터만들기/도구/t5pet_jobs.py prompt "$j" | codex exec --ephemeral -p write -m gpt-6.1-terra -c model_reasoning_effort=medium -C "$PWD" --skip-git-repo-check -s workspace-write --color never -o "$L/$j-답.txt" - > "$L/$j-log.txt" 2>&1 ) &
  done; wait
  echo "걸린 시간 $(( $(date +%s)-start ))초"
  for j in "$@"; do f=art/캐릭터만들기/품질올리기/펫2/원본/$j.png; [ -f "$f" ] && echo "있음 $j" || echo "없음 $j"; done
}
