"""Export the carnival key visual from a single scene and separate type layers."""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageOps
from psd_tools import PSDImage

ROOT = Path(__file__).resolve().parents[1]
SIZE = (2560, 1440)
FONTS = Path("C:/Windows/Fonts")
OUTPUT = ROOT / "submit" / "嘉年华提交"


def font(filename, size):
    return ImageFont.truetype(str(FONTS / filename), size)


def type_layer():
    layer = Image.new("RGBA", SIZE)
    return layer, ImageDraw.Draw(layer)


def main():
    scene = Image.open(ROOT / "artwork/carnival/rift-scene.png").convert("RGB")
    scene = ImageOps.fit(scene, SIZE, Image.Resampling.LANCZOS).convert("RGBA")

    event, draw = type_layer()
    draw.text((150, 154), "2026 波克 AI 游戏创作大赛",
              font=font("msyh.ttc", 29), fill="#c2c3bf", anchor="lt")
    draw.line((153, 293, 200, 293), fill="#c59d6c", width=3)
    face = font("bahnschrift.ttf", 42)
    x = 225.0
    for letter in "REAGENT ERA":
        draw.text((round(x), 271), letter, font=face, fill="#ddbb8f", anchor="lt")
        x += face.getlength(letter) + 12

    title, draw = type_layer()
    draw.text((145, 373), "试剂纪元", font=font("msyhbd.ttc", 220), fill="#ece8df",
              anchor="lt", stroke_width=1, stroke_fill="#ece8df")

    story, draw = type_layer()
    draw.text((158, 692), "选试剂，配方程，以反应决胜。",
              font=font("msyh.ttc", 50), fill="#e2ded5", anchor="lt")
    copy = font("msyh.ttc", 34)
    draw.text((158, 865), "雾封住了元素裂谷，怪物盘踞在通往深处的路上。",
              font=copy, fill="#e0ded7", anchor="lt")
    draw.text((158, 931), "身为最后一位配方师，你只能用手边的试剂闯出一条路。",
              font=copy, fill="#e0ded7", anchor="lt")

    credit, draw = type_layer()
    draw.line((158, 1244, 775, 1244), fill="#a88a65", width=2)
    draw.text((158, 1304), "制作团队  化出界限",
              font=font("msyh.ttc", 28), fill="#c0c2bf", anchor="ls")
    draw.line((479, 1273, 479, 1310), fill="#a88a65", width=2)
    draw.text((530, 1304), "张峻搏 / 邹梓轩",
              font=font("msyhbd.ttc", 31), fill="#ffffff", anchor="ls")

    layers = [
        ("01 Rift and Formulator", scene),
        ("02 Event and English title", event),
        ("03 Chinese title", title),
        ("04 Tagline and story", story),
        ("05 Team and credits", credit),
    ]

    OUTPUT.mkdir(parents=True, exist_ok=True)
    flat = Image.new("RGBA", SIZE)
    psd = PSDImage.new("RGB", SIZE)
    for name, layer in layers:
        flat = Image.alpha_composite(flat, layer)
        box = layer.getbbox()
        psd.create_pixel_layer(layer.crop(box), name=name, left=box[0], top=box[1])
    flat.convert("RGB").save(OUTPUT / "试剂纪元-KV.png", optimize=True)
    psd.save(OUTPUT / "试剂纪元-KV.psd")


if __name__ == "__main__":
    main()
