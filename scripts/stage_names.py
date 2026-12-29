# Draws the names of the maps in a free font and keeps them as columns of ink (app/ui/names/stages.json), for app/ui/js/vision/stage_name.js. Run by hand when a map is added:
#   python3 scripts/stage_names.py names.json latin.ttf cjk.ttc
# names.json: { "<number of the map>": { "<language>": "<its name>" } }. The fonts used: Roboto (condensed, black) and Noto Sans CJK (black), both under the SIL Open Font License.
import json
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

CAP, TOP, BOTTOM, GAP, COL, ROW = 26, 8, 10, 9, 2, 4
H = TOP + CAP + BOTTOM
DIGITS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"


def latin(path):
    """The condensed black cut, at the size where its capitals are as tall as the game's."""
    for size in range(16, 80):
        font = ImageFont.truetype(path, size)
        want = {"Weight": 900, "Width": 75}
        font.set_variation_by_axes([want.get(a["name"].decode() if isinstance(a["name"], bytes) else a["name"], a["default"]) for a in font.get_variation_axes()])
        if -font.getbbox("H", anchor="ls")[1] >= CAP:
            return font
    raise SystemExit("no size fits")


def draw(name, font):
    out = []
    for word in name.split(" "):
        box = font.getbbox(word, anchor="ls")
        image = Image.new("L", (box[2] - box[0] + 4, H), 0)
        ImageDraw.Draw(image).text((2 - box[0], TOP + CAP), word, font=font, fill=255, anchor="ls")
        ink = (np.array(image) > 120).astype(float)
        at = np.where(ink.max(0) > 0)[0]
        if out:
            out.append(np.zeros((H, GAP)))
        out.append(ink[:, at[0]:at[-1] + 1])
    return np.hstack(out)


def keep(ink):
    n = ink.shape[1] // COL
    levels = np.rint(ink[:, :n * COL].reshape(H // ROW, ROW, n, COL).mean((1, 3)) * 3).astype(int).T
    text = []
    for column in levels:
        bits = 0
        for level in column:
            bits = bits * 4 + int(level)
        text.append("".join(DIGITS[(bits >> shift) & 63] for shift in (18, 12, 6, 0)))
    return "".join(text)


if __name__ == "__main__":
    names, fonts = json.load(open(sys.argv[1], encoding="utf8")), (latin(sys.argv[2]), ImageFont.truetype(sys.argv[3], 30))
    print(json.dumps({no: sorted({keep(draw(name, fonts[lang[:2] in ("ja", "ko", "zh")])) for lang, name in by.items()}) for no, by in names.items()}, separators=(",", ":")))
