# 앱에 넣은 글꼴 (2026-11-30, 인증 공유 다시 만들기)

인증 그림이 폰마다 다른 기본 글꼴로 그려지지 않게, 공유 그림에 쓰는 한글 글꼴 두 개를 앱에 넣는다.

| 파일 | 원본 | 줄인 방법 | 크기 |
|---|---|---|---|
| `NotoSansKR-runee.ttf` | Noto Sans KR (가변) | 한글 2,350자(KS X 1001) + 영문·숫자·기호만 남김, 굵기 400~900 가변 | 약 802KB |
| `NotoSerifKR-600-runee.ttf` | Noto Serif KR (가변) | 같은 글자만 남기고 굵기 600 하나로 고정 | 약 1,441KB |

- 허가: 두 글꼴 모두 SIL Open Font License 1.1(무료, 앱에 넣고 줄여 써도 됨, 글꼴만 따로 팔면 안 됨). 저작권 Google LLC 외.
- **출시 전 할 일**: OFL 1.1 원문(`OFL.txt`)을 공식 배포처(https://openfontlicense.org 또는 Google Fonts의 글꼴 묶음)에서 받아 이 폴더에 함께 넣고, 앱 설정의 오픈소스 고지에 두 글꼴을 적는다.
- 다시 만드는 법: 이 PC의 `C:\Windows\Fonts\NotoSansKR-VF.ttf`, `NotoSerifKR-VF.ttf`를 `python -m fontTools.subset`(한글 2,350자 + 기본 기호)로 자른 뒤 `fontTools.varLib.instancer`로 굵기 범위를 정했다.
- 2,350자에 없는 글자(예: 똠·햏 같은 드문 글자)를 한마디에 쓰면 그 글자만 기기 글꼴로 그려진다.
