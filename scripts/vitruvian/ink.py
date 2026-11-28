# Lift the ink off Leonardo's paper: alpha = how much darker a pixel is than the local paper.
import sys, numpy as np
from PIL import Image, ImageFilter
src, out = sys.argv[1], sys.argv[2]
im = Image.open(src).convert("RGB")
x0, y0, x1, y1 = map(int, sys.argv[3].split(","))
im = im.crop((x0, y0, x1, y1))
rgb = np.asarray(im).astype(np.float32) / 255
# Brown ink vs yellow paper separates best on blue+green; use a weighted lightness.
L = 0.15 * rgb[..., 0] + 0.55 * rgb[..., 1] + 0.30 * rgb[..., 2]
Li = Image.fromarray((L * 255).astype(np.uint8))
paper = Li.filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.GaussianBlur(18))
P = np.asarray(paper).astype(np.float32) / 255
ink = np.clip((P - L) / np.maximum(P, 0.2), 0, 1)
lo, hi = float(sys.argv[4]), float(sys.argv[5])
a = np.clip((ink - lo) / (hi - lo), 0, 1) ** 0.85
A = Image.fromarray((a * 255).astype(np.uint8))
# Paper grain is isolated specks; a median removes them and keeps lines.
A = A.filter(ImageFilter.MedianFilter(int(sys.argv[6]) if len(sys.argv) > 6 else 3))
# Keep only pen lines: a speck vanishes under a small blur, a line keeps its weight. Pixels
# whose blurred neighbourhood is faint are paper grain or stains and are cleared.
keep = np.asarray(A.filter(ImageFilter.GaussianBlur(1.6))).astype(np.float32) / 255
keep = Image.fromarray(((keep > float(sys.argv[7]) if len(sys.argv) > 7 else keep > 0.22) * 255).astype(np.uint8))
keep = np.asarray(keep.filter(ImageFilter.MaxFilter(3))).astype(np.float32) / 255
A = Image.fromarray((np.asarray(A).astype(np.float32) * keep).astype(np.uint8))
A.save(out)
print(A.size, "mean alpha", round(float(a.mean()), 4))
