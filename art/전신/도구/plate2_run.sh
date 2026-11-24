# 몸 판 2차 대조군 실행 (프로젝트 맨 위에서): source art/전신/도구/plate2_run.sh; prun long-straight-1-stand ponytail-1-stand ...  (한 번에 3장 이하)
export PYTHONIOENCODING=utf-8 PYTHONUTF8=1
prun(){
  L=art/전신/몸판시범2/로그; O=art/전신/몸판시범2/대조; mkdir -p "$L" "$O"; start=$(date +%s)
  for j in "$@"; do
    p=${j%-*-*}; r=${j#$p-}; st=${r%-*}; pose=${r#*-}
    ( python art/전신/도구/plate2.py $p $st $pose | codex exec --ephemeral -m gpt-6.1-terra -c model_reasoning_effort=medium -C "$PWD" --skip-git-repo-check -s workspace-write --color never -o "$L/$j-답.txt" - > "$L/$j-log.txt" 2>&1
      python art/전신/도구/pin_output.py "$L/$j-log.txt" "$O/$j.png" ) &
  done; wait
  echo "걸린 시간 $(( $(date +%s)-start ))초"
  for j in "$@"; do [ -f "$O/$j.png" ] && echo "있음 $j" || echo "없음 $j"; done
}
