"""Writes splats.ico (16-256 px): the SPLATS icon (app/ui/brand/icon.svg, lime) on the dark tile. Chrome draws each
size at its own size, so the small ones (taskbar, next to the clock) stay sharp. Needs Playwright and Chrome; the
.ico is committed, so the build does not need either.

    python3 launcher/make_icon.py [out.ico] [--chrome /usr/bin/google-chrome]
"""
import asyncio
import base64
import io
import os
import sys

from PIL import Image
from playwright.async_api import async_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ICON = os.path.join(HERE, "..", "app", "ui", "brand", "icon.svg")
SIZES = [16, 24, 32, 48, 64, 128, 256]


def page(size: int, svg: str) -> str:
    src = "data:image/svg+xml;base64," + base64.b64encode(svg.encode()).decode()
    return (f'<html><body style="margin:0;background:transparent">'
            f'<div style="width:{size}px;height:{size}px;border-radius:{size * 0.22}px;background:#120E18;'
            f'display:grid;place-items:center"><img src="{src}" style="width:{size * 0.8}px"></div></body></html>')


async def frames(chrome: str | None) -> list[Image.Image]:
    svg = open(ICON, encoding="utf-8").read()
    out = []
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=chrome, args=["--no-sandbox"])
        for s in SIZES:
            tab = await (await browser.new_context(viewport={"width": s, "height": s})).new_page()
            await tab.set_content(page(s, svg))
            await tab.wait_for_timeout(200)
            png = await tab.screenshot(omit_background=True, clip={"x": 0, "y": 0, "width": s, "height": s})
            out.append(Image.open(io.BytesIO(png)).convert("RGBA"))
            await tab.close()
        await browser.close()
    return out


if __name__ == "__main__":
    args = [a for a in sys.argv[1:]]
    chrome = None
    if "--chrome" in args:
        i = args.index("--chrome")
        chrome = args[i + 1]
        del args[i:i + 2]
    out = args[0] if args else os.path.join(HERE, "splats.ico")
    imgs = asyncio.run(frames(chrome))
    imgs[-1].save(out, sizes=[(s, s) for s in SIZES], append_images=imgs[:-1])
    print("wrote", out)
