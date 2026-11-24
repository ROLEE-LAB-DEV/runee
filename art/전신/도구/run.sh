# 전신 그림 Codex 실행 (프로젝트 맨 위에서): source art/전신/도구/run.sh; jrun <id> <id> <id>   (한 번에 3장 이하)
export PYTHONIOENCODING=utf-8 PYTHONUTF8=1
export OUTDIR=${OUTDIR:-art/전신/시범-2026-11-22/원본/}
jrun(){
  L=${LOGDIR:-art/전신/시범-2026-11-22/로그}; mkdir -p "$L" "$OUTDIR"; start=$(date +%s)
  for j in "$@"; do
    ( python art/전신/도구/jobs.py prompt "$j" | codex exec --ephemeral -m gpt-6.1-terra -c model_reasoning_effort=medium -C "$PWD" --skip-git-repo-check -s workspace-write --color never -o "$L/$j-답.txt" - > "$L/$j-log.txt" 2>&1 ) &
  done; wait
  echo "걸린 시간 $(( $(date +%s)-start ))초"
  for j in "$@"; do [ -f "$OUTDIR$j.png" ] && echo "있음 $j" || echo "없음 $j"; done
}
jfix(){ python art/전신/도구/rescue.py ${LOGDIR:-art/전신/시범-2026-11-22/로그} "$OUTDIR" "$@"; }
# 상점 아이템: irun <id> <id> <id>  (art/전신/아이템/원본/, 로그 art/전신/아이템/로그)
irun(){
  L=art/전신/아이템/로그; O=art/전신/아이템/원본/; mkdir -p "$L" "$O"; start=$(date +%s)
  for j in "$@"; do
    ( OUTDIR=$O python art/전신/도구/items.py prompt "$j" | codex exec --ephemeral -m gpt-6.1-terra -c model_reasoning_effort=medium -C "$PWD" --skip-git-repo-check -s workspace-write --color never -o "$L/$j-답.txt" - > "$L/$j-log.txt" 2>&1 ) &
  done; wait
  echo "걸린 시간 $(( $(date +%s)-start ))초"
  python art/전신/도구/rescue.py "$L" "$O" "$@"
  for j in "$@"; do [ -f "$O$j.png" ] && echo "있음 $j" || echo "없음 $j"; done
}
