# 캡처들을 순서대로 줄 세운 한 장 그림. 사용: python montage.py <폴더> <출력.png> [한 줄 개수] [폭]
import sys, os
from PIL import Image, ImageDraw, ImageFont
d, out = sys.argv[1], sys.argv[2]
cols = int(sys.argv[3]) if len(sys.argv) > 3 else 6
tw = int(sys.argv[4]) if len(sys.argv) > 4 else 300
files = sorted(f for f in os.listdir(d) if f.endswith('.png') and not f.startswith('여정'))
if len(sys.argv) > 5: files = [f for f in files if any(f.startswith(p) for p in sys.argv[5].split(','))]
ims = [Image.open(os.path.join(d, f)).convert('RGB') for f in files]
th = int(tw * 812 / 375); lab = 34
font = ImageFont.truetype('C:/Windows/Fonts/malgunbd.ttf', 17)
rows = (len(ims) + cols - 1) // cols
sheet = Image.new('RGB', (cols * (tw + 12) + 12, rows * (th + lab + 12) + 12), (235, 235, 235))
dr = ImageDraw.Draw(sheet)
for i, (f, im) in enumerate(zip(files, ims)):
    x = 12 + (i % cols) * (tw + 12); y = 12 + (i // cols) * (th + lab + 12)
    sheet.paste(im.resize((tw, th)), (x, y + lab))
    dr.text((x, y + 6), f[:-4][:22], fill=(20, 20, 20), font=font)
sheet.save(out)
print(out, sheet.size)
