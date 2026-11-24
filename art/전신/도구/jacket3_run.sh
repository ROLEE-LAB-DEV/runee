# 재킷 판 실행 (프로젝트 맨 위에서): source art/전신/도구/jacket3_run.sh; jrun slim-2-stand slim-2-run f-slim-1-stand   (한 번에 3장 이하)
export PYTHONIOENCODING=utf-8 PYTHONUTF8=1
jrun(){
  L=art/전신/재킷/로그; O=art/전신/재킷/판원본; mkdir -p "$L" "$O"; start=$(date +%s)
  for j in "$@"; do
    b=${j%-*-*}; r=${j#$b-}; st=${r%-*}; pose=${r#*-}
    ( python art/전신/도구/jacket3.py $b $st $pose | codex exec --ephemeral -m gpt-6.1-terra -c model_reasoning_effort=medium -C "$PWD" --skip-git-repo-check -s workspace-write --color never -o "$L/$j-답.txt" - > "$L/$j-log.txt" 2>&1
      python art/전신/도구/pin_output.py "$L/$j-log.txt" "$O/$j.png" ) &
  done; wait
  echo "걸린 시간 $(( $(date +%s)-start ))초"
  for j in "$@"; do [ -f "$O/$j.png" ] && echo "있음 $j" || echo "없음 $j"; done
}
