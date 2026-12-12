#!/usr/bin/env python3
"""Renders installer/art/art.html into the PNG images installer/splats.iss uses, at the sizes Inno Setup picks
from for 100 %, 150 % and 200 % display scaling. Run again after changing the logo or the art (needs Playwright
and Chrome); the PNGs are committed, so the build does not need either.

    python3 scripts/installer_art.py [--chrome /usr/bin/google-chrome]
"""
import asyncio
import pathlib
import sys

from playwright.async_api import async_playwright

ART = pathlib.Path(__file__).resolve().parent.parent / "installer" / "art"
# Background: aspect 497:360 (WizardBackImageFile). Side image: 164:314 (WizardImageFile). Small image: square.
SIZES = {
    "back": [(497, 360), (746, 540), (994, 720)],
    "side": [(202, 386), (336, 643), (430, 823)],
    "small": [(58, 58), (87, 87), (116, 116)],
}
SCALES = ["100", "150", "200"]


async def main() -> None:
    chrome = sys.argv[sys.argv.index("--chrome") + 1] if "--chrome" in sys.argv else None
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=chrome, args=["--no-sandbox"])
        for part, sizes in SIZES.items():
            for (w, h), scale in zip(sizes, SCALES):
                page = await (await browser.new_context(viewport={"width": w, "height": h})).new_page()
                await page.goto((ART / "art.html").as_uri() + f"?part={part}")
                await page.wait_for_timeout(400)
                out = ART / f"{part}-{scale}.png"
                await page.screenshot(path=str(out), omit_background=part == "small")
                print(f"{out.name} {w}x{h}")
                await page.close()
        await browser.close()


asyncio.run(main())
