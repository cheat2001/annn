"""Draws the things that lie on the table in public/desk: a lamp, a candle, a cup and a pencil,
seen from above, and the flame and steam that move over them. Each is a small landscape of heights, lit from the top left; the app flips the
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

    def save(self, name, shade=0.62, softness=3.2, flame=None):
        """`flame` is the height of the candle's own light, which stands in the middle."""
        dy, dx = np.gradient(self.z, 1 / self.unit)
        normal = np.stack([-dx, -dy, np.ones_like(dx)], -1)
        normal /= np.linalg.norm(normal, axis=-1, keepdims=True)
        toward, lit = LIGHT, None
        if flame:
            # Every part faces the flame from its own side, and the far ones get less of it.
            toward = np.stack([-self.x, -self.y, flame - self.z], -1)
            far = np.linalg.norm(toward, axis=-1)
            toward /= np.maximum(far, 1e-3)[..., None]
            lit = np.minimum(1.7 / (1 + (far / 1.5) ** 2), 0.95)
        else:
            lit = self.shadow(softness)
        open_ = np.clip(1 - (self.blur(self.z, 0.22) - self.z) * 0.9, 0.35, 1)
        facing = np.clip((normal * toward).sum(-1), 0, 1)
        half = toward + np.array([0, 0, 1])
        half /= np.linalg.norm(half, axis=-1, keepdims=True)
        shine = np.clip((normal * half).sum(-1), 0, 1)
        # Beside a flame even the sides that face away are lit by the wax and the brass.
        room = 0.34 * open_ + (0.26 if flame else 0)
        light = (room + 0.86 * facing * lit)[..., None]
        pixels = self.color * light
        # A tight glint from the lamp, and a broad one from the room.
        glint = shine**90 * 0.9 * lit + shine**14 * 0.16
        pixels += (glint * self.gloss)[..., None] + self.glow
        if flame:
            # Only the table right beside the dish is out of the flame's reach.
            ground = np.clip(self.blur(self.solid * 1.0, 0.12), 0, 1)
        else:
            ground = np.clip(1 - (0.2 + 0.8 * lit) * np.clip(1 - self.blur(self.z, 0.3) * 0.45, 0, 1), 0, 1)
        alpha = np.where(self.solid, 1, ground * shade)
        # Fade at the border of the picture, so that no shadow is cut off.
        h, w = alpha.shape
        edge = np.minimum.outer(np.minimum(np.arange(h), np.arange(h)[::-1]), np.full(w, 1e9))
        edge = np.minimum(edge, np.minimum(np.arange(w), np.arange(w)[::-1])[None, :]) / self.unit
        alpha = np.where(self.solid, alpha, alpha * smooth(0, 0.35, edge))
        pixels = np.where(self.solid[..., None], np.clip(pixels, 0, 1), 0)
        write(name, pixels, alpha)


