# T5 앱 그림 Codex 실행 (프로젝트 맨 위에서): source art/캐릭터만들기/도구/run_t5.sh; t5run body:round-1-stand head:short-up ...
# 한 번에 3장 이하(작업 id 3개 이하), 실행마다 그림 1장. gpt-6.1-terra medium(-p write). 끝나면 저장 안 된 그림을 원본 폴더에서 복사.
export PYTHONIOENCODING=utf-8 PYTHONUTF8=1
t5run(){
  L=art/캐릭터만들기/로그-T5; mkdir -p "$L"; start=$(date +%s)
  for j in "$@"; do k=${j//:/_}
    ( python art/캐릭터만들기/도구/t5_jobs.py prompt "$j" | codex exec --ephemeral -p write -m gpt-6.1-terra -c model_reasoning_effort=medium -C "$PWD" --skip-git-repo-check -s workspace-write --color never -o "$L/$k-답.txt" - > "$L/$k-log.txt" 2>&1 ) &
  done; wait
  echo "걸린 시간 $(( $(date +%s)-start ))초"
  for j in "$@"; do python art/캐릭터만들기/도구/t5_fix.py "$j"; done
}
