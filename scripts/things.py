"""Draws the things that lie on the table in public/desk: a lamp, a candle, a cup and a pencil,
seen from above. Each is a small landscape of heights, lit from the top left; the app flips the
picture so that its shadow falls away from the reader's own light. Run only to change them:

    python3 scripts/things.py        (needs numpy and Pillow)
"""

from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

OUT = Path(__file__).parent.parent / "public/desk"
LIGHT = np.array([-0.5, -0.5, 0.707])
OVER = 2  # Drawn larger, then reduced, for smooth edges.


def rgb(value):
    return np.array([int(value[i : i + 2], 16) for i in (1, 3, 5)], np.float32) / 255


def smooth(low, high, x):
    t = np.clip((x - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


class Scene:
    def __init__(self, width, height, unit):
        """Size in units, and pixels in each unit. The middle is 0, 0."""
        self.unit = unit * OVER
        w, h = (int(round(size * unit)) * OVER for size in (width, height))
        self.x = np.broadcast_to((np.arange(w) - w / 2) / self.unit, (h, w)).astype(np.float32)
        self.y = np.broadcast_to(((np.arange(h) - h / 2) / self.unit)[:, None], (h, w)).astype(np.float32)
        self.z = np.zeros((h, w), np.float32)
        self.color = np.zeros((h, w, 3), np.float32)
        self.gloss = np.zeros((h, w), np.float32)
        self.solid = np.zeros((h, w), bool)
        self.glow = np.zeros((h, w, 3), np.float32)

    def add(self, mask, z, color, gloss=0.2):
        top = mask & (z >= self.z)
        self.z = np.where(top, z, self.z)
        self.color[top] = color if np.ndim(color) == 1 else color[top]
        self.gloss[top] = gloss
        self.solid |= top

    def blur(self, values, radius):
        image = Image.fromarray(values.astype(np.float32), mode="F")
        # Pillow cannot blur floats, so borrow a small copy: this only feeds soft shade.
        small = image.resize((image.width // 8, image.height // 8), Image.BOX)
        low, high = np.asarray(small).min(), max(np.asarray(small).max(), 1e-3)
        bytes_ = Image.fromarray(((np.asarray(small) - low) / (high - low) * 255).astype(np.uint8))
        soft = bytes_.filter(ImageFilter.GaussianBlur(radius * self.unit / 8))
        return np.asarray(soft.resize(image.size, Image.BICUBIC), np.float32) / 255 * (high - low) + low

    def shadow(self, softness):
        """1 in light, 0 in shade, from walking over the heights toward the light."""
        lit = np.ones_like(self.z)
        reach = float(self.z.max()) / LIGHT[2]
        for t in np.arange(3 / self.unit, reach, 3 / self.unit):
            dx, dy = (int(round(LIGHT[i] * t * self.unit)) for i in (0, 1))
            other = np.zeros_like(self.z)
            h, w = self.z.shape
            other[max(0, -dy) : h - max(0, dy), max(0, -dx) : w - max(0, dx)] = self.z[
                max(0, dy) : h - max(0, -dy), max(0, dx) : w - max(0, -dx)
            ]
            clear = (self.z + LIGHT[2] * t - other) / t
            lit = np.minimum(lit, np.clip(0.5 + clear * softness, 0, 1))
        return smooth(0, 1, lit)

    def save(self, name, shade=0.62, softness=3.2, own_light=False):
        dy, dx = np.gradient(self.z, 1 / self.unit)
        normal = np.stack([-dx, -dy, np.ones_like(dx)], -1)
        normal /= np.linalg.norm(normal, axis=-1, keepdims=True)
        # A flame lights itself, and would drown any other shadow.
        lit = np.full_like(self.z, 0.75) if own_light else self.shadow(softness)
        open_ = np.clip(1 - (self.blur(self.z, 0.22) - self.z) * 0.9, 0.35, 1)
        facing = np.clip(normal @ LIGHT, 0, 1)
        half = LIGHT + np.array([0, 0, 1])
        half /= np.linalg.norm(half)
        shine = np.clip(normal @ half, 0, 1)
        light = (0.34 * open_ + 0.86 * facing * lit)[..., None]
        pixels = self.color * light
        # A tight glint from the lamp, and a broad one from the room.
        glint = shine**90 * 0.9 * lit + shine**14 * 0.16
        pixels += (glint * self.gloss)[..., None] + self.glow
        ground = np.clip(1 - (0.2 + 0.8 * lit) * np.clip(1 - self.blur(self.z, 0.3) * 0.45, 0, 1), 0, 1)
        alpha = np.where(self.solid, 1, ground * shade)
        # Fade at the border of the picture, so that no shadow is cut off.
        h, w = alpha.shape
        edge = np.minimum.outer(np.minimum(np.arange(h), np.arange(h)[::-1]), np.full(w, 1e9))
        edge = np.minimum(edge, np.minimum(np.arange(w), np.arange(w)[::-1])[None, :]) / self.unit
        alpha = np.where(self.solid, alpha, alpha * smooth(0, 0.35, edge))
        pixels = np.where(self.solid[..., None], np.clip(pixels, 0, 1), 0)
        flat = np.concatenate([pixels * alpha[..., None], alpha[..., None]], -1)
        flat = flat.reshape(h // OVER, OVER, w // OVER, OVER, 4).mean((1, 3))
        a = flat[..., 3:]
        out = np.concatenate([np.where(a > 0, flat[..., :3] / np.maximum(a, 1e-4), 0), a], -1)
        image = Image.fromarray((np.clip(out, 0, 1) * 255).round().astype(np.uint8))
        image.save(OUT / f"{name}.webp", quality=86, alpha_quality=90, method=6)
        print(name, image.size, (OUT / f"{name}.webp").stat().st_size // 1024, "KB")


def cup():
    s = Scene(5.2, 5.2, 116)
    r = np.hypot(s.x, s.y)
    glaze, rim, coffee = rgb("#7f978a"), rgb("#a98a5c"), rgb("#2a1409")
    saucer = 0.1 + 0.26 * smooth(1.0, 1.8, r) - 0.3 * smooth(1.8, 1.9, r)
    s.add(r < 1.88, saucer, np.where((r > 1.79)[..., None], rim, glaze), 0.55)
    # The handle points away from the light, where its shadow shows it best.
    along, across = (s.x + s.y) / 2**0.5, (s.y - s.x) / 2**0.5
    # Rounded at the end, and a little lower than the rim.
    reach = np.hypot(np.maximum(along - 1.42, 0), across) / 0.15
    s.add(
        (reach < 1) & (along > 0.8),
        1.0 + 0.16 * np.sqrt(np.clip(1 - reach**2, 0, 1)),
        glaze,
        0.55,
    )
    lip = np.sqrt(np.clip(1 - ((r - 0.98) / 0.07) ** 2, 0, 1))
    s.add(r < 1.05, np.where(r > 0.91, 1.35 + 0.07 * lip, 1.12), np.where((r > 0.91)[..., None], rim, glaze), 0.6)
    s.z = np.where(r < 0.91, 1.12, s.z)
    froth = smooth(0.62, 0.88, r + 0.03 * np.sin(np.arctan2(s.y, s.x) * 5 + r * 4))[..., None]
    s.color = np.where((r < 0.91)[..., None], coffee * (1 - froth) + rgb("#7a4a24") * froth, s.color)
    s.gloss[r < 0.91] = 0.0
    # The window or lamp, mirrored in the coffee.
    mirror = smooth(0.2, 0.05, np.hypot((along + 0.42) * 1.0, across * 0.5))
    s.glow += (mirror * (r < 0.9) * 0.34)[..., None] * rgb("#fff0d8")
    s.save("cup")


def pencil():
    s = Scene(2.4, 9.6, 100)
    turn = 0.09
    x = s.x * np.cos(turn) + s.y * np.sin(turn)
    y = s.y * np.cos(turn) - s.x * np.sin(turn)
    half, end, neck, tip = 0.17, 3.9, -3.1, -4.0
    point = np.clip((y - tip) / (neck - tip), 0, 1)
    width = np.where(y < neck, half * np.maximum(point, 0.04), half)
    inside = (np.abs(x) < width) & (y > tip) & (y < end)
    # Six flat sides, of which three can be seen.
    flat = np.minimum(1, 2 * (1 - np.abs(x) / np.maximum(width, 1e-3)))
    z = 0.12 + width * (0.55 + 0.85 * flat)
    color = np.broadcast_to(rgb("#c98a2b"), s.color.shape).copy()
    scallop = neck + 0.09 * np.cos(x / half * np.pi * 1.5)
    color[y < scallop] = rgb("#e0bd8a")
    color[y < tip + 0.26] = rgb("#33302e")
    color[(y > 3.2) & (y <= 3.6)] = rgb("#b9b3a4") * 0.9
    color[(np.abs((y - 3.4) % 0.13 - 0.03) < 0.018) & (y > 3.2) & (y <= 3.6)] = rgb("#7d786c")
    color[y > 3.6] = rgb("#b5655a")
    s.add(inside, z, color, 0.5)
    s.save("pencil", shade=0.6)


def lamp():
    s = Scene(4.6, 4.6, 124)
    r = np.hypot(s.x, s.y)
    along, across = -(s.x + s.y) / 2**0.5, (s.y - s.x) / 2**0.5
    brass, enamel = rgb("#b98d45"), rgb("#1f4a40")
    # The arm runs off toward the corner that the lamp stands in.
    rod = np.sqrt(np.clip(1 - (across / 0.09) ** 2, 0, 1))
    s.add((np.abs(across) < 0.09) & (along > 0), 2.0 + 0.1 * rod, brass, 0.8)
    dome = 1.0 + 0.95 * np.sqrt(np.clip(1 - (r / 1.55) ** 2, 0, 1))
    s.add(r < 1.5, dome, np.where((r > 1.43)[..., None], brass, enamel), 0.75)
    s.add(r < 0.3, 2.12 + 0.25 * np.sqrt(np.clip(1 - (r / 0.3) ** 2, 0, 1)), brass, 0.9)
    # Its light is below it, so the shade throws no shadow on the lit table.
    s.save("lamp", shade=0)


def candle():
    s = Scene(4.2, 4.2, 124)
    r = np.hypot(s.x, s.y)
    brass, wax = rgb("#a97c3a"), rgb("#f2dfb8")
    dish = 0.08 + 0.3 * smooth(0.95, 1.4, r) - 0.25 * smooth(1.42, 1.5, r)
    s.add(r < 1.48, dish, brass, 0.8)
    s.add(r < 0.6, np.full_like(r, 0.42), brass, 0.8)
    wave = 0.46 + 0.02 * np.sin(np.arctan2(s.y, s.x) * 3)
    body = 1.2 - 0.12 * smooth(0.3, 0.12, r) + 0.05 * smooth(0.3, 0.36, r) - 0.2 * smooth(0.4, 0.47, r)
    s.add(r < wave, body, wax, 0.3)
    # Wax near the flame is lit from inside.
    s.glow += (smooth(0.5, 0.0, r) * 0.55)[..., None] * rgb("#ffb347")
    s.glow += (smooth(1.5, 0.45, r) * (r > wave) * (r < 1.48) * 0.22)[..., None] * rgb("#ffb347")
    # The flame leans up the picture, as it does when seen from a chair.
    rise = np.clip((0.14 - s.y) / 1.0, 0, 1)
    side = 0.2 * np.sqrt(np.clip(rise * 4, 0, 1)) * (1 - rise) ** 0.75 + 1e-3
    flame = smooth(1.15, 0.55, np.abs(s.x) / side) * (s.y < 0.14) * (s.y > -0.86)
    core = smooth(0.9, 0.1, np.abs(s.x) / side) * smooth(1.0, 0.25, rise) * flame
    s.color = s.color * (1 - flame[..., None])
    s.gloss *= 1 - flame
    s.glow = s.glow * (1 - flame[..., None]) + flame[..., None] * rgb("#ff9d2e") * 1.0
    s.glow += core[..., None] * np.array([0.1, 0.36, 0.62], np.float32)
    s.save("candle", shade=0.6, own_light=True)


for draw in (cup, pencil, lamp, candle):
    draw()
