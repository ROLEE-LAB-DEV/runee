"""Prepare the local runee assets with Pillow, NumPy, and optional ffprobe."""
from io import BytesIO
from pathlib import Path
import json
import shutil
import subprocess

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps

APP = Path(__file__).resolve().parents[1]
REPO = APP.parents[1]
ASSETS = APP / "assets"
IMAGES = {
    "char-stage1.png": "art/성장시안/가-1.png",
    "char-stage3.png": "art/성장시안/가-3.png",
    "char-stage5.png": "art/성장시안/가-5.png",
    "rival-1.png": "art/견본세트/02-남성30대-a.png",
    "rival-2.png": "art/견본세트/01-여성20대-a.png",
    "rival-3.png": "art/견본세트/03-여성30대-a.png",
    "rival-4.png": "art/견본세트/04-남성40대-a.png",
    "item-shoe.png": "art/시안2/제품-신발.png",
    "item-jacket.png": "art/시안2/제품-바람막이.png",
    "item-shoe-logo.png": "art/실착시험/제품-신발-로고.png",
    "cert-story.png": "tools/card/견본/E5-character-a-story.png",
    "cert-feed.png": "tools/card/견본/E5-character-a-feed.png",
    "cert-sticker.png": "tools/card/견본/E5-character-sticker.png",
}


def remove_bg(image):
    rgba = image.convert("RGBA")
    alpha = rgba.getchannel("A")
    if alpha.getextrema()[0] < 255:
        return rgba.crop(alpha.getbbox() or (0, 0, rgba.width, rgba.height))

    rgb = np.asarray(rgba.convert("RGB"), dtype=np.float32)
    edge = np.concatenate((rgb[:, :12], rgb[:, -12:]), axis=1)
    background = np.median(edge, axis=1, keepdims=True)
    distance = np.abs(rgb - background).max(axis=2)
    neutral = np.ptp(np.median(background, axis=0)) < 15

    if neutral:
        # Match the background's shade closely to preserve white shoe details.
        matches = distance <= 11
    else:
        brightness = np.sum(rgb * background, axis=2) / np.maximum(
            np.sum(background ** 2, axis=2), 1
        )
        residual = np.abs(rgb - brightness[..., None] * background).max(axis=2)
        bottom = np.arange(rgba.height)[:, None] > rgba.height * 0.88
        soft_shadow = bottom & (brightness >= 0.7) & (brightness <= 1.03) & (residual <= 5)
        matches = (distance <= 15) | soft_shadow

    mask = Image.fromarray(matches.astype(np.uint8) * 255)
    half = mask.resize((mask.width // 2, mask.height // 2), Image.Resampling.NEAREST)
    # Narrow passages into similarly colored details disappear before the flood.
    narrow = half.filter(ImageFilter.MinFilter(7))
    filled = Image.new("L", (narrow.width + 2, narrow.height + 2), 255)
    filled.paste(narrow, (1, 1))
    ImageDraw.floodfill(filled, (0, 0), 128)
    outside = filled.crop((1, 1, narrow.width + 1, narrow.height + 1)).point(
        lambda value: 255 if value == 128 else 0
    )
    outside = outside.filter(ImageFilter.MaxFilter(9)).resize(mask.size, Image.Resampling.NEAREST)
    outside = ImageChops.multiply(outside, mask)
    if not neutral:
        # Clear wide, peach-colored gaps enclosed by a character's arm.
        tight = Image.fromarray((distance <= 12).astype(np.uint8) * 255)
        islands = tight.filter(ImageFilter.MinFilter(17)).filter(ImageFilter.MaxFilter(19))
        outside = ImageChops.lighter(outside, ImageChops.multiply(islands, tight))
    alpha = ImageChops.invert(outside)
    if not alpha.getbbox():
        raise ValueError("배경을 지운 뒤 남은 그림이 없습니다")
    alpha = alpha.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.7))
    alpha = alpha.point(lambda value: 0 if value <= 12 else value)
    rgba.putalpha(alpha)
    return rgba.crop(alpha.getbbox())


def resize_width(image, width):
    height = max(1, round(image.height * width / image.width))
    return image.resize((width, height), Image.Resampling.LANCZOS)


def save_png(image, target, compact):
    buffer = BytesIO()
    image.save(buffer, format="PNG", optimize=True)
    if compact:
        for bits in (7, 6, 5):
            if buffer.tell() <= 325 * 1024:
                break
            # Reduce color depth while preserving the original silhouette alpha.
            reduced = ImageOps.posterize(image.convert("RGB"), bits)
            reduced.putalpha(image.getchannel("A"))
            buffer = BytesIO()
            reduced.save(buffer, format="PNG", optimize=True)
    target.write_bytes(buffer.getvalue())


def prepare_image(source, target):
    name = target.name
    with Image.open(source) as image:
        if name.startswith("cert-"):
            if image.mode == "P":
                image = image.convert("RGBA" if "transparency" in image.info else "RGB")
            result = resize_width(image, 540)
        else:
            cutout = remove_bg(image)
            if name.startswith("item-"):
                cutout.thumbnail((300, 300), Image.Resampling.LANCZOS)
                result = Image.new("RGBA", (320, 320))
                result.paste(cutout, ((320 - cutout.width) // 2, (320 - cutout.height) // 2))
            else:
                result = resize_width(cutout, 480)
        save_png(result, target, compact=not name.startswith("cert-"))
    print(f"그림 {name}: {result.width}×{result.height}, {target.stat().st_size / 1024:.0f} KiB")


def video_width(path):
    if path.suffix.lower() == ".gif":
        with Image.open(path) as image:
            return image.width
    probe = shutil.which("ffprobe") or Path("C:/ffmpeg/bin/ffprobe.exe")
    # The standalone Windows probe can fail to open paths containing Hangul.
    with path.open("rb") as source:
        result = subprocess.run(
            [str(probe), "-v", "error", "-select_streams", "v:0",
             "-show_entries", "stream=width", "-of", "json", "-i", "pipe:0"],
            stdin=source, capture_output=True, check=True,
        )
    return json.loads(result.stdout)["streams"][0]["width"]


def prepare_videos():
    found = False
    copies = {}
    for folder in (REPO / "tools/minimap", REPO / "tools/card/견본"):
        for path in sorted(folder.rglob("*")):
            if not path.is_file() or path.suffix.lower() not in {".mp4", ".gif", ".webm"}:
                continue
            found = True
            relative = path.relative_to(REPO).as_posix()
            try:
                width = video_width(path)
                if width <= 540:
                    count = copies.get(path.name, 0) + 1
                    copies[path.name] = count
                    filename = path.name if count == 1 else f"{path.stem}-{count}{path.suffix}"
                    target = ASSETS / filename
                    shutil.copyfile(path, target)
                    print(f"영상 복사 {relative} → {target.name}: 폭 {width}")
                else:
                    print(f"영상 제외 {relative}: 폭 {width}")
            except (OSError, subprocess.SubprocessError, ValueError, KeyError, IndexError) as error:
                print(f"영상 오류 {relative}: {error}")
    if not found:
        print("영상 없음")


def main():
    ASSETS.mkdir(exist_ok=True)
    for filename, relative in IMAGES.items():
        source = REPO / relative
        if not source.is_file():
            print(f"원본 없음 {filename}: {relative}")
            continue
        try:
            prepare_image(source, ASSETS / filename)
        except (OSError, ValueError) as error:
            print(f"그림 오류 {filename}: {error}")
    prepare_videos()


if __name__ == "__main__":
    main()
