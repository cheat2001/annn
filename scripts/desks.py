"""Draws the table tops and the paper grain in public/desk. They are made here, from noise,
so they belong to ANNN. The results are in the repository; run this only to change them:

    python3 scripts/desks.py        (needs numpy and Pillow)
"""

from pathlib import Path

import numpy as np
from PIL import Image

OUT = Path(__file__).parent.parent / "public/desk"
W, H = 2400, 1500


def noise(rng, width, height, across, down):
    """Smooth noise with about `across` by `down` bumps."""
    small = rng.random((max(2, int(down)) + 1, max(2, int(across)) + 1)).astype(np.float32)
    image = Image.fromarray(small, mode="F").resize((width, height), Image.BICUBIC)
    return np.asarray(image)


def layered(rng, across, down, octaves=4):
    total, weight = np.zeros((H, W), np.float32), 0.0
    for i in range(octaves):
        total += noise(rng, W, H, across * 2**i, down * 2**i) / 2**i
        weight += 1 / 2**i
    return total / weight


def wood(seed, dark, light, planks, contrast):
    rng = np.random.default_rng(seed)
    out = np.zeros((H, W, 3), np.float32)
    dark, light = np.array(dark, np.float32), np.array(light, np.float32)
    edges = np.linspace(0, H, planks + 1).astype(int)
    y = np.arange(H, dtype=np.float32)[:, None]
    for top, bottom in zip(edges, edges[1:]):
        # Growth rings, seen where a board cuts through them at a shallow angle.
        bend = layered(rng, 2, 3, 3) * 4.5 + layered(rng, 5, 9, 2) * 0.9
        rings = 0.5 + 0.5 * np.sin((y / H * planks * 5 + bend) * 2 * np.pi * 0.55)
        # Fine pores run along the board.
        fibre = noise(rng, W, H, 26, 420) * 0.5 + noise(rng, W, H, 90, 1300) * 0.5
        tone = 0.42 * rings + 0.38 * fibre + 0.2 * layered(rng, 3, 4, 2)
        tone = 0.5 + (tone - tone.mean()) * contrast + (rng.random() - 0.5) * 0.16
        color = dark + (light - dark) * np.clip(tone, 0, 1)[..., None]
        out[top:bottom] = color[top:bottom]
        # The narrow gap between two boards, and the light catching its lower edge.
        for offset, amount in ((0, 0.5), (1, 0.62), (2, 0.86), (3, 1.05)):
            if top > 0 and top + offset < H:
                out[top + offset] *= amount
    return out


def linen(seed, base):
    rng = np.random.default_rng(seed)
    x, y = np.arange(W)[None, :], np.arange(H)[:, None]
    warp = 0.5 + 0.5 * np.sin(x * 2 * np.pi / 4)
    weft = 0.5 + 0.5 * np.sin(y * 2 * np.pi / 4)
    over = ((x // 4 + y // 4) % 2).astype(np.float32)
    weave = over * warp + (1 - over) * weft
    # Threads are never even.
    slub = noise(rng, W, H, 400, 14) * 0.5 + noise(rng, W, H, 14, 250) * 0.5
    folds = layered(rng, 3, 2, 2)
    tone = 0.84 + 0.12 * weave + 0.16 * (slub - 0.5) + 0.12 * (folds - 0.5)
    return np.array(base, np.float32) * tone[..., None]


def save(name, pixels):
    rng = np.random.default_rng(1)
    # A little grain hides the steps between close colours.
    pixels = pixels + rng.normal(0, 1.6, pixels.shape[:2])[..., None]
    image = Image.fromarray(np.clip(pixels, 0, 255).astype(np.uint8))
    image.save(OUT / f"{name}.jpg", quality=74, optimize=True, progressive=True)


def grain():
    """Specks of shade that repeat without a seam. Never darker than GRAIN_DEPTH in lighting.ts."""
    size, rng = 256, np.random.default_rng(5)
    field = np.zeros((size, size))
    for blur, weight in ((0.8, 0.45), (2.2, 0.55)):
        freq = np.fft.fftfreq(size)
        mask = np.exp(-2 * (np.pi * blur) ** 2 * (freq[:, None] ** 2 + freq[None, :] ** 2))
        layer = np.fft.ifft2(np.fft.fft2(rng.normal(size=(size, size))) * mask).real
        field += weight * layer / layer.std()
    shade = np.clip(0.5 + field / field.std() * 0.22, 0, 1) * 0.04
    pixels = np.zeros((size, size, 4), np.uint8)
    pixels[..., 3] = np.round(shade * 255)
    Image.fromarray(pixels).save(OUT / "grain.png", optimize=True)


OUT.mkdir(parents=True, exist_ok=True)
save("oak", wood(11, (142, 98, 58), (198, 153, 103), 5, 0.9))
save("walnut", wood(23, (52, 33, 22), (108, 73, 48), 4, 1))
save("linen", linen(31, (198, 190, 174)))
grain()
