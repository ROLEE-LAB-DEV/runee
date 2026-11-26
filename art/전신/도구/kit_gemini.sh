# 제미나이 모음표 검수: bash art/전신/도구/kit_gemini.sh <kit> <폴더 이름> "<옷 설명>" "<strip 열 설명>"
export PYTHONUTF8=1
kit=$1; d=$2; desc=$3; cols=$4; T=$(mktemp -d)
python art/전신/도구/kit_strip.py $T/strip.jpg 110 round-bob-3-stand f-slim-long-straight-2-run slim-side-part-5-stand f-round-ponytail-1-run m-2-stand w-4-run >/dev/null
n=1; for p in round-bob f-slim-long-straight slim-side-part f-round-ponytail; do cp art/전신/$d/모음표/$p.jpg $T/sheet$n.jpg; n=$((n+1)); done
P="이 폴더에 있는 그림 파일 다섯 개(strip.jpg, sheet1.jpg, sheet2.jpg, sheet3.jpg, sheet4.jpg)를 파일 읽기 도구로 하나씩 읽기만 하라. 파일을 고치거나 명령을 실행하지 마라. 그림은 러닝 게임 앱의 캐릭터 옷 그림이다. sheet1~4.jpg는 새 옷 '$desc'을 인물 네 명(남·여, 둥근 몸·마른 몸)에게 입힌 모음표다(위줄 서기 1~5단계, 아래줄 달리기 1~5단계, 1단계가 시작 몸이고 5단계가 가장 건강해진 몸). strip.jpg는 앱 크기(높이 110px)로 줄인 비교판이다: 열은 왼쪽부터 $cols. 이 앱의 이용자는 주 2~4회 퇴근 뒤·주말에 3~10km를 뛰는 20대 후반~30대 도시 직장인이고, 인증 그림을 인스타 스토리에 올려도 민망하지 않은 것이 기준이다. 이 사람의 눈으로 한국어로 답하라: 1) 110px에서 새 옷이 다른 옷과 윤곽으로 구별되는가 2) 성인으로 읽히는가, 1단계 몸도 정이 가는가 3) 목·턱 이음새, 틈, 손·소매 겹침, 몸 폭이 이상한 곳이 있으면 어느 파일 몇 단계 서기/달리기인지 4) 사고 싶은 옷인가, 고칠 점 3가지 이내. 짧게, 항목마다 2~3줄."
timeout 900 agy -p "$P" --model gemini-4-hydrogen-high --mode plan --add-dir "$(cygpath -w $T)" </dev/null > art/전신/$d/점검/제미나이.md 2>&1; echo "끝 $?"; cat art/전신/$d/점검/제미나이.md; rm -rf $T