def write(name, pixels, alpha):
    h, w = alpha.shape
    flat = np.concatenate([pixels * alpha[..., None], alpha[..., None]], -1)
    flat = flat.reshape(h // OVER, OVER, w // OVER, OVER, 4).mean((1, 3))
    a = flat[..., 3:]
    out = np.concatenate([np.where(a > 0, flat[..., :3] / np.maximum(a, 1e-4), 0), a], -1)
    image = Image.fromarray((np.clip(out, 0, 1) * 255).round().astype(np.uint8))
    image.save(OUT / f"{name}.webp", quality=94, alpha_quality=96, method=6)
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


def candle(top_only=False):
    """In its dish, or only the wax, which the app raises to make a tall candle."""
    s = Scene(4.2, 4.2, 150) if not top_only else Scene(1.2, 1.2, 150)
    r = np.hypot(s.x, s.y)
    turn = np.arctan2(s.y, s.x)
    brass, wax = rgb("#94652c"), rgb("#d9b67c")
    dish = 0.08 + 0.34 * smooth(0.8, 1.42, r) - 0.2 * smooth(1.42, 1.54, r)
    if not top_only:
        s.add(r < 1.48, dish, brass, 0.26)
        s.add(r < 0.66, 0.3 - 0.16 * smooth(0.54, 0.68, r), brass, 0.26)
    # Soft wax: a pool around the wick, a rounded lip, and one place where it ran over.
    edge = 0.5 + 0.014 * np.sin(turn * 3 + 0.6) + 0.045 * np.exp(-(((turn - 0.9) / 0.28) ** 2))
    near = r / edge
    body = 1.16 - 0.1 * smooth(0.72, 0.5, near) - 0.2 * np.clip((near - 0.74) / 0.26, 0, 1) ** 2
    s.add(near < 1, body, wax, 0.25)
    pool = smooth(0.7, 0.6, near)
    s.gloss = np.where(near < 1, 0.04 + 0.1 * pool, s.gloss)
    # Wax glows from inside, most of all near the flame.
    s.glow += (smooth(1.5, 0.0, near) * 0.3)[..., None] * rgb("#ffa545")
    wick = smooth(0.05, 0.032, np.hypot(s.x, (s.y + 0.02) * 0.6))[..., None]
    s.color = s.color * (1 - wick) + rgb("#2b1a10") * wick
    s.glow *= 1 - wick
    s.save("wax" if top_only else "candle", shade=0 if top_only else 0.5, flame=1.75)


def flame():
    """Leans up the picture, as it does when seen from a chair. Its foot is at the wick."""
    s = Scene(1.4, 2.2, 190)
    foot, top = 0.86, -0.92
    rise = (foot - s.y) / (foot - top)
    inside = np.clip(rise, 1e-4, 1)
    # Round below, widest at a third of the way up, and drawn out to a point.
    half = 0.285 * (inside / 0.3) ** 0.5 * np.clip((1 - inside) / 0.7, 0, 1) ** 1.15
    away = np.abs(s.x) / np.maximum(half, 1e-3)
    within = (rise > 0) & (rise < 1)
    shape = smooth(1.12, 0.72, away) * within
    # Hot and pale in the middle, amber at the rim and the tip, thin and blue at the foot.
    heat = np.clip(1 - away**2 * 0.8, 0, 1) * smooth(1.0, 0.35, rise)
    color = rgb("#ff8f1f") + (rgb("#ffd36b") - rgb("#ff8f1f")) * smooth(0.05, 0.5, heat)[..., None]
    color = color + (rgb("#fff6dc") - color) * smooth(0.45, 0.95, heat)[..., None]
    blue = (smooth(0.17, 0.02, rise) * 0.7)[..., None]
    color = color * (1 - blue) + rgb("#6f8fd6") * blue
    alpha = shape * (0.55 + 0.45 * smooth(0.02, 0.22, rise)) * smooth(1.0, 0.82, rise)
    # The air around it shines a little.
    halo = 0.34 * np.exp(-((s.x / 0.3) ** 2) - ((s.y + 0.02) / 0.52) ** 2)
    border = np.minimum(0.7 - np.abs(s.x), 1.1 - np.abs(s.y))
    halo *= smooth(0, 0.3, border)
    whole = alpha + halo * (1 - alpha)
    mixed = color * alpha[..., None] + rgb("#ffb65c") * (halo * (1 - alpha))[..., None]
    write("flame", mixed / np.maximum(whole, 1e-4)[..., None], whole)


def steam():
    """One wisp, thin and folded. The app lets a few of them rise, one after another."""
    s = Scene(1.6, 2.6, 110)
    up = (1.3 - s.y) / 2.6
    fade = smooth(0.0, 0.3, up) * smooth(1.0, 0.5, up)
    wisp = np.zeros_like(s.x)
    for bend, turn, wide, strong in ((0.2, 0.0, 0.2, 0.55), (0.15, 1.3, 0.09, 0.5), (0.24, 2.6, 0.07, 0.4)):
        middle = bend * np.sin(up * 5.2 + turn) * (0.35 + up)
        wisp += strong * np.exp(-(((s.x - middle) / (wide * (0.6 + up))) ** 2))
    alpha = np.clip(wisp, 0, 1) * fade * smooth(0, 0.3, 0.8 - np.abs(s.x)) * 0.8
    write("steam", np.broadcast_to(rgb("#fffaf2"), s.color.shape), alpha)


for draw in (cup, pencil, lamp, candle, flame, steam):
    draw()
candle(top_only=True)
