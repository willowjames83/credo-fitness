# Split the ink into: shared lines, pose A limbs (level arms, standing legs), pose B limbs
# (raised arms, spread legs). Limb regions are thick bands; where A and B overlap, it's shared.
import sys, json, numpy as np
from PIL import Image, ImageDraw, ImageFilter
ink = Image.open(sys.argv[1]); out = sys.argv[2]; spec = json.load(open(sys.argv[3]))
W, H = ink.size
def region(items):
    m = Image.new("L", (W, H), 0); d = ImageDraw.Draw(m)
    for it in items:
        if it[0] == "line":
            _, x0, y0, x1, y1, w = it; d.line((x0, y0, x1, y1), fill=255, width=w)
            for (x, y) in ((x0, y0), (x1, y1)): d.ellipse((x - w/2, y - w/2, x + w/2, y + w/2), fill=255)
        else:
            _, x, y, r = it; d.ellipse((x - r, y - r, x + r, y + r), fill=255)
    return np.asarray(m.filter(ImageFilter.GaussianBlur(4))).astype(np.float32) / 255
A = region(spec["A"]); B = region(spec["B"])
# The square and circle stay shared even where a limb band crosses them.
fm = Image.new("L", (W, H), 0); fd = ImageDraw.Draw(fm)
x0, y0, x1, y1 = spec["frame"]["square"]; fd.rectangle((x0, y0, x1, y1), outline=255, width=1)
fm = fm.filter(ImageFilter.MaxFilter(15))
cx, cy, r = spec["frame"]["circle"]; ring = Image.new("L", (W, H), 0); rd = ImageDraw.Draw(ring)
rd.ellipse((cx - r, cy - r, cx + r, cy + r), outline=255, width=26)
frame = np.maximum(np.asarray(fm), np.asarray(ring.filter(ImageFilter.GaussianBlur(2)))).astype(np.float32) / 255
A = A * (1 - frame); B = B * (1 - frame)
a_only = np.clip(A - B, 0, 1); b_only = np.clip(B - A, 0, 1)
I = np.asarray(ink).astype(np.float32) / 255
# Between the two blocks of notes, nothing lies outside the circle but stains: clear them.
yy, xx = np.mgrid[0:H, 0:W]
y_lo, y_hi = spec["frame"]["clear_rows"]
outside = (np.hypot(xx - cx, yy - cy) > r + 22) & (yy > y_lo) & (yy < y_hi)
I = I * ~outside
# The sheet's own torn edge is paper, not drawing.
m = spec["frame"].get("edge", 0)
if m: I[:m] = 0; I[-m:] = 0; I[:, :m] = 0; I[:, -m:] = 0
layers = {"base": I * (1 - np.maximum(a_only, b_only)), "a": I * a_only, "b": I * b_only}
for k, v in layers.items(): Image.fromarray((np.clip(v, 0, 1) * 255).astype(np.uint8)).save(f"{out}-{k}.png")
# Check image: shared grey, pose A blue, pose B red, on white.
vis = np.ones((H, W, 3), np.float32)
for v, col in ((layers["base"], (0.25, 0.25, 0.25)), (layers["a"], (0.1, 0.35, 0.9)), (layers["b"], (0.9, 0.2, 0.1))):
    for c in range(3): vis[..., c] -= v * (1 - col[c])
Image.fromarray((np.clip(vis, 0, 1) * 255).astype(np.uint8)).resize((W // 2, H // 2)).save(f"{out}-check.png")
