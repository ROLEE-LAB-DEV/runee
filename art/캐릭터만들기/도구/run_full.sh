# 한 장 완성 그림 Codex 실행 (프로젝트 맨 위에서): source art/캐릭터만들기/도구/run_full.sh; fullrun <id> <id> <id>
export PYTHONIOENCODING=utf-8 PYTHONUTF8=1
fullrun(){
  L=art/캐릭터만들기/품질올리기/완성2/로그; mkdir -p "$L" art/캐릭터만들기/품질올리기/완성2/원본; start=$(date +%s)
  for j in "$@"; do
    ( python art/캐릭터만들기/도구/full_jobs.py prompt "$j" | codex exec --ephemeral -p write -m gpt-6.1-terra -c model_reasoning_effort=medium -C "$PWD" --skip-git-repo-check -s workspace-write --color never -o "$L/$j-답.txt" - > "$L/$j-log.txt" 2>&1 ) &
  done; wait
  echo "걸린 시간 $(( $(date +%s)-start ))초"
  for j in "$@"; do [ -f art/캐릭터만들기/품질올리기/완성2/원본/$j.png ] && echo "있음 $j" || echo "없음 $j"; done
}
