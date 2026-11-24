# 처음 설정 "화면 스타일" 단계의 미리보기 그림(app/assets/ui/style-*.webp)을 점검 캡처에서 만든다.
# 쓰는 법: python tools/icons/style-previews.py <스포츠 캡처.png> <포근 캡처.png>
import sys
from PIL import Image
for style, path in zip(['sport', 'cozy'], sys.argv[1:3]):
    im = Image.open(path).convert('RGB')
    w = im.width
    im = im.crop((0, 0, w, int(w * 20 / 9))).resize((270, 600), Image.LANCZOS)
    im.save(f'app/assets/ui/style-{style}.webp', 'WEBP', quality=78, method=6)
    print(style, path)
