"""Link preview pictures (1200x630) for every page: web/dist/og/<page>.png.

Run by scripts/publish.sh after the site is built: reads web/dist/og/pages.json (written by
web/scripts/pages.mjs), draws one card per page in the posters' colours and removes the list.
Needs Pillow (requirements.txt). Fonts: the system's Arial (macOS) or DejaVu (Linux); if none is
found, Pillow's own font.

    .venv/bin/python scripts/og.py web/dist
"""
import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

W, H = 1200, 630
BRAND, BRAND_DARK, WHITE = (0x60, 0x01, 0xD2), (0x3B, 0x00, 0x86), (255, 255, 255)
LIME = (0xC6, 0xFF, 0x3D)
FONT_DIRS = ["/System/Library/Fonts/Supplemental", "/Library/Fonts", "/usr/share/fonts/truetype/dejavu"]
FONTS = {"bold": ["Arial Bold.ttf", "DejaVuSans-Bold.ttf"], "regular": ["Arial.ttf", "DejaVuSans.ttf"],
         "brand": ["Arial Bold Italic.ttf", "DejaVuSans-BoldOblique.ttf"]}


def font(kind: str, size: int) -> ImageFont.FreeTypeFont:
    for d in FONT_DIRS:
        for name in FONTS[kind]:
            if (Path(d) / name).exists():
                return ImageFont.truetype(str(Path(d) / name), size)
    return ImageFont.load_default(size)


def wrap(draw: ImageDraw.ImageDraw, text: str, f, width: int, max_lines: int) -> list[str]:
    lines, cur = [], ""
    for word in text.split():
        nxt = f"{cur} {word}".strip()
        if draw.textlength(nxt, font=f) <= width:
            cur = nxt
            continue
        lines.append(cur)
        cur = word
    if cur:
        lines.append(cur)
    if len(lines) > max_lines:
        lines = lines[:max_lines]
        while draw.textlength(lines[-1] + "…", font=f) > width and " " in lines[-1]:
            lines[-1] = lines[-1].rsplit(" ", 1)[0]
        lines[-1] += "…"
    return lines


def fitted(draw, text: str, kind: str, size: int, width: int, smallest: int):
    while size > smallest and draw.textlength(text, font=font(kind, size)) > width:
        size -= 2
    return font(kind, size)


def card(label: str, desc: str, league: str, special: bool) -> Image.Image:
    img = Image.new("RGB", (W, H))
    px = img.load()
    a, b = (BRAND, BRAND_DARK) if not special else ((0x7A, 0x00, 0xFF), (0x2A, 0x00, 0x6B))
    for y in range(H):                               # diagonal gradient, as the posters' header
        for x in range(0, W, 4):
            t = min(1, (x / W) * 0.6 + (y / H) * 0.4)
            c = tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))
            for dx in range(4):
                px[x + dx, y] = c
    rings = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    rd = ImageDraw.Draw(rings)
    for r, alpha in ((330, 26), (220, 20)):
        rd.ellipse((1060 - r, 90 - r, 1060 + r, 90 + r), outline=(255, 255, 255, alpha), width=46)
    img.paste(rings, (0, 0), rings)

    d = ImageDraw.Draw(img)
    M = 72
    d.text((M, 64), "takasmasası", font=font("brand", 40), fill=WHITE)
    if league:
        d.text((M, 122), league, font=fitted(d, league, "bold", 28, W - 2 * M, 18), fill=(225, 214, 255))
    if label:
        f = fitted(d, label, "bold", 104, W - 2 * M, 56)
        d.text((M, 250), label, font=f, fill=WHITE)
        y = 250 + f.size + 34
    else:
        y = 250
    body = font("regular", 34)
    for line in wrap(d, desc, body, W - 2 * M, 3):
        d.text((M, y), line, font=body, fill=(240, 234, 255))
        y += 46
    d.rounded_rectangle((M, H - 92, M + 300, H - 52), radius=20, fill=(122, 64, 222))
    d.text((M + 20, H - 84), "Fantasy Basketbol", font=font("bold", 24), fill=LIME if special else WHITE)
    return img


def main(dist: Path):
    meta_file = dist / "og" / "pages.json"
    meta = json.loads(meta_file.read_text(encoding="utf-8"))
    league = meta.get("league", "")
    for p in meta["pages"]:
        if p["id"] == "home":
            img = card("Takas Masası", p.get("desc") or "Takas analizi, puan durumu, playoff, draft ve transferler. Saf istatistik.", league, False)
        else:
            img = card(p["label"], p.get("desc", ""), league, p["id"] == "wrapped")
        img.save(dist / "og" / f"{p['id']}.png", optimize=True)
    meta_file.unlink()
    print(f"og: {len(meta['pages'])} önizleme görseli")


if __name__ == "__main__":
    main(Path(sys.argv[1] if len(sys.argv) > 1 else "web/dist"))
