# 움직임 컷 칸 그림 (프로젝트 맨 위에서): bash art/캐릭터만들기/동작시험/로그/run_sheets.sh round-1-run slim-1-run ...  (한 번에 3개 이하)
export PYTHONIOENCODING=utf-8 PYTHONUTF8=1
D=art/캐릭터만들기/동작시험; mkdir -p $D/칸
start=$(date +%s)
for b in "$@"; do
 ( python $D/로그/make_prompts.py body $D/칸/$b.png $b | codex exec --ephemeral -p write -m gpt-6.1-terra -c model_reasoning_effort=medium -C "$PWD" --skip-git-repo-check -s workspace-write --color never -o "$D/로그/$b-답.txt" - > "$D/로그/$b-log.txt" 2>&1 ) &
done; wait; echo "걸린 시간 $(( $(date +%s)-start ))초"
for b in "$@"; do
 if [ ! -f $D/칸/$b.png ] || [ $(( $(date +%s) - $(stat -c %Y $D/칸/$b.png) )) -gt 1800 ]; then
  sid=$(grep -o 'session id: [^ ]*' $D/로그/$b-log.txt | head -1 | cut -d' ' -f3)
  src=$(ls -t ~/.codex/generated_images/$sid/*.png 2>/dev/null | head -1)
  if [ -n "$src" ]; then cp "$src" $D/칸/$b.png; echo "복사 $b"; else echo "실패 $b"; fi
 else echo "저장됨 $b"; fi
done
