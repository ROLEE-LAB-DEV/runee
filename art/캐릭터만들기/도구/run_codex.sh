run () 
{ 
    E=art/캐릭터만들기/실험;
    L=$E/로그;
    start=$(date +%s);
    for n in "$@";
    do
        ( { 
            echo "아래 지시를 수행해라. 공통 규칙:";
            cat briefs/codex-캐릭터-공통.md;
            echo;
            echo "---";
            cat briefs/codex-캐릭터-$n.md
        } | codex exec --ephemeral -p write --skip-git-repo-check -s workspace-write --color never -o $L/$n-답.txt - > $L/$n-log.txt 2>&1 ) &
    done;
    wait;
    echo "걸린 시간 $(( $(date +%s)-start ))초";
    for n in "$@";
    do
        grep -o "f-[a-z0-9-]*\.png[^—]*— [^\n]*" $L/$n-답.txt | cut -c1-110;
        grep -c "generated_images" $L/$n-답.txt;
    done
}
