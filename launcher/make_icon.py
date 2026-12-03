"""Draws the SPLATS drop icon (lime on dark) and writes splats.ico (16-256 px)."""
from PIL import Image, ImageDraw

def frame(size: int) -> Image.Image:
    s = 4  # supersampling
    W = size * s
    im = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([0, 0, W - 1, W - 1], radius=int(W * 0.22), fill=(18, 14, 24, 255))
    cx, top, r = W / 2, W * 0.14, W * 0.27
    cy = W * 0.62
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(214, 245, 61, 255))
    d.polygon([(cx, top), (cx - r * 0.93, cy - r * 0.35), (cx + r * 0.93, cy - r * 0.35)], fill=(214, 245, 61, 255))
    hl = r * 0.17
    hx, hy = cx - r * 0.45, cy - r * 0.3
    d.ellipse([hx - hl, hy - hl, hx + hl, hy + hl], fill=(255, 255, 255, 200))
    return im.resize((size, size), Image.LANCZOS)

if __name__ == "__main__":
    import sys, os
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), "splats.ico")
    big = frame(256)
    big.save(out, sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
    print("wrote", out)
