# Export each layer as a white RGBA WebP whose alpha is the ink, for use as a CSS mask.
import sys
from PIL import Image
prefix, outdir = sys.argv[1], sys.argv[2]
for k in ("base", "a", "b"):
    a = Image.open(f"{prefix}-{k}.png")
    a = a.point(lambda v: 0 if v < 30 else v).resize((800, 1125), Image.LANCZOS)
    rgba = Image.merge("RGBA", (Image.new("L", a.size, 255),) * 3 + (a,))
    rgba.save(f"{outdir}/vitruvian-{k}.webp", quality=80, alpha_quality=60, method=6)
