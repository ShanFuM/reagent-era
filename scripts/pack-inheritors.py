"""Pack the eight generated transparent character images for the duel UI."""

from pathlib import Path

from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "artwork" / "inheritors"
OUTPUT = ROOT / "src" / "assets" / "chemists" / "inheritor-atlas.webp"
CHARACTERS = (
    "lavoisier", "boyle", "mendeleev", "avogadro",
    "faraday", "arrhenius", "sorensen", "curie",
)
CELL_WIDTH = 448
CELL_HEIGHT = 672


def character_frame(name):
    image = Image.open(SOURCE / f"{name}.png").convert("RGBA")
    # Compute the visible extent to normalize the boot baseline across the atlas.
    visible = image.getchannel("A").point(lambda alpha: 255 if alpha > 64 else 0)
    bbox = visible.getbbox()
    if bbox is None:
        raise ValueError(f"Empty character image: {name}")
    left, top, right, bottom = bbox
    crop = image.crop((max(0, left - 8), max(0, top - 8),
                       min(image.width, right + 8), min(image.height, bottom + 8)))
    crop.thumbnail((CELL_WIDTH - 20, CELL_HEIGHT - 24), Image.Resampling.LANCZOS)
    frame = Image.new("RGBA", (CELL_WIDTH, CELL_HEIGHT))
    frame.paste(crop, ((CELL_WIDTH - crop.width) // 2, CELL_HEIGHT - crop.height - 8))
    return frame


def main():
    atlas = Image.new("RGBA", (4 * CELL_WIDTH, 2 * CELL_HEIGHT))
    for index, name in enumerate(CHARACTERS):
        atlas.paste(character_frame(name), (index % 4 * CELL_WIDTH, index // 4 * CELL_HEIGHT))
    atlas.save(OUTPUT, "WEBP", quality=90, method=6, alpha_quality=100)
    print(f"{OUTPUT.name}: {atlas.width} × {atlas.height}, {OUTPUT.stat().st_size:,} bytes")


if __name__ == "__main__":
    main()
