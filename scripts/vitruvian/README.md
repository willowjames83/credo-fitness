# Vitruvian Man hero layers

`public/marketing/vitruvian-{base,a,b}.webp` are alpha masks of Leonardo da Vinci's Vitruvian
Man (c. 1490), made from Luc Viatour's public-domain photograph on Wikimedia Commons
(`Da_Vinci_Vitruve_Luc_Viatour.jpg`, photo www.lucnix.be; the photographer asks for credit).
`src/components/marketing/vitruvian.tsx` paints them in the theme's ink colour and animates them.

- `base`: everything both poses share (frame, head, torso, notes).
- `a`: arms level and feet together (the square).
- `b`: arms raised and legs spread (the circle).

To rebuild (Python 3 with numpy and Pillow), from the repo root:

```bash
curl -A "credo-asset-fetch" -o /tmp/vit.jpg "https://upload.wikimedia.org/wikipedia/commons/thumb/2/22/Da_Vinci_Vitruve_Luc_Viatour.jpg/1280px-Da_Vinci_Vitruve_Luc_Viatour.jpg"
python3 scripts/vitruvian/ink.py /tmp/vit.jpg /tmp/vit-ink.png 44,24,1244,1712 0.27 0.62 3 0.2
python3 scripts/vitruvian/split.py /tmp/vit-ink.png /tmp/vit-layer scripts/vitruvian/spec.json
python3 scripts/vitruvian/export.py /tmp/vit-layer public/marketing
```

`spec.json` holds the limb bands for each pose and the measured square and circle (in pixels
of the 1200 x 1688 crop). `split.py` also writes `<prefix>-check.png`: shared lines grey,
pose a blue, pose b red.
