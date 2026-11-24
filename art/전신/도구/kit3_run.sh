# 옷 한 벌 그림 실행 (프로젝트 맨 위에서): source art/전신/도구/kit3_run.sh; krun race plate DIR f-round-1-run ...   (한 번에 3장 이하)
export PYTHONIOENCODING=utf-8 PYTHONUTF8=1
krun(){
  kit=$1; mode=$2; D=$3; shift 3
  L=${D}로그; [ $mode = plate ] && O=${D}판원본 || O=${D}대조; mkdir -p "$L" "$O"; start=$(date +%s)
  for j in "$@"; do
    ( python art/전신/도구/kit3.py $kit $mode $j $D | codex exec --ephemeral -m gpt-6.1-terra -c model_reasoning_effort=medium -C "$PWD" --skip-git-repo-check -s workspace-write --color never -o "$L/$mode-$j-답.txt" - > "$L/$mode-$j-log.txt" 2>&1
      python art/전신/도구/pin_output.py "$L/$mode-$j-log.txt" "$O/$j.png" ) &
  done; wait
  echo "걸린 시간 $(( $(date +%s)-start ))초"
  for j in "$@"; do [ -f "$O/$j.png" ] && echo "있음 $j" || echo "없음 $j"; done
}
