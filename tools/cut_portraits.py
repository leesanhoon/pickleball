"""Cắt sheet 2x2 chân dung nhân vật (nền trắng) thành 4 ảnh webp nền trong.
python tools/cut_portraits.py design/raw/chars.png game/img/char  -> char-0.webp .. char-3.webp (TL, TR, BL, BR)
"""
import sys
from collections import deque
import numpy as np
from PIL import Image

src, prefix = sys.argv[1], sys.argv[2]
SIZE = int(sys.argv[3]) if len(sys.argv) > 3 and sys.argv[3].isdigit() else 320
im = Image.open(src).convert('RGBA')
W, H = im.size


def remove_bg(a, tol=24):
    h, w = a.shape[:2]
    white = a[:, :, :3].astype(int).min(axis=2) >= 255 - tol
    bg = np.zeros((h, w), bool)
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            if white[y, x]: bg[y, x] = True; q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if white[y, x] and not bg[y, x]: bg[y, x] = True; q.append((y, x))
    while q:
        y, x = q.popleft()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < h and 0 <= nx < w and not bg[ny, nx] and white[ny, nx]:
                bg[ny, nx] = True; q.append((ny, nx))
    a = a.copy()
    a[bg, 3] = 0
    # viền mềm: điểm gần trắng sát nền -> bán trong suốt
    edge = np.zeros_like(bg)
    edge[1:, :] |= bg[:-1, :]; edge[:-1, :] |= bg[1:, :]; edge[:, 1:] |= bg[:, :-1]; edge[:, :-1] |= bg[:, 1:]
    edge &= ~bg
    lum = a[:, :, :3].astype(int).min(axis=2)
    soft = edge & (lum > 200)
    a[soft, 3] = (255 - (lum[soft] - 200) * 4).clip(60, 255)
    return a


CELLS = [(0, 0, 1)] if '--one' in sys.argv else [(0, 0, 2), (1, 0, 2), (0, 1, 2), (1, 1, 2)]
for i, (cx, cy, n) in enumerate(CELLS):
    cell = np.array(im.crop((cx * W // n, cy * H // n, (cx + 1) * W // n, (cy + 1) * H // n)))
    a = remove_bg(cell)
    ys, xs = np.where(a[:, :, 3] > 0)
    x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
    side = max(x1 - x0, y1 - y0) + 16
    out = Image.new('RGBA', (side, side), (0, 0, 0, 0))
    # căn giữa ngang, đặt sát đáy (chân dung bị cắt ngang ngực)
    out.paste(Image.fromarray(a[y0:y1 + 1, x0:x1 + 1]), ((side - (x1 - x0)) // 2, side - (y1 - y0) - 1))
    out.resize((SIZE, SIZE), Image.LANCZOS).save(f'{prefix}-{i}.webp', quality=88)
    print(prefix, i, (x0, y0, x1, y1))
