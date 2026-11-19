"""Prepare the 256 px item illustrations for the prototype."""

import sys

sys.dont_write_bytecode = True

import numpy as np
from PIL import Image, ImageOps

from prep_assets import ASSETS, REPO, remove_bg, save_png


SOURCE = REPO / "art" / "아이템"
FILES = {
    **{f"item-shoe-{i}": f"신발-{i}" for i in range(1, 6)},
    **{f"item-top-{i}": f"상의-{i}" for i in range(1, 6)},
    "item-acc-visor": "액세서리-모자",
    "item-acc-glasses": "액세서리-선글라스",
    "item-acc-watch": "액세서리-시계",
    "item-acc-band": "액세서리-헤어밴드",
    "item-acc-belt": "액세서리-러닝벨트",
    "medal-5km": "훈장-5km",
    "medal-10km": "훈장-10km",
    "medal-half": "훈장-하프",
    "medal-full": "훈장-풀",
    "medal-100day": "훈장-100일",
    "medal-win": "훈장-우승",
    "tattoo-wing": "문신-날개",
    "tattoo-wave": "문신-물결",
    "tattoo-bolt": "문신-번개",
    "tattoo-mountain": "문신-산",
    "pet-dog": "펫-강아지",
    "pet-cat": "펫-고양이",
    "pet-turtle": "펫-거북이",
    "pet-rabbit": "펫-토끼",
    "pet-bird": "펫-작은새",
    "pet-fox": "펫-상상속생물",
}


def prepare(source):
    image = source.convert("RGBA")
    rgb = np.asarray(image.convert("RGB"), dtype=np.int16)
    edges = np.concatenate((rgb[0], rgb[-1], rgb[:, 0], rgb[:, -1]))
    distance = np.abs(edges - np.median(edges, axis=0)).max(axis=1)
    if image.getchannel("A").getextrema()[0] < 255 or np.percentile(distance, 95) <= 11:
        cutout = remove_bg(image)
        cutout.thumbnail((236, 236), Image.Resampling.LANCZOS)
        result = Image.new("RGBA", (256, 256))
        result.paste(cutout, ((256 - cutout.width) // 2, (256 - cutout.height) // 2))
        return result
    return ImageOps.pad(image, (256, 256), Image.Resampling.LANCZOS)


if __name__ == "__main__":
    for target, source in FILES.items():
        with Image.open(SOURCE / f"{source}.png") as image:
            save_png(prepare(image), ASSETS / f"{target}.png", compact=True)
